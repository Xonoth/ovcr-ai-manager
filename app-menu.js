// ===== Menu de l'application (1.13.0) =====
//
// Remplace le menu par défaut d'Electron (dont « Recharger », Ctrl+R, qui
// rechargeait TOUTE l'interface, donc tous les panneaux). La barre est masquée
// (autoHideMenuBar : la touche Alt l'affiche) ; ses raccourcis restent actifs,
// y compris quand le clavier est dans le site d'un panneau.
//
// Sens unique : une entrée du menu envoie à l'interface le NOM d'une commande
// (canal « ui:command », webContents.send, fenêtre principale seulement). Le
// nom vient toujours de la liste fermée UI_COMMANDS ; l'interface n'envoie
// rien par ce canal et le preload rejette tout autre nom (app-preload.js
// recopie la liste, test/unit/app-menu.test.js vérifie qu'elles sont égales).
//
// Raccourcis choisis pour ne pas prendre ceux des sites : Ctrl+K (recherche
// de ChatGPT) et Ctrl+B (gras) restent aux sites quand le clavier y est ; le
// menu utilise Ctrl+Maj+K pour la palette. Ctrl+K et Ctrl+B marchent dans
// l'interface (renderer/palette.js, renderer/shortcuts.js) et sont seulement
// AFFICHÉS dans le menu (registerAccelerator: false).
//
// Module PUR (sans Electron) : main.js passe Menu et la fenêtre à install().

const CHANNEL = 'ui:command';

const UI_COMMANDS = Object.freeze([
  'palette', 'view-accounts', 'view-services', 'toggle-sidebar',
  'toggle-layout', 'switch-target', 'next-account', 'prev-account', 'reload-pane',
  'add-account', 'cooldown-rules', 'manage-services', 'export-accounts', 'import-accounts',
  'shortcuts', 'help', 'diagnostic'
]);

const SEP = Object.freeze({ type: 'separator' });

// send(nom) : envoie la commande à l'interface.
function buildTemplate(send) {
  // id : identifiant de l'entrée (unique) ; command : nom envoyé.
  const cmd = (id, label, accelerator, extra = {}) => ({
    id, label, ...(accelerator ? { accelerator } : {}), ...extra,
    click: () => send(extra.command || id)
  });
  return [
    {
      label: 'Comptes',
      submenu: [
        cmd('add-account', 'Ajouter un compte…'),
        cmd('cooldown-rules', 'Durées de cooldown…'),
        cmd('manage-services', 'Services affichés…'),
        SEP,
        cmd('export-accounts', 'Exporter les comptes…'),
        cmd('import-accounts', 'Importer des comptes…'),
        SEP,
        { role: 'quit', label: 'Quitter' }
      ]
    },
    {
      label: 'Édition',
      submenu: [
        { role: 'undo', label: 'Annuler' },
        { role: 'redo', label: 'Rétablir' },
        SEP,
        { role: 'cut', label: 'Couper' },
        { role: 'copy', label: 'Copier' },
        { role: 'paste', label: 'Coller' },
        { role: 'selectAll', label: 'Tout sélectionner' }
      ]
    },
    {
      label: 'Affichage',
      submenu: [
        cmd('palette', 'Rechercher un service, un compte ou une action…', 'CmdOrCtrl+Shift+K'),
        cmd('palette-ui', 'Rechercher (dans l\'interface)', 'CmdOrCtrl+K', { command: 'palette', registerAccelerator: false }),
        SEP,
        cmd('view-accounts', 'Barre des comptes : par compte', 'CmdOrCtrl+1'),
        cmd('view-services', 'Barre des comptes : par service', 'CmdOrCtrl+2'),
        cmd('toggle-sidebar', 'Afficher / masquer la barre des comptes', 'CmdOrCtrl+B', { registerAccelerator: false }),
        SEP,
        cmd('toggle-layout', 'Vue simple / vue scindée', 'CmdOrCtrl+Shift+S'),
        cmd('switch-target', 'Changer le panneau cible (vue scindée)', 'CmdOrCtrl+Tab'),
        cmd('next-account', 'Même service, compte suivant', 'Alt+Down'),
        cmd('prev-account', 'Même service, compte précédent', 'Alt+Up'),
        SEP,
        cmd('reload-pane', 'Recharger le panneau', 'F5'),
        // Ctrl+R recharge aussi le panneau (et non plus toute l'interface).
        cmd('reload-pane-ctrl-r', 'Recharger le panneau', 'CmdOrCtrl+R', { command: 'reload-pane', visible: false }),
        { id: 'reload-app', role: 'reload', label: 'Recharger l\'interface (tous les panneaux)', accelerator: 'CmdOrCtrl+Shift+R' },
        SEP,
        { role: 'resetZoom', label: 'Taille normale' },
        { role: 'zoomIn', label: 'Agrandir' },
        { role: 'zoomOut', label: 'Réduire' },
        SEP,
        { role: 'togglefullscreen', label: 'Plein écran' },
        { role: 'toggleDevTools', label: 'Outils de développement' }
      ]
    },
    {
      label: 'Aide',
      submenu: [
        cmd('shortcuts', 'Raccourcis clavier', 'F1'),
        cmd('help', 'Comprendre les IA disponibles'),
        cmd('diagnostic', 'Diagnostic')
      ]
    }
  ];
}

// Installe le menu. getWindow() : fenêtre principale (ou null).
function install({ Menu, getWindow, log = () => {} }) {
  const send = (name) => {
    if (!UI_COMMANDS.includes(name)) { log('[menu] commande inconnue ignorée : ' + String(name).slice(0, 40)); return false; }
    const win = getWindow();
    if (!win || win.isDestroyed()) return false;
    win.webContents.send(CHANNEL, name);
    return true;
  };
  const menu = Menu.buildFromTemplate(buildTemplate(send));
  Menu.setApplicationMenu(menu);
  return { menu, send };
}

module.exports = { CHANNEL, UI_COMMANDS, buildTemplate, install };
