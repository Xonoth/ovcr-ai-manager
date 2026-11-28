// Tests unitaires — données des cooldowns de la 1.12.0 : moment du marquage
// dans les comptes (accounts-store.js), règles choisies par l'utilisateur
// (cooldown-rules-store.js), export / import (accounts-transfer.js), et ce
// qu'en fait une version 1.11.0 (copies conformes dans test/fixtures).
// Lancement : npm test   (Electron simulé : test/helpers/fake-electron.js)

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const fake = require('../helpers/fake-electron');
const CD = require('../../renderer/cooldowns');
const T = require('../../accounts-transfer');
const OLD_SANITIZE = require('../fixtures/accounts-sanitize-1.11.0').sanitizeAccount;
const OLD_T = require('../fixtures/accounts-transfer-1.11.0');
const OLD_CD = require('../fixtures/cooldowns-1.11.0');

const ROOT = path.join(__dirname, '..', '..');
const H = 3600 * 1000;
const NOW = Date.parse('2026-11-28T15:00:00Z');

const acc = (n, extra = {}) => ({
  id: 'acc_' + n, name: 'Compte ' + n, email: `c${n}@exemple.test`, profile: 'profil_' + n,
  color: '#8b5cf6', services: ['claude', 'meshy'], cooldowns: { claude: 0, meshy: 0 }, ...extra
});
// Compte de la 1.12.0 : Claude marqué (5 h), Meshy marqué (1er du mois, dans 2 j 9 h).
const marked = (n = 1) => acc(n, {
  cooldowns: { claude: NOW + 5 * H, meshy: Date.parse('2026-12-01T00:00:00Z') },
  cooldownStarts: { claude: NOW, meshy: NOW }
});

let dir, store, rules;
test.beforeEach(() => {
  fake.reset();
  dir = fake.useTempUserData();
  store = fake.freshRequire(path.join(ROOT, 'accounts-store.js'));
  rules = fake.freshRequire(path.join(ROOT, 'cooldown-rules-store.js'));
});
test.afterEach(() => fake.cleanup());

const deps = () => ({ ...store.importDeps(), schema: 1 });
const oldDeps = () => ({ schema: 1, sanitizeList: oldSanitizeList, runMigrations: list => list });
function oldSanitizeList(list, strict) {
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const r = OLD_SANITIZE(list[i], i, strict);
    if (!r) continue;
    if (r.error) return { error: r.error };
    out.push(r.account);
  }
  return { accounts: out };
}

// ------------------------------------------------- Moment du marquage --

test('comptes : moment du marquage conservé à l\'enregistrement et à la relecture', async () => {
  assert.equal((await store.save([marked(1)])).ok, true);
  const back = await store.load();
  assert.equal(back.status, 'ok');
  assert.deepEqual(back.accounts[0].cooldowns, marked(1).cooldowns);
  assert.deepEqual(back.accounts[0].cooldownStarts, { claude: NOW, meshy: NOW });
  assert.equal(store.SCHEMA, 1, 'pas de nouveau schéma : une 1.11.0 relit toujours le fichier');
});

test('comptes : moment du marquage incompatible écarté sans erreur, échéances intactes', () => {
  const { sanitizeList } = store._test;
  const r = sanitizeList([acc(1, {
    cooldowns: { claude: NOW + H, meshy: 0 },
    cooldownStarts: { claude: NOW + 2 * H, meshy: NOW, grok: NOW, 'Pas Un Id': NOW }
  }), acc(2, { cooldowns: { claude: NOW + H }, cooldownStarts: 'n importe quoi' }),
  acc(3, { cooldowns: { claude: NOW + H }, cooldownStarts: { claude: NOW + H - CD.MAX_SPAN_MS - 1 } })], true);
  assert.ok(!r.error, r.error);
  assert.deepEqual(r.accounts[0].cooldowns, { claude: NOW + H, meshy: 0 });
  assert.equal(r.accounts[0].cooldownStarts, undefined, 'marquage après l\'échéance, cooldown à 0, service absent : écartés');
  assert.equal(r.accounts[1].cooldownStarts, undefined);
  assert.equal(r.accounts[2].cooldownStarts, undefined, 'plus de 32 jours avant l\'échéance');
});

