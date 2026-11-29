// Intégration — palette Ctrl+K et raccourcis clavier (1.13.0).
//
// Palette : recherche par service (comptes hors cooldown d'abord), par compte
// (accents ignorés), à plusieurs mots, par action ; flèches, Entrée,
// Ctrl+Entrée (autre panneau), survol à la souris. Raccourcis : Ctrl+1 / 2,
// Ctrl+B, Ctrl+Maj+S, Ctrl+Tab, Alt+↓ / ↑, F1 ; ignorés pendant une saisie
// et quand une fenêtre est ouverte. Touches envoyées avec leur code physique
// (comme un vrai clavier AZERTY : Ctrl+1 = code Digit1, touche « & »).
// Les services sont servis par une fausse page locale (aucun réseau).

const path = require('path');
const fs = require('fs');
const { session, Menu } = require('electron');
const { scenario, plainEnvelope, sampleAccount } = require('./harness');

const NOW = Date.now();
const H = 3600 * 1000;
const ALL = ['claude', 'chatgpt', 'gemini', 'zeta', 'perplexity', 'grok', 'leonardo', 'suno', 'meshy', 'aistudio', 'qwen', 'deepseek', 'ideogram', 'elevenlabs'];
const zero = () => Object.fromEntries(ALL.map(s => [s, 0]));

