// Test de la SIGNATURE du build (phase 3, P4) : npm run test:sign
//
// Aucun vrai certificat n'est nécessaire. Le test fabrique un certificat de
// signature de code AUTO-SIGNÉ et jetable (PowerShell New-SelfSignedCertificate,
// valable un jour), l'exporte en .pfx dans un dossier temporaire, puis le
// RETIRE du magasin Windows à la fin, quoi qu'il arrive. Windows ne le
// reconnaît pas (chaîne non approuvée) : c'est voulu, il ne sert qu'à vérifier
// la mécanique.
//
// Comme test:fuses, il ne touche jamais au vrai .exe de dist/. Il fabrique une
// app JETABLE avec l'Electron du projet (app.asar + empreinte inscrite dans le
// .exe), lui applique les VRAIS fuses (scripts/fuses.js), puis la signe avec
// scripts/sign.js, dans l'ordre de npm run dist. On vérifie ensuite que :
//   - sans certificat, rien n'est modifié ;
//   - le .exe et les DLL d'Electron sont signés par le certificat, mais pas
//     d3dcompiler_47.dll, qui garde sa signature Microsoft ;
//   - l'app signée démarre toujours (fuses et intégrité d'app.asar intacts) ;
//   - un fichier modifié après signature est repéré, et refusé à la signature ;
//   - une signature de test n'est jamais acceptée pour un vrai build ;
//   - un serveur d'horodatage injoignable fait échouer la signature ;
//   - le mot de passe du .pfx n'apparaît pas dans les journaux ;
//   - un certificat du magasin Windows (désigné par son empreinte) fonctionne.
//
// Aucun réseau (sauf 127.0.0.1, port fermé). Lancé par Node. Durée : ~1 minute.

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const electronDist = path.dirname(require('electron'));
const fuses = require('../../scripts/fuses');
const sign = require('../../scripts/sign');

const asar = require('../../node_modules/@electron/packager/node_modules/@electron/asar/lib/asar.js');
const { resedit } = require('@electron/packager/resedit');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ovcr-sign-probe-'));
const appDir = path.join(root, 'app');
const exe = path.join(appDir, 'probe.exe');
const appAsar = path.join(appDir, 'resources', 'app.asar');
const out = path.join(root, 'markers.txt');
const userData = path.join(root, 'userdata');
const pfx = path.join(root, 'certificat-de-test.pfx');
const password = 'T-' + crypto.randomBytes(12).toString('hex');

let total = 0, failed = 0;
function check(name, ok, detail) {
  total++;
  if (!ok) failed++;
  console.log(`  ${ok ? '✔' : '✖'} ${name}${ok || !detail ? '' : '\n      ' + detail}`);
}

// --- Certificat de test -------------------------------------------------------

function powershell(script, env = {}) {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '$ErrorActionPreference = "Stop"\n' + script], {
    env: { ...process.env, ...env }, encoding: 'utf8', windowsHide: true, timeout: 120000
  });
  if (r.status !== 0) throw new Error('PowerShell : ' + (r.stderr || r.error || r.status));
  return r.stdout.trim();
}

let thumbprint = null;
function createCertificate() {
  // Mot de passe et chemin passés par l'environnement (pas sur la ligne de commande).
  thumbprint = powershell([
    '$c = New-SelfSignedCertificate -Type CodeSigningCert -Subject "CN=OVCR test de signature (jetable)" '
      + '-CertStoreLocation Cert:\\CurrentUser\\My -KeyExportPolicy Exportable -KeyAlgorithm RSA -KeyLength 2048 -HashAlgorithm SHA256 -NotAfter (Get-Date).AddDays(1)',
    '$pw = ConvertTo-SecureString -String $env:OVCR_TEST_PFX_PASSWORD -AsPlainText -Force',
    'Export-PfxCertificate -Cert $c -FilePath $env:OVCR_TEST_PFX -Password $pw | Out-Null',
    '$c.Thumbprint'
  ].join('\n'), { OVCR_TEST_PFX_PASSWORD: password, OVCR_TEST_PFX: pfx }).split(/\r?\n/).pop().trim().toUpperCase();
  if (!/^[0-9A-F]{40}$/.test(thumbprint)) throw new Error('empreinte inattendue : ' + thumbprint);
}

