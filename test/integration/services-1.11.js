// Intégration — les 5 services ajoutés en 1.11.0 (Google AI Studio, Qwen,
// DeepSeek, Ideogram, ElevenLabs).
//
// Part de comptes tels que les écrit la 1.10.0 (9 services, cooldowns en
// cours, ordre des services personnalisé) et vérifie :
//   - rattachement des 5 services aux anciens comptes, sans rien perdre :
//     services et cooldowns d'origine identiques (valeurs et ordre), nouveaux
//     services à la fin, cooldown à 0, écrit sur le disque, rien de doublé au
//     relancement ;
//   - boutons, couleurs et palette Ctrl+K ;
//   - ouverture de chacun dans un panneau, avec la session du profil : la
//     webview est acceptée par le main (liste blanche) et charge sa page.
// Les sites sont remplacés par une fausse page locale (aucun réseau).

const path = require('path');
const fs = require('fs');
const { session, webContents } = require('electron');
const { scenario, plainEnvelope, sampleAccount } = require('./harness');

const OLD = ['claude', 'chatgpt', 'gemini', 'perplexity', 'zeta', 'grok', 'leonardo', 'suno', 'meshy'];
const NEW = [
  { id: 'aistudio', name: 'Google AI Studio', label: 'AI Studio', url: 'https://aistudio.google.com/', color: 'rgb(251, 188, 4)' },
  { id: 'qwen', name: 'Qwen', url: 'https://chat.qwen.ai/', color: 'rgb(74, 222, 128)' },
  { id: 'deepseek', name: 'DeepSeek', url: 'https://chat.deepseek.com/', color: 'rgb(124, 141, 253)' },
  { id: 'ideogram', name: 'Ideogram', url: 'https://ideogram.ai/create', color: 'rgb(251, 113, 133)' },
  { id: 'elevenlabs', name: 'ElevenLabs', url: 'https://elevenlabs.io/app', color: 'rgb(245, 240, 230)' }
];

const NOW = Date.now();
const HOUR = 3600 * 1000;
// Compte 1 : ordre des services modifié, un cooldown actif et un terminé.
const ACC1_SERVICES = ['meshy', 'claude', 'suno', 'chatgpt', 'gemini', 'perplexity', 'zeta', 'grok', 'leonardo'];
const ACC1_COOLDOWNS = { ...Object.fromEntries(OLD.map(s => [s, 0])), claude: NOW + 2 * HOUR, suno: NOW - HOUR };
// Compte 2 : échéance incohérente (> 24 h) conservée telle quelle.
const ACC2_COOLDOWNS = { ...Object.fromEntries(OLD.map(s => [s, 0])), gemini: NOW + 40 * HOUR };

