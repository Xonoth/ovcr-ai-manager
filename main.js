const { app, BrowserWindow, ipcMain, dialog, shell, protocol, Menu, safeStorage, Notification } = require('electron');
const path = require('path');

// On fixe le dossier de données (comptes + sessions IA) sur "ai-manager" quel que
// soit le nom du produit. Ainsi la version packagée (.exe) réutilise le profil
// existant au lieu d'en créer un vierge.
const requestedProfile = app.commandLine.getSwitchValue('user-data-dir');
app.setPath('userData', path.isAbsolute(requestedProfile)
  ? requestedProfile
  : path.join(app.getPath('appData'), 'ai-manager'));

// ===== Instance unique =====
// Deux instances sur le même dossier de données écriraient les mêmes fichiers
// de comptes chacune de son côté (dernier arrivé gagnant) et se disputeraient
// les profils Chromium (cookies, localStorage). Un 2e lancement remet donc
// simplement la fenêtre existante au premier plan. Le verrou porte sur le
// dossier userData : il doit être pris APRÈS le setPath ci-dessus.
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  console.log('[app] déjà lancée : la fenêtre existante est mise au premier plan.');
  app.exit(0);
}

// ===== Diagnostics locaux (journal expurgé, voir diagnostics.js) =====
// Le plus tôt possible : capture les messages de tous les modules suivants.
// Pas pour une 2e instance (elle se ferme : elle n'écrit pas le journal).
const diagnostics = require('./diagnostics');
// Version de l'APP (package.json, inclus dans le .exe) — app.getVersion()
// renverrait celle d'Electron si l'app est lancée par un autre point d'entrée.
const APP_VERSION = (() => {
  try { const p = require('./package.json'); return { name: p.name, version: p.version }; }
  catch (_) { return { name: app.getName(), version: app.getVersion() }; }
})();
if (gotSingleInstanceLock) diagnostics.init(app, APP_VERSION);

// Erreur JavaScript non interceptée dans le processus principal : on la
// journalise (avec sa pile) et on prévient l'utilisateur UNE fois, sans
// fermer l'app (comportement d'Electron par défaut, mais ici tracé).
let fatalDialogShown = false;
process.on('uncaughtException', (err) => {
  diagnostics.record('fatal', 'main', 'erreur non interceptée : ' + (err && err.message), err && err.stack, true);
  if (fatalDialogShown || !app.isReady()) return;
  fatalDialogShown = true;
  dialog.showMessageBox({
    type: 'error',
    title: 'Erreur interne',
    message: 'Une erreur interne est survenue dans l\'application.',
    detail: 'Vos comptes ne sont pas touchés. Si un problème persiste, redémarrez l\'application. '
      + 'Les détails techniques sont dans le diagnostic (bouton « ? » puis « Diagnostic »).'
  }).catch(e => diagnostics.record('error', 'main', 'boîte d\'erreur impossible : ' + e.message));
});
process.on('unhandledRejection', (reason) => {
  diagnostics.record('error', 'main', 'promesse rejetée non traitée : ' + (reason && reason.message || reason), reason && reason.stack);
});

// Sandbox Chromium pour TOUS les processus de rendu (interface, webviews,
// popups), quelles que soient leurs webPreferences. À appeler avant app.ready.
app.enableSandbox();

// ===== Protocole de l'interface (phase 3, P5) =====
// L'interface est servie en app://ovcr/index.html (et non plus en file://) :
// origine propre, CSP 'self' limitée aux fichiers de l'app, localStorage à
// elle. Le schéma doit être déclaré avant app.ready ; le gestionnaire n'est
// installé que sur la session de la fenêtre principale (app.whenReady plus
// bas) : les webviews (partitions persist:<profil>) ne le voient pas.
// Fichiers servis et refus : app-protocol.js.
const appProtocol = require('./app-protocol');
protocol.registerSchemesAsPrivileged([{ scheme: appProtocol.APP_SCHEME, privileges: { ...appProtocol.SCHEME_PRIVILEGES } }]);

// Depuis la 1.10.0 (phase 3, P5 bis), plus de pont vers l'ancien localStorage
// file:// : le fuse GrantFileProtocolExtraPrivileges est coupé (scripts/fuses.js)
// et une page file:// n'y a plus accès. Préférences des versions <= 1.8.0 et
// comptes d'une 1.0.4 : repris par la 1.9.0 seulement (garde-fou :
// accounts-store.js, legacy-trace.js).

// ===== Identité navigateur des panneaux IA (connexion Google) =====
// Sans ça, Google refuse la connexion (« Ce navigateur ou cette application ne
// sont peut-être pas sécurisés »). Le module donne une identité cohérente :
// Firefox sur les pages Google, Chrome partout ailleurs, pour chaque <webview>
// et chaque popup OAuth. À installer avant la création de la moindre fenêtre.
require('./browser-identity').install(app);

// ===== Autorisations des sites =====
// Electron accorde par défaut TOUT ce que demande une page (position, micro,
// caméra, notifications…) sans rien demander. On demande à l'utilisateur à la
// place, avec mémorisation par site (voir site-permissions.js).
const sitePermissions = require('./site-permissions');
sitePermissions.install(app);

const fileAccess = require('./file-access');
const accountsStore = require('./accounts-store');
const accountsTransfer = require('./accounts-transfer');
const cooldownRulesStore = require('./cooldown-rules-store');
const CD = require('./renderer/cooldowns');
const { writeAtomicText } = require('./atomic-file');
const fsp = require('fs').promises;

const policy = require('./security-policy');
const { isAllowedPopup, isAllowedWebviewSrc, isValidPartition, hostOf } = policy;

const INDEX_URL = appProtocol.INDEX_URL;
const PRELOAD_PATH = path.join(__dirname, 'app-preload.js');
let mainWindow = null;
const attachedViews = new WeakMap();

// ===== Durcissement navigation / popups (chantier B) =====
// Liste blanche des origines et règles pures : voir security-policy.js.
const isAppIndexUrl = (urlStr) => policy.isAppIndexUrl(urlStr);

// Limite des liens ouverts dans le navigateur système, par page (F4).
const externalOpenLimiters = new WeakMap();
function externalOpenAllowed(contents) {
  let limiter = externalOpenLimiters.get(contents);
  if (!limiter) {
    limiter = policy.createRateLimiter(policy.EXTERNAL_OPEN_LIMIT.max, policy.EXTERNAL_OPEN_LIMIT.windowMs);
    externalOpenLimiters.set(contents, limiter);
  }
  return limiter(Date.now());
}

