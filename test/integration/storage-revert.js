// Intégration — option --revert-storage-migration (retour arrière vers le
// stockage de la 1.0.4) : plus prise en charge depuis la 1.10.0 (phase 3,
// P5 bis), plus aucune page file:// ne pouvant écrire l'ancien localStorage.
// Lancement simulé avec l'option (ajoutée à process.argv avant le chargement
// de main.js) : un message d'information, un démarrage normal, rien de modifié.
// La boîte d'information du main et app.quit() sont remplacées pendant le
// test (aucune fenêtre native, le banc d'essai garde la main).

const path = require('path');
const fs = require('fs');
const { app, dialog } = require('electron');
const { scenario, plainEnvelope, sampleAccount, waitFor, openOldFilePage } = require('./harness');

const calls = { dialog: [], quit: 0 };
function fakeQuitAndDialog() {
  dialog.showMessageBox = async (...args) => { calls.dialog.push(args[args.length - 1]); return { response: 0 }; };
  app.quit = () => { calls.quit++; };
}

scenario('Retour arrière 1.0.4 demandé : plus pris en charge, démarrage normal, rien de modifié', {
  seed(dir) {
    process.argv.push('--revert-storage-migration');
    fs.writeFileSync(path.join(dir, 'accounts.json'), plainEnvelope([sampleAccount(1), sampleAccount(2)]));
  },
  beforeWindow: fakeQuitAndDialog
}, async ({ js, check, userData, delay, consoleErrors, tmp }) => {
  await waitFor(() => calls.dialog.length > 0, 5000, 'message').catch(() => false);
  const box = calls.dialog[0] || {};
  check('un message d\'information, une seule fois', calls.dialog.length === 1 && box.type === 'info', calls.dialog.length);
  check('message : plus pris en charge, passer par la 1.9.0, comptes non modifiés',
    /plus pris en charge/.test(box.message || '') && /1\.9\.0/.test(box.detail || '') && /pas été modifiés/.test(box.detail || ''), box);
  check('démarrage normal : les 2 comptes affichés', await js('document.querySelectorAll("#accountsList .account-card").length') === 2);
  check('écritures possibles (pas de mode protégé)', await js('!document.querySelector("#storageBanner:not([hidden])") && OVCR.state.storageWritable === true'));
  check('préférences initialisées', await js('localStorage.getItem("prefs_schema") === "1"'));
  await delay(500);
  check('aucune fermeture demandée', calls.quit === 0, calls.quit);
  const files = fs.readdirSync(userData);
  check('fichiers de comptes en place, rien mis de côté', files.includes('accounts.json') && !files.some(f => /reverted/.test(f)), files);
  check('comptes intacts', (await js('ovcr.accounts.load()')).accounts.map(a => a.id).join() === 'acc_1,acc_2');
  // Rien écrit dans l'ancien localStorage file:// (là où la 1.0.4 les cherchait).
  const old = await openOldFilePage(tmp);
  check('rien écrit au format 1.0.4 dans le localStorage file://', await old.js('localStorage.getItem("ai_accounts") === null && localStorage.getItem("ai_accounts_backup") === null'));
  old.close();
  const log = fs.readFileSync(path.join(userData, 'logs', 'ovcr.log'), 'utf8');
  check('option ignorée, tracée dans le journal', /--revert-storage-migration ignoré/.test(log));
  check('aucune erreur dans la console de l\'interface', consoleErrors.length === 0, consoleErrors);
});
