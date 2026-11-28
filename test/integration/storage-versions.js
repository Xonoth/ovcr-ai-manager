// Intégration — versions des données, interface comprise.
// OVCR_SCENARIO=legacy : profil 1.0.4 jamais passé par la 1.9.0 (phase 3
//                        P5 bis) -> mode protégé, « continuer sans eux ».
// OVCR_SCENARIO=newer  : fichier écrit par une version plus récente -> lecture seule.

const path = require('path');
const fs = require('fs');
const { session } = require('electron');
const { scenario, plainEnvelope, sampleAccount, openOldFilePage } = require('./harness');
const fx = require('../fixtures/legacy-1.0.4');

const mode = process.env.OVCR_SCENARIO || 'legacy';

if (mode === 'legacy') {
  scenario('Versions : profil 1.0.4 jamais migré -> mode protégé, « continuer sans eux »', {}, async ({ win, js, check, userData, waitFor, consoleErrors, tmp }) => {
    // État d'un profil 1.0.4 : comptes dans le localStorage de l'origine
    // file:// (l'interface 1.0.4 était une page file://), aucun fichier de
    // comptes, rien dans le localStorage de app://ovcr.
    const old = await openOldFilePage(tmp);
    await old.js(`localStorage.setItem('ai_accounts', ${JSON.stringify(fx.ai_accounts)});
              localStorage.setItem('ai_accounts_backup', ${JSON.stringify(fx.ai_accounts_backup)}); true`);
    await session.defaultSession.flushStorageData();
    await js('localStorage.clear(); true');
    const reload = async () => {
      win.webContents.reload();
      await new Promise(r => win.webContents.once('did-finish-load', r));
      await waitFor(() => js('!!document.querySelector("#accountsList > *")'), 10000, 'rendu de la liste');
    };
    await reload();
    const banner = () => js('(() => { const b = document.querySelector("#storageBanner:not([hidden])"); return b ? { text: b.textContent, buttons: [...b.querySelectorAll("button")].map(x => x.textContent) } : null; })()');
    const click = label => js(`[...document.querySelectorAll("#storageBanner button")].find(b => b.textContent === ${JSON.stringify(label)}).click(); true`);

    const b1 = await banner();
    check('bandeau : comptes 1.0.4 trouvés, lancer d\'abord la 1.9.0', !!b1 && /1\.0\.4/.test(b1.text) && /1\.9\.0/.test(b1.text), b1);
    check('bandeau : un seul bouton « Continuer sans eux… »', !!b1 && JSON.stringify(b1.buttons) === '["Continuer sans eux…"]', b1 && b1.buttons);
    check('statut renvoyé par le main : legacy_pending', (await js('ovcr.accounts.load()')).status === 'legacy_pending');
    check('liste vide, modifications désactivées', await js('document.querySelectorAll(".account-card").length === 0 && OVCR.state.storageWritable === false'));
    const saved = await js(`ovcr.accounts.save([{ id: 'acc_x', name: 'X', email: 'x@exemple.test', profile: 'profil_x', services: ['claude'], cooldowns: { claude: 0 } }])`);
    check('enregistrement refusé aussi par le main (défense en profondeur)', saved && saved.ok === false && saved.error === 'legacy_pending', saved);
    check('aucun fichier de comptes créé', !fs.existsSync(path.join(userData, 'accounts.json')) && !fs.existsSync(path.join(userData, 'accounts.json.bak')) && !fs.existsSync(path.join(userData, 'backups')));

    // Confirmation en deux temps ; « Annuler » revient au premier bandeau.
    await click('Continuer sans eux…');
    const b2 = await banner();
    check('confirmation : la 1.9.0 ne pourra plus les reprendre', !!b2 && /ne pourra plus/.test(b2.text) && JSON.stringify(b2.buttons) === '["Oui, continuer sans eux","Annuler"]', b2);
    await click('Annuler');
    const b3 = await banner();
    check('« Annuler » : retour au premier bandeau, toujours bloqué', !!b3 && b3.text === b1.text && await js('OVCR.state.storageWritable === false'), b3);
    await click('Continuer sans eux…');
    await click('Oui, continuer sans eux');
    await waitFor(() => js('OVCR.state.storageWritable === true'), 5000, 'déblocage').catch(() => false);
    check('« Oui » : bandeau fermé, modifications possibles', await js('OVCR.state.storageWritable === true && !document.querySelector("#storageBanner:not([hidden])")'));
    const saved2 = await js(`ovcr.accounts.save([{ id: 'acc_x', name: 'X', email: 'x@exemple.test', profile: 'profil_x', services: ['claude'], cooldowns: { claude: 0 } }])`);
    check('enregistrement accepté, accounts.json créé', saved2 && saved2.ok === true && fs.existsSync(path.join(userData, 'accounts.json')), saved2);

    // Lancement suivant : accounts.json existe, la question ne se pose plus.
    await reload();
    check('relance : aucun bandeau, le compte ajouté est là', await js('!document.querySelector("#storageBanner:not([hidden])") && document.querySelectorAll(".account-card").length === 1'));
    check('ancienne copie file:// jamais lue ni effacée', await old.js('localStorage.getItem("ai_accounts")') === fx.ai_accounts && await old.js('localStorage.getItem("ai_accounts_backup")') === fx.ai_accounts_backup);
    check('aucune copie des comptes dans le localStorage de app://', await js('localStorage.getItem("ai_accounts") === null && localStorage.getItem("ai_accounts_backup") === null'));
    old.close();
    const log = fs.readFileSync(path.join(userData, 'logs', 'ovcr.log'), 'utf8');
    check('détection et choix tracés dans le journal', /1\.0\.4 non migrés détectés/.test(log) && /continuer sans eux/.test(log));
    check('aucune erreur dans la console de l\'interface', consoleErrors.length === 0, consoleErrors);
  });
} else {
  let original;
  scenario('Versions : données d\'une version plus récente -> lecture seule', {
    seed(dir) {
      const e = JSON.parse(plainEnvelope([sampleAccount(1, { champFutur: 'x' })]));
      fs.writeFileSync(path.join(dir, 'accounts.json'), JSON.stringify({ ...e, schema: 99 }));
      original = fs.readFileSync(path.join(dir, 'accounts.json'), 'utf8');
    }
  }, async ({ js, check, userData, waitFor, delay }) => {
    await waitFor(() => js('!!document.querySelector("#storageBanner:not([hidden])")'), 5000, 'bandeau');
    check('bandeau « version plus récente » affiché', /plus récente/.test(await js('document.querySelector("#storageBanner").textContent')));
    check('comptes affichés quand même', await js('document.querySelectorAll(".account-card").length === 1'));
    await js(`toggleCooldown('acc_1', 'claude'); true`);
    await delay(400);
    check('modification refusée (cooldown inchangé)', await js('!document.querySelector(".cooldown-btn.active")'));
    check('fichier jamais réécrit', fs.readFileSync(path.join(userData, 'accounts.json'), 'utf8') === original);
  });
}