// Popups des webviews (et des popups elles-mêmes) : seules les origines
// connues ouvrent une fenêtre Electron, qui hérite des webPreferences de
// l'invité (sandbox, sans Node) — jamais de celles de l'hôte.
function popupHandler(contents, { url }) {
  if (isAllowedPopup(url)) return { action: 'allow' };
  // Origine hors liste : jamais de fenêtre Electron. Si c'est un lien web
  // classique, on le confie au navigateur système (aucun privilège Node),
  // dans la limite de 5 par minute et par page ; sinon (about:, data:,
  // javascript:…) on refuse purement.
  if (/^https?:\/\//i.test(url)) {
    const { allowed, firstRefusal } = externalOpenAllowed(contents);
    if (allowed) {
      shell.openExternal(url).catch(err => console.warn('[security] ouverture dans le navigateur système impossible :', err.message));
      console.warn('[security] popup hors liste -> navigateur système :', hostOf(url));
    } else if (firstRefusal) {
      const { max, windowMs } = policy.EXTERNAL_OPEN_LIMIT;
      console.warn(`[security] plus de ${max} liens externes en ${windowMs / 1000} s depuis ${hostOf(safeUrl(contents))} : liens suivants ignorés (premier : ${hostOf(url)})`);
    }
  } else {
    console.warn('[security] popup refusée (schéma non web) :', hostOf(url));
  }
  return { action: 'deny' };
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 600,
    // 1.13.0 : barre de menu masquée (Alt l'affiche) ; ses raccourcis restent actifs (app-menu.js).
    autoHideMenuBar: true,
    backgroundColor: '#0a0c10',
    title: '[OVCR] AI Manager',
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true,
      webSecurity: true,
      allowRunningInsecureContent: false
    }
  });
  mainWindow = win;
  const resetTerminals = () => {
    if (mainWindow !== win) return;
    codeSpace.reset();
    if (!win.webContents.isDestroyed()) win.webContents.setIgnoreMenuShortcuts(false);
  };
  win.webContents.on('did-navigate', resetTerminals);
  win.webContents.on('render-process-gone', resetTerminals);
  win.webContents.on('will-prevent-unload', event => {
    // Dans Electron, preventDefault sur cet événement autorise le départ.
    if (dialog.showMessageBoxSync(win, {
      type: 'question', title: 'Espace Code', message: 'Quitter et perdre les modifications non enregistrées ou interrompre le travail en cours ?',
      detail: 'Le travail en cours sera interrompu. Les files des abonnements seront restaurées en pause. Les brouillons non enregistrés et les files du mode API ne sont pas conservés.',
      buttons: ['Rester', 'Fermer les sessions'], defaultId: 0, cancelId: 0, noLink: true
    }) === 1) event.preventDefault();
  });
  win.on('closed', () => {
    if (mainWindow === win) { codeSpace.reset(); mainWindow = null; }
  });

  // --- 1. La fenêtre HÔTE ne doit JAMAIS naviguer ailleurs que vers son
  // interface (app://ovcr/index.html, rechargement compris) : c'est la seule
  // page à qui le preload donne accès aux fichiers et aux comptes.
  win.webContents.on('will-navigate', (event, url) => {
    if (!isAppIndexUrl(url)) {
      event.preventDefault();
      console.warn('[security] navigation de la fenêtre hôte bloquée :', hostOf(url));
    }
  });

  // --- 2. L'hôte ne doit ouvrir AUCUNE nouvelle fenêtre lui-même.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  // --- 3. Création d'une <webview> : on impose ses webPreferences (quoi que
  // demande la page) et on vérifie sa destination et sa partition.
  win.webContents.on('did-attach-webview', (_event, view) => attachedViews.set(view,win));
  win.webContents.on('will-attach-webview', (event, webPreferences, params) => {
    delete webPreferences.preload;     // seul le preload de session (identité) s'applique
    delete webPreferences.preloadURL;
    delete webPreferences.enableBlinkFeatures;
    webPreferences.nodeIntegration = false;
    webPreferences.nodeIntegrationInSubFrames = false;
    webPreferences.contextIsolation = true;
    webPreferences.sandbox = true;
    webPreferences.webSecurity = true;
    webPreferences.allowRunningInsecureContent = false;
    webPreferences.experimentalFeatures = false;

    if (previews.attach(params.partition,params.src)) {
      webPreferences.webviewTag=false;
      webPreferences.nodeIntegrationInWorker=false;
      return;
    }
    if (!isAllowedWebviewSrc(params.src) || !isValidPartition(params.partition)) {
      event.preventDefault();
      console.warn('[security] webview refusée :', hostOf(params.src), '(partition valide :', isValidPartition(params.partition), ')');
    }
  });

  // --- 4. Résilience de l'interface elle-même : si son processus s'arrête
  // (plantage, mémoire épuisée), on propose de la recharger au lieu de
  // laisser une fenêtre blanche. Les comptes sont sur disque : rien n'est perdu.
  win.webContents.on('render-process-gone', (_e, details) => {
    console.error('[app] interface arrêtée :', details.reason, 'code', details.exitCode);
    if (details.reason === 'clean-exit' || win.isDestroyed()) return;
    dialog.showMessageBox(win, {
      type: 'error',
      title: 'Interface arrêtée',
      message: 'L\'interface de l\'application s\'est arrêtée de façon inattendue.',
      detail: `Raison : ${details.reason}. Vos comptes sont enregistrés sur le disque. Les panneaux IA ouverts devront être rouverts.`,
      buttons: ['Recharger l\'interface', 'Quitter'],
      defaultId: 0,
      cancelId: 1,
      noLink: true
    }).then(({ response }) => {
      if (response === 0 && !win.isDestroyed()) win.loadURL(INDEX_URL);
      else app.quit();
    }).catch(err => console.error('[app] boîte de dialogue impossible :', err.message));
  });
  win.on('unresponsive', () => console.warn('[app] l\'interface ne répond plus'));
  win.on('responsive', () => console.log('[app] l\'interface répond de nouveau'));

  win.loadURL(INDEX_URL);
}

// Webviews et popups : filtrage des popups, et interdiction d'imbriquer des
// webviews (seule l'interface de l'app peut en créer).
app.on('web-contents-created', (_event, contents) => {
  const type = contents.getType();
  if (type==='webview' && previews.guard(contents)) return;
  if (type === 'webview' || (type === 'window' && contents.opener)) {
    contents.setWindowOpenHandler(details => popupHandler(contents, details));
    contents.on('did-create-window', child => closeWithOpener(contents, child));
    contents.on('will-attach-webview', (event) => event.preventDefault());
    // Traces pour le diagnostic (hôte seulement, jamais l'URL complète).
    contents.on('render-process-gone', (_e, d) => console.warn(`[${type}] processus arrêté :`, d.reason, hostOf(safeUrl(contents))));
    contents.on('unresponsive', () => console.warn(`[${type}] ne répond plus :`, hostOf(safeUrl(contents))));
    contents.on('did-fail-load', (_e, code, desc, url, isMainFrame) => {
      if (isMainFrame && code !== -3) console.warn(`[${type}] échec de chargement :`, code, desc, hostOf(url));
    });
    // Popup OAuth qui ne charge pas : sans cela, une fenêtre blanche muette.
    if (type === 'window') watchPopupLoad(contents);
  }
});

// Popup (connexion OAuth) dont la page d'origine disparaît (panneau fermé,
// service changé, plantage) : elle n'a plus personne à qui répondre, on la
// ferme avec elle (audit phase 2, F5). En cascade : ses propres popups
// suivent. destroy() et non close() : une page ne peut pas la retenir.
function closeWithOpener(opener, child) {
  const onOpenerGone = () => {
    if (child.isDestroyed()) return;
    console.log('[window] popup fermée avec sa page d\'origine :', hostOf(safeUrl(child.webContents)));
    child.destroy();
  };
  opener.once('destroyed', onOpenerGone);
  child.once('closed', () => { if (!opener.isDestroyed()) opener.removeListener('destroyed', onOpenerGone); });
}

function safeUrl(contents) {
  try { return contents.getURL(); } catch (_) { return ''; }
}

// Popup (connexion OAuth) dont la page principale échoue : on explique et on
// propose Réessayer / navigateur système / Fermer (audit phase 2, M10).
function watchPopupLoad(contents) {
  let asking = false;
  contents.on('did-fail-load', async (_e, code, desc, url, isMainFrame) => {
    // -3 = ERR_ABORTED : navigation remplacée (redirection normale), pas une erreur.
    if (!isMainFrame || code === -3 || asking || contents.isDestroyed()) return;
    const popup = BrowserWindow.fromWebContents(contents);
    if (!popup) return;
    asking = true;
    const canOpenExternally = /^https:\/\//i.test(url) && isAllowedPopup(url);
    const buttons = ['Réessayer', ...(canOpenExternally ? ['Ouvrir dans le navigateur'] : []), 'Fermer'];
    try {
      const { response } = await dialog.showMessageBox(popup, {
        type: 'warning',
        title: 'Fenêtre de connexion',
        message: `La page de connexion (${hostOf(url)}) n'a pas pu se charger.`,
        detail: `${describeNetError(code, desc)}\n\n« Ouvrir dans le navigateur » ouvre la page dans votre navigateur habituel : la connexion y sera faite hors de l'application.`,
        buttons,
        defaultId: 0,
        cancelId: buttons.length - 1,
        noLink: true
      });
      if (contents.isDestroyed()) return;
      const choice = buttons[response];
      if (choice === 'Réessayer') contents.loadURL(url).catch(err => console.warn('[window] nouvel essai impossible :', err.message));
      else if (choice === 'Ouvrir dans le navigateur') {
        shell.openExternal(url).catch(err => console.warn('[window] ouverture dans le navigateur système impossible :', err.message));
        popup.close();
      }
      else popup.close();
    } catch (err) {
      console.warn('[window] boîte de dialogue impossible :', err.message);
    } finally {
      asking = false;
    }
  });
}

// Libellé lisible d'un code d'erreur réseau Chromium (net_error_list.h).
function describeNetError(code, desc) {
  const known = {
    '-106': 'Pas de connexion Internet.',
    '-105': 'Adresse introuvable (DNS) : connexion Internet ou nom de site en cause.',
    '-102': 'Connexion refusée par le serveur.',
    '-118': 'Le serveur met trop de temps à répondre.',
    '-7': 'Le serveur met trop de temps à répondre.',
    '-109': 'Serveur injoignable.',
    '-21': 'Le réseau a changé pendant le chargement.',
    '-100': 'Connexion fermée par le serveur.',
    '-101': 'Connexion réinitialisée.',
    '-137': 'Adresse introuvable (DNS).'
  };
  if (known[code]) return known[code];
  if (code <= -200 && code > -300) return 'Problème de certificat de sécurité : la connexion a été refusée pour vous protéger.';
  return `Erreur réseau ${code}${desc ? ' (' + desc + ')' : ''}.`;
}