// Retire le certificat de TOUS les magasins de l'utilisateur où il aurait pu
// être copié, avec sa clé privée.
function removeCertificate() {
  if (!thumbprint) return;
  powershell([
    'foreach ($store in "My", "CA", "Root", "TrustedPublisher") {',
    '  $p = "Cert:\\CurrentUser\\$store\\" + $env:OVCR_TEST_THUMB',
    '  if (Test-Path $p) { if ($store -eq "My") { Remove-Item $p -DeleteKey } else { Remove-Item $p } }',
    '}'
  ].join('\n'), { OVCR_TEST_THUMB: thumbprint });
}

function certificateLeft() {
  return powershell('@(Get-ChildItem Cert:\\CurrentUser -Recurse | Where-Object { $_.Thumbprint -eq $env:OVCR_TEST_THUMB }).Count', { OVCR_TEST_THUMB: thumbprint });
}

// --- App jetable ----------------------------------------------------------------

async function build() {
  console.log('▶ Préparation : copie d\'Electron ' + require('electron/package.json').version + ' dans ' + root);
  fs.cpSync(electronDist, appDir, { recursive: true });
  fs.renameSync(path.join(appDir, 'electron.exe'), exe);
  fs.rmSync(path.join(appDir, 'resources', 'default_app.asar'), { force: true });
  const src = path.join(root, 'src');
  fs.mkdirSync(src, { recursive: true });
  fs.writeFileSync(path.join(src, 'package.json'), JSON.stringify({ name: 'ovcr-sign-probe', version: '1.0.0', main: 'main.js' }));
  fs.writeFileSync(path.join(src, 'main.js'), "const { app } = require('electron');\n"
    + "app.setPath('userData', process.env.OVCR_PROBE_USERDATA);\n"
    + "require('fs').appendFileSync(process.env.OVCR_PROBE_OUT, 'signed-app-ok\\n');\napp.exit(0);\n");
  await asar.createPackageWithOptions(src, appAsar, {});
  await resedit(exe, { asarIntegrity: { 'resources\\app.asar': { algorithm: 'SHA256', hash: fuses.asarHeaderHash(appAsar) } } });
  const problems = [...await fuses.applyFuses(exe), ...fuses.checkAsarIntegrity(exe)];
  if (problems.length) throw new Error('fuses : ' + problems.join(' ; '));
}

function launch() {
  fs.rmSync(out, { force: true });
  const base = { ...process.env };
  for (const k of Object.keys(base)) if (/^(ELECTRON_RUN_AS_NODE|NODE_OPTIONS|ELECTRON_ENABLE_LOGGING)$/i.test(k)) delete base[k];
  const r = spawnSync(exe, [], { env: { ...base, OVCR_PROBE_OUT: out, OVCR_PROBE_USERDATA: userData }, encoding: 'utf8', timeout: 30000, windowsHide: true });
  const markers = fs.existsSync(out) ? fs.readFileSync(out, 'utf8').split(/\r?\n/).filter(Boolean) : [];
  return { ok: markers.includes('signed-app-ok') && r.status === 0, detail: `marqueurs [${markers.join(', ')}], code ${r.status}${r.error ? ', ' + r.error.message : ''}` };
}

const sha256 = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const hashes = dir => Object.fromEntries(sign.listTargets(dir).map(f => [path.relative(dir, f), sha256(f)]));
const byName = sigs => Object.fromEntries(sigs.map(s => [path.basename(s.path), s]));

// sign.run en capturant ses journaux (pour y chercher le mot de passe).
function runSign(argv, env) {
  const lines = [];
  const orig = { log: console.log, error: console.error };
  console.log = (...a) => lines.push(a.join(' '));
  console.error = (...a) => lines.push(a.join(' '));
  let code, error = null;
  try { code = sign.run(argv, env); } catch (e) { code = 1; error = e; lines.push(e.message); } finally { Object.assign(console, orig); }
  return { code, error, log: lines.join('\n') };
}

