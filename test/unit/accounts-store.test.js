// Tests unitaires — stockage des comptes (accounts-store.js).
// Lancement : npm test   (node --test, Electron simulé : test/helpers/fake-electron.js)

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const fake = require('../helpers/fake-electron');

const STORE = path.join(__dirname, '..', '..', 'accounts-store.js');

const acc = (n, extra = {}) => ({
  id: 'acc_' + n, name: 'Compte ' + n, email: `c${n}@exemple.test`, profile: 'profil_' + n,
  color: '#8b5cf6', services: ['claude', 'chatgpt'], cooldowns: { claude: 0, chatgpt: 0 }, ...extra
});

let dir, store;
const p = name => path.join(dir, name);
const readEnvelope = name => JSON.parse(fs.readFileSync(p(name), 'utf8'));
const writeEnvelope = (name, payload, extra = {}) => fs.writeFileSync(p(name), JSON.stringify({
  format: 'ovcr-accounts', version: 1, encryption: 'none', payload, ...extra
}));
const ids = list => list.map(a => a.id);

test.beforeEach(() => {
  fake.reset();
  dir = fake.useTempUserData();
  store = fake.freshRequire(STORE);
});
test.afterEach(() => fake.cleanup());

test('dossier vide : load renvoie empty', async () => {
  assert.deepEqual(await store.load(), { status: 'empty', accounts: [] });
});

test('save puis load : mêmes comptes, charge utile chiffrée', async () => {
  const r = await store.save([acc(1), acc(2)]);
  assert.equal(r.ok, true);
  assert.equal(r.encrypted, true);
  const env = readEnvelope('accounts.json');
  assert.equal(env.format, 'ovcr-accounts');
  assert.equal(env.encryption, 'safeStorage');
  assert.ok(!fs.readFileSync(p('accounts.json'), 'utf8').includes('Compte 1'), 'aucun nom en clair sur le disque');
  const l = await store.load();
  assert.equal(l.status, 'ok');
  assert.deepEqual(l.accounts, [acc(1), acc(2)]);
});

test('clé renouvelée (shouldReEncrypt) : comptes lus, fichier PAS réécrit au chargement', async () => {
  await store.save([acc(1)]);
  const before = fs.readFileSync(p('accounts.json'), 'utf8');
  fake.state.shouldReEncrypt = true;
  const warnings = [];
  const warn = console.warn;
  console.warn = (...a) => warnings.push(a.join(' '));
  let l;
  try { l = await store.load(); } finally { console.warn = warn; }
  assert.equal(l.status, 'ok');
  assert.deepEqual(l.accounts, [acc(1)]);
  assert.equal(fs.readFileSync(p('accounts.json'), 'utf8'), before, 'aucune réécriture (retour arrière préservé)');
  assert.ok(warnings.some(w => /clé de chiffrement renouvelée/.test(w)), 'tracé dans le journal');
  // Le prochain enregistrement normal rechiffre (avec la clé courante).
  assert.equal((await store.save([acc(1), acc(2)])).ok, true);
  assert.equal(readEnvelope('accounts.json').encryption, 'safeStorage');
});

test('réponse de déchiffrement inattendue : traitée comme indéchiffrable, jamais comme vide', async () => {
  await store.save([acc(1)]);
  const original = fake.electron.safeStorage.decryptStringAsync;
  fake.electron.safeStorage.decryptStringAsync = async () => ({ shouldReEncrypt: false });
  try {
    assert.equal((await store.load()).status, 'undecryptable');
  } finally {
    fake.electron.safeStorage.decryptStringAsync = original;
  }
});

test('chaque save garde la génération précédente dans .bak', async () => {
  await store.save([acc(1)]);
  await store.save([acc(1), acc(2)]);
  await store.save([acc(1), acc(2), acc(3)]);
  fs.writeFileSync(p('accounts.json'), '{corrompu');
  const l = await store.load();
  assert.equal(l.status, 'corrupt');
  assert.deepEqual(l.backup, { available: true, count: 2 });
});