// ===== IPC =====
// Chaque canal est dédié à UNE opération et n'accepte que des appels venant
// de la page principale de la fenêtre hôte, chargée depuis l'interface
// (app://ovcr/index.html). Les webviews/popups (sites distants) et toute
// page file:// ne peuvent rien appeler.

const isTrustedSender = (event) => policy.isTrustedSender(event, mainWindow);

function handle(channel, fn) {
  ipcMain.handle(channel, async (event, ...args) => {
    if (!isTrustedSender(event)) {
      console.warn('[security] appel IPC refusé :', channel);
      throw new Error('Appel refusé');
    }
    try {
      return await fn(...args);
    } catch (err) {
      // Erreur imprévue d'un module : tracée (avec sa pile) dans le journal,
      // renvoyée à l'interface sous une forme générique (pas de détail interne).
      diagnostics.record('error', 'main', `[ipc] ${channel} : ${err && err.message}`, err && err.stack);
      // Volontairement SANS `cause` : aucun détail interne ne doit repartir vers l'interface.
      // eslint-disable-next-line preserve-caught-error
      throw new Error(`Erreur interne (${channel})`);
    }
  });
}

// Dernier état connu du stockage des comptes (pour le diagnostic : statut et
// nombre, jamais le contenu).
let lastStorageState = null;
function rememberStorageState(res) {
  if (res && typeof res === 'object') {
    lastStorageState = {
      status: res.status,
      accounts: Array.isArray(res.accounts) ? res.accounts.length : undefined,
      encrypted: res.encrypted,
      migrated: res.migrated ? `${res.migrated.from} -> ${res.migrated.to}` : undefined,
      backupAvailable: res.backup ? res.backup.available : undefined,
      at: new Date().toISOString()
    };
    if (res.status !== 'ok' && res.status !== 'empty') console.warn('[accounts] état au chargement :', res.status);
  }
  return res;
}

// Résumé mémoire par type de processus (Mo), via app.getAppMetrics().
function memorySummary() {
  const byType = {};
  let total = 0;
  for (const m of app.getAppMetrics()) {
    const mb = (m.memory && m.memory.workingSetSize ? m.memory.workingSetSize : 0) / 1024;
    const key = m.type === 'Tab' ? 'Tab (interface + panneaux IA + popups)' : m.type;
    byType[key] = byType[key] || { count: 0, mb: 0 };
    byType[key].count++;
    byType[key].mb += mb;
    total += mb;
  }
  for (const k of Object.keys(byType)) byType[k].mb = Math.round(byType[k].mb);
  return { totalMb: Math.round(total), byType };
}

// Oublie les autorisations mémorisées (bouton de la page d'aide).
handle('site-permissions:reset', () => {
  sitePermissions.reset();
  return true;
});

// Fichiers (explorateur + éditeur) : validation complète dans file-access.js.
handle('files:select-folder', () => fileAccess.selectFolder(mainWindow));
handle('files:list-directory', (dirPath) => fileAccess.listDirectory(dirPath));
handle('files:read', (filePath) => fileAccess.readFile(filePath));
handle('files:save', (filePath, content) => fileAccess.saveFile(filePath, content));