test('1.11.0 : relit les comptes de la 1.12.0, garde les échéances, supprime le moment du marquage', () => {
  const r = OLD_SANITIZE(marked(1), 0, true);
  assert.deepEqual(r.account.cooldowns, marked(1).cooldowns, 'échéances intactes');
  assert.equal(r.account.cooldownStarts, undefined, 'champ inconnu supprimé à son enregistrement');
  // Retour à la 1.12.0 : échéances toujours là ; Meshy (2 j 9 h) reste actif
  // grâce à la règle du service, sans heure de marquage connue.
  const back = store._test.sanitizeList([r.account], false).accounts[0];
  const infoFor = sid => { const rule = CD.ruleFor(sid, {}); return { rule, markedAt: back.cooldownStarts && back.cooldownStarts[sid], maxSpan: CD.maxSpanOf(rule) }; };
  assert.equal(CD.state(back.cooldowns.meshy, NOW + H, infoFor('meshy')), 'active');
  assert.match(CD.view(back.cooldowns.meshy, NOW + H, infoFor('meshy')).title, /heure du marquage non enregistrée/);
  assert.equal(CD.state(back.cooldowns.claude, NOW + H, infoFor('claude')), 'active');
  // Ce que la 1.11.0 affiche entre-temps pour Meshy : « échéance incohérente ».
  assert.equal(OLD_CD.state(back.cooldowns.meshy, NOW + H), 'inconsistent');
});

// ------------------------------------------------------ Règles (fichier) --

test('règles : aucun fichier -> missing ; enregistrement puis relecture', async () => {
  assert.deepEqual(await rules.load(), { status: 'missing', rules: {} });
  const mine = { claude: { kind: 'duration', minutes: 120 }, suno: { kind: 'daily', time: '00:00', tz: 'UTC' } };
  assert.deepEqual(await rules.save(mine), { ok: true, rules: mine });
  assert.deepEqual(await rules.load(), { status: 'ok', rules: mine });
  const env = JSON.parse(fs.readFileSync(path.join(dir, 'cooldown-rules.json'), 'utf8'));
  assert.equal(env.format, 'ovcr-cooldown-rules');
  assert.equal(env.version, 1);
  assert.deepEqual(await rules.save({}), { ok: true, rules: {} }, 'aucune règle remplacée : fichier vide valide');
  assert.deepEqual(await rules.load(), { status: 'ok', rules: {} });
});

test('règles : une règle invalide fait refuser l\'enregistrement, rien n\'est écrit', async () => {
  const r = await rules.save({ claude: { kind: 'duration', minutes: 1 } });
  assert.deepEqual(r, { ok: false, error: 'règle invalide' });
  assert.equal(fs.existsSync(path.join(dir, 'cooldown-rules.json')), false);
});

test('règles : génération précédente dans .bak ; fichier illisible -> sauvegarde, puis mis de côté', async () => {
  await rules.save({ claude: { kind: 'duration', minutes: 120 } });
  await rules.save({ claude: { kind: 'duration', minutes: 180 } });
  fs.writeFileSync(path.join(dir, 'cooldown-rules.json'), '{ abîmé');
  const r = await rules.load();
  assert.equal(r.status, 'ok');
  assert.equal(r.fromBackup, true);
  assert.deepEqual(r.rules, { claude: { kind: 'duration', minutes: 120 } });
  await rules.save({ claude: { kind: 'duration', minutes: 240 } });
  assert.ok(fs.readdirSync(dir).some(f => /^cooldown-rules\.unreadable-.*\.json$/.test(f)), 'fichier illisible conservé à part');
  assert.deepEqual((await rules.load()).rules, { claude: { kind: 'duration', minutes: 240 } });
});

test('règles : fichier d\'une version plus récente -> lu, jamais réécrit', async () => {
  const p = path.join(dir, 'cooldown-rules.json');
  const text = JSON.stringify({ format: 'ovcr-cooldown-rules', version: 2, rules: { claude: { kind: 'duration', minutes: 60 }, grok: { kind: 'futur' } } });
  fs.writeFileSync(p, text);
  assert.deepEqual(await rules.load(), { status: 'newer', rules: { claude: { kind: 'duration', minutes: 60 } } });
  assert.deepEqual(await rules.save({}), { ok: false, error: 'newer_format' });
  assert.equal(fs.readFileSync(p, 'utf8'), text);
});

test('règles : copie avant import dans backups/', async () => {
  assert.equal(await rules.backupCopy('pre-import'), null, 'rien à copier');
  await rules.save({ claude: { kind: 'duration', minutes: 120 } });
  const name = await rules.backupCopy('pre-import');
  assert.match(name, /^pre-import-.*\.cooldown-rules\.json$/);
  assert.equal(fs.readFileSync(path.join(dir, 'backups', name), 'utf8'), fs.readFileSync(path.join(dir, 'cooldown-rules.json'), 'utf8'));
  // Une copie de règles dans backups/ ne gêne pas le stockage des comptes.
  assert.equal((await store.save([acc(1)])).ok, true);
  assert.equal((await store.load()).status, 'ok');
});

