// Intégration — parcours de base de l'interface (phase 3, P6 lot 0 : filet
// posé AVANT le découpage de renderer/app.js).
//
// Couvre ce qu'aucun autre scénario ne vérifiait : palette Ctrl+K, vue
// scindée et « Fermer le panneau 2 », repli des cartes (une, toutes,
// conservé au rechargement), ajout / modification / suppression d'un compte
// par les fenêtres, Échap, tableau de bord, largeurs de colonnes mémorisées.
// Les services sont servis par une fausse page locale (aucun réseau).

const path = require('path');
const fs = require('fs');
const { session } = require('electron');
const { scenario, plainEnvelope, sampleAccount } = require('./harness');

const SERVICE_COUNT = 14;

scenario('Interface : palette, vue scindée, repli, comptes, préférences', {
  seed(dir) {
    // services incomplets : complétés au démarrage (14 services par compte).
    fs.writeFileSync(path.join(dir, 'accounts.json'), plainEnvelope([sampleAccount(1), sampleAccount(2)]));
  }
}, async ({ win, js, check, waitFor, delay, consoleErrors }) => {
  const fakePage = () => new Response('<!doctype html><title>faux service</title><h1 id="ok">faux service local</h1>', { headers: { 'content-type': 'text/html' } });
  for (const p of ['profil_1', 'profil_2', 'profil_3', 'profil_test']) session.fromPartition('persist:' + p).protocol.handle('https', fakePage);

  const stored = async () => (await js('ovcr.accounts.load()')).accounts;
  const cmd = (name, extra = '') => js(`document.querySelector('[data-cmd="${name}"]${extra}').click(); true`);
  const action = (act, acc) => js(`document.querySelector('#accountsList [data-action="${act}"][data-acc="${acc}"]').click(); true`);
  const key = (k, mods = {}) => js(`document.dispatchEvent(new KeyboardEvent('keydown', ${JSON.stringify({ key: k, bubbles: true, ...mods })})); true`);
  const paneInfo = n => js(`(() => { const w = document.querySelector('#pane${n} webview'); return w ? w.getAttribute('partition') + ' ' + w.getAttribute('src') : null; })()`);
  const toasts = () => js('[...document.querySelectorAll(".toast")].map(t => t.textContent.trim())');
  const clearToasts = () => js('document.querySelectorAll(".toast").forEach(t => t.remove()); true');
  const collapsed = () => js('[...document.querySelectorAll("#accountsList .account-card")].map(c => c.classList.contains("collapsed"))');
  const reload = async () => {
    win.webContents.reload();
    await new Promise(r => win.webContents.once('did-finish-load', r));
    await waitFor(() => js('!!document.querySelector("#accountsList .account-card")'), 10000, 'rechargement');
  };
  const search = v => js(`(() => { const i = document.getElementById('paletteInput'); i.value = ${JSON.stringify(v)}; i.dispatchEvent(new Event('input')); return true; })()`);
  const setInput = (id, v) => js(`document.getElementById(${JSON.stringify(id)}).value = ${JSON.stringify(v)}; true`);

  // ===== Démarrage =====
  check('deux comptes affichés', await js('document.querySelectorAll("#accountsList .account-card").length') === 2);
  check('liste compacte : comptes repliés par défaut, une ligne chacun (1.13.0)', JSON.stringify(await collapsed()) === '[true,true]' && await js('[...document.querySelectorAll("#accountsList .account-card")].every(c => c.getBoundingClientRect().height <= 44)'));
  check('bouton global « Tout déplier »', await js('document.getElementById("btnToggleAllCards").textContent') === 'Tout déplier');
  check(`services complétés au démarrage (${SERVICE_COUNT} par compte)`, (await stored()).every(a => a.services.length === SERVICE_COUNT));
  check(`statistiques : 2 comptes actifs, ${2 * SERVICE_COUNT} services hors cooldown`, await js('document.getElementById("statActive").textContent + "/" + document.getElementById("statAvailable").textContent') === `2/${2 * SERVICE_COUNT}`);

  // ===== Palette Ctrl+K =====
  await key('k', { ctrlKey: true });
  check('Ctrl+K ouvre la palette', await js('document.getElementById("paletteOverlay").classList.contains("open")'));
  check('palette : un résultat par compte et par service, le 1er présélectionné',
    await js('document.querySelectorAll("#paletteResults .palette-item").length') === 2 * SERVICE_COUNT
    && await js('document.querySelectorAll("#paletteResults .palette-item.selected").length') === 1);
  await search('c2@exemple');
  const filtered = await js('[...document.querySelectorAll("#paletteResults .palette-item")].map(x => x.getAttribute("data-acc"))');
  check('palette : filtre par e-mail', filtered.length === SERVICE_COUNT && filtered.every(a => a === 'acc_2'), filtered);
  await search('aucun-compte-xyz');
  check('palette : aucun résultat pour un texte inconnu', await js('document.querySelectorAll("#paletteResults .palette-item").length') === 0);
  await search('compte 2');
  await key('Enter');
  await delay(200);
  check('palette : Entrée ouvre le service sélectionné dans le panneau 1', await paneInfo(1) === 'persist:profil_2 https://claude.ai/new', await paneInfo(1));
  check('palette : refermée après le choix', !(await js('document.getElementById("paletteOverlay").classList.contains("open")')));
  check('compte utilisé marqué actif', await js('!!document.querySelectorAll("#accountsList .account-card")[1].querySelector(".active-dot")'));
  check('toast « Claude ouvert avec Compte 2 »', (await toasts()).some(t => /Claude ouvert avec Compte 2/.test(t)));
  await key('k', { ctrlKey: true });
  await key('Escape');
  check('Échap referme la palette', !(await js('document.getElementById("paletteOverlay").classList.contains("open")')));
  // Clic sur un résultat (et non Entrée)
  await key('k', { ctrlKey: true });
  await search(''); // la palette garde la dernière recherche
  await js(`document.querySelector('#paletteResults .palette-item[data-acc="acc_1"][data-svc="gemini"]').click(); true`);
  await delay(200);
  check('palette : un clic ouvre le service choisi', await paneInfo(1) === 'persist:profil_1 https://gemini.google.com/app', await paneInfo(1));

  // ===== Vue scindée =====
  check('vue simple : panneau 2 caché, bouton « Fermer le panneau 2 » caché',
    !(await js('document.getElementById("pane2").classList.contains("active")')) && await js('document.getElementById("btnClosePane2").style.display === "none"'));
  await cmd('layout', '[data-layout="2"]');
  check('vue scindée : panneau 2 et séparateur affichés, bouton actif',
    await js('document.getElementById("pane2").classList.contains("active") && document.getElementById("resizerPane").style.display === "block" && document.querySelector(\'[data-cmd="layout"][data-layout="2"]\').classList.contains("active")'));
  check('vue scindée : panneau 2 vide désigné comme cible (surligné, « Le prochain service s\'ouvrira ici »)',
    await js('document.getElementById("pane2").classList.contains("is-target") && !document.getElementById("pane1").classList.contains("is-target") && getComputedStyle(document.querySelector("#pane2 .pane-empty__hint")).display !== "none"'));
  await action('open-service', 'acc_1');                     // 1er bouton de service : Claude
  await delay(200);
  check('vue scindée : le panneau 2 vide est servi en priorité', await paneInfo(2) === 'persist:profil_1 https://claude.ai/new' && await paneInfo(1) === 'persist:profil_1 https://gemini.google.com/app');
  check('vue scindée : bouton « Fermer le panneau 2 » de la barre caché (croix dans l\'en-tête du panneau)',
    await js('document.getElementById("btnClosePane2").style.display === "none" && document.querySelectorAll("#pane2 > .pane-head .pane-head__btn").length === 3'));
  check('deux panneaux pleins : le panneau 1 est la prochaine cible', await js('document.getElementById("pane1").classList.contains("is-target") && !document.getElementById("pane2").classList.contains("is-target")'));
  // Un clic sur l'en-tête du panneau 2 le désigne (1.13.0)
  await js('document.querySelector("#pane2 > .pane-head .pane-head__svc").click(); true');
  check('clic sur l\'en-tête du panneau 2 : il devient la cible', await js('document.getElementById("pane2").classList.contains("is-target") && !document.getElementById("pane1").classList.contains("is-target")'));
  await js(`document.querySelector('#accountsList [data-action="open-service"][data-acc="acc_2"][data-svc="perplexity"]').click(); true`);
  await delay(200);
  check('le service suivant s\'ouvre dans le panneau choisi (2), le panneau 1 est inchangé', /perplexity/.test(await paneInfo(2)) && /gemini/.test(await paneInfo(1)), [await paneInfo(1), await paneInfo(2)]);
  await js(`document.querySelector('#accountsList [data-action="open-service"][data-acc="acc_1"][data-svc="claude"]').click(); true`);
  await delay(200);
  check('puis l\'alternance reprend (panneau 1)', /claude/.test(await paneInfo(1)) && /perplexity/.test(await paneInfo(2)), [await paneInfo(1), await paneInfo(2)]);
  await js(`document.querySelector('#accountsList [data-action="open-service"][data-acc="acc_2"][data-svc="chatgpt"]').click(); true`);
  await delay(200);
  check('vue scindée : deux panneaux pleins -> alternance (panneau 2 remplacé)', await paneInfo(2) === 'persist:profil_2 https://chatgpt.com/' && /claude/.test(await paneInfo(1)), [await paneInfo(1), await paneInfo(2)]);
  // Ramène l'état attendu par la suite : ChatGPT (compte 2) en panneau 1, Claude en panneau 2.
  await js(`document.querySelector('#accountsList [data-action="open-service"][data-acc="acc_2"][data-svc="chatgpt"]').click(); true`);
  await delay(100);
  await js(`document.querySelector('#accountsList [data-action="open-service"][data-acc="acc_1"][data-svc="claude"]').click(); true`);
  await delay(200);
  check('panneau 1 : ChatGPT, panneau 2 : Claude', await paneInfo(1) === 'persist:profil_2 https://chatgpt.com/' && /claude/.test(await paneInfo(2)), [await paneInfo(1), await paneInfo(2)]);

  // ===== En-tête de panneau (1.13.0) =====
  const head = n => js(`(() => { const h = document.querySelector('#pane${n} > .pane-head'); if (!h) return null;
    const p = h.querySelector('.pane-head__cd');
    return { svc: h.querySelector('.pane-head__svc').textContent, acc: h.querySelector('.pane-head__acc').textContent, mail: h.querySelector('.pane-head__mail').textContent,
      pill: p.textContent, state: p.getAttribute('data-cd-state'), buttons: [...h.querySelectorAll('.pane-head__btn')].map(b => b.getAttribute('aria-label')),
      first: h === document.getElementById('pane${n}').firstElementChild, webviewInBody: !!document.querySelector('#pane${n} > .pane-body > webview') }; })()`);
  const h1 = await head(1);
  check('en-tête : service, compte, e-mail, pastille « libre »', h1 && h1.svc === 'ChatGPT' && h1.acc === 'Compte 2' && h1.mail === 'c2@exemple.test' && h1.pill === 'libre' && h1.state === 'unknown', h1);
  check('en-tête : recharger, ouvrir dans le navigateur, fermer', h1 && h1.buttons.length === 3 && /Recharger/.test(h1.buttons[0]) && /navigateur/.test(h1.buttons[1]) && /Fermer le panneau 1/.test(h1.buttons[2]), h1 && h1.buttons);
  check('en-tête au-dessus du corps (la webview est dans le corps)', h1 && h1.first && h1.webviewInBody, h1);
  // La pastille de l'en-tête suit la liste des comptes (marquer depuis la liste, puis annuler depuis l'en-tête en 2 clics).
  await js(`document.querySelector('#accountsList [data-action="toggle-cooldown"][data-acc="acc_2"][data-svc="chatgpt"]').click(); true`);
  check('cooldown marqué depuis la liste : pastille de l\'en-tête « ⏳ »', /^⏳ \d+h \d\dm$/.test((await head(1)).pill) && (await head(1)).state === 'active', await head(1));
  await js('document.querySelector("#pane1 > .pane-head .pane-head__cd").click(); true');
  check('1er clic sur la pastille de l\'en-tête : « Confirmer ? »', (await head(1)).pill === 'Confirmer ?');
  await js('document.querySelector("#pane1 > .pane-head .pane-head__cd").click(); true');
  check('2e clic : cooldown annulé, pastille « libre », compte enregistré', (await head(1)).pill === 'libre' && (await stored()).find(a => a.id === 'acc_2').cooldowns.chatgpt === 0);
  // « Recharger » : même webview (aucune recréation), page rechargée
  await js('document.querySelector("#pane1 webview").__marque = 1; true');
  await js('document.querySelector("#pane1 > .pane-head .pane-head__btn").click(); true');
  await delay(300);
  check('« Recharger » : même webview, même partition (rien n\'est recréé)', await js('document.querySelector("#pane1 webview").__marque === 1') && await paneInfo(1) === 'persist:profil_2 https://chatgpt.com/');
  await clearToasts();
  await js('document.querySelectorAll("#pane2 > .pane-head .pane-head__btn")[2].click(); true');
  await delay(100);
  check('croix de l\'en-tête du panneau 2 : panneau vidé, placeholder, bouton de la barre caché',
    await paneInfo(2) === null && await js('/Panneau 2 vide/.test(document.getElementById("pane2").textContent) && !document.querySelector("#pane2 > .pane-head") && document.getElementById("btnClosePane2").style.display === "none"'));
  await js(`document.querySelector('#accountsList [data-action="open-service"][data-acc="acc_2"][data-svc="grok"]').click(); true`);
  await delay(200);
  check('après fermeture : le service suivant remplit le panneau 2', await paneInfo(2) === 'persist:profil_2 https://grok.com/' && /chatgpt/.test(await paneInfo(1)));
  await cmd('layout', '[data-layout="1"]');
  check('retour en vue simple : panneau 2 caché, panneau 1 pleine largeur',
    await js('!document.getElementById("pane2").classList.contains("active") && document.getElementById("resizerPane").style.display === "none" && document.getElementById("pane1").style.flex.startsWith("1")'));
  check('vue simple : la webview du panneau 2 reste vivante (bouton « Fermer le panneau 2 » affiché)', await js('!!document.querySelector("#pane2 webview") && document.getElementById("btnClosePane2").style.display === ""'));
  check('vue simple : aucun panneau surligné', await js('!document.querySelector(".pane-wrapper.is-target")'));
  await clearToasts();
  await cmd('close-pane2');
  await delay(100);
  check('« Fermer le panneau 2 » (vue simple) : webview cachée détruite, placeholder, bouton caché',
    await paneInfo(2) === null && await js('/Panneau 2 vide/.test(document.getElementById("pane2").textContent) && document.getElementById("btnClosePane2").style.display === "none"'));
  check('toast « mémoire libérée »', (await toasts()).some(t => /Panneau 2 fermé/.test(t)));
  await action('open-service', 'acc_1');
  await delay(200);
  check('vue simple : un service s\'ouvre toujours dans le panneau 1', /persist:profil_1 https:\/\/claude/.test(await paneInfo(1)));

  // ===== Repli des cartes =====
  await action('toggle-collapse', 'acc_1');
  check('clic sur l\'en-tête : carte repliée', JSON.stringify(await collapsed()) === '[true,false]');
  check(`carte repliée : résumé « ${SERVICE_COUNT}/${SERVICE_COUNT} »`, await js('document.querySelector("#accountsList .account-card.collapsed .svc-summary").textContent') === `${SERVICE_COUNT}/${SERVICE_COUNT}`);
  await cmd('toggle-all-cards');
  check('« Tout replier » : il restait une carte dépliée -> tout replié', JSON.stringify(await collapsed()) === '[true,true]');
  check('bouton global orienté « tout déplier »', await js('document.getElementById("btnToggleAllCards").classList.contains("all-collapsed")'));
  await reload();
  check('repli conservé après rechargement', JSON.stringify(await collapsed()) === '[true,true]');
  await key('k', { ctrlKey: true });
  await js(`document.querySelector('#paletteResults .palette-item[data-acc="acc_2"]').click(); true`);
  await delay(200);
  check('ouvrir un service d\'une carte repliée la déplie', JSON.stringify(await collapsed()) === '[true,false]');
  await cmd('toggle-all-cards');
  await cmd('toggle-all-cards');
  check('« Tout replier » puis « Tout déplier »', JSON.stringify(await collapsed()) === '[false,false]' && !(await js('document.getElementById("btnToggleAllCards").classList.contains("all-collapsed")')));
  check('bouton global « Tout replier » quand un compte est déplié', await js('document.getElementById("btnToggleAllCards").textContent') === 'Tout replier');
  // Au clavier : Entrée sur l'en-tête d'un compte le replie, le focus reste dessus.
  await js(`document.querySelector('#accountsList [data-action="toggle-collapse"][data-acc="acc_2"]').focus(); true`);
  await js('document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); true');
  check('Entrée sur l\'en-tête : compte replié, focus conservé, aria-expanded à jour', JSON.stringify(await collapsed()) === '[false,true]'
    && await js('document.activeElement && document.activeElement.getAttribute("data-acc") === "acc_2" && document.activeElement.getAttribute("aria-expanded") === "false"'));
  check('ancienne clé « collapsed_accounts » jamais écrite (retour en 1.12.0 possible)', await js('localStorage.getItem("collapsed_accounts")') === null);

  // ===== Ajout d'un compte =====
  await cmd('add-account');
  check('« Ajouter » : fenêtre ouverte, titre, champs vides',
    await js('document.getElementById("accountModal").classList.contains("open") && document.getElementById("modalTitle").textContent === "Ajouter un compte" && document.getElementById("inputName").value === "" && document.getElementById("editId").value === ""'));
  check('profil proposé libre (profil_3)', await js('document.getElementById("inputProfile").value') === 'profil_3');
  await clearToasts();
  await cmd('save-account');
  check('champs vides : refusé', (await toasts()).some(t => /Remplissez tous les champs/.test(t)) && (await stored()).length === 2);
  await setInput('inputName', 'Nouveau <b>');
  await setInput('inputEmail', 'n@exemple.test');
  await setInput('inputProfile', 'profil_1');
  await clearToasts();
  await cmd('save-account');
  check('profil déjà pris : refusé (sessions partagées)', (await toasts()).some(t => /déjà utilisé/.test(t)) && (await stored()).length === 2);
  check('après un refus : la fenêtre reste ouverte', await js('document.getElementById("accountModal").classList.contains("open")'));
  await setInput('inputProfile', '  profil_3  ');
  await clearToasts();
  await cmd('save-account');
  await delay(300);
  const afterAdd = await stored();
  const added = afterAdd[2];
  check('compte ajouté et enregistré', afterAdd.length === 3 && added && added.name === 'Nouveau <b>' && added.profile === 'profil_3' && /^acc_\d+$/.test(added.id), added);
  check('nouveau compte : tous les services, aucun cooldown', added && added.services.length === SERVICE_COUNT && Object.values(added.cooldowns).every(v => v === 0));
  check('fenêtre refermée, toast « Compte ajouté »', !(await js('document.getElementById("accountModal").classList.contains("open")')) && (await toasts()).some(t => /Compte ajouté/.test(t)));
  check('nom affiché tel quel (HTML échappé)', await js('[...document.querySelectorAll(".account-name")].some(n => n.textContent.includes("Nouveau <b>")) && !document.querySelector(".account-name b")'));
  check('statistiques mises à jour (3 comptes)', await js('document.getElementById("statActive").textContent') === '3');
  check('nouveau compte affiché déplié', JSON.stringify(await collapsed()) === '[false,true,false]' && JSON.parse(await js('localStorage.getItem("expanded_accounts")')).includes(added.id));

  // ===== Modification =====
  await action('edit', 'acc_2');
  check('« Modifier » : fenêtre préremplie',
    await js('document.getElementById("modalTitle").textContent === "Modifier le compte" && document.getElementById("inputName").value === "Compte 2" && document.getElementById("inputProfile").value === "profil_2"'));
  await setInput('inputName', 'Compte deux');
  await cmd('save-account');
  await delay(300);
  const edited = (await stored()).find(a => a.id === 'acc_2');
  check('modification enregistrée (nom), profil et cooldowns conservés', edited.name === 'Compte deux' && edited.profile === 'profil_2' && Object.keys(edited.cooldowns).length === SERVICE_COUNT, edited);
  await action('edit', 'acc_2');
  await key('Escape');
  check('Échap referme la fenêtre du compte', !(await js('document.getElementById("accountModal").classList.contains("open")')));
  await cmd('close-modal');

  // ===== Suppression =====
  await action('delete', added.id);
  check('« Supprimer » : confirmation avec nom et e-mail',
    await js('document.getElementById("deleteModal").classList.contains("open") && /Nouveau <b>/.test(document.getElementById("deleteDesc").textContent) && /n@exemple\\.test/.test(document.getElementById("deleteDesc").textContent)'));
  await cmd('close-delete');
  check('« Annuler » : rien supprimé', !(await js('document.getElementById("deleteModal").classList.contains("open")')) && (await stored()).length === 3);
  await action('delete', added.id);
  await clearToasts();
  await cmd('confirm-delete');
  await delay(300);
  check('suppression enregistrée', (await stored()).map(a => a.id).join() === 'acc_1,acc_2');
  check('fenêtre refermée, toast « Compte supprimé »', !(await js('document.getElementById("deleteModal").classList.contains("open")')) && (await toasts()).some(t => /Compte supprimé/.test(t)));
  check('comptes dépliés : le compte supprimé est purgé', JSON.parse(await js('localStorage.getItem("expanded_accounts")')).join() === 'acc_1', await js('localStorage.getItem("expanded_accounts")'));

  // ===== Menu « … » (1.13.0) =====
  const menuOpen = () => js('!document.getElementById("moreMenu").hidden && document.getElementById("btnMore").getAttribute("aria-expanded") === "true"');
  check('menu « … » fermé au départ', !(await menuOpen()));
  await cmd('toggle-menu');
  check('menu « … » ouvert, focus sur la 1re entrée', await menuOpen() && await js('document.activeElement === document.querySelector("#moreMenu .menu__item")'));
  const entries = await js('[...document.querySelectorAll("#moreMenu .menu__item")].map(b => b.getAttribute("data-cmd") + "|" + b.querySelector(".menu__txt").firstChild.textContent.trim())');
  check('menu : durées, services affichés, export, import, diagnostic, raccourcis, autorisations, avec libellés', JSON.stringify(entries.map(e => e.split('|')[0])) === JSON.stringify(['cooldown-rules', 'manage-services', 'export-accounts', 'import-accounts', 'open-diagnostic', 'open-shortcuts', 'reset-permissions']) && entries.every(e => e.split('|')[1].length > 5), entries);
  await js('document.querySelector("#moreMenu").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })); true');
  check('menu : flèche bas -> entrée suivante', await js('document.activeElement && document.activeElement.id === "btnManageServices"'));
  await js('document.querySelector("#moreMenu").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true })); document.querySelector("#moreMenu").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true })); true');
  check('menu : flèche haut depuis la 1re entrée -> dernière', await js('document.activeElement && document.activeElement.getAttribute("data-cmd") === "reset-permissions"'));
  await key('Escape');
  check('Échap referme le menu', !(await menuOpen()));
  await cmd('toggle-menu');
  await js('document.body.click(); true');
  check('clic ailleurs : menu refermé', !(await menuOpen()));
  await cmd('toggle-menu');
  await js('document.querySelector(\'#moreMenu [data-cmd="open-diagnostic"]\').click(); true');
  check('« Diagnostic » : menu refermé, aide ouverte sur le diagnostic', !(await menuOpen()) && await js('document.getElementById("helpModal").classList.contains("open") && !document.getElementById("diagPanel").hidden && document.getElementById("helpList").hidden'));
  await cmd('close-help');
  check('barre du haut : libellés Simple, Scindée, Historique, Espace Code, Éditeur, Fichiers, Aide', JSON.stringify(await js('[...document.querySelectorAll(".workspace-header .tb__lbl")].map(l => l.textContent)')) === JSON.stringify(['Fermer le panneau 2', 'Simple', 'Scindée', 'Historique', 'Espace Code', 'Éditeur', 'Fichiers', 'Aide']));
  await cmd('open-palette');
  check('bouton de recherche de la barre : palette ouverte', await js('document.getElementById("paletteOverlay").classList.contains("open") && document.activeElement === document.getElementById("paletteInput")'));
  await key('Escape');

  // ===== Tableau de bord, explorateur =====
  await cmd('toggle-dashboard');
  check('tableau de bord réduit, bouton pour le rouvrir', await js('document.getElementById("dashboard").classList.contains("collapsed") && document.getElementById("btnShowDashboard").style.display === "flex"'));
  await js('document.getElementById("btnShowDashboard").click(); true');
  check('tableau de bord rouvert', await js('!document.getElementById("dashboard").classList.contains("collapsed") && document.getElementById("btnShowDashboard").style.display === "none"'));

  // ===== Largeurs de colonnes =====
  // Les bornes des séparateurs dépendent de la largeur de la fenêtre. Sur un
  // petit écran (machine de CI de GitHub : 1024 px), Windows réduit la fenêtre
  // de 1400 px et l'éditeur est déjà à sa largeur maximale : on dézoome alors
  // l'interface pour retrouver 1400 px CSS (les événements sont en px CSS).
  const vw = await js('window.innerWidth');
  if (vw < 1380) {
    console.log(`  · fenêtre de ${vw} px de large (écran ${JSON.stringify(require('electron').screen.getPrimaryDisplay().workAreaSize)}) : zoom ${(vw / 1400).toFixed(2)}`);
    win.webContents.setZoomFactor(vw / 1400);
    await waitFor(() => js('window.innerWidth >= 1380'), 5000, 'zoom appliqué');
  }
  await cmd('toggle-ide');
  await cmd('toggle-explorer');
  await delay(300);
  check('boutons « Éditeur » et « Fichiers » enfoncés', await js('document.getElementById("btnToggleIde").getAttribute("aria-pressed") === "true" && document.getElementById("btnToggleExplorer").getAttribute("aria-pressed") === "true"'));
  const drag = (id, dx) => js(`(() => {
    const r = document.getElementById(${JSON.stringify(id)}), b = r.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + 20;
    r.dispatchEvent(new MouseEvent('mousedown', { clientX: x, clientY: y, bubbles: true }));
    const dragging = r.classList.contains('dragging') && document.getElementById('resizeOverlay').classList.contains('active');
    document.dispatchEvent(new MouseEvent('mousemove', { clientX: x + ${dx}, clientY: y, bubbles: true }));
    document.dispatchEvent(new MouseEvent('mouseup', { clientX: x + ${dx}, clientY: y, bubbles: true }));
    return dragging && !r.classList.contains('dragging') && !document.getElementById('resizeOverlay').classList.contains('active');
  })()`);
  const ideW0 = await js('document.getElementById("idePanel").getBoundingClientRect().width');
  check('séparateur éditeur : glisser (état « en cours » puis relâché)', await drag('resizerIde', 60));
  const ideW1 = await js('document.getElementById("idePanel").getBoundingClientRect().width');
  check('éditeur élargi de 60 px', Math.abs(ideW1 - ideW0 - 60) <= 1, [ideW0, ideW1]);
  check('largeur de l\'éditeur mémorisée', await js('localStorage.getItem("ide_w")') === Math.round(ideW1) + 'px', await js('localStorage.getItem("ide_w")'));
  await drag('resizerExplorer', -5000);
  check('explorateur : largeur minimale respectée (120 px) et mémorisée',
    await js('localStorage.getItem("explorer_w")') === '120px', await js('localStorage.getItem("explorer_w")'));
  await js('localStorage.setItem("explorer_w", "n\'importe quoi"); true');
  await reload();
  check('après rechargement : largeur de l\'éditeur restaurée', await js('document.getElementById("idePanel").style.flex') === `0 0 ${Math.round(ideW1)}px`, await js('document.getElementById("idePanel").style.flex'));
  check('largeur invalide ignorée (valeur par défaut)', await js('document.getElementById("fileExplorer").style.flex') === '');

  check('aucune erreur dans la console de l\'interface', consoleErrors.length === 0, consoleErrors);
});