const privateFiles = {
  root: app.getPath('userData'), storage: safeStorage,
  keyReady: async () => {
    if (!await safeStorage.isAsyncEncryptionAvailable()) return false;
    // Au premier démarrage, Chromium peut prendre quelques secondes pour
    // persister la clé. Ne pas écrire les chemins ou notes en clair entre-temps.
    for (let i = 0; i < 24 && mainWindow; i++) {
      if (await accountsStore.keyIsOnDisk()) return true;
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    return false;
  }
};
// Indépendant des partitions web. Détection à la première ouverture uniquement.
const chatAlerts=require('./chat-notifications').create({app,Notification,shell,dialog,window:()=>mainWindow});
const previews=require('./project-preview').create({session:require('electron').session,
  confirm:async ({origin,dir,name})=>{
    const win=mainWindow;
    if (!win || win.isDestroyed()) return false;
    const choice=await dialog.showMessageBox(win,{type:'question',title:'Aperçu Web · '+name,
      message:'Ouvrir le serveur de développement '+origin+' ?',
      detail:dir+'\n\nVérifiez que ce port correspond à votre projet. La page pourra communiquer avec ce service local et y effectuer des actions.',
      buttons:['Ouvrir','Annuler'],defaultId:1,cancelId:1,noLink:true});
    return choice.response===0 && !win.isDestroyed();
  }});
const codeSpace = require('./code-space').createCodeSpace({
  ...privateFiles, tools: require('./code-tools'),preview:previews,
  chooseSoftware: async () => {
    const result=await dialog.showOpenDialog(mainWindow,{title:'Choisir un logiciel de confiance',
      properties:['openFile'],filters:[{name:'Exécutable Windows',extensions:['exe']}]});
    return result.canceled?null:result.filePaths[0];
  },
  thumbnail: require('./local-software').thumbnail,
  openFolder:async dir=>!(await shell.openPath(dir)),
  choose: async () => {
    const picked = await dialog.showOpenDialog(mainWindow, {
      title: 'Choisir un projet pour l’Espace Code', properties: ['openDirectory']
    });
    return picked.canceled ? null : picked.filePaths[0];
  },
  chooseImport: async (kind, tool, name) => {
    const web = kind === 'web';
    const picked = await dialog.showOpenDialog(mainWindow, {
      title: (web ? 'Export Web décompressé · conversations*.json' : 'Dossier des sessions locales') + ' · ' + name,
      properties: web ? ['openFile','multiSelections'] : ['openDirectory'],
      ...(web ? { filters:[{ name:'Conversations JSON', extensions:['json'] }] } :
        { defaultPath:path.join(app.getPath('home'),tool === 'codex' ? '.codex' : '.claude',tool === 'codex' ? 'sessions' : 'projects') })
    });
    return picked.canceled ? [] : picked.filePaths;
  },
  confirm: async ({ tool, name, action, dir, exe, edit, source, hint, folder, codex, claude, count, deletions, files, images, mode, agents, autoTeam, mcp, server, url, method, detail:args, spec, manual, undo, remove, branch, memory, summary, checks, mission, interactive, worktrees, skill, hooks, crew, software, diagnostic }) => {
    if (action==='recoverArchive') {
      const win=mainWindow;
      if (!win || win.isDestroyed()) return false;
      const result=await dialog.showMessageBox(win,{type:'warning',title:'Récupération du profil',
        message:'Reconstruire l’historique illisible de '+name+' ?',
        detail:dir+'\n\nLe fichier illisible sera conservé à part. Seule la discussion sélectionnée sera rétablie dans le nouvel historique de cet abonnement. Les autres discussions sauvegardées pourront être restaurées séparément. Aucune commande ne sera relancée.',
        buttons:['Conserver une copie et restaurer','Annuler'],cancelId:1,defaultId:1,noLink:true});
      return result.response===0 && !win.isDestroyed();
    }
    const editsWarning='L’accord pour la conversation couvre les prochains envois ordinaires et ceux de la file, même après redémarrage. '+
      'Les profils utilisent leurs abonnements et partagent le contexte du projet. Les modifications et suppressions sans conflit sont intégrées après sauvegarde. '+
      'Les pièces jointes, les hooks, les vérifications et les logiciels locaux ont chacun leur accord dans le panneau. '+
      'Vous pouvez rétablir la confirmation avant chaque envoi dans Équipe persistante → Gérer les autorisations.';
    const mxcChoice={checkboxLabel:'Privilégier l’isolation Windows MXC si disponible (sans installation administrateur)',checkboxChecked:true};
    if (action==='teamAccess' || action==='chat' && crew?.access) {
      const win=mainWindow;
      if (!win || win.isDestroyed()) return false;
      const creating=action==='chat';
      const result=await dialog.showMessageBox(win,{type:'warning',title:'Équipe persistante · '+name,
        message:creating?'Créer l’équipe avec ces autorisations et envoyer le premier message ?':'Appliquer ces autorisations à toute la conversation ?',
        detail:dir+'\n'+(crew.title?crew.title+'\n':'')+crew.roster.join('\n')+'\n\n'+crew.access+
          (creating?'\n\nPremier envoi · '+(folder?'Travail dans des copies '+(worktrees?'Git ':'')+'incluant les fichiers non suivis. Les changements sans conflit sont intégrés au projet.':'Coordinateur seul en lecture seule.')+
            ' Les profils utilisent leurs abonnements. Le contexte du projet est partagé avec les modèles.'+
            (memory?'\nMémoire partagée · '+memory+' caractères.':'')+(diagnostic?'\n'+diagnostic:'')+
            (hooks?'\nHooks de cet envoi\n'+hooks:'')+(checks?'\nVérifications de cet envoi\n'+checks:''):''),
        ...(crew.usesCodex?mxcChoice:{}),buttons:[creating?'Créer et envoyer':'Appliquer au fil','Annuler'],defaultId:1,cancelId:1,noLink:true});
      return result.response===0 && !win.isDestroyed()?{approveTeamAccess:true,preferMxc:crew.usesCodex && result.checkboxChecked===true}:false;
    }
    if (action==='conversationEdits') {
      const win=mainWindow;
      if (!win || win.isDestroyed()) return false;
      const answer=await dialog.showMessageBox(win,{type:'warning',title:'Équipe persistante · '+name,
        message:'Autoriser cette équipe à modifier le projet pour toute la conversation ?',
        detail:dir+'\n\n'+crew.title+'\n'+crew.roster.join('\n')+'\n\n'+editsWarning+
          '\n\nLes agents peuvent exécuter des commandes. Les copies '+(worktrees?'Git Worktrees ':'')+
          'incluent les fichiers non suivis et restent sur disque. Réservez cet accès aux projets de confiance.'+
          (memory?'\nMémoire du projet partagée · '+memory+' caractères.':''),
        ...(crew.usesCodex?mxcChoice:{}),buttons:['Autoriser pour ce fil','Annuler'],defaultId:1,cancelId:1,noLink:true});
      return answer.response===0 && !win.isDestroyed()?
        {approveProjectEdits:true,preferMxc:crew.usesCodex && answer.checkboxChecked===true}:false;
    }
    const conversationWarning='Tous les participants de ce fil pourront lancer les logiciels sélectionnés et leurs scripts sans validation à chaque tour, même après redémarrage. '+
      'Ces programmes ont vos droits Windows et peuvent accéder au réseau et aux fichiers hors du projet. Les sorties texte sont transmises aux agents. '+
      'Retirez l’accès dans Équipe persistante → Gérer les autorisations. Réservez ce choix aux projets de confiance.';
    if (action==='conversationSoftware') {
      const win=mainWindow;
      if (!win || win.isDestroyed()) return false;
      const result=await dialog.showMessageBox(win,{type:'warning',title:'Équipe persistante · '+name,
        message:'Autoriser ces logiciels pour toute la conversation ?',
        detail:dir+'\n\n'+args+'\n\n'+conversationWarning,
        buttons:['Autoriser pour la conversation','Annuler'],cancelId:1,defaultId:1,noLink:true});
      return result.response===0 && !win.isDestroyed()?{approveForConversation:true}:false;
    }
    if ((action==='studioEdit' || action==='studioGrant') && crew) {
      const win=mainWindow;
      if (!win || win.isDestroyed()) return false;
      const single=action==='studioEdit';
      const buttons=[...(single?['Autoriser une fois']:[]),'Autoriser pour la conversation','Annuler'];
      const result=await dialog.showMessageBox(win,{type:'warning',title:'Blender Studio · '+name,
        message:single?'Autoriser cette action sur la scène partagée ?':'Autoriser cette équipe à modifier la scène pour toute la conversation ?',
        detail:crew.title+'\n'+crew.roster.join('\n')+'\n\nProjet · '+dir+'\nBlender · '+exe+'\nScène · '+crew.label+
          (single?'\n\nAction demandée\n'+args:'')+
          '\n\nPour la conversation, tous les agents de cette équipe pourront créer et modifier les objets, enregistrer des copies, produire des rendus et exporter en GLB sans nouvelle confirmation. Une copie .blend précède chaque modification.'+
          (crew.temporary?'\nScène non enregistrée. L’accord expire à la déconnexion de cette scène.':
            '\nL’accord est mémorisé pour ce fichier et cette scène, même après redémarrage. Un nouvel accord remplace le précédent dans ce fil.')+
          '\nCet accord ne permet pas de lancer de scripts. Retirez-le dans Équipe persistante → Gérer les autorisations.',
        buttons,defaultId:buttons.length-1,cancelId:buttons.length-1,noLink:true});
      if (win.isDestroyed()) return false;
      if (single && result.response===0) return true;
      return result.response===buttons.length-2?{approveStudioThread:true}:false;
    }
    if (action==='studioLink' || action==='studioEdit') {
      const win=mainWindow;
      if (!win || win.isDestroyed()) return false;
      const link=action==='studioLink';
      const result=await dialog.showMessageBox(win,{type:'question',title:'Blender Studio · '+name,
        message:link?'Activer le lien local avec Blender ?':'Autoriser cette action sur la scène ouverte ?',
        detail:dir+'\n\n'+(link?exe+'\n':'')+args+'\n\n'+(link?
          'Les noms, matériaux et transformations des objets seront accessibles aux modèles autorisés jusqu’à déconnexion. Les accords de conversation déjà donnés pour cette scène seront réutilisés si elle est partagée avec les agents.':
          'La scène ouverte est distincte des copies des agents. Une version est créée avant de modifier un objet. Les rendus et exports sont conservés dans le dossier Studio.'),
        buttons:[link?'Connecter':'Autoriser une fois','Annuler'],defaultId:1,cancelId:1,noLink:true});
      return result.response===0 && !win.isDestroyed();
    }
    if (action==='scriptRun' || action==='scriptGrant') {
      const win=mainWindow;
      if (!win || win.isDestroyed()) return false;
      const run=action==='scriptRun';
      const buttons=run?['Lancer une fois','Ce script pour le fil','Tous les scripts pour le fil','Annuler']:
        ['Autoriser pour la conversation','Annuler'];
      const result=await dialog.showMessageBox(win,{type:'warning',title:'Scripts externes · '+name,
        message:run?'Autoriser ce script avec '+method+' ?':'Autoriser tous les scripts des installations sélectionnées pour ce fil ?',
        detail:crew.title+'\n'+crew.roster.join('\n')+'\n\n'+dir+'\n'+(run?exe+'\n':'')+args+'\n\n'+
          (run?'« Ce script » mémorise le fichier, son contenu et les paramètres de cet appel. Les dépendances importées peuvent changer.\n\n':'')+
          '« Tous les scripts » inclut les scripts créés ou modifiés par les agents. Ils s’exécutent avec vos droits Windows et peuvent accéder au réseau et à vos fichiers hors du projet. Les sorties sont transmises aux agents.\n\n'+
          'Les accords du fil valent pour tous ses participants, même après redémarrage. Retirez-les dans Équipe persistante → Gérer les autorisations.',
        buttons,defaultId:buttons.length-1,cancelId:buttons.length-1,noLink:true});
      if (win.isDestroyed()) return false;
      if (run && result.response===0) return true;
      if (run && result.response===1) return {approveScripts:'script'};
      return result.response===buttons.length-2?{approveScripts:'program'}:false;
    }
    if (action==='softwareRun' || action==='softwareGrant') {
      const win=mainWindow;
      if (!win || win.isDestroyed()) return false;
      const run=action==='softwareRun';
      const result=await dialog.showMessageBox(win,{type:'warning',title:'Logiciels locaux · '+name,
        message:run?'Autoriser '+name+' à lancer '+method+' ?':'Enregistrer les logiciels de ce projet ?',
        detail:dir+'\n\n'+(run?exe+'\n\n':'')+args+'\n\n'+(run?
          'Le programme et ses scripts s’exécutent avec vos droits Windows. Ils peuvent accéder à des fichiers hors du projet et au réseau. La sortie texte est transmise à l’agent. Vérifiez le script avant de confirmer.':
          'Ces choix s’appliquent aux profils de ce projet. Seuls les logiciels partagés sont accessibles aux agents. Retirer le partage supprime les autorisations de ce logiciel dans toutes les équipes du projet.'),
        buttons:[run?'Lancer une fois':'Enregistrer','Annuler'],defaultId:1,cancelId:1,noLink:true});
      return result.response===0 && !win.isDestroyed();
    }
    const treesInfo=worktrees?'\n\nGit Worktrees · Une branche locale par agent. Le dépôt, la configuration et l’historique Git sont partagés. Les branches et les dossiers resteront sur le disque. Aucun commit ni push automatique.':'';
    if (action==='serverStart' || action==='pilot') {
      const win=mainWindow;
      if (!win || win.isDestroyed()) return false;
      const launch=action==='serverStart';
      const result=await dialog.showMessageBox(win,{type:'question',title:'Aperçu Web · '+name,
        message:launch?'Lancer npm run '+method+' ?':'Autoriser '+(tool==='codex'?'Codex':'Claude Code')+' à utiliser '+method+' ?',
        detail:dir+'\n\n'+args+(launch?
          '\n\nLe projet peut exécuter des commandes avec vos droits et ouvrir des ports sur le réseau. Utilisez un projet de confiance. Fermer l’éditeur arrêtera le processus lancé.':
          '\n\nLe résultat est transmis au fournisseur. Les clics et saisies peuvent modifier des données. Vérifiez la page, son contenu et la demande.'),
        buttons:[launch?'Démarrer':'Autoriser une fois','Annuler'],defaultId:1,cancelId:1,noLink:true});
      return result.response===0 && !win.isDestroyed();
    }
    if (action==='gitSuggestion') {
      const win=mainWindow;
      if (!win || win.isDestroyed()) return false;
      const result=await dialog.showMessageBox(win,{type:'question',title:'Proposition de fusion · '+name,
        message:'Demander une proposition à '+(tool==='codex'?'Codex':'Claude Code')+' pour '+args+' ?',
        detail:dir+'\n\nLe fournisseur recevra les blocs en conflit, des extraits de votre brouillon et l’ancêtre commun si nécessaire. Vérifiez les données sensibles. '+
          (source==='api'?'Appel facturé via l’API Anthropic.':'Cette demande utilise le quota de l’abonnement.')+
          '\nLa proposition sera affichée dans l’éditeur sans modifier le projet.',
        buttons:['Demander la proposition','Annuler'],defaultId:1,cancelId:1,noLink:true});
      return result.response===0 && !win.isDestroyed();
    }
    if (action==='remoteGit' || action==='localGit') {
      const win=mainWindow;
      if (!win || win.isDestroyed()) return false;
      const remote=action==='remoteGit';
      const verb=remote?(method==='push'?'Push':'Pull'):'Confirmer';
      const result=await dialog.showMessageBox(win,{type:'question',title:'Git · '+name,
        message:args,detail:dir+'\n\nGit peut exécuter les scripts configurés dans le dépôt. Utilisez un projet de confiance.'+
          (remote?'\nVérifiez la destination. Git utilisera les accès configurés sur ce PC.':''),
        buttons:[verb,'Annuler'],defaultId:1,cancelId:1,noLink:true});
      return result.response===0 && !win.isDestroyed();
    }
    if (action==='restoreCheckpoint') {
      const win=mainWindow;
      if (!win || win.isDestroyed()) return false;
      const verb=undo?'Restaurer le point':'Rétablir les modifications';
      const result=await dialog.showMessageBox(win,{type:'question',title:'Espace Code · '+name,
        message:verb+' pour '+files.length+' fichier(s) ?',
        detail:dir+'\n\n'+(args?args+'\n':'')+(deletions.length?'Suppressions sur le disque ('+deletions.length+')\n'+
          deletions.slice(0,6).join('\n')+(deletions.length>6?'\n…':'')+'\n\n':'')+
          'La conversation et l’index Git resteront inchangés. Vérifiez aussi les changements effectués par d’autres outils.',
        buttons:[verb,'Annuler'],defaultId:1,cancelId:1,noLink:true});
      return result.response===0 && !win.isDestroyed();
    }
    if (action==='restoreBlocks') {
      const win=mainWindow;
      if (!win || win.isDestroyed()) return false;
      const result=await dialog.showMessageBox(win,{type:'question',title:'Espace Code · '+name,
        message:count===1?'Appliquer le choix sur 1 bloc ?':'Appliquer les choix sur '+count+' blocs ?',
        detail:path.join(dir,files[0])+'\n\nLes autres blocs et la conversation resteront inchangés.',
        buttons:['Appliquer','Annuler'],defaultId:1,cancelId:1,noLink:true});
      return result.response===0 && !win.isDestroyed();
    }
    if (action==='restoreFile') {
      const win=mainWindow;
      if (!win || win.isDestroyed()) return false;
      const verb=undo?'Annuler la modification':'Rétablir la modification';
      const result=await dialog.showMessageBox(win,{type:'question',title:'Espace Code · '+name,
        message:verb+' pour ce fichier ?',
        detail:path.join(dir,files[0])+'\n\n'+(remove?'Le fichier sera supprimé du projet.':'Le fichier sera restauré dans sa version '+(undo?'avant':'après')+' le message.')
          +' Les autres fichiers et la conversation resteront inchangés.',
        buttons:[remove?'Supprimer le fichier':verb,'Retour'],defaultId:1,cancelId:1,noLink:true});
      return result.response===0 && !win.isDestroyed();
    }
    if (['schedule','connectMcp','callMcp'].includes(action)) {
      const win = mainWindow;
      if (!win || win.isDestroyed()) return false;
      let verb, text;
      if (action==='schedule') {
        verb = manual ? 'Exécuter maintenant' : 'Activer la tâche';
        const frequency = {once:'Une seule fois',daily:'Chaque jour',weekly:'Chaque semaine'}[spec.frequency];
        text = spec.name+'\n'+dir+'\n'+(manual?'Exécution unique maintenant':frequency+' · '+new Date(spec.next).toLocaleString('fr-FR'))
          +'\n'+(spec.model || 'Modèle automatique')+' · '+(spec.effort || 'Raisonnement automatique')+'\n\n'+spec.prompt
          +'\n\nLe profil utilisera son abonnement en lecture seule. La tâche peut envoyer du contexte du projet et consommer votre quota sans nouvelle confirmation. Les outils MCP du studio et les sous-agents sont désactivés.\n'+exe;
      } else {
        const call = action==='callMcp';
        verb = call ? 'Autoriser cet appel' : 'Lister les outils';
        text = server+'\n'+url+'\n\n'+(call
          ? 'L’outil peut transmettre des données ou modifier le service distant, même si le projet est en lecture seule. Vérifiez les paramètres.\n\n'+method+'\n'+args
          : 'Connectez uniquement un serveur de confiance. AI Manager demandera la liste de ses outils. Aucun identifiant du profil ne sera transmis.');
      }
      const answer = await dialog.showMessageBox(win,{type:'question',title:'Espace Code',
        message:(tool==='codex'?'Codex':'Claude Code')+' · '+name+' · '+verb+' ?',detail:text,
        buttons:[verb,'Annuler'],defaultId:1,cancelId:1,noLink:true});
      return answer.response===0 && !win.isDestroyed();
    }
    if (action === 'duo' || action === 'finishDuo' || action === 'finishTeam' || action==='resolveTeam') {
      const win = mainWindow;
      if (!win || win.isDestroyed()) return false;
      const start = action === 'duo';
      const team = action==='finishTeam' || action==='resolveTeam';
      const detail = start
        ? 'Codex · ' + codex + '\nClaude Code · ' + claude + '\n\nProjet de départ\n' + dir
          + '\n\nDeux copies locales seront créées dans\n' + folder + treesInfo
          + (diagnostic?'\n\n'+diagnostic:'')
          + '\n\nLes fichiers non suivis sont inclus. Vérifiez les données sensibles. Les copies resteront sur le disque après le Duo.'
        : 'Projet d’origine\n' + dir + '\n\n' + (count
          ? count + ' fichier(s) à intégrer, dont ' + deletions + ' suppression(s). Les versions remplacées seront sauvegardées.'
          : 'Aucune modification ne sera reportée dans le projet.')
          + (team ? '\n\nLes copies des sous-agents resteront dans\n'
            : '\n\nLes deux profils retrouveront le projet d’origine. Les copies resteront dans\n') + folder;
      const answer = await dialog.showMessageBox(win,{type:'question',title:team?'Espace Code · Sous-agents':'Espace Code · Duo',
        message:start ? 'Préparer les deux copies de travail ?' : action==='resolveTeam' ? 'Appliquer les versions choisies pour les conflits ?' :
          team?'Terminer le travail des sous-agents ?':'Terminer le Duo ?',detail,
        buttons:[start ? 'Créer le Duo' : count ? 'Intégrer et terminer' : 'Terminer sans intégrer','Annuler'],
        defaultId:1,cancelId:1,noLink:true});
      return answer.response===0 && !win.isDestroyed();
    }
    const label = tool === 'codex' ? 'Codex' : 'Claude Code';
    const offerMxc = (tool === 'codex' || crew?.usesCodex) && ['start','resume','chat'].includes(action);
    const offerMission = action==='chat' && !!crew?.selectedFiles?.length;
    const offerConversation=offerMission && crew.persistent;
    const offerEdits=action==='chat' && crew?.offerEdits===true;
    const verb = { start: 'Démarrer', resume: 'Reprendre', login: 'Se connecter', logout: 'Se déconnecter', editor: 'Ouvrir dans l’éditeur', chat: 'Autoriser et envoyer', watch:'Associer ce dossier' }[action];
    const detail = action === 'chat' ? dir + '\n\n'
      + (diagnostic?diagnostic+'\n\n':'')
      + (offerEdits?(offerConversation?'Seul « Projet et logiciels pour la conversation » mémorise aussi les modifications du projet.\n':'')+
        editsWarning+'\n\nParticipants du fil\n'+crew.roster.join('\n')+'\n\n':
        crew?.projectEdits?'Les modifications du projet sont déjà autorisées dans ce fil. Cet envoi demande un accord supplémentaire.\n\n':'')
      + (offerConversation?'Nouvelle sélection · '+crew.selectedFiles.length+'\n'+crew.selectedFiles.join('\n')+
        (offerEdits?'':'\n\nParticipants du fil\n'+crew.roster.join('\n'))+'\n\n'+conversationWarning+'\n\n':
        offerMission?'Sélection pour toute la mission · '+crew.selectedFiles.length+'\n'+crew.selectedFiles.join('\n')+
        '\n\nSi vous autorisez la sélection, tous les agents pourront lancer ces programmes et leurs scripts sans nouvelle demande jusqu’à la fin ou l’arrêt de la mission. '+
        'Ils ont vos droits Windows et peuvent accéder au réseau et aux fichiers hors du projet. Les sorties texte sont transmises aux agents. Réservez ce choix aux projets de confiance.\n\n':'')
      + (crew?.approved?.length?'Déjà autorisés dans cette conversation · '+crew.approved.join(', ')+'.\n\n':'')
      + (software?'Logiciels locaux · '+software+'\n'+(offerMission || crew?.approved?.length?'Les autres logiciels nécessitent votre accord à chaque lancement. ':'Chaque lancement sera soumis à votre accord. ')+
        'Claude Code utilise le relais local en mode restreint, avec les hooks natifs désactivés.\n\n':'')
      + (interactive?'Validation interactive · Les demandes de l’outil apparaîtront dans le chat. Certaines opérations déjà autorisées pourront avoir lieu sans demande. '+
        (tool==='claude'?'Bash est disponible pour cet envoi. Les commandes peuvent s’exécuter avec vos droits sur le PC.':'Une commande approuvée peut sortir du bac à sable.')+' Utilisez un projet de confiance.\n\n':'')
      + (mission?'Mission autonome · '+mission.steps+' étapes maximum · '+mission.minutes+' min maximum. Chaque étape peut consommer votre quota sans nouvel accord. Des points de restauration partiels sont créés pour les fichiers texte admissibles.'+
        (mission.budget?'\nSeuil de '+mission.budget+' jetons des étapes principales, contrôlé après chaque réponse. Dépassement possible. Les questions et vérifications sont supplémentaires.':'')+
        (mission.verify?'\nLes tests seront aussi exécutés avant chaque nouvelle étape. Un échec suspend la mission.':'')+'\n\n':'')
      + (crew?.persistent && !folder?'Réponse du coordinateur en lecture seule.':autoTeam ? 'Autoriser l’équipe à modifier ce projet automatiquement.' : mode==='plan' ? 'Préparer un plan en lecture seule.' : mode==='review' ? 'Relire le code en lecture seule.'
        : edit ? 'Autoriser la lecture et la modification des fichiers du projet.' : 'Demander une analyse en lecture seule.')
      + (tool === 'codex' ? ' Codex peut exécuter des commandes dans son bac à sable avec la connexion ChatGPT du profil.'
        : source === 'subscription' ? ' Claude Code utilisera l’abonnement Claude de ce profil. Les limites et options de consommation du compte s’appliquent.'
        : ' Les appels à l’API Anthropic sont facturés séparément de Claude Pro.')
      + treesInfo + (edit || folder || autoTeam ? '\nLes versions des fichiers texte modifiés sont conservées dans l’historique local chiffré du profil.' : '')
      + (memory ? '\nLe fournisseur recevra les consignes partagées du projet ('+memory+' caractères) pour chaque message de ce profil et de ses sous-agents.' : '')
      + (summary ? '\nLa discussion continuera dans une session séparée avec son résumé ('+summary+' caractères).' : '')
      + (skill?'\n\nSkill /'+skill.name+' · '+skill.prompt.length+' caractères après remplacement des arguments. Les instructions seront transmises au fournisseur.':'')
      + (hooks || '') + (checks?'\n\n'+checks:'')
      + (branch ? '\n\nNouvelle branche de conversation. '+(branch.native ? 'L’outil reprendra le contexte de la session d’origine dans une session séparée.'
        : branch.length ? 'Le fournisseur recevra aussi un extrait de '+branch.length+' caractères de la discussion d’origine.' : 'La session commencera sans historique.') : '')
      + (images?.length ? '\n\nImages envoyées au fournisseur'+(autoTeam || agents?.length ? ' pour chaque agent de cette équipe' : '')+
        '\n'+images.join('\n')+'\nVérifiez les données visibles. Une miniature restera dans l’historique local chiffré.' : '')
      + (files?.length ? '\n\nContenu envoyé au fournisseur avec ce message\n'+files.join('\n')+'\nVérifiez que ces fichiers ne contiennent aucun secret.' : '')
      + (crew?'\n\n'+crew.detail+'\n'+folder:autoTeam ? '\n\nL’agent principal répartit les missions entre un à trois sous-agents. AI Manager applique les ajouts, modifications et suppressions sans conflit au projet, avec sauvegarde des fichiers remplacés ou supprimés. Les conflits vous seront présentés. Chaque appel consomme du quota et partage le contexte récent et les fichiers joints.'
        +'\nLes copies incluent les fichiers non suivis. Elles restent sur disque à côté du projet, dans un dossier distinct par demande. Vérifiez les données sensibles.\n'+folder
        : folder ? '\n\nSous-agents autorisés à modifier leurs copies · '+agents.join(', ')+'. L’agent principal reste en lecture seule. Vous choisirez les changements à intégrer. Chaque sous-agent partage le contexte récent et les fichiers joints et utilise du quota.'
        +'\nLes copies locales incluent les fichiers non suivis. Vérifiez les données sensibles. Les copies resteront dans\n'+folder
        : agents?.length ? '\n\nSous-agents en lecture seule · '+agents.join(', ')+'. Chaque analyse utilise le même profil, le contexte récent, les fichiers joints et du quota supplémentaire.' : '')
      + (mcp ? (mcp.local?'\n\nPilotage de l’aperçu Web pour ce message · ':'\n\nServeur MCP · ')+mcp.url+'\nOutils · '+mcp.tools.join(', ')+'. Les descriptions seront envoyées au fournisseur. Chaque appel nécessite votre accord.'
        +(tool==='claude' && source==='subscription'?' Pour ce tour, Claude Code quitte son mode de dépannage. Le mode restreint reste actif et les hooks natifs de Claude Code sont désactivés.':'') : '')
      + (skill || hooks && !crew?.persistent?'\n\nLes Skills et Hooks d’AI Manager nécessitent une nouvelle confirmation à chaque demande.':'')
      + '\n\nLe fournisseur recevra vos messages et du contexte du projet. '+(crew?'':software?'Cette autorisation vaut uniquement pour cet envoi.':autoTeam?'Cette autorisation couvre les envois en équipe automatique de ce profil sur ce projet pour la session. Les pièces jointes nécessitent un nouvel accord.'
        :mission?'Cette autorisation vaut uniquement pour cette mission et ses vérifications éventuelles.'
        :interactive || folder?'Cette autorisation vaut uniquement pour ce message.'
        :'Les droits sur le projet sont mémorisés pour ce profil et ce mode jusqu’à la fermeture. Fichiers joints, sous-agents et outils MCP nécessitent une confirmation à chaque envoi.')
      : action === 'watch' ? dir + '\n\nLes discussions actuelles et futures de ce dossier seront copiées dans l’historique de ce profil. Vérifiez que le dossier contient uniquement les sessions de ce compte.'
      : action === 'editor' ? dir + '\n\nAutoriser la lecture et la modification des fichiers de ce dossier dans l’éditeur local ?'
      : (dir ? dir + '\n\nL’outil pourra modifier des fichiers, lancer des commandes et transmettre du contexte au fournisseur. Ouvrez uniquement un projet de confiance.\n\n'
        : 'La connexion est gérée par l’outil officiel dans un terminal Windows.\n\n')
        + 'Le nom du profil est un repère local. Vérifiez le compte dans le terminal.\n' + exe;
    const win = mainWindow;
    if (!win || win.isDestroyed()) return false;
    const buttons=offerConversation?['Demander à chaque lancement','Pour ce tour','Logiciels pour la conversation',
      ...(offerEdits?['Projet et logiciels pour la conversation']:[]),'Annuler']:
      offerMission?['Valider chaque lancement','Autoriser la sélection pour la mission','Annuler']:
      offerEdits?['Envoyer cette fois','Autoriser pour ce fil et envoyer','Annuler']:[verb,'Annuler'];
    const cancelId=buttons.length-1;
    const answer = await dialog.showMessageBox(win, {
      title: 'Espace Code', type: offerMission || offerEdits?'warning':'question',
      message: (offerEdits?'Autoriser l’équipe à modifier le projet ?\n':offerConversation?'Envoyer à l’équipe persistante ?\n':offerMission?'Lancer la mission multi-comptes ?\n':'') + label + ' · ' + name + (hint ? ' · ' + hint : ''),
      ...(offerMxc ? mxcChoice : {}),
      detail, buttons, cancelId, defaultId:cancelId, noLink: !offerConversation
    });
    const approveForMission=offerMission && answer.response===1;
    const approveProjectEdits=offerEdits && answer.response===(offerConversation?3:1);
    const approveForConversation=offerConversation && (answer.response===2 || approveProjectEdits);
    if ((answer.response!==0 && !approveForMission && !approveForConversation && !approveProjectEdits) || win.isDestroyed()) return false;
    return {preferMxc:offerMxc && answer.checkboxChecked===true,approveForMission,approveForConversation,approveProjectEdits};
  },
  openEditor: dir => fileAccess.authorizeFolder(dir),
  session: require('./code-terminal').session,
  chatEvent: (id, thread, turn, update) => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('chat:event', id, thread, turn, update);
    chatAlerts.event(id,thread,turn,update);
  },
  output: (id, token, text) => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('code:output', id, token, text);
  },
  notify: (id, success, token, failure) => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('code:closed', id, success, token, failure);
  }
});
handle('code:list', codeSpace.list);
handle('code:duo-create', codeSpace.duo.create);
handle('code:duo-review', codeSpace.duo.review);
handle('code:duo-read', codeSpace.duo.readFile);
handle('code:duo-finish', codeSpace.duo.finish);
const library = require('./web-history').createWebHistory({
  ...privateFiles, accounts:accountsStore.currentList, profiles:codeSpace.list,
  guest(id,profile) {
    const {webContents,session} = require('electron');
    const view = webContents.fromId(id);
    if (!view || view.isDestroyed() || attachedViews.get(view) !== mainWindow || view.getType() !== 'webview') return null;
    return view.session === session.fromPartition('persist:' + profile) ? view : null;
  }
});
handle('library:attach', library.attach);
handle('library:catalog', library.catalog);
handle('library:history', library.history);
handle('library:action', library.action);
handle('library:link', library.link);
handle('library:linked', library.linked);
handle('chat:history', codeSpace.chat.history);
handle('chat:collect', codeSpace.chat.collect);
handle('chat:studio', codeSpace.chat.studio.get);
handle('chat:rules',codeSpace.rules);
handle('chat:server', codeSpace.chat.studio.server);
handle('chat:task', codeSpace.chat.studio.task);
handle('chat:files', codeSpace.chat.files);
handle('chat:models', codeSpace.chat.models);
handle('chat:set-model', codeSpace.chat.setModel);
handle('chat:favorite', codeSpace.chat.favorite);
handle('chat:watch', codeSpace.watchFolder);
handle('chat:usage', codeSpace.chat.usage);
handle('chat:preview', codeSpace.chat.preview);
handle('chat:import', codeSpace.chat.applyImport);
handle('chat:send', codeSpace.chat.send);
handle('chat:alerts', chatAlerts.settings);
handle('chat:steer', codeSpace.chat.steer);
handle('chat:team', codeSpace.chat.team);
handle('chat:decide', codeSpace.chat.decide);
handle('chat:queue', codeSpace.chat.queue);
handle('chat:branch', codeSpace.chat.branch);
handle('chat:context', codeSpace.chat.context);
handle('chat:checks', codeSpace.chat.checks);
handle('code:memory', codeSpace.memory);
handle('code:git', codeSpace.git);
handle('chat:change', codeSpace.chat.change);
handle('chat:revision', codeSpace.chat.revision);
handle('chat:restore', codeSpace.chat.restore);
handle('chat:cancel', codeSpace.chat.cancel);
handle('chat:pause-mission', codeSpace.chat.pauseMission);
handle('chat:aside',codeSpace.chat.aside);
handle('chat:key', codeSpace.chat.setKey);
handle('code:add', codeSpace.add);
handle('code:rename', codeSpace.rename);
handle('code:archive', codeSpace.archive);
handle('code:project', codeSpace.project);
handle('code:forget', codeSpace.forget);
handle('code:note', codeSpace.note);
handle('code:check', codeSpace.check);
handle('code:run', codeSpace.run);
handle('code:editor', codeSpace.editor);
handle('code:workbench',codeSpace.workbench);
handle('code:care',codeSpace.care);
handle('code:blender',codeSpace.blender);
handle('code:software',codeSpace.software);
handle('code:input', codeSpace.input);
handle('code:resize', codeSpace.resize);
handle('code:ack', codeSpace.ack);
handle('code:stop', codeSpace.stop);
handle('code:focus', focused => {
  mainWindow.webContents.setIgnoreMenuShortcuts(focused === true && codeSpace.hasSessions());
});