// ------------------------------------------------------- Export / import --

test('export : moments des marquages et règles remplacées inclus, relus à l\'identique', () => {
  const mine = { claude: { kind: 'duration', minutes: 120 } };
  const text = T.buildExport([marked(1)], { schema: 1, appVersion: '1.12.0', cooldownRules: mine });
  const data = JSON.parse(text);
  assert.deepEqual(data.cooldownRules, mine);
  const r = T.parseImport(text, deps());
  assert.equal(r.ok, true);
  assert.deepEqual(r.accounts, [marked(1)]);
  assert.deepEqual(r.cooldownRules, { rules: mine, dropped: 0 });
  assert.equal('cooldownRules' in JSON.parse(T.buildExport([acc(1)], { schema: 1, appVersion: 'x', cooldownRules: {} })), false, 'aucune règle remplacée : champ absent');
});

test('import : règles invalides du fichier écartées et comptées, comptes importés quand même', () => {
  const text = JSON.stringify({ format: T.EXPORT_FORMAT, version: 1, schema: 1, accounts: [acc(1)], cooldownRules: { claude: { kind: 'duration', minutes: 0 }, suno: { kind: 'duration', minutes: 60 } } });
  const r = T.parseImport(text, deps());
  assert.equal(r.ok, true);
  assert.deepEqual(r.cooldownRules, { rules: { suno: { kind: 'duration', minutes: 60 } }, dropped: 1 });
});

test('import : un compte qui ne diffère que par ses cooldowns n\'est plus dit « identique »', () => {
  const existing = [acc(1)];
  const sameButCooldown = acc(1, { cooldowns: { claude: NOW + H, meshy: 0 } });
  const sameButStart = { ...marked(1), cooldownStarts: { claude: NOW - H, meshy: NOW } };
  const plan = T.planImport([...existing, marked(2)], [sameButCooldown, sameButStart, { ...marked(2), cooldownStarts: { meshy: NOW, claude: NOW } }]);
  assert.deepEqual(plan.conflicts.map(c => c.incoming.id), ['acc_1', 'acc_1'], 'échéance différente, puis moment du marquage différent');
  assert.deepEqual(plan.identical.map(a => a.id), ['acc_2'], 'ordre des clés indifférent');
  // La 1.11.0 les disait identiques (cooldowns non comparés).
  assert.equal(OLD_T.sameAccount(existing[0], sameButCooldown), true);
  assert.equal(T.sameAccount(existing[0], sameButCooldown), false);
});

test('1.11.0 : importe un export de la 1.12.0 (comptes et échéances), sans les règles ni les moments', () => {
  const text = T.buildExport([marked(1)], { schema: 1, appVersion: '1.12.0', cooldownRules: { claude: { kind: 'duration', minutes: 120 } } });
  const r = OLD_T.parseImport(text, oldDeps());
  assert.equal(r.ok, true);
  assert.deepEqual(Object.keys(r).sort(), ['accounts', 'ok'], 'règles du fichier ignorées');
  assert.deepEqual(r.accounts[0].cooldowns, marked(1).cooldowns);
  assert.equal(r.accounts[0].cooldownStarts, undefined);
});

test('1.12.0 : importe un export de la 1.11.0 (sans règles ni moments)', () => {
  const text = OLD_T.buildExport([acc(1, { cooldowns: { claude: NOW + 20 * H, meshy: 0 } })], { schema: 1, appVersion: '1.11.0' });
  const r = T.parseImport(text, deps());
  assert.equal(r.ok, true);
  assert.equal(r.cooldownRules, null);
  assert.deepEqual(r.accounts[0].cooldowns, { claude: NOW + 20 * H, meshy: 0 });
});

test('import puis enregistrement : moments des marquages conservés jusque sur le disque', async () => {
  await store.save([acc(1)]);
  const parsed = T.parseImport(T.buildExport([marked(2)], { schema: 1, appVersion: '1.12.0' }), deps());
  const res = await store.importAccounts(parsed.accounts, 'skip');
  assert.equal(res.ok, true);
  const back = await store.load();
  assert.deepEqual(back.accounts.find(a => a.id === 'acc_2').cooldownStarts, { claude: NOW, meshy: NOW });
});