scenario('Interface : palette Ctrl+K et raccourcis clavier', {
  seed(dir) {
    fs.writeFileSync(path.join(dir, 'accounts.json'), plainEnvelope([
      sampleAccount(1, { name: 'Perso', services: ALL, cooldowns: { ...zero(), claude: NOW + 2 * H }, cooldownStarts: { claude: NOW - 3 * H } }),
      sampleAccount(2, { name: 'Études', email: 'etudes@exemple.test', services: ALL, cooldowns: { ...zero(), chatgpt: NOW + 20 * H }, cooldownStarts: { chatgpt: NOW - 4 * H } }),
      sampleAccount(3, { name: 'Pro', services: ALL, cooldowns: { ...zero(), claude: NOW - H }, cooldownStarts: { claude: NOW - 6 * H } })
    ]));
    fs.writeFileSync(path.join(dir, 'cooldown-rules.json'), JSON.stringify({ format: 'ovcr-cooldown-rules', version: 1, rules: {} }));
  }
}, async ({ js, check, delay, consoleErrors }) => {
  const fakePage = () => new Response('<!doctype html><title>faux service</title><h1 id="ok">faux service local</h1>', { headers: { 'content-type': 'text/html' } });
  for (const p of ['profil_1', 'profil_2', 'profil_3']) session.fromPartition('persist:' + p).protocol.handle('https', fakePage);

  // Touche envoyée à l'élément qui a le focus (comme le clavier).
  const key = (k, code, mods = {}) => js(`(document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', ${JSON.stringify({ key: k, code, bubbles: true, cancelable: true, ...mods })})); true`);
  const ctrlK = () => key('k', 'KeyK', { ctrlKey: true });
  const search = v => js(`(() => { const i = document.getElementById('paletteInput'); i.value = ${JSON.stringify(v)}; i.dispatchEvent(new Event('input')); return true; })()`);
  const items = () => js('[...document.querySelectorAll("#paletteResults .palette-item")].map(x => (x.getAttribute("data-acc") || x.getAttribute("data-pcmd")) + ":" + (x.getAttribute("data-svc") || x.getAttribute("data-layout") || "") + (x.classList.contains("selected") ? "*" : ""))');
  const paletteOpen = () => js('document.getElementById("paletteOverlay").classList.contains("open")');
  const pane = n => js(`(() => { const w = document.querySelector('#pane${n} webview'); return w ? w.getAttribute('partition').replace('persist:', '') + ' ' + document.getElementById('pane${n}').dataset.svc : null; })()`);

  // ===== Palette =====
  await ctrlK();
  check('Ctrl+K : palette ouverte, champ actif, 1er résultat annoncé', await paletteOpen()
    && await js('document.activeElement === document.getElementById("paletteInput") && document.getElementById("paletteInput").getAttribute("aria-activedescendant") === document.querySelector("#paletteResults .palette-item.selected").id'));
  check('recherche vide : tous les services de tous les comptes (3 × 14), groupés par compte', (await items()).length === 42
    && JSON.stringify(await js('[...document.querySelectorAll("#paletteResults .palette-group")].map(g => g.firstChild.textContent.trim())')) === '["Perso","Études","Pro"]');
  await search('claude');
  check('« claude » : un groupe Claude, comptes hors cooldown d\'abord (non suivi, terminé, puis en cooldown)',
    JSON.stringify(await items()) === JSON.stringify(['acc_2:claude*', 'acc_3:claude', 'acc_1:claude'])
    && /Claude · hors cooldown d'abord/.test(await js('document.querySelector("#paletteResults .palette-group").textContent')), await items());
  check('chaque résultat montre l\'état du cooldown', JSON.stringify(await js('[...document.querySelectorAll("#paletteResults .palette-item .cd-pill")].map(p => p.getAttribute("data-cd-state"))')) === '["unknown","ended","active"]');
  await search('etudes');
  const et = await items();
  check('« etudes » (sans accent) : les 14 services du compte Études', et.length === 14 && et.every(x => x.startsWith('acc_2:')), et);
  await search('CLAUDE pro');
  check('« CLAUDE pro » : chaque mot doit correspondre (majuscules ignorées)', JSON.stringify(await items()) === '["acc_3:claude*"]', await items());
  await search('aucun-resultat-xyz');
  check('aucun résultat : message d\'aide, aucun élément', (await items()).length === 0 && /Aucun résultat/.test(await js('document.getElementById("paletteResults").textContent')));

  // Flèches, survol, Entrée
  await search('claude');
  await key('ArrowDown', 'ArrowDown');
  check('↓ : 2e résultat choisi', JSON.stringify(await items()) === JSON.stringify(['acc_2:claude', 'acc_3:claude*', 'acc_1:claude']));
  await key('ArrowUp', 'ArrowUp');
  await key('ArrowUp', 'ArrowUp');
  check('↑ depuis le 1er : retour au dernier', JSON.stringify(await items()) === JSON.stringify(['acc_2:claude', 'acc_3:claude', 'acc_1:claude*']));
  await js('document.querySelectorAll("#paletteResults .palette-item")[1].dispatchEvent(new MouseEvent("mousemove", { bubbles: true })); true');
  check('survol à la souris : l\'élément survolé est choisi', JSON.stringify(await items()) === JSON.stringify(['acc_2:claude', 'acc_3:claude*', 'acc_1:claude']));
  await key('Enter', 'Enter');
  await delay(200);
  check('Entrée : Claude ouvert avec Pro (panneau 1), palette refermée', await pane(1) === 'profil_3 claude' && !(await paletteOpen()), await pane(1));

  // Action : vue scindée
  await ctrlK();
  await search('scindee');
  check('« scindee » : action « Vue scindée » proposée', JSON.stringify(await items()) === '["layout:2*"]', await items());
  await key('Enter', 'Enter');
  check('Entrée sur l\'action : vue scindée, palette refermée, bouton à jour', await js('document.getElementById("pane2").classList.contains("active") && document.querySelector(\'.workspace-header [data-cmd="layout"][data-layout="2"]\').getAttribute("aria-pressed") === "true"') && !(await paletteOpen()));
  check('les actions de la palette ne sont pas des boutons data-cmd (aucune collision, pas de classe « active »)',
    await js('!document.querySelector("#paletteResults [data-cmd]") && !document.querySelector("#paletteResults .active")'));

  // Ctrl+Entrée : l'autre panneau que la cible surlignée (ici la cible est le panneau 2, vide)
  await ctrlK();
  await search('chatgpt');
  await key('Enter', 'Enter', { ctrlKey: true });
  await delay(200);
  check('Ctrl+Entrée : ChatGPT (1er compte hors cooldown) ouvert dans l\'autre panneau (1), le panneau 2 reste vide',
    await pane(1) === 'profil_1 chatgpt' && await pane(2) === null, [await pane(1), await pane(2)]);
  // Vue simple : Ctrl+Entrée passe en vue scindée
  await js('setLayout(1); true');
  await ctrlK();
  await search('gemini pro');
  await key('Enter', 'Enter', { ctrlKey: true });
  await delay(200);
  check('Ctrl+Entrée en vue simple : vue scindée, Gemini ouvert dans le panneau 2, panneau 1 intact',
    await js('OVCR.state.layoutMode') === 2 && await pane(2) === 'profil_3 gemini' && await pane(1) === 'profil_1 chatgpt', [await pane(1), await pane(2)]);
  await ctrlK();
  await key('Escape', 'Escape');
  check('Échap referme la palette', !(await paletteOpen()));

  // ===== Raccourcis =====
  // Ctrl+1 / 2 et Ctrl+B : touches de l'interface. Les autres passent par le
  // menu de l'application (app-menu.js) : déclenchés ici par leur entrée
  // (voir ui-menu.js ; le vrai clavier est un test manuel).
  const menuCmd = async id => { Menu.getApplicationMenu().getMenuItemById(id).click(); await delay(150); };
  await js('document.activeElement && document.activeElement.blur(); true');
  await key('"', 'Digit2', { ctrlKey: true });
  check('Ctrl+2 : vue par service', await js('!document.getElementById("servicesList").hidden && document.getElementById("accountsList").hidden'));
  await key('&', 'Digit1', { ctrlKey: true });
  check('Ctrl+1 : vue par compte', await js('!document.getElementById("accountsList").hidden && document.getElementById("servicesList").hidden'));
  await key('b', 'KeyB', { ctrlKey: true });
  check('Ctrl+B : barre des comptes masquée', await js('document.getElementById("dashboard").classList.contains("collapsed")'));
  await key('"', 'Digit2', { ctrlKey: true });
  check('Ctrl+2 avec la barre masquée : barre ré-affichée sur la vue par service', await js('!document.getElementById("dashboard").classList.contains("collapsed") && !document.getElementById("servicesList").hidden'));
  await key('&', 'Digit1', { ctrlKey: true });
  await menuCmd('toggle-layout');
  check('Ctrl+Maj+S : vue simple', await js('OVCR.state.layoutMode') === 1);
  await menuCmd('toggle-layout');
  check('Ctrl+Maj+S : de nouveau vue scindée', await js('OVCR.state.layoutMode') === 2);
  const target = () => js('[...document.querySelectorAll(".pane-wrapper.is-target")].map(p => p.id).join()');
  const t0 = await target();
  await menuCmd('switch-target');
  const t1 = await target();
  check('Ctrl+Tab : l\'autre panneau devient la cible', t0 && t1 && t0 !== t1, [t0, t1]);

  // Alt+↓ / Alt+↑ : même service, compte suivant / précédent (hors cooldown d'abord), dans le dernier panneau utilisé (2 : Gemini)
  await js('openService("acc_1", "chatgpt"); true'); // panneau cible -> devient le dernier utilisé
  await delay(200);
  const last = await js('OVCR.state.lastPaneId');
  await menuCmd('next-account');
  await delay(200);
  check('Alt+↓ : ChatGPT avec le compte suivant hors cooldown (Études en cooldown, donc Pro)', await pane(last) === 'profil_3 chatgpt', await pane(last));
  await menuCmd('prev-account');
  await delay(200);
  check('Alt+↑ : retour au compte précédent hors cooldown (Perso)', await pane(last) === 'profil_1 chatgpt', await pane(last));

  // F1 : liste des raccourcis
  await menuCmd('shortcuts');
  check('F1 : fenêtre « Raccourcis clavier » avec la liste', await js('document.getElementById("shortcutsModal").classList.contains("open") && document.querySelectorAll("#shortcutsList .sc-row").length === 14'));
  // Fenêtre ouverte : les raccourcis ne s'appliquent pas
  await key('b', 'KeyB', { ctrlKey: true });
  check('fenêtre ouverte : Ctrl+B ignoré', await js('!document.getElementById("dashboard").classList.contains("collapsed")'));
  await key('Escape', 'Escape');
  check('Échap referme la liste des raccourcis', await js('!document.getElementById("shortcutsModal").classList.contains("open")'));
  // Saisie en cours : les raccourcis ne s'appliquent pas
  await js('(() => { const i = document.createElement("input"); i.id = "__saisie"; document.body.appendChild(i); i.focus(); return true; })()');
  await key('b', 'KeyB', { ctrlKey: true });
  await menuCmd('next-account');
  check('saisie dans un champ : Ctrl+B et Alt+↓ ignorés', await js('!document.getElementById("dashboard").classList.contains("collapsed")') && await pane(last) === 'profil_1 chatgpt');
  await js('document.getElementById("__saisie").remove(); true');

  check('aucune erreur dans la console de l\'interface', consoleErrors.length === 0, consoleErrors);
});