test('validation stricte à l\'enregistrement', async () => {
  assert.equal((await store.save('pas une liste')).ok, false);
  assert.equal((await store.save([acc(1, { profile: '' })])).ok, false, 'profil vide refusé');
  assert.equal((await store.save([acc(1, { profile: 'a\u0000b' })])).ok, false, 'caractère de contrôle refusé');
  assert.equal((await store.save([acc(1, { id: '' })])).ok, false, 'id vide refusé');
  assert.equal((await store.save([acc(1, { profile: 'x'.repeat(201) })])).ok, false, 'profil trop long refusé');
  assert.equal((await store.save(Array.from({ length: 1001 }, (_, i) => acc(i)))).ok, false, 'trop de comptes');
  assert.equal((await store.save([null])).ok, false, 'élément non objet refusé');
  assert.equal(fs.existsSync(p('accounts.json')), false, 'rien n\'a été écrit');
});

test('normalisation : couleur invalide retirée, services/cooldowns filtrés, textes tronqués', async () => {
  await store.save([acc(1, {
    color: 'red; background:url(x)', name: 'n'.repeat(500),
    services: ['claude', 'claude', 'BAD ID', 42], cooldowns: { claude: 123, chatgpt: -5, 'BAD ID': 9, gemini: 'x' },
    inconnu: 'champ ignoré'
  })]);
  const [a] = (await store.load()).accounts;
  assert.equal(a.color, undefined);
  assert.equal(a.name.length, 200);
  assert.deepEqual(a.services, ['claude']);
  assert.deepEqual(a.cooldowns, { claude: 123, chatgpt: 0, gemini: 0 });
  assert.equal('inconnu' in a, false);
});

test('lecture tolérante : les entrées illisibles sont ignorées, pas tout le fichier', async () => {
  writeEnvelope('accounts.json', JSON.stringify([acc(1), null, 'x', acc(2, { id: '' })]));
  const l = await store.load();
  assert.equal(l.status, 'ok');
  assert.equal(l.accounts.length, 2);
  assert.equal(l.accounts[0].id, 'acc_1');
  assert.match(l.accounts[1].id, /^acc_restored_/);
});

test('fichier chiffré avec une autre clé : undecryptable', async () => {
  await store.save([acc(1)]);
  fake.state.keyId = 'cle-B';
  const l = await store.load();
  assert.equal(l.status, 'undecryptable');
});

test('chiffrement indisponible : écrit en clair, rechiffré au chargement suivant', async () => {
  fake.state.encryptionAvailable = false;
  const r = await store.save([acc(1)]);
  assert.equal(r.ok, true);
  assert.equal(r.encrypted, false);
  assert.equal(readEnvelope('accounts.json').encryption, 'none');
  fake.state.encryptionAvailable = true;
  const l = await store.load();
  assert.deepEqual(ids(l.accounts), ['acc_1']);
  assert.equal(readEnvelope('accounts.json').encryption, 'safeStorage');
});

// Profil neuf : Chromium n'écrit la clé dans « Local State » qu'une dizaine de
// secondes après l'avoir créée. Un arrêt brutal entre-temps perdait la clé.
const waitUntil = async (fn, ms = 3000) => {
  const end = Date.now() + ms;
  while (!fn()) {
    if (Date.now() > end) throw new Error('délai dépassé');
    await new Promise(r => setTimeout(r, 10));
  }
};

