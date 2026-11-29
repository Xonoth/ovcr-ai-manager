// Intégration — menu de l'application et raccourcis « partout » (1.13.0).
//
// Barre de menu masquée (Alt l'affiche), menu de l'app à la place de celui
// d'Electron, chaque entrée exécutée dans l'interface (canal ui:command, sens
// unique, liste fermée), garde-fous (saisie, fenêtre ouverte), noms inconnus
// ignorés. Vraies touches (sendInputEvent, sans prendre le focus) : dans
// l'interface ET dans le site d'un panneau. Ctrl+R / F5 rechargent le
// panneau, plus jamais toute l'interface.
// Les services sont servis par une fausse page locale (aucun réseau).

const path = require('path');
const fs = require('fs');
const { session, Menu, webContents } = require('electron');
const { scenario, plainEnvelope, sampleAccount } = require('./harness');

const NOW = Date.now();
const H = 3600 * 1000;
const ALL = ['claude', 'chatgpt', 'gemini', 'zeta', 'perplexity', 'grok', 'leonardo', 'suno', 'meshy', 'aistudio', 'qwen', 'deepseek', 'ideogram', 'elevenlabs'];
const zero = () => Object.fromEntries(ALL.map(s => [s, 0]));

scenario('Menu de l\'application et raccourcis partout', {
  seed(dir) {
    fs.writeFileSync(path.join(dir, 'accounts.json'), plainEnvelope([
      sampleAccount(1, { services: ALL, cooldowns: { ...zero(), claude: NOW + 2 * H }, cooldownStarts: { claude: NOW - 3 * H } }),
      sampleAccount(2, { services: ALL, cooldowns: zero() }),
      sampleAccount(3, { services: ALL, cooldowns: { ...zero(), chatgpt: NOW + 5 * H }, cooldownStarts: { chatgpt: NOW - H } }),
      sampleAccount(4, { services: ALL, cooldowns: zero() })
    ]));
    fs.writeFileSync(path.join(dir, 'cooldown-rules.json'), JSON.stringify({ format: 'ovcr-cooldown-rules', version: 1, rules: {} }));
  }
}, async ({ win, js, check, delay, waitFor, consoleErrors }) => {
  const fakePage = () => new Response('<!doctype html><title>faux service</title><h1 id="ok">faux service local</h1><input id="champ">', { headers: { 'content-type': 'text/html' } });
  for (const p of ['profil_1', 'profil_2', 'profil_3', 'profil_4']) session.fromPartition('persist:' + p).protocol.handle('https', fakePage);

  const menu = Menu.getApplicationMenu();
  const item = id => menu && menu.getMenuItemById(id);
  const click = async id => { item(id).click(); await delay(150); };
  const pane = n => js(`(() => { const w = document.querySelector('#pane${n} webview'); return w ? w.getAttribute('partition').replace('persist:', '') + ' ' + document.getElementById('pane${n}').dataset.svc : null; })()`);
  const open = sel => js(`document.querySelector(${JSON.stringify(sel)}).classList.contains("open")`);
  const escape = () => js('document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); true');
  // Vraie touche (comme le clavier), à la page de l'interface ou d'un site.
  const press = async (wc, keyCode, modifiers = []) => {
    // rawKeyDown : ce qu'envoie un vrai clavier sous Windows (keyDown seul ne
    // passe pas par les raccourcis du menu).
    wc.sendInputEvent({ type: 'rawKeyDown', keyCode, modifiers });
    wc.sendInputEvent({ type: 'keyUp', keyCode, modifiers });
    await delay(250);
  };
  // Panneau rechargé : la page du site recommence à charger.
  const guestOf = async n => {
    const id = await js(`document.querySelector('#pane${n} webview').getWebContentsId()`);
    return webContents.fromId(id);
  };
  const reloads = (guest) => { let n = 0; guest.on('did-start-loading', () => { n++; }); return () => n; };

  // ===== Menu et barre =====
  check('menu de l\'application posé (plus celui d\'Electron)', !!menu && !!item('palette') && !!item('reload-pane') && !!item('shortcuts'));
  check('barre de menu masquée automatiquement (Alt l\'affiche)', win.isMenuBarAutoHide() === true && win.isMenuBarVisible() === false);
  const labels = menu.items.map(m => m.label);
  check('menus en français : Comptes, Édition, Affichage, Aide', JSON.stringify(labels) === JSON.stringify(['Comptes', 'Édition', 'Affichage', 'Aide']), labels);

  // ===== Chaque entrée agit dans l'interface =====
  await click('palette');
  check('« Rechercher » : palette ouverte, champ actif', await open('#paletteOverlay') && await js('document.activeElement === document.getElementById("paletteInput")'));
  await escape();
  await click('view-services');
  check('« Par service » : vue Services', await js('!document.getElementById("servicesList").hidden'));
  await click('view-accounts');
  check('« Par compte » : vue Comptes', await js('!document.getElementById("accountsList").hidden'));
  await click('toggle-sidebar');
  check('« Afficher / masquer la barre » : barre masquée', await js('document.getElementById("dashboard").classList.contains("collapsed")'));
  await click('toggle-sidebar');
  await click('toggle-layout');
  check('« Vue simple / scindée » : vue scindée', await js('OVCR.state.layoutMode') === 2);
  await js('openService("acc_1", "chatgpt"); openService("acc_2", "chatgpt"); true');
  await delay(300);
  check('deux panneaux ouverts (ChatGPT, comptes 1 et 2)', await pane(1) === 'profil_1 chatgpt' && await pane(2) === 'profil_2 chatgpt', [await pane(1), await pane(2)]);
  const target = () => js('[...document.querySelectorAll(".pane-wrapper.is-target")].map(p => p.id).join()');
  const t0 = await target();
  await click('switch-target');
  check('« Changer le panneau cible »', (await target()) !== t0 && !!(await target()), [t0, await target()]);
  await click('next-account');
  check('« Compte suivant » : panneau 2, ChatGPT, compte 4 (le 3 est en cooldown)', await pane(2) === 'profil_4 chatgpt', await pane(2));
  await click('prev-account');
  check('« Compte précédent » : retour au compte 2', await pane(2) === 'profil_2 chatgpt', await pane(2));

  let guest2 = await guestOf(2);
  await waitFor(() => !guest2.isLoading(), 10000, 'chargement du panneau 2');
  await js('document.querySelector("#pane2 webview").__marque = 1; window.__hote = 1; true');
  let count2 = reloads(guest2);
  await click('reload-pane');
  check('« Recharger le panneau » : le panneau 2 recharge, même webview, interface intacte',
    count2() >= 1 && await js('document.querySelector("#pane2 webview").__marque === 1 && window.__hote === 1'));

  for (const [id, sel, label] of [['shortcuts', '#shortcutsModal', 'Raccourcis clavier'], ['help', '#helpModal', 'Comprendre les IA'], ['add-account', '#accountModal', 'Ajouter un compte'],
    ['manage-services', '#servicesModal', 'Services affichés']]) {
    await click(id);
    check(`« ${label} » : fenêtre ouverte`, await open(sel));
    await escape();
  }
  await click('shortcuts');
  check('liste des raccourcis : 14 lignes, avec où ils marchent', await js('document.querySelectorAll("#shortcutsList .sc-row").length === 14 && /partout, même dans un site/.test(document.getElementById("shortcutsList").textContent)'));
  await escape();
  await click('diagnostic');
  check('« Diagnostic » : aide ouverte sur le diagnostic', await open('#helpModal') && await js('!document.getElementById("diagPanel").hidden'));
  await escape();
  await click('cooldown-rules');
  check('« Durées de cooldown » : fenêtre ouverte', await js('!!document.getElementById("cooldownRulesModal") && document.getElementById("cooldownRulesModal").classList.contains("open")'));
  await js('document.querySelector("#cooldownRulesModal").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); true');
  await delay(150);

  // ===== Garde-fous =====
  await js('(() => { const i = document.createElement("input"); i.id = "__saisie"; document.body.appendChild(i); i.focus(); return true; })()');
  await click('next-account');
  check('saisie dans un champ de l\'interface : « compte suivant » ignoré', await pane(2) === 'profil_2 chatgpt');
  await js('document.getElementById("__saisie").remove(); true');
  await click('help');
  await click('toggle-layout');
  check('fenêtre ouverte : « vue simple / scindée » ignoré', await js('OVCR.state.layoutMode') === 2);
  await escape();
  win.webContents.send('ui:command', 'evil');
  win.webContents.send('ui:command', { name: 'palette' });
  win.webContents.send('ui:command', 'toString');
  await delay(200);
  check('nom inconnu ou non textuel : rien ne se passe', !(await open('#paletteOverlay')) && !(await js('!!document.querySelector(".modal-overlay.open")')));

  // ===== Raccourcis branchés sur les entrées =====
  // Les raccourcis du menu ne sont traités par Windows que pour une fenêtre
  // ACTIVE ; celles des tests ne le sont jamais (elles ne prennent pas le
  // focus). Leur déclenchement au vrai clavier est donc un test manuel
  // (TESTS-MANUELS.md, 1.13.0) ; ici : chaque raccourci est sur la bonne entrée.
  const acc = id => item(id) && item(id).accelerator;
  check('raccourcis du menu : Ctrl+Maj+K, Ctrl+1/2, Ctrl+Maj+S, Ctrl+Tab, Alt+↓/↑, F5, Ctrl+R, F1',
    acc('palette') === 'CmdOrCtrl+Shift+K' && acc('view-accounts') === 'CmdOrCtrl+1' && acc('view-services') === 'CmdOrCtrl+2'
    && acc('toggle-layout') === 'CmdOrCtrl+Shift+S' && acc('switch-target') === 'CmdOrCtrl+Tab' && acc('next-account') === 'Alt+Down'
    && acc('prev-account') === 'Alt+Up' && acc('reload-pane') === 'F5' && acc('reload-pane-ctrl-r') === 'CmdOrCtrl+R' && acc('shortcuts') === 'F1');
  check('Ctrl+R : entrée « Recharger le panneau » (cachée) ; l\'interface entière seulement par Ctrl+Maj+R',
    item('reload-pane-ctrl-r').visible === false && item('reload-app').role === 'reload' && acc('reload-app') === 'CmdOrCtrl+Shift+R');
  count2 = reloads(guest2);
  await js('window.__hote = 1; true');
  await click('reload-pane-ctrl-r');
  check('entrée de Ctrl+R : le panneau recharge, pas l\'interface', count2() >= 1 && await js('window.__hote === 1'));
  check('Ctrl+K et Ctrl+B seulement affichés (laissés aux sites)', item('palette-ui').registerAccelerator === false && item('toggle-sidebar').registerAccelerator === false);

  // ===== Vraies touches (sans focus : traitées par la page) =====
  await js('document.activeElement && document.activeElement.blur(); true');
  await js('openShortcuts(); true');
  await press(win.webContents, 'Escape');
  check('vraie touche Échap : fenêtre refermée', !(await open('#shortcutsModal')));
  guest2 = await guestOf(2);
  await waitFor(() => !guest2.isLoading(), 10000, 'chargement du panneau 2');
  await guest2.executeJavaScript('document.getElementById("champ").focus(); true');
  await press(guest2, 'K', ['control']);
  check('Ctrl+K dans le site : laissé au site (palette fermée)', !(await open('#paletteOverlay')));
  await press(guest2, 'B', ['control']);
  check('Ctrl+B dans le site : laissé au site (barre des comptes inchangée)', await js('!document.getElementById("dashboard").classList.contains("collapsed")'));

  check('aucune erreur dans la console de l\'interface', consoleErrors.length === 0, consoleErrors);
});
