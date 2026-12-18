// Banc d'essai des tests d'INTÉGRATION (vrai Electron, vraie fenêtre).
//
// Chaque scénario tourne dans son propre processus Electron (lancé par
// run.js) avec un dossier de données TEMPORAIRE : le vrai profil
// (%APPDATA%\ai-manager) n'est jamais lu ni écrit. Aucun accès réseau.
//
//   scenario('nom', { seed(userDataDir), beforeWindow({ ipcMain }) }, async (t) => { ... })
//
// seed         : écrit les fichiers de départ (avant le chargement de main.js) ;
// beforeWindow : après main.js, avant la fenêtre (ex. remplacer un handler IPC
//                pour simuler une panne) ;
// allowDeprecated : le scénario appelle LUI-MÊME une API dépréciée (sinon,
//                toute API dépréciée utilisée fait échouer le scénario) ;
// freshProfile : profil NEUF, sans « Local State » (par défaut, run.js en
//                fournit un avec une clé : profil déjà utilisé, comptes
//                chiffrés tout de suite) ;
// waitForList  : false = ne pas attendre l'affichage de la liste des comptes
//                (page qui ne l'affiche jamais, ex. retour arrière) ;
// t            : { win, js, check, userData, delay, waitFor, consoleErrors, tmp }.
//
// Les fenêtres ne prennent jamais le focus et vont sur le 2e écran s'il existe
// (installQuietWindows, placeOnTestDisplay, plus bas).
//
// openOldFilePage(dir) : page file:// jetable, cachée, qui joue l'ANCIENNE
// interface (versions <= 1.8.0, servies en file://) : toutes les pages file://
// partagent le même localStorage. Renvoie { js(code), close() }.

require('../helpers/long-temp'); // avant tout usage du dossier temporaire
const { app, BrowserWindow, ipcMain } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const ROOT = path.join(__dirname, '..', '..');

function delay(ms) { return new Promise(r => setTimeout(r, ms)); }
async function waitFor(fn, ms = 10000, label = 'condition') {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('délai dépassé : ' + label);
    await delay(50);
  }
}

// Enveloppe de comptes NON chiffrée (format valide : l'app la relit et la
// rechiffre). Permet de préparer des données avant que safeStorage soit prêt.
function plainEnvelope(accounts) {
  return JSON.stringify({ format: 'ovcr-accounts', version: 1, savedAt: new Date().toISOString(), encryption: 'none', payload: JSON.stringify(accounts) });
}

const sampleAccount = (n, extra = {}) => ({
  id: 'acc_' + n, name: 'Compte ' + n, email: `c${n}@exemple.test`, profile: 'profil_' + n,
  color: '#8b5cf6', services: ['claude', 'chatgpt'], cooldowns: { claude: 0, chatgpt: 0 }, ...extra
});

// Scénario lancé seul (ex. npm run test:perf) : il a créé son dossier
// temporaire, mais ne peut pas le supprimer lui-même (Chromium garde ses
// fichiers ouverts jusqu'à la fin du processus). Un petit processus détaché
// le supprime une fois l'app fermée.
function removeAfterExit(dir) {
  const code = `const fs=require('fs');let n=0;const t=()=>{try{fs.rmSync(${JSON.stringify(dir)},{recursive:true,force:true})}catch(_){if(++n<40)setTimeout(t,500)}};setTimeout(t,500);`;
  try {
    spawn(process.execPath, ['-e', code], { detached: true, stdio: 'ignore', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } }).unref();
  } catch (_) { /* tant pis : dossier temporaire laissé */ }
}

function scenario(name, opts, body) {
  const tmp = process.env.OVCR_TEST_APPDATA || fs.mkdtempSync(path.join(os.tmpdir(), 'ovcr-int-'));
  const ownsTmp = !process.env.OVCR_TEST_APPDATA;
  app.setPath('appData', tmp);
  const userData = path.join(tmp, 'ai-manager');
  fs.mkdirSync(userData, { recursive: true });
  if (process.env.OVCR_LOCAL_STATE && !opts.freshProfile) fs.copyFileSync(process.env.OVCR_LOCAL_STATE, path.join(userData, 'Local State'));
  if (opts.seed) opts.seed(userData);

  const results = [];
  const consoleErrors = [];
  const check = (label, ok, detail) => {
    results.push({ label, ok: !!ok });
    console.log(`${ok ? '  ✔' : '  ✖'} ${label}${!ok && detail !== undefined ? ' — ' + JSON.stringify(detail) : ''}`);
  };
  // Electron signale une API dépréciée par console.warn("(electron) '…' is
  // deprecated…"). On les relève pour que la prochaine montée de version ne
  // laisse rien passer en silence (Electron 45 -> 46 : API retirées).
  const deprecations = [];
  const originalWarn = console.warn;
  console.warn = (...args) => {
    const first = typeof args[0] === 'string' ? args[0] : '';
    if (first.startsWith('(electron)') && /deprecated/i.test(first)) deprecations.push(first);
    originalWarn.apply(console, args);
  };
  const finish = () => {
    if (!opts.allowDeprecated) check('aucune API Electron dépréciée utilisée', deprecations.length === 0, deprecations);
    const failed = results.filter(r => !r.ok).length;
    console.log(`@@RESULT ${JSON.stringify({ name, total: results.length, failed })}`);
    if (ownsTmp) removeAfterExit(tmp);
    app.exit(failed ? 1 : 0);
  };
  const timeout = setTimeout(() => { check('terminé avant le délai de 60 s', false); finish(); }, 60000);

  console.log(`\n▶ ${name}`);
  installQuietWindows();
  require(path.join(ROOT, 'main.js'));
  if (opts.beforeWindow) opts.beforeWindow({ ipcMain });

  app.whenReady().then(async () => {
    try {
      const win = await waitFor(() => BrowserWindow.getAllWindows()[0], 10000, 'fenêtre');
      win.webContents.on('console-message', (e) => {
        if (e.level === 'error' || e.level === 3) consoleErrors.push(e.message);
      });
      if (win.webContents.isLoading()) await new Promise(r => win.webContents.once('did-finish-load', r));
      const js = code => win.webContents.executeJavaScript(code, true);
      if (opts.waitForList !== false) await waitFor(() => js('!!document.querySelector("#accountsList > *")'), 10000, 'rendu de la liste');
      await body({ win, js, check, userData, delay, waitFor, consoleErrors, tmp, app });
    } catch (err) {
      check('exception pendant le scénario', false, String(err && err.stack || err));
    }
    clearTimeout(timeout);
    finish();
  });
}

