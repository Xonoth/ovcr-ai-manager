// ===== Preload de la fenêtre hôte (interface de l'app) =====
//
// La page tourne SANS Node.js (nodeIntegration: false), dans un monde isolé
// (contextIsolation: true) et sandboxée. Ce preload est le seul pont vers le
// processus principal : il expose sous window.ovcr une liste FERMÉE de
// méthodes, une par opération. Jamais d'ipcRenderer, de require, de process,
// ni de fonction « envoyer sur n'importe quel canal ».
//
// Les paramètres sont transmis tels quels : c'est le processus principal qui
// les valide (types, chemins, tailles) et qui vérifie que l'appel vient bien
// de la page locale de l'app. Aucun contrôle fait ici n'est considéré suffisant.

const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel) => (...args) => ipcRenderer.invoke(channel, ...args);

// Commandes du menu de l'application (1.13.0, app-menu.js) : SENS UNIQUE,
// du processus principal vers l'interface. Liste fermée recopiée
// d'app-menu.js (le preload sandboxé ne peut pas le charger) ; égalité
// vérifiée par test/unit/app-menu.test.js. Un seul abonné, et l'interface
// ne reçoit que le nom (jamais l'objet événement d'IPC).
const UI_COMMANDS = [
  'palette', 'view-accounts', 'view-services', 'toggle-sidebar',
  'toggle-layout', 'switch-target', 'next-account', 'prev-account', 'reload-pane',
  'add-account', 'cooldown-rules', 'manage-services', 'export-accounts', 'import-accounts',
  'shortcuts', 'help', 'diagnostic'
];
let uiSubscribed = false;
function onUiCommand(callback) {
  if (typeof callback !== 'function' || uiSubscribed) return false;
  uiSubscribed = true;
  ipcRenderer.on('ui:command', (_event, name) => {
    if (typeof name === 'string' && UI_COMMANDS.includes(name)) callback(name);
  });
  return true;
}

contextBridge.exposeInMainWorld('ovcr', {
  files: {
    // Boîte « Choisir un dossier » ; renvoie le chemin choisi (ou null).
    selectFolder: invoke('files:select-folder'),
    listDirectory: invoke('files:list-directory'),
    readFile: invoke('files:read'),
    saveFile: invoke('files:save')
  },
  accounts: {
    load: invoke('accounts:load'),
    save: invoke('accounts:save'),
    restoreBackup: invoke('accounts:restore-backup'),
    // Profil 1.0.4 jamais migré (load() : « legacy_pending ») : continuer
    // sans ces comptes, après confirmation de l'utilisateur.
    skipLegacy: invoke('accounts:skip-legacy'),
    // Export / import (boîtes de dialogue ouvertes par le main ; aucun chemin
    // ne transite par l'interface). importPick renvoie un résumé et un jeton,
    // importApply(jeton, 'skip' | 'replace' | 'copy', reprendreLesRègles)
    // applique le choix.
    exportToFile: invoke('accounts:export'),
    importPick: invoke('accounts:import-pick'),
    importApply: invoke('accounts:import-apply'),
    importCancel: invoke('accounts:import-cancel')
  },
  // Règles de cooldown choisies par l'utilisateur (1.12.0) : load() ->
  // { status, rules } ; save({ sid: règle }) -> { ok, rules } (validé par le main).
  cooldownRules: {
    load: invoke('cooldown-rules:load'),
    save: invoke('cooldown-rules:save')
  },
  sitePermissions: {
    reset: invoke('site-permissions:reset')
  },
  services: {
    // Ouvre l'adresse d'un service (https, liste blanche vérifiée côté main)
    // dans le navigateur système.
    openInBrowser: invoke('services:open-in-browser')
  },
  ui: {
    onCommand: onUiCommand
  },
  diag: {
    // { level: 'info'|'warn'|'error', message, stack } — expurgé et limité côté main.
    report: invoke('diag:report'),
    get: invoke('diag:get'),
    openLogs: invoke('diag:open-logs')
  }
});
