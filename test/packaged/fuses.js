// Test de COMPORTEMENT des fuses (phase 3, P2) : npm run test:fuses
//
// On ne lance jamais le vrai `.exe` de dist/ (il utilise le vrai profil).
// À la place, on fabrique dans un dossier temporaire une app JETABLE avec le
// même Electron que le projet, packagée comme le fait electron-packager
// (app.asar + empreinte ELECTRONASAR inscrite dans le .exe), puis on applique
// le MÊME jeu de fuses que `npm run dist` (scripts/fuses.js).
//
// Chaque sonde est d'abord lancée SANS fuses (témoin : la faille existe, donc
// la sonde sait la voir), puis AVEC (la faille est fermée). Aucun réseau.
//
// Phase 3, P5 puis P5 bis (1.10.0, fuse GrantFileProtocolExtraPrivileges
// coupé) : l'app jetable embarque aussi les VRAIS app-protocol.js et
// legacy-trace.js. Un binaire témoin, fuse encore actif (comme jusqu'en
// 1.9.0), joue l'ancienne interface file:// et écrit un profil 1.0.4 dans le
// localStorage ; le binaire aux vrais fuses sert l'interface en app:// (worker
// et fetch depuis app.asar.unpacked, comme Monaco), retrouve la trace de ce
// profil, et refuse tout localStorage à une page file:// (dans l'archive ou non).
//
// Lancé par Node (pas par Electron). Durée : ~1 minute (copie d'Electron).

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const electronDist = path.dirname(require('electron')); // chemin d'electron.exe
const fuses = require('../../scripts/fuses');

const asar = require('../../node_modules/@electron/packager/node_modules/@electron/asar/lib/asar.js');
const { resedit } = require('@electron/packager/resedit');

const ROOT = path.join(__dirname, '..', '..');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ovcr-fuse-probe-'));
const appDir = path.join(root, 'app');
const exe = path.join(appDir, 'probe.exe');
const resources = path.join(appDir, 'resources');
const appAsar = path.join(resources, 'app.asar');
const out = path.join(root, 'markers.txt');
const userData = path.join(root, 'userdata');

let total = 0, failed = 0;
function check(name, ok, detail) {
  total++;
  if (!ok) failed++;
  console.log(`  ${ok ? '✔' : '✖'} ${name}${ok || !detail ? '' : '\n      ' + detail}`);
}

// --- Fabrication de l'app jetable -------------------------------------------

