// Menu de l'application (1.13.0, app-menu.js) : liste fermée des commandes,
// raccourcis (aucun doublon, aucun pris aux sites), Ctrl+R / F5 = panneau,
// envoi à la seule fenêtre principale, recopie exacte dans le preload.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const M = require('../../app-menu');

// Toutes les entrées du modèle, sous-menus compris.
function flatten(template) {
  const out = [];
  const walk = items => items.forEach(it => { out.push(it); if (Array.isArray(it.submenu)) walk(it.submenu); });
  walk(template);
  return out;
}
function sentBy(template) {
  const sent = [];
  const items = flatten(M.buildTemplate(name => sent.push(name))).filter(it => typeof it.click === 'function');
  return { items, sent, template };
}

test('liste fermée : figée, sans doublon, noms simples', () => {
  assert.ok(Object.isFrozen(M.UI_COMMANDS));
  assert.equal(new Set(M.UI_COMMANDS).size, M.UI_COMMANDS.length);
  for (const n of M.UI_COMMANDS) assert.match(n, /^[a-z]+(-[a-z]+)*$/, n);
  assert.equal(M.CHANNEL, 'ui:command');
});

test('le preload recopie EXACTEMENT la liste (il ne peut pas charger app-menu.js)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'app-preload.js'), 'utf8');
  const m = src.match(/const UI_COMMANDS = \[([\s\S]*?)\];/);
  assert.ok(m, 'liste UI_COMMANDS absente du preload');
  const list = [...m[1].matchAll(/'([^']+)'/g)].map(x => x[1]);
  assert.deepEqual(list, [...M.UI_COMMANDS]);
  assert.match(src, /ipcRenderer\.on\('ui:command'/);
  assert.match(src, /UI_COMMANDS\.includes\(name\)/, 'le preload filtre les noms reçus');
});

test('chaque entrée envoie un nom de la liste ; chaque commande a son entrée', () => {
  const { items, sent } = sentBy();
  items.forEach(it => it.click());
  assert.ok(sent.every(n => M.UI_COMMANDS.includes(n)), sent.join());
  assert.deepEqual([...new Set(sent)].sort(), [...M.UI_COMMANDS].sort());
});

test('raccourcis : aucun doublon parmi ceux enregistrés', () => {
  const acc = flatten(M.buildTemplate(() => {})).filter(it => it.accelerator && it.registerAccelerator !== false).map(it => it.accelerator.toLowerCase());
  assert.equal(new Set(acc).size, acc.length, acc.join());
});

test('Ctrl+R et F5 rechargent le PANNEAU ; l\'interface entière seulement par Ctrl+Maj+R', () => {
  const all = flatten(M.buildTemplate(() => {}));
  const by = a => all.filter(it => it.accelerator === a);
  for (const a of ['CmdOrCtrl+R', 'F5']) {
    const [it] = by(a);
    assert.ok(it && !it.role, a);
    const sent = [];
    flatten(M.buildTemplate(n => sent.push(n))).find(x => x.accelerator === a).click();
    assert.deepEqual(sent, ['reload-pane'], a);
  }
  const reloads = all.filter(it => it.role === 'reload' || it.role === 'forceReload');
  assert.deepEqual(reloads.map(it => it.accelerator), ['CmdOrCtrl+Shift+R']);
});

test('Ctrl+K et Ctrl+B restent aux sites : seulement affichés dans le menu', () => {
  const all = flatten(M.buildTemplate(() => {}));
  for (const a of ['CmdOrCtrl+K', 'CmdOrCtrl+B']) {
    const items = all.filter(it => it.accelerator === a);
    assert.ok(items.length === 1 && items[0].registerAccelerator === false, a);
  }
  assert.ok(all.some(it => it.accelerator === 'CmdOrCtrl+Shift+K' && it.registerAccelerator !== false), 'palette : Ctrl+Maj+K partout');
});

test('édition : couper, copier, coller, annuler, tout sélectionner conservés', () => {
  const roles = flatten(M.buildTemplate(() => {})).map(it => it.role).filter(Boolean);
  for (const r of ['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll', 'quit']) assert.ok(roles.includes(r), r);
});

test('install : menu posé, envoi à la fenêtre principale seulement, nom inconnu refusé', () => {
  let set = null;
  const Menu = { buildFromTemplate: t => ({ t }), setApplicationMenu: m => { set = m; } };
  const sent = [];
  const logs = [];
  let win = { isDestroyed: () => false, webContents: { send: (...a) => sent.push(a) } };
  const r = M.install({ Menu, getWindow: () => win, log: m => logs.push(m) });
  assert.ok(set && set === r.menu && Array.isArray(set.t));
  assert.equal(r.send('palette'), true);
  assert.deepEqual(sent, [['ui:command', 'palette']]);
  assert.equal(r.send('evil'), false);
  assert.equal(r.send({}), false);
  assert.equal(sent.length, 1);
  assert.ok(logs.length === 2 && logs.every(l => /commande inconnue/.test(l)));
  win = { isDestroyed: () => true, webContents: { send: () => { throw new Error('ne doit pas être appelé'); } } };
  assert.equal(r.send('palette'), false);
  win = null;
  assert.equal(r.send('palette'), false);
});