test('profil neuf : clé pas encore sur le disque -> écriture provisoire en clair, rechiffrée dès qu\'elle y est', async () => {
  fake.removeLocalState();
  store = fake.freshRequire(STORE);
  store._test.setReencryptPollMs(20);
  await store.save([acc(1)]);
  await store.save([acc(1), acc(2)]);
  assert.equal(readEnvelope('accounts.json').encryption, 'none');
  assert.equal(readEnvelope('accounts.json.bak').encryption, 'none');
  await new Promise(r => setTimeout(r, 100));
  assert.equal(readEnvelope('accounts.json').encryption, 'none', 'toujours en clair tant que la clé est absente');

  const before = readEnvelope('accounts.json');
  fake.writeLocalState();
  await waitUntil(() => readEnvelope('accounts.json').encryption === 'safeStorage' && readEnvelope('accounts.json.bak').encryption === 'safeStorage');
  const after = readEnvelope('accounts.json');
  assert.equal(fake.decrypt(Buffer.from(after.payload, 'base64')), before.payload, 'même contenu');
  assert.equal(after.savedAt, before.savedAt, 'date d\'enregistrement conservée');
  assert.equal(after.schema, before.schema);
  assert.deepEqual(ids((await store.load()).accounts), ['acc_1', 'acc_2']);
  // Les enregistrements suivants sont chiffrés directement.
  await store.save([acc(3)]);
  assert.equal(readEnvelope('accounts.json').encryption, 'safeStorage');
});

test('arrêt avant l\'écriture de la clé : au lancement suivant, tout est relu puis rechiffré', async () => {
  fake.removeLocalState();
  store = fake.freshRequire(STORE);
  await store.save([acc(2)]);
  await store.save([acc(1)]);
  // « Arrêt brutal » : nouveau processus ; entre-temps Chromium a écrit la clé.
  fake.writeLocalState();
  store = fake.freshRequire(STORE);
  const l = await store.load();
  assert.equal(l.status, 'ok');
  assert.deepEqual(ids(l.accounts), ['acc_1']);
  const files = ['accounts.json', 'accounts.json.bak'];
  for (const f of files) assert.equal(readEnvelope(f).encryption, 'safeStorage', f);
});

test('rechiffrement différé : jamais un fichier d\'une version plus récente', async () => {
  fake.removeLocalState();
  store = fake.freshRequire(STORE);
  writeEnvelope('accounts.json', JSON.stringify([acc(1)]), { schema: 99 });
  const original = fs.readFileSync(p('accounts.json'), 'utf8');
  assert.equal((await store.load()).status, 'newer');
  fake.writeLocalState();
  store = fake.freshRequire(STORE);
  await store.load();
  assert.equal(fs.readFileSync(p('accounts.json'), 'utf8'), original);
});

test('restoreBackup : met le fichier illisible de côté et remet la sauvegarde', async () => {
  await store.save([acc(1)]);
  await store.save([acc(1), acc(2)]);
  fs.writeFileSync(p('accounts.json'), '{corrompu');
  const r = await store.restoreBackup();
  assert.equal(r.ok, true);
  assert.deepEqual(ids(r.accounts), ['acc_1']);
  assert.ok(fs.readdirSync(dir).some(f => /^accounts\.unreadable-.*\.json$/.test(f)), 'fichier illisible conservé');
  assert.deepEqual(ids((await store.load()).accounts), ['acc_1']);
});

test('restoreBackup sans sauvegarde lisible : refus, rien n\'est déplacé', async () => {
  fs.writeFileSync(p('accounts.json'), '{corrompu');
  const r = await store.restoreBackup();
  assert.equal(r.ok, false);
  assert.equal(fs.readFileSync(p('accounts.json'), 'utf8'), '{corrompu');
});

test('save sur un fichier illisible : il est mis de côté, la sauvegarde existante est préservée', async () => {
  await store.save([acc(1)]);
  await store.save([acc(1), acc(2)]);   // .bak = [acc1]
  fs.writeFileSync(p('accounts.json'), '{corrompu');
  await store.save([acc(9)]);
  assert.ok(fs.readdirSync(dir).some(f => /^accounts\.unreadable-.*\.json$/.test(f)));
  fs.writeFileSync(p('accounts.json'), '{corrompu');
  assert.deepEqual((await store.load()).backup, { available: true, count: 1 });
});