// main.js : écrit un marqueur puis quitte. Le texte du marqueur est un
// paramètre, pour fabriquer des variantes « modifiées » de même taille.
// Avec OVCR_PROBE_WINDOW=1, il ouvre en plus une fenêtre cachée dont la page
// (dans app.asar) charge un script DÉPAQUETÉ (app.asar.unpacked), exactement
// comme l'interface charge Monaco.
function mainJs(marker) {
  return `const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const out = process.env.OVCR_PROBE_OUT;
app.setPath('userData', process.env.OVCR_PROBE_USERDATA);
fs.appendFileSync(out, '${marker}\\n');
// Témoin de NODE_OPTIONS : une des rares options qu'Electron accepte encore
// dans une app packagée (--require y est déjà refusé).
fs.appendFileSync(out, 'hs=' + require('http').maxHeaderSize + '\\n');
if (process.env.OVCR_PROBE_P5) {
  // Phase 3, P5 / P5 bis : vrais modules de l'app (copiés à côté de ce main.js).
  const { protocol } = require('electron');
  const appProtocol = require('./app-protocol');
  const legacyTrace = require('./legacy-trace');
  protocol.registerSchemesAsPrivileged([{ scheme: appProtocol.APP_SCHEME, privileges: { ...appProtocol.SCHEME_PRIVILEGES } }]);
  const step = process.env.OVCR_PROBE_P5;
  const js = (win, code) => win.webContents.executeJavaScript(code);
  app.whenReady().then(async () => {
    const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } });
    try {
      if (step === 'old-write') {
        // Ancienne interface (page file:// de l'archive) : profil 1.0.4.
        await win.loadFile(path.join(__dirname, 'old.html'));
        fs.appendFileSync(out, 'p5-old-write=' + await js(win, "localStorage.setItem('ai_accounts', '[{\\"id\\":\\"acc_1\\"}]'); localStorage.setItem('ide_w', '321px'); location.protocol") + '\\n');
      } else if (step === 'outside') {
        // Page file:// hors de l'archive : son localStorage est-il accessible ?
        await win.loadFile(process.env.OVCR_PROBE_OUTSIDE);
        fs.appendFileSync(out, 'p5-outside=' + await js(win, "(() => { try { return 'lu:' + localStorage.getItem('ai_accounts'); } catch (e) { return e.name; } })()") + '\\n');
      } else {
        protocol.handle(appProtocol.APP_SCHEME, appProtocol.createAppProtocolHandler({ appRoot: __dirname, readFile: fs.promises.readFile }));
        await win.loadURL(appProtocol.INDEX_URL);
        let title = '';
        for (let i = 0; i < 100 && !/^p5:/.test(title); i++) { await new Promise(r => setTimeout(r, 50)); title = await js(win, 'document.title'); }
        fs.appendFileSync(out, 'p5-ui=' + title + '|' + await js(win, 'location.origin') + '\\n');
        fs.appendFileSync(out, 'p5-main=' + await js(win, "fetch('app://ovcr/main.js').then(r => r.status, () => 'erreur')") + '\\n');
        const t = await legacyTrace.findLegacyAccountsTrace(app.getPath('userData'));
        fs.appendFileSync(out, 'p5-trace=' + t.found + (t.error ? ':' + t.error : '') + '\\n');
      }
    } catch (e) { fs.appendFileSync(out, 'p5-error=' + e.message + '\\n'); }
    win.destroy();
    // Fermeture normale (et non app.exit) : le localStorage est écrit sur le disque.
    setTimeout(() => app.quit(), 200);
  });
} else if (process.env.OVCR_PROBE_WINDOW) {
  app.whenReady().then(async () => {
    const win = new BrowserWindow({ show: false });
    await win.loadFile(path.join(__dirname, 'index.html'));
    fs.appendFileSync(out, 'renderer=' + await win.webContents.executeJavaScript('document.title') + '\\n');
    app.exit(0);
  }).catch(e => { fs.appendFileSync(out, 'renderer-error=' + e.message + '\\n'); app.exit(1); });
} else {
  app.exit(0);
}
`;
}
function writeSource(dir, marker) {
  fs.mkdirSync(path.join(dir, 'unpacked'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'ovcr-fuse-probe', version: '1.0.0', main: 'main.js' }));
  fs.writeFileSync(path.join(dir, 'main.js'), mainJs(marker));
  fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><meta charset="utf-8"><title>vide</title><script src="unpacked/probe.js"></script>');
  fs.writeFileSync(path.join(dir, 'unpacked', 'probe.js'), "document.title = 'unpacked-ok';\n");
  // Phase 3, P5. index.html sert aussi d'interface app:// (seul .html servi) :
  // renderer/sonde.js n'agit qu'en app://, pour ne pas gêner la sonde « window ».
  fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><meta charset="utf-8">'
    + '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\'; worker-src \'self\'; connect-src \'self\'">'
    + '<title>vide</title><script src="unpacked/probe.js"></script><script src="renderer/sonde.js"></script>');
  fs.writeFileSync(path.join(dir, 'old.html'), '<!doctype html><meta charset="utf-8"><title>ancienne interface</title>');
  fs.mkdirSync(path.join(dir, 'renderer'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'renderer', 'sonde.js'), "if (location.protocol === 'app:') { const w = new Worker('node_modules/monaco-editor/min/vs/p5-worker.js');"
    + " w.onmessage = e => { document.title = 'p5:' + e.data; }; w.onerror = () => { document.title = 'p5:worker-error'; }; }\n");
  const vs = path.join(dir, 'node_modules', 'monaco-editor', 'min', 'vs');
  fs.mkdirSync(vs, { recursive: true });
  fs.writeFileSync(path.join(vs, 'p5-worker.js'), "fetch('p5.nls.js').then(r => r.text()).then(t => postMessage('fetch-' + t.trim()), () => postMessage('fetch-error'));\n");
  fs.writeFileSync(path.join(vs, 'p5.nls.js'), 'ok\n');
  for (const f of ['app-protocol.js', 'legacy-trace.js']) fs.copyFileSync(path.join(ROOT, f), path.join(dir, f));
}
// Même option que `asar.unpack: '**/monaco-editor/**'` de npm run dist (+ le dossier de la sonde « window »).
const pack = (src, dest) => asar.createPackageWithOptions(src, dest, { unpack: '{**/unpacked/**,**/monaco-editor/**}' });

