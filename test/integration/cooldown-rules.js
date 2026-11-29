// Intégration — cooldowns par service (1.12.0), dans l'interface :
//   - mise à jour depuis la 1.11.0 : échéances en cours inchangées, moment du
//     marquage repris (échéance − 24 h), fichier de règles créé ;
//   - règle par défaut de chaque service (5 h, 24 h, samedi, 1er du mois) ;
//   - fenêtre « Durées de cooldown » : modification, retour au défaut, refus
//     d'une règle invalide, enregistrement par le main ;
//   - clic droit : échéance saisie à la main, annulation ;
//   - horloge reculée (marquage dans le futur) : « échéance incohérente » ;
//   - export / import : règles et moments des marquages conservés, copie des
//     règles avant import ;
//   - retour par une version 1.11.0 (moments des marquages effacés) : échéances
//     conservées, rien n'est deviné.
// Données de test uniquement (dossier temporaire, comptes fictifs).

const path = require('path');
const fs = require('fs');
const { dialog } = require('electron');
const { scenario, plainEnvelope, sampleAccount, ROOT } = require('./harness');
const CD = require(path.join(ROOT, 'renderer', 'cooldowns.js'));

const H = 3600 * 1000;
let seededAt;
const dialogs = { save: null, open: null };

scenario('Cooldowns par service : règles, échéance saisie, mise à jour, export / import', {
  seed(dir) {
    seededAt = Date.now();
    fs.writeFileSync(path.join(dir, 'accounts.json'), plainEnvelope([
      // Compte marqué par la 1.11.0 (24 h partout), plus un cooldown long dont
      // le moment a été effacé par une 1.11.0 (Meshy, dans 2 jours).
      sampleAccount(1, {
        services: ['claude', 'chatgpt', 'meshy'],
        cooldowns: { claude: seededAt + 20 * H, chatgpt: seededAt - 1 * H, meshy: seededAt + 48 * H }
      }),
      sampleAccount(2, { services: ['claude', 'chatgpt'], cooldowns: { claude: 0, chatgpt: 0 } }),
      // Horloge reculée : marqué « dans 1 h ».
      sampleAccount(3, { services: ['gemini'], cooldowns: { gemini: seededAt + 3 * H }, cooldownStarts: { gemini: seededAt + 1 * H } })
    ]));
  },
  beforeWindow() {
    dialog.showSaveDialog = async () => dialogs.save || { canceled: true };
    dialog.showOpenDialog = async () => dialogs.open || { canceled: true, filePaths: [] };
  }
}, async ({ win, js, check, waitFor, delay, userData, tmp, consoleErrors }) => {
  // OVCR_CAPTURE_DIR : si défini, captures de la fenêtre (contrôle visuel).
  const capture = async name => {
    const dir = process.env.OVCR_CAPTURE_DIR;
    if (!dir) return;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, name + '.png'), (await win.webContents.capturePage()).toPNG());
  };
  const rulesFile = path.join(userData, 'cooldown-rules.json');
  const readRules = () => JSON.parse(fs.readFileSync(rulesFile, 'utf8')).rules;
  const stored = async id => (await js('ovcr.accounts.load()')).accounts.find(a => a.id === id);
  const sel = (acc, sid) => `[data-action="toggle-cooldown"][data-acc="${acc}"][data-svc="${sid}"]`;
  const btn = (acc, sid) => js(`(() => { const b = document.querySelector('${sel(acc, sid)}'); return b ? { text: b.textContent, state: b.getAttribute('data-cd-state'), title: b.title } : null; })()`);
  const click = (acc, sid) => js(`document.querySelector('${sel(acc, sid)}').click(); true`);
  const rightClick = (acc, sid) => js(`document.querySelector('${sel(acc, sid)}').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); true`);
  const toasts = () => js('[...document.querySelectorAll(".toast")].map(t => t.textContent.trim())');
  const waitToast = (re, label) => waitFor(async () => (await toasts()).some(t => re.test(t)), 5000, label).then(() => true, () => false);
  const clearToasts = () => js('document.querySelectorAll(".toast").forEach(t => t.remove()); true');
  const dlg = (modal, key) => js(`(() => { const b = document.querySelector('#${modal} [data-cdr="${key}"]'); if (!b) return false; b.click(); return true; })()`);
  // Règle d'une ligne de la fenêtre « Durées de cooldown ».
  const setRow = (sid, fields) => js(`(() => {
    const row = document.querySelector('#cooldownRulesModal .cdr-row[data-svc="${sid}"]');
    const f = ${JSON.stringify(fields)};
    for (const [cls, value] of Object.entries(f)) {
      const n = row.querySelector('.cdr-' + cls);
      n.value = value;
      n.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return { badge: !row.querySelector('.cdr-badge').hidden, preview: row.querySelector('.cdr-preview').textContent };
  })()`);

  // ===== Mise à jour depuis la 1.11.0 =====
  await waitFor(() => fs.existsSync(rulesFile), 5000, 'fichier de règles').catch(() => false);
  check('premier lancement : fichier de règles créé (aucune règle remplacée)', fs.existsSync(rulesFile) && JSON.stringify(readRules()) === '{}');
  await waitFor(async () => !!((await stored('acc_1')).cooldownStarts), 5000, 'reprise des cooldowns').catch(() => false);
  const a1 = await stored('acc_1');
  check('cooldowns en cours : échéances inchangées', a1.cooldowns.claude === seededAt + 20 * H && a1.cooldowns.chatgpt === seededAt - H && a1.cooldowns.meshy === seededAt + 48 * H, a1.cooldowns);
  check('cooldowns en cours : moment du marquage repris (échéance − 24 h)',
    a1.cooldownStarts && a1.cooldownStarts.claude === seededAt - 4 * H && a1.cooldownStarts.chatgpt === seededAt - 25 * H, a1.cooldownStarts);
  check('cooldown de plus de 24 h sans moment connu : rien n\'est deviné', !('meshy' in (a1.cooldownStarts || {})));
  const c1 = await btn('acc_1', 'claude');
  check('Claude marqué en 1.11.0 : toujours actif (décompte d\'environ 20 h)', c1.state === 'active' && /^⏳ (19h 5\dm|20h 00m)$/.test(c1.text), c1);
  const m1 = await btn('acc_1', 'meshy');
  check('Meshy dans 2 jours sans moment connu : actif (règle mensuelle), pas « incohérent »', m1.state === 'active' && /heure du marquage non enregistrée/.test(m1.title), m1);
  const g3 = await btn('acc_3', 'gemini');
  check('horloge reculée (marquage dans le futur) : « échéance incohérente »', g3.state === 'inconsistent' && g3.text === '⚠ Incohérent' && /plus tard que l'heure actuelle/.test(g3.title), g3);

  // ===== Règles par défaut =====
  // 1.13.0 : la pastille d'un service non suivi dit « libre » ; la règle
  // appliquée au prochain marquage est dans son infobulle.
  const labels = {};
  for (const sid of ['claude', 'gemini', 'chatgpt', 'ideogram', 'meshy', 'aistudio']) labels[sid] = await btn('acc_2', sid);
  check('règles dans les infobulles : Claude et Gemini 5 h, ChatGPT 24 h, Ideogram le samedi, Meshy le 1er du mois',
    Object.values(labels).every(l => l.text === 'libre' && l.state === 'unknown')
    && /rappel dans 5 h\)/.test(labels.claude.title) && /rappel dans 5 h\)/.test(labels.gemini.title) && /rappel dans 24 h\)/.test(labels.chatgpt.title)
    && /rappel chaque samedi à 00:00 UTC/.test(labels.ideogram.title) && /rappel le 1er de chaque mois à 00:00 UTC/.test(labels.meshy.title)
    && /rappel dans 24 h\)/.test(labels.aistudio.title), labels);
  check('infobulle : rappel, sans prétendre connaître le quota', /ne connaît pas l'état réel du quota/.test((await btn('acc_2', 'ideogram')).title) && /chaque samedi à 00:00 UTC/.test((await btn('acc_2', 'ideogram')).title));

  let t0 = Date.now();
  await click('acc_2', 'claude');
  await delay(300);
  let a2 = await stored('acc_2');
  check('Claude : échéance à +5 h, moment du marquage enregistré',
    a2.cooldowns.claude - t0 >= 5 * H - 1000 && a2.cooldowns.claude - t0 <= 5 * H + 2000 && Math.abs(a2.cooldownStarts.claude - t0) < 2000, { d: a2.cooldowns.claude - t0 });
  t0 = Date.now();
  await click('acc_2', 'ideogram');
  await delay(300);
  a2 = await stored('acc_2');
  check('Ideogram : échéance au prochain samedi 00:00 UTC', a2.cooldowns.ideogram === CD.nextReset(CD.defaultRule('ideogram'), t0) && new Date(a2.cooldowns.ideogram).getUTCDay() === 6, new Date(a2.cooldowns.ideogram).toISOString());
  check('Ideogram : décompte en jours au-delà de 48 h, ou en heures', /^⏳ (\dj \d\dh|\d+h \d\dm)$/.test((await btn('acc_2', 'ideogram')).text));

  // ===== Fenêtre « Durées de cooldown » =====
  check('entrée « Durées de cooldown… » dans le menu « … », icône et libellé affichés',
    await js('(() => { const b = document.getElementById("btnCooldownRules"); return !!(b && b.closest("#moreMenu") && b.getAttribute("role") === "menuitem" && b.querySelector("svg") && /Durées de cooldown/.test(b.textContent)); })()'));
  await js('document.getElementById("btnCooldownRules").click(); true');
  check('fenêtre ouverte : une ligne par service (14), règle publiée affichée',
    await js('document.querySelectorAll("#cooldownRulesModal .cdr-row").length') === 14
    && /1er de chaque mois à 00:00 UTC/.test(await js('document.querySelector(\'#cooldownRulesModal .cdr-row[data-svc="meshy"] .cdr-note\').textContent')));
  await capture('regles');
  const ch = await setRow('chatgpt', { kind: 'duration', amount: '2', unit: 'h' });
  check('ChatGPT 2 h : marquée « modifiée », aperçu « rappel dans 2 h »', ch.badge && /dans 2 h/.test(ch.preview), ch);
  const ai = await setRow('aistudio', { kind: 'daily', time: '00:00', tz: 'America/Los_Angeles' });
  check('AI Studio : minuit heure du Pacifique', ai.badge && /chaque jour à 00:00 heure du Pacifique/.test(ai.preview), ai);
  await clearToasts();
  await dlg('cooldownRulesModal', 'save');
  check('enregistré : toast, fenêtre fermée', await waitToast(/Durées de cooldown enregistrées/, 'toast') && !(await js('!!document.getElementById("cooldownRulesModal")')));
  const saved = readRules();
  check('fichier de règles : seules les règles remplacées', JSON.stringify(saved) === JSON.stringify({
    chatgpt: { kind: 'duration', minutes: 120 }, aistudio: { kind: 'daily', time: '00:00', tz: 'America/Los_Angeles' }
  }), saved);
  check('infobulles mises à jour', /rappel dans 2 h\)/.test((await btn('acc_2', 'chatgpt')).title) && /rappel chaque jour à 00:00/.test((await btn('acc_2', 'aistudio')).title));
  check('cooldowns en cours non déplacés par le changement de règle', (await stored('acc_2')).cooldowns.claude === a2.cooldowns.claude && (await stored('acc_1')).cooldowns.claude === seededAt + 20 * H);
  t0 = Date.now();
  await click('acc_2', 'aistudio');
  await delay(300);
  check('AI Studio : échéance au prochain minuit de Los Angeles', (await stored('acc_2')).cooldowns.aistudio === CD.nextReset(saved.aistudio, t0));

  // Règle invalide : refusée, rien n'est écrit ; « Défaut » : retour à la règle du service.
  await js('document.getElementById("btnCooldownRules").click(); true');
  check('réouverture : ChatGPT toujours marquée « modifiée »', await js('!document.querySelector(\'#cooldownRulesModal .cdr-row[data-svc="chatgpt"] .cdr-badge\').hidden'));
  const bad = await setRow('claude', { kind: 'duration', amount: '1', unit: 'min' });
  check('durée de 1 min : signalée invalide', /Règle invalide/.test(bad.preview), bad);
  await clearToasts();
  await dlg('cooldownRulesModal', 'save');
  check('enregistrement refusé : toast d\'erreur, fenêtre ouverte, fichier inchangé',
    await waitToast(/Règle invalide pour Claude/, 'toast') && await js('!!document.getElementById("cooldownRulesModal")') && JSON.stringify(readRules()) === JSON.stringify(saved));
  await setRow('claude', { kind: 'duration', amount: '5', unit: 'h' });
  await js('document.querySelector(\'#cooldownRulesModal .cdr-row[data-svc="chatgpt"] .cdr-reset\').click(); true');
  await dlg('cooldownRulesModal', 'save');
  await waitToast(/Durées de cooldown enregistrées/, 'toast');
  check('« Défaut » : ChatGPT revient à 24 h (retiré du fichier)', JSON.stringify(readRules()) === JSON.stringify({ aistudio: saved.aistudio }) && /rappel dans 24 h\)/.test((await btn('acc_2', 'chatgpt')).title), readRules());
  await js('document.getElementById("btnCooldownRules").click(); true');
  await js('document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); true');
  check('Échap ferme la fenêtre', !(await js('!!document.getElementById("cooldownRulesModal")')));

  // ===== Clic droit : échéance saisie =====
  await rightClick('acc_2', 'perplexity');
  check('clic droit : fenêtre « Échéance du cooldown »', await js('!!document.getElementById("cooldownEndModal") && /Perplexity/.test(document.getElementById("cooldownEndModal").textContent)'));
  const target = await js(`(() => {
    const d = new Date(Date.now() + 3 * 3600 * 1000); d.setSeconds(0, 0);
    const p = n => String(n).padStart(2, '0');
    document.getElementById('cooldownEndInput').value = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
    return d.getTime();
  })()`);
  await capture('echeance');
  t0 = Date.now();
  await dlg('cooldownEndModal', 'save');
  await delay(300);
  a2 = await stored('acc_2');
  check('échéance saisie enregistrée telle quelle, moment du marquage = maintenant',
    a2.cooldowns.perplexity === target && Math.abs(a2.cooldownStarts.perplexity - t0) < 2000 && (await btn('acc_2', 'perplexity')).state === 'active', { end: a2.cooldowns.perplexity, target });
  await rightClick('acc_2', 'perplexity');
  await js('document.getElementById("cooldownEndInput").value = "2000-01-01T00:00"; true');
  await clearToasts();
  await dlg('cooldownEndModal', 'save');
  check('heure passée : refusée', await waitToast(/Heure invalide/, 'toast') && (await stored('acc_2')).cooldowns.perplexity === target);
  await dlg('cooldownEndModal', 'clear');
  await delay(300);
  a2 = await stored('acc_2');
  check('« Annuler le cooldown » : échéance à 0, moment effacé', a2.cooldowns.perplexity === 0 && !('perplexity' in (a2.cooldownStarts || {})) && (await btn('acc_2', 'perplexity')).state === 'unknown');
  await rightClick('acc_3', 'gemini');
  check('échéance incohérente : annulable depuis la fenêtre', await dlg('cooldownEndModal', 'clear') && (await stored('acc_3')).cooldowns.gemini === 0);

  // ===== Export / import =====
  const exportFile = path.join(tmp, 'export-cooldowns.json');
  dialogs.save = { canceled: false, filePath: exportFile };
  const ex = await js('ovcr.accounts.exportToFile()');
  const exported = JSON.parse(fs.readFileSync(exportFile, 'utf8'));
  check('export : règles remplacées et moments des marquages inclus',
    ex.ok && JSON.stringify(exported.cooldownRules) === JSON.stringify({ aistudio: saved.aistudio })
    && exported.accounts.find(a => a.id === 'acc_2').cooldownStarts.claude === (await stored('acc_2')).cooldownStarts.claude, exported.cooldownRules);
  // Règles remises au défaut, puis import du fichier par l'interface.
  await js('ovcr.cooldownRules.save({}).then(r => { OVCR.state.cooldownRules = r.rules; return true; })');
  dialogs.open = { canceled: false, filePaths: [exportFile] };
  await js('document.querySelector(\'[data-cmd="import-accounts"]\').click(); true');
  await waitFor(() => js('!!document.getElementById("importModal")'), 5000, 'fenêtre d\'import').catch(() => false);
  await capture('import');
  check('import : comptes identiques mais règles différentes -> case « Reprendre les durées » cochée',
    await js('(() => { const c = document.getElementById("importCooldownRules"); return !!(c && c.checked); })()'));
  await clearToasts();
  await js('document.querySelector(\'#importModal [data-transfer="confirm"]\').click(); true');
  check('import : durées reprises (toast), fichier et interface à jour',
    await waitToast(/durées de cooldown reprises/, 'toast') && JSON.stringify(readRules()) === JSON.stringify({ aistudio: saved.aistudio })
    && await js('OVCR.state.cooldownRules.aistudio && OVCR.state.cooldownRules.aistudio.tz === "America/Los_Angeles"'));
  check('import : copie des règles d\'avant dans backups/', fs.readdirSync(path.join(userData, 'backups')).some(f => /^pre-import-.*\.cooldown-rules\.json$/.test(f)));
  check('import : moments des marquages toujours là', !!(await stored('acc_2')).cooldownStarts.claude);

  // ===== Retour par une 1.11.0 : elle efface les moments des marquages =====
  const list = (await js('ovcr.accounts.load()')).accounts.map(a => { const c = { ...a }; delete c.cooldownStarts; return c; });
  fs.writeFileSync(path.join(userData, 'accounts.json'), plainEnvelope(list));
  win.webContents.reload();
  await new Promise(r => win.webContents.once('did-finish-load', r));
  await waitFor(() => js('!!document.querySelector(\'[data-action="toggle-cooldown"]\')'), 10000, 'rechargement');
  await delay(500);
  const after = await stored('acc_2');
  check('après une 1.11.0 : échéances conservées', after.cooldowns.claude === a2.cooldowns.claude && after.cooldowns.ideogram === a2.cooldowns.ideogram);
  check('après une 1.11.0 : moments non devinés (fichier de règles déjà là)', after.cooldownStarts === undefined, after.cooldownStarts);
  const ib = await btn('acc_2', 'ideogram');
  check('après une 1.11.0 : Ideogram reste actif, « heure du marquage non enregistrée »', ib.state === 'active' && /heure du marquage non enregistrée/.test(ib.title), ib);
  check('après rechargement : règles toujours appliquées', /rappel chaque jour à 00:00/.test((await btn('acc_1', 'aistudio')).title));
  await capture('comptes');
  check('aucune erreur dans la console de l\'interface', consoleErrors.length === 0, consoleErrors);
});
