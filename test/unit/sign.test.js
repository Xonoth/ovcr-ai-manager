// Tests unitaires — signature du build (scripts/sign.js, phase 3 P4).
// Fonctions pures seulement : aucune signature n'est faite ici (voir
// npm run test:sign pour la vraie signature avec un certificat de test).

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const os = require('os');
const sign = require('../../scripts/sign');

const ROOT = path.join(__dirname, '..', '..');
const PFX = path.join(os.tmpdir(), 'ovcr-test-cert.pfx'); // jamais lu : exists() est simulé
const SHA1 = 'AB'.repeat(20);
const yes = { exists: () => true };
const no = { exists: () => false };

test('sans certificat : rien à signer (build non signé, comme avant P4)', () => {
  assert.deepEqual(sign.readConfig({}), { mode: 'none' });
  assert.deepEqual(sign.readConfig({ OVCR_SIGN_CERT_FILE: '', OVCR_SIGN_CERT_SHA1: '   ' }), { mode: 'none' });
  assert.deepEqual(sign.readConfig({ PATH: 'x', WINDOWS_CERTIFICATE_FILE: 'ignoré' }), { mode: 'none' });
});

test('fichier .pfx : horodatage par défaut, mot de passe gardé tel quel', () => {
  const c = sign.readConfig({ OVCR_SIGN_CERT_FILE: PFX, OVCR_SIGN_CERT_PASSWORD: ' a b ' }, yes);
  assert.equal(c.mode, 'pfx');
  assert.equal(c.certFile, path.resolve(PFX));
  assert.equal(c.password, ' a b ');
  assert.equal(c.timestampUrl, sign.DEFAULT_TIMESTAMP_URL);
  assert.equal(c.test, false);
  assert.equal(sign.readConfig({ OVCR_SIGN_CERT_FILE: PFX }, yes).password, null);
});

test('certificat du magasin Windows : empreinte copiée depuis certmgr (espaces, U+200E) nettoyée', () => {
  const pasted = '\u200Eab ab ab ab ab ab ab ab ab ab ab ab ab ab ab ab ab ab ab ab';
  const c = sign.readConfig({ OVCR_SIGN_CERT_SHA1: pasted }, yes);
  assert.equal(c.mode, 'store');
  assert.equal(c.sha1, SHA1);
  assert.equal(c.certFile, null);
  assert.throws(() => sign.readConfig({ OVCR_SIGN_CERT_SHA1: 'ABCD' }, yes), /40 caractères/);
  assert.throws(() => sign.readConfig({ OVCR_SIGN_CERT_SHA1: 'G'.repeat(40) }, yes), /40 caractères/);
});