// Diagnostics : rapport d'erreur de l'interface (validé et limité dans
// diagnostics.js), lecture du diagnostic, ouverture du dossier des journaux
// (chemin FIXE, aucun paramètre accepté).
handle('diag:report', (payload) => diagnostics.reportFromRenderer(payload));
handle('diag:get', () => ({
  app: { name: APP_VERSION.name, version: APP_VERSION.version, packaged: app.isPackaged },
  versions: { electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node },
  os: { platform: process.platform, release: require('os').release(), arch: process.arch },
  storage: lastStorageState,
  accountsSchema: accountsStore.SCHEMA,
  memory: memorySummary(),
  uptimeMin: Math.round(process.uptime() / 60),
  recent: diagnostics.recent(40)
}));
handle('diag:open-logs', async () => {
  const dir = diagnostics.logsDir();
  if (!dir) return false;
  const err = await shell.openPath(dir);
  if (err) console.warn('[diag] ouverture du dossier des journaux impossible :', err);
  return !err;
});

// « Ouvrir dans le navigateur » depuis l'écran d'erreur d'un panneau : URL
// https vers un service de la liste blanche UNIQUEMENT (jamais un lien
// arbitraire fourni par l'interface).
handle('services:open-in-browser', async (url) => {
  if (typeof url !== 'string' || url.length > 2048 || !isAllowedWebviewSrc(url)) {
    console.warn('[security] ouverture externe refusée :', hostOf(url));
    return false;
  }
  await shell.openExternal(url);
  return true;
});