scenario('Services 1.11.0 : rattachement aux comptes 1.10.0, boutons, palette, panneaux', {
  seed(dir) {
    fs.writeFileSync(path.join(dir, 'accounts.json'), plainEnvelope([
      sampleAccount(1, { services: ACC1_SERVICES, cooldowns: ACC1_COOLDOWNS }),
      sampleAccount(2, { services: [...OLD], cooldowns: ACC2_COOLDOWNS })
    ]));
  }
}, async ({ win, js, check, waitFor, delay }) => {
  const fakePage = () => new Response('<!doctype html><title>faux service</title><h1 id="ok">faux service local</h1>', { headers: { 'content-type': 'text/html' } });
  for (const p of ['profil_1', 'profil_2']) session.fromPartition('persist:' + p).protocol.handle('https', fakePage);
  const stored = async () => (await js('ovcr.accounts.load()')).accounts;
  const byId = list => Object.fromEntries(list.map(a => [a.id, a]));
  const newIds = NEW.map(s => s.id);

  // ===== Rattachement aux anciens comptes =====
  await waitFor(async () => (await stored()).every(a => a.services.length === 14), 5000, 'enregistrement après rattachement');
  let accs = byId(await stored());
  check('compte 1 : ses 9 services d\'origine gardent leur ordre, les 5 nouveaux à la fin',
    JSON.stringify(accs.acc_1.services) === JSON.stringify([...ACC1_SERVICES, ...newIds]), accs.acc_1.services);
  check('compte 2 : 14 services, nouveaux à la fin', JSON.stringify(accs.acc_2.services) === JSON.stringify([...OLD, ...newIds]), accs.acc_2.services);
  check('compte 1 : cooldowns d\'origine intacts (actif, terminé, non suivis)',
    OLD.every(s => accs.acc_1.cooldowns[s] === ACC1_COOLDOWNS[s]), accs.acc_1.cooldowns);
  check('compte 2 : échéance incohérente conservée telle quelle', OLD.every(s => accs.acc_2.cooldowns[s] === ACC2_COOLDOWNS[s]), accs.acc_2.cooldowns);
  check('nouveaux services : cooldown à 0 sur les deux comptes',
    ['acc_1', 'acc_2'].every(id => newIds.every(s => accs[id].cooldowns[s] === 0)));
  check('profils, noms et e-mails inchangés',
    accs.acc_1.profile === 'profil_1' && accs.acc_2.profile === 'profil_2' && accs.acc_1.email === 'c1@exemple.test' && accs.acc_2.name === 'Compte 2');
  check('statistique : services hors cooldown (28 - claude - gemini incohérent = 26)', await js('document.getElementById("statAvailable").textContent') === '26');

  // Relancement : rien n'est doublé, rien n'est réécrit différemment.
  win.webContents.reload();
  await new Promise(r => win.webContents.once('did-finish-load', r));
  await waitFor(() => js('!!document.querySelector("#accountsList .account-card")'), 10000, 'rechargement');
  await delay(300);
  const again = byId(await stored());
  check('relancement : aucun service doublé, mêmes cooldowns', JSON.stringify(again) === JSON.stringify(accs), { avant: accs, après: again });

  // ===== Boutons des cartes =====
  // 1.13.0 : une ligne par service dans le compte déplié, nom complet (la
  // ligne a la place), couleur du service sur sa pastille.
  await js('document.querySelector(\'[data-cmd="toggle-all-cards"]\').click(); true'); // tout déplier
  check('comptes dépliés', await js('document.querySelectorAll("#accountsList .account-card.collapsed").length === 0'));
  for (const s of NEW) {
    const b = await js(`(() => { const b = document.querySelector('#accountsList [data-action="open-service"][data-acc="acc_1"][data-svc="${s.id}"]'); return b && { text: b.textContent, title: b.title, cls: b.className, color: getComputedStyle(b.querySelector('.svc-dot')).backgroundColor, visible: b.getBoundingClientRect().height > 0 }; })()`);
    check(`${s.name} : ligne « ${s.name} » dans le compte, classe svc-${s.id}, pastille ${s.color}`, b && b.text === s.name && b.title === `Ouvrir ${s.name} avec Compte 1` && b.cls.includes('svc-' + s.id) && b.color === s.color && b.visible, b);
  }
  const overflow = await js('[...document.querySelectorAll("#accountsList .svc-btn__name, #accountsList .cooldown-btn")].filter(b => b.scrollWidth > b.clientWidth + 1).map(b => b.textContent)');
  check('aucun libellé tronqué (14 services, pastilles comprises)', overflow.length === 0, overflow);
  const counts = await js('[...document.querySelectorAll("#accountsList .account-card")].map(c => c.querySelectorAll(".svc-btn").length)');
  check('14 lignes de service par compte', counts.length === 2 && counts.every(n => n === 14), counts);

  // ===== Palette Ctrl+K =====
  // Recherche par e-mail de compte : les 14 services du compte, nouveaux
  // compris, sous leur nom complet (1.13.0 : « Service · Compte »).
  await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true })); true`);
  await js(`(() => { const i = document.getElementById('paletteInput'); i.value = 'c1@exemple'; i.dispatchEvent(new Event('input')); return true; })()`);
  const found = await js('[...document.querySelectorAll("#paletteResults .palette-item")].map(x => x.getAttribute("data-acc") + "|" + x.getAttribute("data-svc") + "|" + x.querySelector(".palette-item__main").textContent)');
  check('palette : les 14 services du compte, dont les 5 nouveaux (nom complet)', found.length === 14
    && NEW.every(s => found.includes(`acc_1|${s.id}|${s.name} · Compte 1`)), found);
  await js(`document.querySelector('#paletteResults .palette-item[data-svc="deepseek"]').click(); true`);
  const fromPalette = await js(`(() => { const w = document.querySelector('#pane1 webview'); return w ? w.getAttribute('partition') + ' ' + w.getAttribute('src') : null; })()`);
  check('palette : un clic sur DeepSeek l\'ouvre dans le panneau 1', fromPalette === 'persist:profil_1 https://chat.deepseek.com/', fromPalette);

  // ===== Ouverture dans un panneau, avec la session du profil =====
  const guestPage = async () => {
    const guests = webContents.getAllWebContents().filter(w => w.getType() === 'webview' && !w.isDestroyed());
    return Promise.all(guests.map(async g => ({ url: g.getURL(), ok: await g.executeJavaScript('!!document.getElementById("ok")').catch(() => false) })));
  };
  for (const [i, s] of NEW.entries()) {
    const acc = i % 2 ? 'acc_2' : 'acc_1';
    await js(`document.querySelector('#accountsList [data-action="open-service"][data-acc="${acc}"][data-svc="${s.id}"]').click(); true`);
    const info = await js(`(() => { const w = document.querySelector('#pane1 webview'); return w ? w.getAttribute('partition') + ' ' + w.getAttribute('src') : null; })()`);
    check(`${s.name} : panneau ouvert sur ${s.url} avec persist:profil_${i % 2 ? 2 : 1}`, info === `persist:profil_${i % 2 ? 2 : 1} ${s.url}`, info);
    let pages = [];
    await waitFor(async () => { pages = await guestPage(); return pages.some(p => p.ok && p.url === s.url); }, 8000, `${s.name} chargé`).catch(() => {});
    check(`${s.name} : webview acceptée par le main et page chargée`, pages.some(p => p.ok && p.url === s.url), pages);
  }
});
