// Intégration — profil d'une version servie en file:// (<= 1.8.0) qui n'est
// jamais passé par la 1.9.0 (phase 3, P5 bis). Depuis la 1.10.0, plus de pont
// vers l'ancien localStorage file:// : ses préférences d'affichage ne sont
// plus reprises (préférences par défaut), et rien n'y est lu ni écrit.
// (En développement, le fuse GrantFileProtocolExtraPrivileges est encore
// actif : la page « ancienne interface » du test peut toujours y écrire.)

const path = require('path');
const fs = require('fs');
const { BrowserWindow, session } = require('electron');
const { scenario, plainEnvelope, sampleAccount, openOldFilePage } = require('./harness');

const seed = (dir) => fs.writeFileSync(path.join(dir, 'accounts.json'), plainEnvelope([sampleAccount(1), sampleAccount(2)]));
const collapsed = (js) => js('[...document.querySelectorAll("#accountsList .account-card")].map(c => c.classList.contains("collapsed"))');

let windowsCreated = 0;
scenario('Profil 1.8.0 sans passage par la 1.9.0 : préférences par défaut, ancien localStorage ignoré', {
  seed,
  beforeWindow() {
    const { app } = require('electron');
    app.on('browser-window-created', () => { windowsCreated++; });
  }
}, async ({ win, js, check, tmp, waitFor, consoleErrors }) => {
  // Profil 1.8.0 : préférences dans le localStorage file://, rien en app://.
  const old = await openOldFilePage(tmp);
  await old.js(`localStorage.setItem('prefs_schema', '1'); localStorage.setItem('ide_w', '345px');
    localStorage.setItem('explorer_w', '150px'); localStorage.setItem('collapsed_accounts', '["acc_1"]'); true`);
  await session.defaultSession.flushStorageData();
  await js('localStorage.clear(); true');
  const before = windowsCreated;
  win.webContents.reload();
  await new Promise(r => win.webContents.once('did-finish-load', r));
  await waitFor(() => js('!!document.querySelector("#accountsList > *")'), 10000, 'rendu de la liste');

  check('aucune fenêtre ouverte au démarrage (plus de pont file://)', windowsCreated === before && BrowserWindow.getAllWindows().length === 2,
    { created: windowsCreated - before, all: BrowserWindow.getAllWindows().length });
  check('préférences par défaut : seule leur version est écrite', await js('JSON.stringify(Object.keys(localStorage))') === '["prefs_schema"]', await js('JSON.stringify(Object.keys(localStorage))'));
  check('largeur de l\'éditeur non reprise', await js('document.getElementById("idePanel").style.flex') !== '0 0 345px', await js('document.getElementById("idePanel").style.flex'));
  check('largeur de l\'explorateur non reprise', await js('document.getElementById("fileExplorer").style.flex') !== '0 0 150px', await js('document.getElementById("fileExplorer").style.flex'));
  // Défaut depuis la 1.13.0 : comptes repliés (liste compacte), quel que soit l'ancien repli.
  check('repli des cartes non repris (défaut : tout replié)', JSON.stringify(await collapsed(js)) === '[true,true]', await collapsed(js));
  check('comptes affichés, écritures possibles', await js('document.querySelectorAll(".account-card").length === 2 && OVCR.state.storageWritable === true && !document.querySelector("#storageBanner:not([hidden])")'));
  check('ancienne copie file:// intacte (rien lu ni effacé)', await old.js('localStorage.getItem("ide_w") === "345px" && localStorage.getItem("collapsed_accounts") === \'["acc_1"]\''));
  old.close();
  check('aucune erreur dans la console de l\'interface', consoleErrors.length === 0, consoleErrors);
});