// Fenêtres des tests SANS prise de focus : l'utilisateur continue de
// travailler (ou de jouer) pendant les ~3 min de test:electron. Une fenêtre
// créée visible passe au premier plan dès sa création ; la déplacer ensuite
// ne suffit pas. Pour les tests uniquement (main.js n'est pas modifié) :
//   - main.js reçoit, à la place de BrowserWindow, une sous-classe qui crée
//     la fenêtre cachée, la place, puis l'affiche par showInactive() ; ses
//     show() et focus() n'activent jamais la fenêtre (2e instance comprise) ;
//   - les popups autorisées par main.js (setWindowOpenHandler) sont créées
//     cachées puis affichées de la même façon.
// Les fenêtres restent visibles (pas show:false) : une fenêtre cachée verrait
// ses minuteries et son rendu ralentis par Chromium, ce qui fausserait les
// scénarios.
function installQuietWindows() {
  // Sur un seul écran, la fenêtre inactive peut être entièrement recouverte.
  // Garder le rendu de Chromium actif pour xterm et les captures de test.
  if (process.platform === 'win32') app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
  const Module = require('module');
  const electron = require('electron');
  const quiet = w => {
    w.show = function () { this.showInactive(); };
    w.focus = function () { /* tests : jamais d'activation */ };
  };
  // Même nom de classe : BrowserWindow.getAllWindows() d'Electron ne garde
  // que les fenêtres dont constructor.name vaut « BrowserWindow ».
  const QuietWindow = class BrowserWindow extends electron.BrowserWindow {
    constructor(opts = {}) {
      super({ ...opts, show: false });
      quiet(this);
      placeOnTestDisplay(this);
      if (opts.show !== false) this.showInactive();
    }
  };
  const proxy = new Proxy(electron, { get: (t, p) => (p === 'BrowserWindow' ? QuietWindow : Reflect.get(t, p)) });
  const load = Module._load;
  Module._load = function (request, parent, ...rest) {
    // Seuls les modules de l'app (hors test/) reçoivent la sous-classe.
    if (request === 'electron' && parent && parent.filename && !parent.filename.startsWith(path.join(ROOT, 'test'))) return proxy;
    return load.call(this, request, parent, ...rest);
  };
  // Écouteur posé AVANT celui de main.js : il enveloppe setWindowOpenHandler
  // de chaque page pour que les popups naissent cachées.
  app.on('web-contents-created', (_e, contents) => {
    const original = contents.setWindowOpenHandler.bind(contents);
    contents.setWindowOpenHandler = handler => original(details => {
      const r = handler(details);
      if (!r || r.action !== 'allow') return r;
      return { ...r, overrideBrowserWindowOptions: { ...(r.overrideBrowserWindowOptions || {}), show: false } };
    });
    contents.on('did-create-window', w => {
      quiet(w);
      placeOnTestDisplay(w);
      w.showInactive();
    });
  });
}

// Fenêtres des tests (interface, popups) sur l'écran SECONDAIRE quand il y en
// a un : l'écran principal reste libre. Même taille, centrée sur cet écran
// (une fenêtre plus grande que lui est réduite par Windows, cas déjà géré par
// ui-basics.js). Sans 2e écran (CI de GitHub), rien ne bouge.
// OVCR_TEST_DISPLAY=primary : écran principal (toujours sans focus).
function placeOnTestDisplay(w) {
  if (process.env.OVCR_TEST_DISPLAY === 'primary' || w.isDestroyed()) return;
  const { screen } = require('electron');
  const primary = screen.getPrimaryDisplay();
  const other = screen.getAllDisplays().find(d => d.id !== primary.id);
  if (!other) return;
  const { x, y, width, height } = other.workArea;
  const b = w.getBounds();
  w.setPosition(x + Math.max(0, Math.round((width - b.width) / 2)), y + Math.max(0, Math.round((height - b.height) / 2)));
  if (process.env.OVCR_TEST_DEBUG) console.log(`[test] fenêtre placée sur l'écran secondaire (${JSON.stringify(w.getBounds())})`);
}

async function openOldFilePage(dir) {
  const file = path.join(dir, 'ancienne-interface.html');
  fs.writeFileSync(file, '<!doctype html><meta charset="utf-8"><title>ancienne interface</title>');
  const w = new BrowserWindow({ show: false });
  await w.loadFile(file);
  return {
    js: code => w.webContents.executeJavaScript(code, true),
    close: () => { if (!w.isDestroyed()) w.destroy(); }
  };
}

module.exports = { scenario, plainEnvelope, sampleAccount, ROOT, delay, waitFor, openOldFilePage };