test('écritures concurrentes : traitées dans l\'ordre d\'arrivée, la dernière gagne', async () => {
  const all = [];
  for (let i = 1; i <= 20; i++) all.push(store.save(Array.from({ length: i }, (_, k) => acc(k))));
  assert.equal(store.isIdle(), false);
  await Promise.all(all);
  await store.whenIdle();
  assert.equal(store.isIdle(), true);
  assert.equal((await store.load()).accounts.length, 20);
});

test('écriture interrompue (échec du renommage) : l\'ancienne version reste intacte', async () => {
  await store.save([acc(1)]);
  const fsp = fs.promises;
  const realRename = fsp.rename;
  fsp.rename = async () => { const e = new Error('simulé'); e.code = 'EIO'; throw e; };
  try {
    const r = await store.save([acc(1), acc(2)]);
    assert.equal(r.ok, false);
  } finally {
    fsp.rename = realRename;
  }
  assert.deepEqual(ids((await store.load()).accounts), ['acc_1']);
});

// ---- Défauts relevés par l'audit de la phase 2, corrigés au lot 1 ----

// Décode une enveloppe (chiffrement simulé) -> liste d'ids.
function idsInEnvelopeFile(filePath) {
  const env = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const raw = env.encryption === 'none' ? env.payload
    : fake.decrypt(Buffer.from(env.payload, 'base64'));
  return JSON.parse(raw).map(a => a.id);
}

test('C1 — « Continuer sans restaurer » puis 2 modifications : la sauvegarde valide reste récupérable', async () => {
  await store.save([acc(1), acc(2)]);
  await store.save([acc(1), acc(2), acc(3)]);   // .bak = [1, 2]
  fs.writeFileSync(p('accounts.json'), '{corrompu');
  await store.save([acc(9)]);
  await store.save([acc(9), acc(10)]);
  await store.save([acc(9), acc(10), acc(11)]);
  const preserved = fs.readdirSync(path.join(dir, 'backups')).filter(f => f.startsWith('bak-preserved-main-unreadable-'));
  assert.equal(preserved.length, 1, 'une seule copie mise à l\'abri (pas une par enregistrement)');
  assert.deepEqual(idsInEnvelopeFile(path.join(dir, 'backups', preserved[0])), ['acc_1', 'acc_2']);
});

test('E1 — fichier principal absent mais .bak valide : « missing » avec la sauvegarde proposée', async () => {
  await store.save([acc(1)]);
  await store.save([acc(1), acc(2)]);
  fs.rmSync(p('accounts.json'));
  const l = await store.load();
  assert.equal(l.status, 'missing');
  assert.deepEqual(l.backup, { available: true, count: 1 });
  const r = await store.restoreBackup();
  assert.equal(r.ok, true);
  assert.deepEqual(ids((await store.load()).accounts), ['acc_1']);
});

test('E1 — fichier principal absent, puis l\'utilisateur continue : .bak mis à l\'abri avant rotation', async () => {
  await store.save([acc(1)]);
  await store.save([acc(1), acc(2)]);   // .bak = [1]
  fs.rmSync(p('accounts.json'));
  await store.save([acc(7)]);
  await store.save([acc(7), acc(8)]);   // .bak tourne -> [7]
  const preserved = fs.readdirSync(path.join(dir, 'backups')).filter(f => f.startsWith('bak-preserved-main-missing-'));
  assert.equal(preserved.length, 1);
  assert.deepEqual(idsInEnvelopeFile(path.join(dir, 'backups', preserved[0])), ['acc_1']);
});

test('E1 — sans sauvegarde non plus : vrai premier lancement, « empty »', async () => {
  assert.equal((await store.load()).status, 'empty');
});

test('M1 — charge utile JSON valide mais non tableau : corrompue, pas « 0 compte »', async () => {
  for (const payload of ['{"a":1}', 'null', '42', '"texte"']) {
    writeEnvelope('accounts.json', payload);
    assert.equal((await store.load()).status, 'corrupt', payload);
  }
});