const testEnv = { OVCR_SIGN_CERT_FILE: pfx, OVCR_SIGN_CERT_PASSWORD: password, OVCR_SIGN_TEST: '1' };

async function main() {
  await build();
  const targets = sign.listTargets(appDir).map(f => path.basename(f));
  check('l\'app jetable porte les mêmes binaires que le build : .exe + DLL d\'Electron',
    targets.includes('probe.exe') && targets.includes('ffmpeg.dll') && targets.includes('d3dcompiler_47.dll'), targets.join(', '));
  let r = launch();
  check('l\'app jetable démarre avec les vrais fuses (avant signature)', r.ok, r.detail);

  console.log('\n▶ Sans certificat (npm run dist tel qu\'aujourd\'hui)');
  const h0 = hashes(appDir);
  let s = runSign([appDir], {});
  check('rien n\'est signé, et le journal le dit', s.code === 0 && /NON signé/.test(s.log), s.log);
  check('aucun fichier modifié', JSON.stringify(hashes(appDir)) === JSON.stringify(h0));
  s = runSign([appDir], { OVCR_SIGN_CERT_FILE: path.join(root, 'absent.pfx'), OVCR_SIGN_TEST: '1' });
  check('certificat introuvable : échec (code 1), rien de modifié', s.code === 1 && /introuvable/.test(s.log) && JSON.stringify(hashes(appDir)) === JSON.stringify(h0), s.log);

  console.log('\n▶ Certificat de test jetable');
  createCertificate();
  check('certificat de test créé et exporté en .pfx (hors du dépôt)', fs.existsSync(pfx), thumbprint);

  const before = byName(sign.readSignatures(sign.listTargets(appDir)));
  const ms = before['d3dcompiler_47.dll'];
  check('témoin : d3dcompiler_47.dll est déjà signée par Microsoft, le reste non',
    ms && ms.status === 'Valid' && /Microsoft/.test(ms.subject) && before['probe.exe'].status === 'NotSigned' && before['ffmpeg.dll'].status === 'NotSigned',
    JSON.stringify(before));

  console.log('\n▶ Signature (fichier .pfx), après les fuses comme dans npm run dist');
  s = runSign([appDir], testEnv);
  check('scripts/sign.js réussit', s.code === 0, s.log);
  check('le mot de passe du .pfx n\'apparaît pas dans le journal', !s.log.includes(password) && /\*\*\*/.test(s.log), s.log);
  const after = byName(sign.readSignatures(sign.listTargets(appDir)));
  const mine = Object.values(after).filter(x => x.thumbprint === thumbprint).map(x => path.basename(x.path)).sort();
  const expected = Object.keys(before).filter(n => n !== 'd3dcompiler_47.dll').sort();
  check('le .exe et toutes les DLL non signées portent la signature du certificat', JSON.stringify(mine) === JSON.stringify(expected), mine.join(', '));
  check('signature de test : chaîne non approuvée par Windows (UnknownError), jamais « Valid »',
    expected.every(n => after[n].status === 'UnknownError'), JSON.stringify(after));
  check('d3dcompiler_47.dll garde sa signature Microsoft', after['d3dcompiler_47.dll'].status === 'Valid' && after['d3dcompiler_47.dll'].thumbprint === ms.thumbprint);
  const fuseProblems = [...await fuses.checkFuses(exe), ...fuses.checkAsarIntegrity(exe)];
  check('fuses et empreinte d\'app.asar intacts après signature', fuseProblems.length === 0, fuseProblems.join(' ; '));
  r = launch();
  check('l\'app signée démarre (intégrité d\'app.asar acceptée)', r.ok, r.detail);
  check('pour un VRAI build, ces signatures sont refusées (non approuvées, non horodatées)',
    /UnknownError/.test(sign.verifySigned(Object.values(after), [ms], { mode: 'pfx', test: false, sha1: null }).join('\n'))
      && /non horodatée/.test(sign.verifySigned(Object.values(after), [ms], { mode: 'pfx', test: false, sha1: null }).join('\n')));
  s = runSign([appDir], testEnv);
  check('deuxième passage : re-signé sans erreur, l\'app démarre toujours', s.code === 0 && launch().ok, s.log);
  s = runSign(['--check', appDir], {});
  check('--check relit les signatures sans rien modifier', s.code === 0 && s.log.includes('OVCR test de signature'), s.log);

  console.log('\n▶ Fichier modifié après signature');
  const tamperDir = path.join(root, 'modifie');
  fs.mkdirSync(tamperDir);
  const dll = path.join(tamperDir, 'ffmpeg.dll');
  fs.copyFileSync(path.join(appDir, 'ffmpeg.dll'), dll);
  const buf = fs.readFileSync(dll);
  buf[Math.floor(buf.length / 2)] ^= 0xff;
  fs.writeFileSync(dll, buf);
  const t = sign.readSignatures([dll])[0];
  check('Windows voit la modification (HashMismatch)', t.status === 'HashMismatch', t.status);
  s = runSign([tamperDir], testEnv);
  check('la signature refuse un fichier dont la signature est cassée', s.code === 1 && /ffmpeg\.dll/.test(s.log) && sign.readSignatures([dll])[0].status === 'HashMismatch', s.log);

  console.log('\n▶ Serveur d\'horodatage injoignable (vrai build)');
  const tsDir = path.join(root, 'horodatage');
  fs.mkdirSync(tsDir);
  fs.copyFileSync(path.join(electronDist, 'ffmpeg.dll'), path.join(tsDir, 'ffmpeg.dll'));
  s = runSign([tsDir], { OVCR_SIGN_CERT_FILE: pfx, OVCR_SIGN_CERT_PASSWORD: password, OVCR_SIGN_TIMESTAMP_URL: 'http://127.0.0.1:1/' });
  check('la signature échoue (code 1) : pas de build signé sans horodatage', s.code === 1 && /timestamp/i.test(s.log), s.log);

  console.log('\n▶ Certificat du magasin Windows, désigné par son empreinte');
  const storeDir = path.join(root, 'magasin');
  fs.mkdirSync(storeDir);
  for (const f of ['ffmpeg.dll', 'vulkan-1.dll']) fs.copyFileSync(path.join(electronDist, f), path.join(storeDir, f));
  // Empreinte copiée « à la certmgr » : espaces et minuscules.
  s = runSign([storeDir], { OVCR_SIGN_CERT_SHA1: thumbprint.toLowerCase().replace(/(..)/g, '$1 '), OVCR_SIGN_TEST: '1' });
  const st = sign.readSignatures(sign.listTargets(storeDir));
  check('signé par le certificat du magasin', s.code === 0 && st.length === 2 && st.every(x => x.thumbprint === thumbprint), s.log);
  s = runSign([storeDir], { OVCR_SIGN_CERT_SHA1: 'AB'.repeat(20), OVCR_SIGN_TEST: '1' });
  check('empreinte absente du magasin : échec (code 1)', s.code === 1, s.log);
}

main().catch(err => { failed++; total++; console.log('  ✖ erreur : ' + (err && err.stack || err)); })
  .finally(() => {
    try {
      removeCertificate();
      if (thumbprint) check('certificat de test retiré de tous les magasins Windows', certificateLeft() === '0');
    } catch (e) { failed++; total++; console.log('  ✖ certificat de test NON retiré (' + thumbprint + ') : ' + e.message); }
    try { fs.rmSync(root, { recursive: true, force: true }); } catch (e) { console.log('  (dossier temporaire non supprimé : ' + root + ' — ' + e.code + ')'); }
    console.log(`\n${total - failed}/${total} vérifications de la signature réussies`);
    process.exitCode = failed ? 1 : 0;
  });
