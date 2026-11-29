// Intégration — vue « Services », favoris et services masqués (1.13.0).
//
// Onglets Comptes / Services, favoris (★) en tête des listes et sur la ligne
// de chaque compte, groupe « Autres services » repliable, services masqués
// (fenêtre « Services affichés… », listes et statistiques), vue Services
// (comptes hors cooldown d'abord, ouvrir et marquer depuis la vue),
// préférences conservées au rechargement, comptes inchangés sur le disque.
// Les services sont servis par une fausse page locale (aucun réseau).

const path = require('path');
const fs = require('fs');
const { session } = require('electron');
const { scenario, plainEnvelope, sampleAccount } = require('./harness');

const NOW = Date.now();
const H = 3600 * 1000;
const ALL = ['claude', 'chatgpt', 'gemini', 'zeta', 'perplexity', 'grok', 'leonardo', 'suno', 'meshy', 'aistudio', 'qwen', 'deepseek', 'ideogram', 'elevenlabs'];
const zero = () => Object.fromEntries(ALL.map(s => [s, 0]));

scenario('Interface : vue Services, favoris, services masqués', {
  seed(dir) {
    fs.writeFileSync(path.join(dir, 'accounts.json'), plainEnvelope([
      // Compte 1 : Claude en cooldown (fin dans 2 h).
      sampleAccount(1, { services: ALL, cooldowns: { ...zero(), claude: NOW + 2 * H }, cooldownStarts: { claude: NOW - 3 * H } }),
      // Compte 2 : Claude terminé il y a 1 h (hors cooldown).
      sampleAccount(2, { services: ALL, cooldowns: { ...zero(), claude: NOW - H }, cooldownStarts: { claude: NOW - 6 * H } }),
      // Compte 3 : Claude non suivi, Gemini en cooldown.
      sampleAccount(3, { services: ALL, cooldowns: { ...zero(), gemini: NOW + 3 * H }, cooldownStarts: { gemini: NOW - 2 * H } })
    ]));
    // Règles de cooldown déjà en place : pas de reprise « première 1.12.0 ».
    fs.writeFileSync(path.join(dir, 'cooldown-rules.json'), JSON.stringify({ format: 'ovcr-cooldown-rules', version: 1, rules: {} }));
  }
}, async ({ win, js, check, waitFor, delay, consoleErrors }) => {
  const fakePage = () => new Response('<!doctype html><title>faux service</title><h1 id="ok">faux service local</h1>', { headers: { 'content-type': 'text/html' } });
  for (const p of ['profil_1', 'profil_2', 'profil_3']) session.fromPartition('persist:' + p).protocol.handle('https', fakePage);

  const stored = async () => (await js('ovcr.accounts.load()')).accounts;
  const click = sel => js(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; el.click(); return true; })()`);
  const pref = k => js(`localStorage.getItem(${JSON.stringify(k)})`);
  const rows = acc => js(`[...document.querySelectorAll('#accountsList [data-action="open-service"][data-acc="${acc}"]')].map(b => b.getAttribute('data-svc'))`);
  const stats = () => js('document.getElementById("statActive").textContent + "/" + document.getElementById("statAvailable").textContent');
  const reload = async () => {
    win.webContents.reload();
    await new Promise(r => win.webContents.once('did-finish-load', r));
    await waitFor(() => js('!!document.querySelector("#accountsList > *")'), 10000, 'rechargement');
  };

  // ===== Onglets =====
  check('onglet « Comptes » actif par défaut, vue Services cachée', await js(`document.getElementById("tabAccounts").getAttribute("aria-selected") === "true"
    && document.getElementById("tabServices").getAttribute("aria-selected") === "false" && !document.getElementById("accountsList").hidden && document.getElementById("servicesList").hidden`));
  check('compteurs des onglets : 3 comptes, 14 services', await js('document.getElementById("accountsCount").textContent + "/" + document.getElementById("servicesCount").textContent') === '3/14');
  check('statistiques de départ : 3 comptes actifs, 40 services hors cooldown', await stats() === '3/40', await stats());

  // ===== Favoris =====
  check('sans favori : ordre des services d\'origine, ni séparateur ni pastilles', JSON.stringify(await rows('acc_1')) === JSON.stringify(ALL)
    && await js('!document.querySelector("#accountsList .svc-sep") && !document.querySelector("#accountsList .minidots")'));
  await click('#accountsList [data-action="toggle-fav"][data-acc][data-svc="claude"], #accountsList [data-action="toggle-fav"][data-svc="claude"]');
  await click('#accountsList [data-action="toggle-fav"][data-svc="gemini"]');
  check('★ Claude puis Gemini : enregistrés dans les préférences, dans l\'ordre', await pref('fav_services') === '["claude","gemini"]', await pref('fav_services'));
  const r1 = await rows('acc_1');
  check('favoris en tête de chaque compte, puis les autres dans l\'ordre d\'origine', r1[0] === 'claude' && r1[1] === 'gemini' && JSON.stringify(r1.slice(2)) === JSON.stringify(ALL.filter(s => s !== 'claude' && s !== 'gemini')), r1);
  check('séparateurs « Favoris » et « Autres services · 12 »', await js(`(() => { const c = document.querySelector('#accountsList .account-card'); const t = [...c.querySelectorAll('.svc-sep')].map(x => x.textContent.trim()); return t[0] === 'Favoris' && /Autres services · 12/.test(t[1]); })()`));
  const dots = await js('[...document.querySelectorAll("#accountsList .account-card")].map(c => [...c.querySelectorAll(".minidots i")].map(i => i.classList.contains("off") ? "vide" : "plein").join(","))');
  check('pastilles des favoris sur chaque ligne de compte (vide = en cooldown)', JSON.stringify(dots) === JSON.stringify(['vide,plein', 'plein,plein', 'plein,vide']), dots);
  check('étoiles des favoris allumées (aria-pressed)', await js('[...document.querySelectorAll(\'#accountsList [data-action="toggle-fav"][data-svc="claude"]\')].every(b => b.classList.contains("on") && b.getAttribute("aria-pressed") === "true")'));
  // Groupe « Autres services » replié : pour tous les comptes, mémorisé
  await click('#accountsList [data-action="toggle-others"]');
  check('« Autres services » replié : seuls les favoris restent, préférence enregistrée', JSON.stringify(await rows('acc_2')) === '["claude","gemini"]' && await pref('others_collapsed') === '1');
  await click('#accountsList [data-action="toggle-others"]');
  check('« Autres services » de nouveau affiché', (await rows('acc_2')).length === 14 && await pref('others_collapsed') === '0');

  // ===== Services masqués (fenêtre « Services affichés… ») =====
  await click('#moreMenu [data-cmd="manage-services"]');
  check('fenêtre « Services affichés » ouverte, une ligne par service', await js('document.getElementById("servicesModal").classList.contains("open") && document.querySelectorAll("#servicesModalList .sd-row").length === 14'));
  const setShown = (sid, on) => js(`(() => { const i = document.getElementById('sdShow_${sid}'); i.checked = ${on}; i.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await setShown('meshy', false);
  check('Meshy masqué : préférence enregistrée, absent des comptes', await pref('hidden_services') === '["meshy"]' && !(await rows('acc_1')).includes('meshy') && (await rows('acc_3')).length === 13);
  check('statistiques sans les services masqués (40 - 3 Meshy = 37)', await stats() === '3/37', await stats());
  check('résumé d\'un compte sur les services affichés (13/13)', await js('document.querySelectorAll("#accountsList .account-card")[1].querySelector(".svc-summary").textContent') === '13/13');
  check('compteur de l\'onglet Services : 13', await js('document.getElementById("servicesCount").textContent') === '13');
  await setShown('gemini', false);
  check('masquer un favori le retire des favoris', await pref('fav_services') === '["claude"]' && await pref('hidden_services') === '["meshy","gemini"]');
  check('étoile de Gemini éteinte dans la fenêtre', await js('!document.querySelector(\'#servicesModalList .sd-row[data-svc="gemini"] [data-sd="fav"]\').classList.contains("on")'));
  await click('#servicesModalList .sd-row[data-svc="gemini"] [data-sd="fav"]');
  check('★ dans la fenêtre : Gemini ré-affiché et favori', await pref('fav_services') === '["claude","gemini"]' && await pref('hidden_services') === '["meshy"]'
    && await js('document.getElementById("sdShow_gemini").checked'));
  await setShown('meshy', true);
  check('Meshy ré-affiché', await pref('hidden_services') === '[]' && (await rows('acc_1')).length === 14 && await stats() === '3/40');
  await js('document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); true');
  check('Échap referme la fenêtre', !(await js('document.getElementById("servicesModal").classList.contains("open")')));

  // ===== Vue « Services » =====
  await click('#tabServices');
  check('onglet « Services » : vue affichée, liste des comptes cachée, préférence enregistrée', await js(`!document.getElementById("servicesList").hidden && document.getElementById("accountsList").hidden
    && document.getElementById("tabServices").getAttribute("aria-selected") === "true"`) && await pref('sidebar_view') === 'services');
  check('« Tout déplier / replier » caché dans la vue Services', await js('getComputedStyle(document.getElementById("btnToggleAllCards")).display === "none"'));
  const groups = await js('[...document.querySelectorAll("#servicesList .svc-group")].map(g => g.querySelector(".svc-group__head").getAttribute("data-svc") + ":" + g.querySelector(".svc-summary").textContent)');
  check('un groupe par service, favoris d\'abord, comptes hors cooldown / comptes', groups.length === 14 && groups[0] === 'claude:2/3' && groups[1] === 'gemini:2/3' && groups[2] === 'chatgpt:3/3', groups);
  await click('#servicesList [data-action="toggle-service"][data-svc="claude"]');
  const order = () => js('[...document.querySelectorAll(\'#servicesList [data-action="open-service"][data-svc="claude"]\')].map(b => b.getAttribute("data-acc") + ":" + b.parentElement.querySelector(".cooldown-btn").getAttribute("data-cd-state"))');
  check('Claude déplié : non suivi, puis terminé, puis en cooldown', JSON.stringify(await order()) === JSON.stringify(['acc_3:unknown', 'acc_2:ended', 'acc_1:active']), await order());
  check('service déplié mémorisé', await pref('selected_service') === 'claude');
  await click('#servicesList [data-action="open-service"][data-acc="acc_3"][data-svc="claude"]');
  await delay(200);
  check('ouvrir depuis la vue Services : panneau 1, session du compte 3',
    await js('(() => { const w = document.querySelector("#pane1 webview"); return w && w.getAttribute("partition") + " " + w.getAttribute("src"); })()') === 'persist:profil_3 https://claude.ai/new');
  check('ligne du service ouvert surlignée dans la vue Services', await js('document.querySelector(\'#servicesList [data-action="open-service"][data-acc="acc_3"][data-svc="claude"]\').closest(".svc-row").classList.contains("is-open")'));
  await click('#servicesList [data-action="toggle-cooldown"][data-acc="acc_3"][data-svc="claude"]');
  await delay(100);
  check('marquer depuis la vue Services : enregistré (règle de Claude : 5 h)', Math.abs((await stored()).find(a => a.id === 'acc_3').cooldowns.claude - Date.now() - 5 * H) < 5000);
  check('ordre mis à jour : le compte marqué passe après celui dont le cooldown finit plus tôt', JSON.stringify(await order()) === JSON.stringify(['acc_2:ended', 'acc_1:active', 'acc_3:active']), await order());
  check('l\'en-tête du panneau suit (pastille ⏳)', /^⏳/.test(await js('document.querySelector("#pane1 > .pane-head .pane-head__cd").textContent')));
  // Au clavier : Entrée sur l'en-tête d'un service le replie, le focus reste dessus.
  await js('document.querySelector(\'#servicesList [data-action="toggle-service"][data-svc="claude"]\').focus(); document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); true');
  check('Entrée sur l\'en-tête de Claude : replié, focus conservé', await js(`!document.querySelector('#servicesList [data-action="open-service"][data-svc="claude"]')
    && document.activeElement && document.activeElement.getAttribute("data-svc") === "claude" && document.activeElement.getAttribute("aria-expanded") === "false"`));
  await js('document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); true');

  // ===== Après rechargement =====
  await reload();
  check('rechargement : vue Services, Claude déplié, favoris conservés', await js('!document.getElementById("servicesList").hidden && !!document.querySelector(\'#servicesList [data-action="open-service"][data-svc="claude"]\')')
    && await pref('fav_services') === '["claude","gemini"]');
  await click('#tabAccounts');
  check('retour à l\'onglet Comptes', await js('!document.getElementById("accountsList").hidden && document.getElementById("servicesList").hidden') && await pref('sidebar_view') === 'accounts');

  // ===== Comptes inchangés sur le disque (retour en 1.12.0 possible) =====
  const keys = (await stored()).map(a => Object.keys(a).filter(k => !['id', 'name', 'email', 'profile', 'color', 'services', 'cooldowns', 'cooldownStarts'].includes(k)));
  check('aucun champ nouveau dans les comptes (favoris et masqués : préférences d\'affichage seulement)', keys.every(k => k.length === 0), keys);
  check('les 14 services restent attachés à chaque compte', (await stored()).every(a => a.services.length === 14));

  check('aucune erreur dans la console de l\'interface', consoleErrors.length === 0, consoleErrors);
});