test('restauration interrompue (échec de l\'écriture finale) : le fichier d\'origine reste en place', async () => {
  await store.save([acc(1)]);
  await store.save([acc(1), acc(2)]);
  fs.writeFileSync(p('accounts.json'), '{corrompu');
  const fsp = fs.promises;
  const realRename = fsp.rename;
  fsp.rename = async () => { const e = new Error('simulé'); e.code = 'EIO'; throw e; };
  try {
    assert.equal((await store.restoreBackup()).ok, false);
  } finally {
    fsp.rename = realRename;
  }
  assert.equal(fs.readFileSync(p('accounts.json'), 'utf8'), '{corrompu', 'jamais d\'instant sans fichier principal');
  assert.equal((await store.restoreBackup()).ok, true, 'nouvel essai possible');
});

test('rotation interrompue (échec de copie vers .bak) : principal et ancien .bak intacts', async () => {
  await store.save([acc(1)]);
  await store.save([acc(1), acc(2)]);   // main = [1,2], .bak = [1]
  const fsp = fs.promises;
  const realOpen = fsp.open;
  fsp.open = async (f, ...rest) => {
    if (String(f).endsWith('accounts.json.bak.tmp')) { const e = new Error('disque plein'); e.code = 'ENOSPC'; throw e; }
    return realOpen.call(fsp, f, ...rest);
  };
  try {
    assert.equal((await store.save([acc(1), acc(2), acc(3)])).ok, false);
  } finally {
    fsp.open = realOpen;
  }
  assert.deepEqual(idsInEnvelopeFile(p('accounts.json')), ['acc_1', 'acc_2']);
  assert.deepEqual(idsInEnvelopeFile(p('accounts.json.bak')), ['acc_1']);
  assert.equal(fs.existsSync(p('accounts.json.bak.tmp')), false, 'aucun .tmp orphelin');
});

// E4 (schéma plus récent) : voir migrations.test.js

// ------------------------- Profil 1.0.4 jamais migré (phase 3, P5 bis) --
// Trace factice dans le localStorage (forme réelle vérifiée par le scénario
// d'intégration legacy-trace.js).
function writeLegacyTrace() {
  const db = path.join(dir, 'Local Storage', 'leveldb');
  fs.mkdirSync(db, { recursive: true });
  fs.writeFileSync(path.join(db, '000003.log'), Buffer.from('_file://\u0000\u0001ai_accounts[{"id":"acc_1"}]', 'latin1'));
}

test('1.0.4 non migrée : load « legacy_pending », aucune écriture (enregistrement, import)', async () => {
  writeLegacyTrace();
  assert.deepEqual(await store.load(), { status: 'legacy_pending', accounts: [] });
  assert.deepEqual(await store.save([acc(1)]), { ok: false, error: 'legacy_pending' });
  assert.deepEqual(await store.importAccounts([acc(1)], 'skip'), { ok: false, error: 'legacy_pending' });
  assert.deepEqual(fs.readdirSync(dir).filter(n => n !== 'Local State').sort(), ['Local Storage'], 'aucun fichier créé (ni comptes, ni backups/)');
});

test('1.0.4 non migrée : « continuer sans eux » débloque, puis la question ne se pose plus', async () => {
  writeLegacyTrace();
  assert.equal((await store.load()).status, 'legacy_pending');
  assert.deepEqual(await store.skipLegacy(), { ok: true });
  assert.deepEqual(await store.load(), { status: 'empty', accounts: [] }, 'pendant ce lancement : liste vide ordinaire');
  assert.equal((await store.save([acc(1)])).ok, true);
  // Lancement suivant (nouveau processus), trace toujours là : accounts.json existe.
  store = fake.freshRequire(STORE);
  const l = await store.load();
  assert.equal(l.status, 'ok');
  assert.deepEqual(ids(l.accounts), ['acc_1']);
});

test('1.0.4 non migrée : le choix ne vaut que pour ce lancement', async () => {
  writeLegacyTrace();
  await store.skipLegacy();
  store = fake.freshRequire(STORE);
  assert.equal((await store.load()).status, 'legacy_pending');
});

