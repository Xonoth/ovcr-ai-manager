// Tests unitaires — trace d'une 1.0.4 jamais migrée (legacy-trace.js, phase 3 P5 bis).
// Fichiers leveldb FACTICES dans un dossier temporaire ; le vrai format
// Chromium (journal et tables compressées) est vérifié par le scénario
// d'intégration legacy-trace.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const os = require('os');
const T = require('../../legacy-trace');

function profile(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ovcr-trace-'));
  const db = path.join(dir, T.DB_DIR);
  if (files) {
    fs.mkdirSync(db, { recursive: true });
    for (const [name, content] of Object.entries(files)) {
      if (content === null) fs.mkdirSync(path.join(db, name));
      else fs.writeFileSync(path.join(db, name), content);
    }
  }
  return dir;
}
const clean = dir => fs.rmSync(dir, { recursive: true, force: true });
// Forme réelle d'une clé de localStorage file:// (origine, séparateur, marqueur Latin-1).
const key = name => Buffer.concat([Buffer.from('_file://\u0000\u0001', 'latin1'), Buffer.from(name, 'latin1')]);

test('constantes : clé cherchée et dossier du localStorage', () => {
  assert.equal(T.LEGACY_KEY, 'ai_accounts');
  assert.equal(T.DB_DIR, path.join('Local Storage', 'leveldb'));
});

test('trace trouvée dans le journal (.log) ou une table (.ldb, .sst)', async () => {
  for (const name of ['000003.log', '000005.ldb', '000007.sst']) {
    const dir = profile({ CURRENT: 'MANIFEST-000001\n', [name]: Buffer.concat([Buffer.from([1, 2, 3]), key('ai_accounts'), Buffer.from('[{"id":"acc_1"}]')]) });
    try {
      const r = await T.findLegacyAccountsTrace(dir);
      assert.equal(r.found, true, name);
      assert.equal(r.error, undefined);
    } finally { clean(dir); }
  }
});

test('trace trouvée aussi quand seul ai_accounts_backup existe', async () => {
  const dir = profile({ '000003.log': key('ai_accounts_backup') });
  try { assert.equal((await T.findLegacyAccountsTrace(dir)).found, true); } finally { clean(dir); }
});

test('pas de trace : profil neuf, localStorage sans la clé, autres fichiers ignorés', async () => {
  const none = profile(null);
  const prefsOnly = profile({ '000003.log': Buffer.concat([key('ide_w'), Buffer.from('412px'), Buffer.from('_app://ovcr\u0000\u0001collapsed_accounts', 'latin1')]) });
  // La clé dans un fichier qui n'est pas une table leveldb (LOG, MANIFEST, copie) : ignorée.
  const otherFiles = profile({ LOG: 'ai_accounts', 'MANIFEST-000001': 'ai_accounts', 'copie.log': 'ai_accounts', '000009.bak': 'ai_accounts' });
  try {
    assert.deepEqual(await T.findLegacyAccountsTrace(none), { found: false, files: 0, error: undefined });
    assert.deepEqual(await T.findLegacyAccountsTrace(prefsOnly), { found: false, files: 1 });
    assert.deepEqual(await T.findLegacyAccountsTrace(otherFiles), { found: false, files: 0 });
  } finally { [none, prefsOnly, otherFiles].forEach(clean); }
});

test('casse et voisins : « AI_ACCOUNTS » ou « ai_account » ne comptent pas', async () => {
  const dir = profile({ '000003.log': Buffer.concat([key('AI_ACCOUNTS'), key('ai_account')]) });
  try { assert.equal((await T.findLegacyAccountsTrace(dir)).found, false); } finally { clean(dir); }
});

test('fichiers trop gros ignorés (un par un et au total), sans lever', async () => {
  const big = Buffer.concat([Buffer.alloc(2048, 0x78), key('ai_accounts')]);
  const dir = profile({ '000003.ldb': big, '000004.ldb': big, '000005.log': big });
  try {
    assert.equal((await T.findLegacyAccountsTrace(dir, { maxFileBytes: 1024 })).found, false, 'chaque fichier dépasse la limite');
    const r = await T.findLegacyAccountsTrace(dir, { maxTotalBytes: 1024 });
    assert.deepEqual(r, { found: false, files: 0 }, 'limite totale atteinte dès le premier');
    assert.equal((await T.findLegacyAccountsTrace(dir)).found, true, 'limites par défaut : trouvé');
  } finally { clean(dir); }
});

test('sous-dossier au nom de table, fichier illisible : ignorés, la recherche continue', async () => {
  const dir = profile({ '000003.ldb': null, '000004.log': key('ai_accounts') });
  try { assert.equal((await T.findLegacyAccountsTrace(dir)).found, true); } finally { clean(dir); }

  const failing = {
    readdir: async () => ['000003.ldb', '000004.log'],
    stat: async () => ({ isFile: () => true, size: 10 }),
    readFile: async (p) => { if (p.endsWith('000003.ldb')) throw Object.assign(new Error('verrou'), { code: 'EBUSY' }); return key('ai_accounts'); }
  };
  assert.deepEqual(await T.findLegacyAccountsTrace('X:\\profil', { fsp: failing }), { found: true, files: 1 });
});

test('dossier illisible : pas de trace, raison donnée, jamais d\'exception', async () => {
  const denied = { readdir: async () => { throw Object.assign(new Error('refusé'), { code: 'EPERM' }); } };
  assert.deepEqual(await T.findLegacyAccountsTrace('X:\\profil', { fsp: denied }), { found: false, files: 0, error: 'EPERM' });
});

test('lecture seule : aucun fichier modifié', async () => {
  const content = key('ai_accounts');
  const dir = profile({ '000003.log': content });
  const file = path.join(dir, T.DB_DIR, '000003.log');
  const before = fs.statSync(file).mtimeMs;
  try {
    await T.findLegacyAccountsTrace(dir);
    assert.deepEqual(fs.readFileSync(file), content);
    assert.equal(fs.statSync(file).mtimeMs, before);
    assert.deepEqual(fs.readdirSync(path.join(dir, T.DB_DIR)), ['000003.log']);
  } finally { clean(dir); }
});