// Comptes (métadonnées) : stockage chiffré, voir accounts-store.js.
handle('accounts:load', () => accountsStore.load().then(rememberStorageState));
handle('accounts:save', (list) => accountsStore.save(list).then(res => {
  if (!res.ok) console.warn('[accounts] enregistrement refusé ou en échec :', res.error);
  else rememberStorageState({ status: 'ok', accounts: Array.isArray(list) ? list : undefined, encrypted: res.encrypted });
  return res;
}));
handle('accounts:restore-backup', () => accountsStore.restoreBackup().then(res => {
  if (res.ok) rememberStorageState(res.result);
  return res;
}));
// Règles de cooldown choisies par l'utilisateur (1.12.0) : fichier à part,
// validé ici (cooldown-rules-store.js). save : objet { sid: règle } complet
// (les règles absentes reviennent au défaut du service).
handle('cooldown-rules:load', () => cooldownRulesStore.load());
handle('cooldown-rules:save', (rules) => cooldownRulesStore.save(rules).then(res => {
  if (!res.ok) console.warn('[cooldown-rules] enregistrement refusé ou en échec :', res.error);
  return res;
}));

// Profil 1.0.4 jamais migré (load() a répondu « legacy_pending ») :
// l'utilisateur a confirmé, dans l'interface, continuer sans ces comptes.
handle('accounts:skip-legacy', () => accountsStore.skipLegacy());