test('trace 1.0.4 mais fichiers de comptes présents : rien de bloqué', async () => {
  await store.save([acc(1)]);
  await store.save([acc(1), acc(2)]);
  writeLegacyTrace();
  assert.equal((await store.load()).status, 'ok', 'migration déjà faite (accounts.json)');
  fs.rmSync(p('accounts.json'));
  assert.equal((await store.load()).status, 'missing', '.bak seul : la sauvegarde est proposée, comme avant');
  assert.equal((await store.save([acc(3)])).ok, true, 'continuer sans restaurer reste possible');
});

test('sans trace 1.0.4 : profil neuf ordinaire', async () => {
  fs.mkdirSync(path.join(dir, 'Local Storage', 'leveldb'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'Local Storage', 'leveldb', '000003.log'), '_app://ovcr\u0000\u0001ide_w400px');
  assert.deepEqual(await store.load(), { status: 'empty', accounts: [] });
  assert.equal((await store.save([acc(1)])).ok, true);
});

test('option --revert-storage-migration : nom gardé (main.js la signale), plus de retour arrière', () => {
  assert.equal(store.REVERT_FLAG, '--revert-storage-migration');
  for (const gone of ['migrateLegacy', 'pendingRevert', 'confirmRevert', 'revertRequested']) assert.equal(store[gone], undefined, gone);
});

// ------------------------------------------- Export / import (phase 3, P7) --

test('import : sauvegarde préalable chiffrée dans backups/, puis rotation normale (.bak)', async () => {
  await store.save([acc(1)]);
  const before = fs.readFileSync(p('accounts.json'), 'utf8');
  const r = await store.importAccounts([acc(2)], 'skip');
  assert.equal(r.ok, true);
  assert.deepEqual([r.added, r.skipped], [1, 0]);
  assert.match(r.backupFile, /^pre-import-.*\.json$/);
  assert.equal(fs.readFileSync(p(path.join('backups', r.backupFile)), 'utf8'), before, 'copie à l\'identique (chiffrée)');
  assert.equal(fs.readFileSync(p('accounts.json.bak'), 'utf8'), before);
  assert.deepEqual(ids((await store.load()).accounts), ['acc_1', 'acc_2']);
});

test('import sur un profil sans comptes : aucune sauvegarde à faire', async () => {
  const r = await store.importAccounts([acc(1)], 'skip');
  assert.equal(r.ok, true);
  assert.equal(r.backupFile, null);
  assert.equal(fs.existsSync(p('backups')), false);
});

test('import refusé si le fichier est d\'une version plus récente (rien d\'écrit)', async () => {
  writeEnvelope('accounts.json', JSON.stringify([acc(1)]), { schema: 99 });
  const original = fs.readFileSync(p('accounts.json'), 'utf8');
  const r = await store.importAccounts([acc(2)], 'replace');
  assert.deepEqual(r, { ok: false, error: 'newer_schema' });
  assert.equal(fs.readFileSync(p('accounts.json'), 'utf8'), original);
  assert.equal(fs.existsSync(p('backups')), false);
});

test('import : mode inconnu ou comptes invalides refusés avant toute écriture', async () => {
  await store.save([acc(1)]);
  assert.equal((await store.importAccounts([acc(2)], 'fusion')).ok, false);
  assert.equal((await store.importAccounts([acc(2, { profile: '' })], 'skip')).error, 'profil invalide');
  assert.equal(fs.existsSync(p('backups')), false);
});

test('currentList : liste du disque, vide si absente, erreur si illisible', async () => {
  assert.deepEqual(await store.currentList(), { ok: true, accounts: [] });
  await store.save([acc(1)]);
  assert.deepEqual(ids((await store.currentList()).accounts), ['acc_1']);
  fs.writeFileSync(p('accounts.json'), '{ abîmé');
  assert.deepEqual(await store.currentList(), { ok: false, error: 'unreadable' });
});