async function build() {
  console.log('▶ Préparation : copie d\'Electron ' + require('electron/package.json').version + ' dans ' + root);
  fs.cpSync(electronDist, appDir, { recursive: true });
  fs.renameSync(path.join(appDir, 'electron.exe'), exe);
  fs.rmSync(path.join(resources, 'default_app.asar'), { force: true });
  writeSource(path.join(root, 'src'), 'app');
  await pack(path.join(root, 'src'), appAsar);
  // Même ressource que celle qu'écrit electron-packager (win32.js -> resedit).
  await resedit(exe, { asarIntegrity: { 'resources\\app.asar': { algorithm: 'SHA256', hash: fuses.asarHeaderHash(appAsar) } } });
}

// --- Sondes -----------------------------------------------------------------

function launch(args = [], env = {}, binary = exe) {
  fs.rmSync(out, { force: true });
  // Variables RETIRÉES, pas vidées : pour Electron, ELECTRON_RUN_AS_NODE=''
  // compte comme définie (le binaire témoin tournerait en mode Node).
  const base = { ...process.env };
  for (const k of Object.keys(base)) if (/^(ELECTRON_RUN_AS_NODE|NODE_OPTIONS|ELECTRON_ENABLE_LOGGING)$/i.test(k)) delete base[k];
  const r = spawnSync(binary, args, {
    env: { ...base, ...env, OVCR_PROBE_OUT: out, OVCR_PROBE_USERDATA: userData },
    encoding: 'utf8', timeout: 30000, windowsHide: true
  });
  const markers = fs.existsSync(out) ? fs.readFileSync(out, 'utf8').split(/\r?\n/).filter(Boolean) : [];
  return { markers, status: r.status, output: (r.stdout || '') + (r.stderr || ''), error: r.error };
}
const describe = r => `marqueurs [${r.markers.join(', ')}], code ${r.status}${r.error ? ', ' + r.error.message : ''}, sortie : ${r.output.trim().slice(-300) || '(vide)'}`;

const probes = {
  start: () => launch(),
  window: () => launch([], { OVCR_PROBE_WINDOW: '1' }),
  runAsNode: () => launch(['-e', "require('fs').appendFileSync(process.env.OVCR_PROBE_OUT, 'node\\n')"], { ELECTRON_RUN_AS_NODE: '1' }),
  nodeOptions: () => launch([], { NODE_OPTIONS: '--max-http-header-size=12345' }),
  inspect: () => launch(['--inspect=0']),
  // Archive remplacée par une autre (en-tête différent) sans toucher au .exe.
  swappedAsar: async () => {
    writeSource(path.join(root, 'src-swapped'), 'swapped-asar');
    const saved = appAsar + '.orig';
    fs.renameSync(appAsar, saved);
    try {
      await pack(path.join(root, 'src-swapped'), appAsar);
      return launch();
    } finally { fs.rmSync(appAsar, { force: true }); fs.renameSync(saved, appAsar); }
  },
  // Contenu d'un fichier modifié dans l'archive, en-tête intact (même taille).
  patchedFile: () => {
    const original = fs.readFileSync(appAsar);
    const at = original.indexOf(Buffer.from("'app\\n'"));
    if (at < 0) throw new Error('marqueur introuvable dans app.asar');
    const patched = Buffer.from(original);
    Buffer.from("'apq\\n'").copy(patched, at);
    fs.writeFileSync(appAsar, patched);
    try { return launch(); } finally { fs.writeFileSync(appAsar, original); }
  },
  // Plus d'app.asar, mais un dossier resources/app posé à côté.
  looseFolder: () => {
    const saved = appAsar + '.orig';
    fs.renameSync(appAsar, saved);
    writeSource(path.join(resources, 'app'), 'loose-folder');
    try { return launch(); } finally {
      fs.rmSync(path.join(resources, 'app'), { recursive: true, force: true });
      fs.renameSync(saved, appAsar);
    }
  }
};