// Export / import des comptes (phase 3, P7). L'interface ne choisit JAMAIS de
// chemin : les boîtes « Enregistrer sous » / « Ouvrir » sont ouvertes ici, et
// seul le NOM du fichier choisi repart vers l'interface. Le fichier exporté
// est en clair (l'interface prévient avant) et ne contient ni cookies ni
// sessions. Formats, validation, fusion : accounts-transfer.js.
const pad2 = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
const JSON_FILTERS = [{ name: 'Comptes exportés (JSON)', extensions: ['json'] }];

handle('accounts:export', async () => {
  const cur = await accountsStore.currentList();
  if (!cur.ok) return { ok: false, error: cur.error };
  if (cur.accounts.length === 0) return { ok: false, error: 'nothing' };
  const r = await dialog.showSaveDialog(mainWindow, {
    title: 'Exporter les comptes (fichier en clair)',
    defaultPath: path.join(app.getPath('documents'), `ovcr-comptes-${today()}.json`),
    filters: JSON_FILTERS,
    properties: ['showOverwriteConfirmation']
  });
  if (r.canceled || !r.filePath) return { ok: false, canceled: true };
  const rules = await cooldownRulesStore.load();
  const text = accountsTransfer.buildExport(cur.accounts, { schema: accountsStore.SCHEMA, appVersion: APP_VERSION.version, cooldownRules: rules.rules });
  try {
    await writeAtomicText(r.filePath, text);
  } catch (err) {
    console.error('[accounts] export impossible :', err.code || err.message);
    return { ok: false, error: 'write_failed' };
  }
  console.log(`[accounts] ${cur.accounts.length} compte(s) exporté(s) dans ${path.basename(r.filePath)}`);
  return { ok: true, count: cur.accounts.length, fileName: path.basename(r.filePath) };
});