test('configurations refusées (le build ne part jamais à moitié configuré)', () => {
  const bad = [
    [{ OVCR_SIGN_CERT_FILE: PFX, OVCR_SIGN_CERT_SHA1: SHA1 }, /exclusifs/],
    [{ OVCR_SIGN_CERT_SHA1: SHA1, OVCR_SIGN_CERT_PASSWORD: 'x' }, /ne sert qu'avec/],
    [{ OVCR_SIGN_CERT_PASSWORD: 'x' }, /sans certificat/],
    [{ OVCR_SIGN_TIMESTAMP_URL: 'http://t.example' }, /sans certificat/],
    [{ OVCR_SIGN_TEST: '1' }, /sans certificat/],
    [{ OVCR_SIGN_CERT_FILE: PFX, OVCR_SIGN_TEST: 'oui' }, /vaut 1/],
    [{ OVCR_SIGN_CERT_FILE: 'cert.cer' }, /\.pfx ou \.p12/],
    [{ OVCR_SIGN_CERT_SHA1: SHA1, OVCR_SIGN_TIMESTAMP_URL: 'ftp://x' }, /http\(s\)/],
    // Faute de frappe : sinon le build partirait non signé sans qu'on le voie.
    [{ OVCR_SIGN_CERT_FIEL: PFX }, /inconnue/],
    [{ ovcr_sign_cert_file: PFX }, /inconnue/]
  ];
  for (const [env, re] of bad) assert.throws(() => sign.readConfig(env, yes), re, JSON.stringify(env));
  assert.throws(() => sign.readConfig({ OVCR_SIGN_CERT_FILE: PFX }, no), /introuvable/);
  assert.throws(() => sign.readConfig({ OVCR_SIGN_CERT_SHA1: SHA1, OVCR_SIGN_SIGNTOOL: 'C:\\x\\signtool.exe' }, no), /signtool introuvable/);
});

test('un certificat posé dans le dossier du projet est refusé (risque de commit)', () => {
  for (const p of [path.join(ROOT, 'cert.pfx'), path.join(ROOT, 'dist', 'x.p12')]) {
    assert.throws(() => sign.readConfig({ OVCR_SIGN_CERT_FILE: p }, yes), /dossier du projet/, p);
    assert.throws(() => sign.readConfig({ OVCR_SIGN_CERT_FILE: p, OVCR_SIGN_TEST: '1' }, yes), /dossier du projet/, p);
  }
});

test('mode test : pas d\'horodatage (aucun réseau) sauf adresse explicite', () => {
  assert.equal(sign.readConfig({ OVCR_SIGN_CERT_FILE: PFX, OVCR_SIGN_TEST: '1' }, yes).timestampUrl, null);
  assert.equal(sign.readConfig({ OVCR_SIGN_CERT_FILE: PFX, OVCR_SIGN_TEST: '1', OVCR_SIGN_TIMESTAMP_URL: 'http://t.example' }, yes).timestampUrl, 'http://t.example');
  assert.equal(sign.readConfig({ OVCR_SIGN_CERT_SHA1: SHA1, OVCR_SIGN_TIMESTAMP_URL: 'http://time.certum.pl' }, yes).timestampUrl, 'http://time.certum.pl');
});

test('arguments de signtool : SHA-256 seul, certificat désigné, jamais /a', () => {
  const files = ['C:\\app\\a.exe', 'C:\\app\\b.dll'];
  const pfx = sign.signtoolArgs({ mode: 'pfx', certFile: 'C:\\c\\x.pfx', password: 'secret', timestampUrl: 'http://ts', test: false }, files);
  assert.deepEqual(pfx, ['sign', '/fd', 'sha256', '/d', sign.DESCRIPTION, '/tr', 'http://ts', '/td', 'sha256', '/f', 'C:\\c\\x.pfx', '/p', 'secret', ...files]);
  const store = sign.signtoolArgs({ mode: 'store', sha1: SHA1, timestampUrl: 'http://ts', test: false }, files);
  assert.deepEqual(store, ['sign', '/fd', 'sha256', '/d', sign.DESCRIPTION, '/tr', 'http://ts', '/td', 'sha256', '/s', 'My', '/sha1', SHA1, ...files]);
  const t = sign.signtoolArgs({ mode: 'pfx', certFile: 'C:\\c\\x.pfx', password: null, timestampUrl: null, test: true }, files);
  assert.ok(!t.includes('/tr') && !t.includes('/t') && !t.includes('/p'));
  for (const a of [pfx, store, t]) {
    assert.ok(!a.includes('/a'), 'pas de sélection automatique du certificat');
    assert.equal(a[a.indexOf('/fd') + 1], 'sha256', 'pas de hachage SHA-1');
    if (a.includes('/td')) assert.equal(a[a.indexOf('/td') + 1], 'sha256');
  }
});

test('journaux : le mot de passe n\'apparaît jamais', () => {
  const args = ['sign', '/f', 'x.pfx', '/p', 'secret', 'a.exe'];
  assert.deepEqual(sign.maskArgs(args), ['sign', '/f', 'x.pfx', '/p', '***', 'a.exe']);
  assert.ok(!sign.maskArgs(args).includes('secret'));
});

test('fichiers visés : .exe, .dll, .node, dans les sous-dossiers ; rien d\'autre', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ovcr-sign-list-'));
  try {
    for (const f of ['app.exe', 'ffmpeg.dll', 'LICENSE', 'resources.pak', 'icudtl.dat', 'resources/app.asar',
      'resources/app.asar.unpacked/node_modules/x/addon.node', 'resources/app.asar.unpacked/node_modules/x/a.js', 'locales/fr.pak', 'X.DLL']) {
      fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
      fs.writeFileSync(path.join(dir, f), 'x');
    }
    const got = sign.listTargets(dir).map(f => path.relative(dir, f).replace(/\\/g, '/')).sort();
    assert.deepEqual(got, ['X.DLL', 'app.exe', 'ffmpeg.dll', 'resources/app.asar.unpacked/node_modules/x/addon.node'].sort());
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const sig = (name, status, thumbprint = null, extra = {}) => ({ path: 'C:\\app\\' + name, status, thumbprint, subject: thumbprint ? 'CN=' + name : null, timestamped: false, ...extra });
const MS = 'CD'.repeat(20);

test('avant de signer : les fichiers d\'un autre éditeur sont laissés, une signature cassée arrête tout', () => {
  const real = { mode: 'pfx', test: false, sha1: null };
  const before = [sig('app.exe', 'NotSigned'), sig('ffmpeg.dll', 'NotSigned'), sig('d3dcompiler_47.dll', 'Valid', MS)];
  const p = sign.planSigning(before, real);
  assert.deepEqual(p.toSign, ['C:\\app\\app.exe', 'C:\\app\\ffmpeg.dll']);
  assert.deepEqual(p.kept.map(k => k.path), ['C:\\app\\d3dcompiler_47.dll']);
  assert.deepEqual(p.problems, []);

  for (const status of ['HashMismatch', 'NotTrusted', 'UnknownError', 'NotSupportedFileFormat', 'Incompatible']) {
    const q = sign.planSigning([sig('app.exe', 'NotSigned'), sig('x.dll', status, MS)], real);
    assert.equal(q.problems.length, 1, status);
    assert.match(q.problems[0], /x\.dll/);
  }
  // En test, une signature de test précédente (chaîne non approuvée) est re-signée.
  assert.deepEqual(sign.planSigning([sig('app.exe', 'UnknownError', SHA1)], { ...real, test: true }).toSign, ['C:\\app\\app.exe']);
  // Magasin Windows : un fichier déjà signé par CE certificat est re-signé.
  assert.deepEqual(sign.planSigning([sig('app.exe', 'Valid', SHA1)], { mode: 'store', sha1: SHA1, test: false }).toSign, ['C:\\app\\app.exe']);
});

test('après la signature : valable, horodatée, un seul certificat, signatures d\'origine intactes', () => {
  const real = { mode: 'store', test: false, sha1: SHA1 };
  const kept = [sig('d3dcompiler_47.dll', 'Valid', MS)];
  const ts = { timestamped: true };
  const good = [sig('app.exe', 'Valid', SHA1, ts), sig('ffmpeg.dll', 'Valid', SHA1, ts), sig('d3dcompiler_47.dll', 'Valid', MS)];
  assert.deepEqual(sign.verifySigned(good, kept, real), []);

  const cases = [
    [[sig('app.exe', 'UnknownError', SHA1, ts), good[1], good[2]], /app\.exe : statut « UnknownError »/],
    [[sig('app.exe', 'NotSigned'), good[1], good[2]], /aucun certificat/],
    [[sig('app.exe', 'Valid', SHA1), good[1], good[2]], /non horodatée/],
    [[sig('app.exe', 'Valid', 'EF'.repeat(20), ts), good[1], good[2]], /plusieurs certificats/],
    [[good[0], good[1], sig('d3dcompiler_47.dll', 'Valid', SHA1, ts)], /signature d'origine/],
    [[good[0], good[1]], /signature d'origine/]
  ];
  for (const [after, re] of cases) assert.match(sign.verifySigned(after, kept, real).join('\n'), re);
  const other = [sig('app.exe', 'Valid', 'EF'.repeat(20), ts), sig('d3dcompiler_47.dll', 'Valid', MS)];
  assert.match(sign.verifySigned(other, kept, real).join('\n'), /au lieu de/);
  assert.match(sign.verifySigned([sig('d3dcompiler_47.dll', 'Valid', MS)], kept, real).join('\n'), /aucun fichier signé/);

  // Certificat de test : chaîne non approuvée et pas d'horodatage acceptés, mais pas un fichier non signé.
  const t = { mode: 'pfx', test: true, sha1: null };
  assert.deepEqual(sign.verifySigned([sig('app.exe', 'UnknownError', SHA1)], [], t), []);
  assert.match(sign.verifySigned([sig('app.exe', 'HashMismatch', SHA1)], [], t).join('\n'), /HashMismatch/);
  // Et une signature de test n'est JAMAIS acceptée pour un vrai build.
  assert.match(sign.verifySigned([sig('app.exe', 'UnknownError', SHA1)], [], { mode: 'pfx', test: false, sha1: null }).join('\n'), /UnknownError/);
});

test('signtool fourni avec @electron/windows-sign présent ; aucun certificat dans le dépôt', () => {
  assert.ok(sign.VENDORED_SIGNTOOL.some(p => fs.existsSync(p)), 'signtool.exe introuvable');
  assert.ok(fs.existsSync(sign.signtoolPath({ signtool: null })));
  const tracked = require('child_process').execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' }).split('\n');
  assert.deepEqual(tracked.filter(f => /\.(pfx|p12|pem|key|cer|crt)$/i.test(f)), []);
  const ignore = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
  for (const pat of ['*.pfx', '*.p12']) assert.ok(ignore.includes(pat), '.gitignore : ' + pat);
});

test('powershell.exe lancé sans PSModulePath (sinon, depuis PowerShell 7 comme sur la CI, plus de lecteur Cert:)', () => {
  const saved = process.env.PSModulePath;
  process.env.PSModulePath = 'C:\\Program Files\\PowerShell\\7\\Modules';
  try {
    const env = sign.powershellEnv({ OVCR_X: '1' });
    assert.equal(Object.keys(env).some(k => k.toLowerCase() === 'psmodulepath'), false);
    assert.equal(env.OVCR_X, '1');
    assert.equal(env.PATH !== undefined || env.Path !== undefined, true, 'le reste de l\'environnement est gardé');
    assert.equal(Object.keys(sign.powershellEnv({ psmodulepath: 'x' })).some(k => k.toLowerCase() === 'psmodulepath'), false);
  } finally {
    if (saved === undefined) delete process.env.PSModulePath; else process.env.PSModulePath = saved;
  }
});