// Le .exe vient d'être lancé plusieurs fois : Windows peut le garder verrouillé
// un instant (EBUSY), sans qu'aucun processus de la sonde reste ouvert.
// Au-delà du délai, applyFuses échoue avec l'erreur d'origine.
async function waitWritable(file, limit = 15000) {
  const end = Date.now() + limit;
  while (Date.now() < end) {
    try { fs.closeSync(fs.openSync(file, 'r+')); return; } catch (e) {
      if (!['EBUSY', 'EPERM', 'EACCES'].includes(e.code)) throw e;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }
}

async function main() {
  await build();

  console.log('\n▶ Témoins, binaire SANS fuses (chaque faille doit être visible)');
  let r = await probes.start();
  check('l\'app jetable démarre', r.markers.includes('app'), describe(r));
  r = await probes.window();
  check('une page de l\'archive charge un script dépaqueté', r.markers.includes('renderer=unpacked-ok'), describe(r));
  r = await probes.runAsNode();
  check('ELECTRON_RUN_AS_NODE exécute du code Node', r.markers.includes('node') && !r.markers.includes('app'), describe(r));
  r = await probes.nodeOptions();
  check('NODE_OPTIONS modifie le runtime Node', r.markers.includes('hs=12345'), describe(r));
  r = await probes.inspect();
  check('--inspect ouvre un débogueur', /Debugger listening/.test(r.output), describe(r));
  r = await probes.swappedAsar();
  check('une archive remplacée est chargée', r.markers.includes('swapped-asar'), describe(r));
  r = await probes.patchedFile();
  check('un fichier modifié dans l\'archive est exécuté', r.markers.includes('apq'), describe(r));
  r = await probes.looseFolder();
  check('un dossier resources/app est chargé', r.markers.includes('loose-folder'), describe(r));

  console.log('\n▶ Application des fuses (scripts/fuses.js, comme npm run dist)');
  await waitWritable(exe);
  const problems = [...await fuses.applyFuses(exe), ...fuses.checkAsarIntegrity(exe)];
  check('fuses appliqués, relus et empreinte d\'app.asar présente', problems.length === 0, problems.join(' ; '));
  const sourceProblems = await fuses.checkFuses(path.join(electronDist, 'electron.exe'));
  check('l\'Electron de node_modules n\'est pas modifié (dev et tests intacts)', sourceProblems.length > 0, 'fuses du projet trouvés sur le binaire de développement');

  console.log('\n▶ Binaire AVEC fuses');
  r = await probes.start();
  check('l\'app démarre (intégrité d\'app.asar acceptée)', r.markers.includes('app') && r.status === 0, describe(r));
  // Depuis la 1.10.0 (P5 bis), une page file:// de l'archive ne se charge plus
  // (GrantFileProtocolExtraPrivileges coupé). L'interface et Monaco passent
  // par app:// : vérifié plus bas (« worker et fetch depuis app.asar.unpacked »).
  r = await probes.window();
  check('page file:// de l\'archive refusée (ERR_FILE_NOT_FOUND)', !r.markers.includes('renderer=unpacked-ok') && r.markers.some(m => /^renderer-error=ERR_FILE_NOT_FOUND/.test(m)), describe(r));
  r = await probes.runAsNode();
  check('ELECTRON_RUN_AS_NODE ignoré : pas de code Node, l\'app démarre normalement', !r.markers.includes('node') && r.markers.includes('app'), describe(r));
  r = await probes.nodeOptions();
  check('NODE_OPTIONS ignoré', !r.markers.includes('hs=12345') && r.markers.includes('app'), describe(r));
  r = await probes.inspect();
  check('--inspect ignoré', !/Debugger listening/.test(r.output) && r.markers.includes('app'), describe(r));
  r = await probes.swappedAsar();
  check('archive remplacée : refus de démarrer', r.markers.length === 0 && r.status !== 0, describe(r));
  r = await probes.patchedFile();
  check('fichier modifié dans l\'archive : refus d\'exécuter', !r.markers.includes('apq') && r.status !== 0, describe(r));
  r = await probes.looseFolder();
  check('dossier resources/app : ignoré', r.markers.length === 0, describe(r));
  r = await probes.start();
  check('l\'app démarre toujours après ces essais', r.markers.includes('app') && r.status === 0, describe(r));

  console.log('\n▶ Phase 3, P5 bis : interface app://, fichiers file:// sans privilèges, trace 1.0.4');
  const unpackedWorker = path.join(resources, 'app.asar.unpacked', 'node_modules', 'monaco-editor', 'min', 'vs', 'p5-worker.js');
  check('faux Monaco bien dépaqueté (app.asar.unpacked), comme le vrai', fs.existsSync(unpackedWorker), unpackedWorker);
  check('fuse GrantFileProtocolExtraPrivileges coupé par scripts/fuses.js', fuses.WANTED.GrantFileProtocolExtraPrivileges === false);
  const p5 = (step, binary, env = {}) => launch([], { OVCR_PROBE_P5: step, ...env }, binary);
  const outside = path.join(root, 'hors-archive.html');
  fs.writeFileSync(outside, '<!doctype html><meta charset="utf-8"><title>hors archive</title>');

  // Témoin : même binaire, fuse remis comme jusqu'en 1.9.0 (actif).
  const exeOld = path.join(appDir, 'probe-ancien.exe');
  fs.copyFileSync(exe, exeOld);
  const lib = require('@electron/fuses');
  await lib.flipFuses(exeOld, { version: lib.FuseVersion.V1, [lib.FuseV1Options.GrantFileProtocolExtraPrivileges]: true });
  r = p5('old-write', exeOld);
  check('témoin, fuse actif : l\'ancienne interface file:// écrit un profil 1.0.4', r.markers.includes('p5-old-write=file:'), describe(r));
  r = p5('outside', exeOld, { OVCR_PROBE_OUTSIDE: outside });
  check('témoin, fuse actif : une page file:// hors archive lit ce localStorage', r.markers.includes('p5-outside=lu:[{"id":"acc_1"}]'), describe(r));

  // Vrais fuses (1.10.0).
  r = p5('new');
  check('interface servie en app://ovcr depuis l\'archive ; worker et fetch depuis app.asar.unpacked (cas de Monaco)', r.markers.includes('p5-ui=p5:fetch-ok|app://ovcr'), describe(r));
  check('app:// refuse le code du main (404)', r.markers.includes('p5-main=404'), describe(r));
  check('profil 1.0.4 écrit par l\'ancienne interface : trace retrouvée (legacy-trace.js)', r.markers.includes('p5-trace=true'), describe(r));
  r = p5('old-write');
  check('page file:// de l\'archive : ne se charge plus', !r.markers.includes('p5-old-write=file:') && r.markers.some(m => m.startsWith('p5-error=')), describe(r));
  r = p5('outside', exe, { OVCR_PROBE_OUTSIDE: outside });
  check('page file:// hors archive : localStorage refusé (SecurityError)', r.markers.includes('p5-outside=SecurityError'), describe(r));
}

main().catch(err => { failed++; total++; console.log('  ✖ erreur : ' + (err && err.stack || err)); })
  .finally(() => {
    try { fs.rmSync(root, { recursive: true, force: true }); } catch (e) { console.log('  (dossier temporaire non supprimé : ' + root + ' — ' + e.code + ')'); }
    console.log(`\n${total - failed}/${total} vérifications des fuses réussies`);
    process.exitCode = failed ? 1 : 0;
  });