// Import en deux temps : choix et lecture du fichier (résumé des conflits),
// puis application du choix de l'utilisateur. Les comptes lus restent ICI
// (jamais renvoyés à l'interface avant application), liés à un jeton à usage unique.
let pendingImport = null;
handle('accounts:import-pick', async () => {
  pendingImport = null;
  const r = await dialog.showOpenDialog(mainWindow, {
    title: 'Importer des comptes', filters: JSON_FILTERS, properties: ['openFile']
  });
  if (r.canceled || !r.filePaths || r.filePaths.length === 0) return { ok: false, canceled: true };
  const filePath = r.filePaths[0];
  let text;
  try {
    const st = await fsp.stat(filePath);
    if (!st.isFile()) return { ok: false, error: 'unreadable' };
    if (st.size > accountsTransfer.MAX_IMPORT_CHARS * 4) return { ok: false, error: 'too_large' };
    text = await fsp.readFile(filePath, 'utf8');
  } catch (err) {
    console.warn('[accounts] fichier d\'import illisible :', err.code || err.message);
    return { ok: false, error: 'unreadable' };
  }
  const parsed = accountsTransfer.parseImport(text, accountsStore.importDeps());
  if (!parsed.ok) {
    console.warn('[accounts] import refusé :', parsed.error, parsed.detail || '');
    return { ok: false, error: parsed.error, detail: parsed.detail };
  }
  const cur = await accountsStore.currentList();
  if (!cur.ok) return { ok: false, error: cur.error };
  const token = require('crypto').randomBytes(16).toString('hex');
  // Règles de cooldown du fichier (1.12.0) : proposées à part, appliquées
  // seulement si l'utilisateur le choisit et que l'import des comptes réussit.
  const fileRules = parsed.cooldownRules ? parsed.cooldownRules.rules : null;
  let rulesSummary = null;
  if (fileRules) {
    const current = (await cooldownRulesStore.load()).rules;
    const ids = new Set([...Object.keys(current), ...Object.keys(fileRules)]);
    const changed = [...ids].filter(sid => !CD.sameRule(CD.ruleFor(sid, current), CD.ruleFor(sid, fileRules))).length;
    rulesSummary = { count: Object.keys(fileRules).length, changed, dropped: parsed.cooldownRules.dropped };
  }
  pendingImport = { token, accounts: parsed.accounts, rules: fileRules };
  const summary = accountsTransfer.summarize(accountsTransfer.planImport(cur.accounts, parsed.accounts));
  summary.cooldownRules = rulesSummary;
  return { ok: true, token, fileName: path.basename(filePath), summary };
});
handle('accounts:import-apply', async (token, mode, applyRules) => {
  const p = pendingImport;
  // Jeton unique : un second appel (ou un appel sans choix de fichier) est refusé.
  if (!p || typeof token !== 'string' || token !== p.token) return { ok: false, error: 'no_pending_import' };
  if (!accountsTransfer.MODES.includes(mode)) return { ok: false, error: 'mode invalide' };
  pendingImport = null;
  const res = await accountsStore.importAccounts(p.accounts, mode);
  if (res.ok) rememberStorageState({ status: 'ok', accounts: res.accounts, encrypted: res.encrypted });
  if (res.ok && applyRules === true && p.rules) {
    // Règles actuelles copiées dans backups/ avant d'être remplacées.
    const backup = await cooldownRulesStore.backupCopy('pre-import').catch(err => {
      console.warn('[cooldown-rules] copie avant import impossible :', err.code || err.message);
      return false;
    });
    const saved = backup === false ? { ok: false, error: 'sauvegarde impossible' } : await cooldownRulesStore.save(p.rules);
    res.cooldownRules = saved.ok ? { ok: true, rules: saved.rules, backupFile: backup } : { ok: false, error: saved.error };
    if (saved.ok) console.log(`[cooldown-rules] règles du fichier importées (${Object.keys(saved.rules).length})` + (backup ? ` ; sauvegarde : ${backup}` : ''));
  }
  return res;
});
handle('accounts:import-cancel', () => { pendingImport = null; return true; });

// Retour arrière vers la 1.0.4 (--revert-storage-migration) : plus pris en
// charge depuis la 1.10.0 (P5 bis), plus aucune page file:// ne pouvant écrire
// l'ancien localStorage. L'option est ignorée, on le dit, rien n'est modifié.
// Pour revenir à la 1.0.4 : passer par la 1.9.0.
const REVERT_RETIRED = {
  type: 'info',
  title: 'Retour au stockage 1.0.4',
  message: 'Le retour arrière vers la version 1.0.4 n\'est plus pris en charge par cette version.',
  detail: 'L\'option --revert-storage-migration est ignorée : vos comptes n\'ont pas été modifiés. '
    + 'Pour revenir à la 1.0.4, installez d\'abord la version 1.9.0 et relancez-la avec cette option.'
};
function warnRevertRetired(argv) {
  if (!Array.isArray(argv) || !argv.includes(accountsStore.REVERT_FLAG)) return;
  console.warn('[storage] --revert-storage-migration ignoré (plus pris en charge depuis la 1.10.0)');
  if (!mainWindow || mainWindow.isDestroyed()) return;
  dialog.showMessageBox(mainWindow, REVERT_RETIRED)
    .catch(err => console.warn('[storage] boîte de dialogue impossible :', err.message));
}

app.on('second-instance', (_event, argv) => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  warnRevertRetired(argv);
});

app.whenReady().then(() => {
  if (!gotSingleInstanceLock) return;
  // Profil neuf : crée tout de suite la clé de chiffrement, pour qu'elle soit
  // sur le disque avant le premier enregistrement (voir accounts-store.js).
  accountsStore.prepareKey().catch(err => console.warn('[accounts] préparation de la clé impossible :', err.message));
  // Interface servie en app:// (session par défaut = celle de la fenêtre principale).
  protocol.handle(appProtocol.APP_SCHEME, appProtocol.createAppProtocolHandler({
    appRoot: __dirname,
    readFile: fsp.readFile,
    log: (m) => console.warn(m)
  }));
  // Menu de l'application (1.13.0) : remplace celui d'Electron ; envoie des
  // commandes d'une liste fermée à l'interface (canal ui:command, sens unique).
  require('./app-menu').install({ Menu, getWindow: () => mainWindow, log: (m) => console.warn(m) });
  createWindow();
  let checkingTasks = false;
  const timer = setInterval(()=>{
    if (!checkingTasks && !quitWaitStarted && mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isLoading()) {
      checkingTasks = true;
      codeSpace.chat.studio.tick().catch(()=>{}).finally(()=>{ checkingTasks=false; });
    }
  },15000);
  timer.unref();
  app.once('will-quit',()=>clearInterval(timer));
  if (process.argv.includes(accountsStore.REVERT_FLAG)) {
    mainWindow.webContents.once('did-finish-load', () => warnRevertRetired(process.argv));
  }
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// Fermeture juste après une modification (ex. clic sur « Épuiser » puis
// fermeture de la fenêtre) : on laisse finir l'écriture des comptes. Délai
// maximal : un disque bloqué ne doit pas empêcher l'app de se fermer (une
// écriture interrompue laisse de toute façon l'ancienne version intacte).
const QUIT_WAIT_MAX_MS = 5000;
let quitWaitStarted = false;
app.on('will-quit', (event) => {
  if ((accountsStore.isIdle() && codeSpace.isIdle() && library.isIdle() && diagnostics.isFlushed()) || quitWaitStarted) return;
  quitWaitStarted = true;
  event.preventDefault();
  let timer;
  const timedOut = new Promise(resolve => {
    timer = setTimeout(() => {
      console.warn('[accounts] écriture toujours en cours après ' + QUIT_WAIT_MAX_MS + ' ms : fermeture quand même');
      resolve();
    }, QUIT_WAIT_MAX_MS);
  });
  const idle = Promise.all([accountsStore.whenIdle(), codeSpace.whenIdle(), library.whenIdle()]).then(() => diagnostics.whenFlushed());
  Promise.race([idle, timedOut]).finally(() => {
    clearTimeout(timer);
    app.quit();
  });
});
