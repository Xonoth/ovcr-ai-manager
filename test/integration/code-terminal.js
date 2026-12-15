// ConPTY, worker, IPC et xterm réels. Node simule deux outils interactifs hors ligne.
const fs = require('node:fs');
const path = require('node:path');
const { dialog } = require('electron');
const { scenario } = require('./harness');
const tools = require('../../code-tools');
const dirs = [];
let confirmClose = false, prompts = 0;
const names = ['Atlas', 'Lune', 'Orion', 'Nova', 'Iris'];
// Substitution avant chargement de code-terminal.js, limitée à ce processus de test.
tools.terminalArguments = async () => ['demo.cjs'];

scenario('Espace Code · terminaux intégrés', {
  seed(dir) {
    for (const name of names) {
      const current = path.join(path.dirname(dir), 'Projet ' + name);
      dirs.push(current);
      fs.mkdirSync(current);
      fs.writeFileSync(path.join(current, 'demo.cjs'), `
        const label = require('node:path').basename(process.cwd());
        const home = process.env.CODEX_HOME || process.env.CLAUDE_CONFIG_DIR;
        if (!home || !process.stdin.isTTY || !process.stdout.isTTY) process.exit(1);
        require('node:fs').writeFileSync('preuve.json', JSON.stringify({ home, pid: process.pid }));
        process.stdin.setRawMode(true);
        console.log('Session locale · ' + label);
        let received = '';
        process.stdin.on('data', data => {
          const value = received = (received + data.toString()).slice(-512);
          if (value.includes('PANNE')) {
            console.log('Error: impossible de démarrer <b>test</b>');
            console.log('path must be shorter than SUN_LEN');
            setTimeout(() => process.exit(23), 100);
            return;
          }
          if (value.includes('QUITTER')) process.exit(0);
          if (value.includes('BonjourLune')) { console.log('Reçu BonjourLune'); received = ''; }
        });
      `);
    }
  },
  beforeWindow() {
    tools.detect = async () => ({ codex: process.env.OVCR_TEST_NODE, claude: process.env.OVCR_TEST_NODE });
    tools.status = async () => 'subscription';
    tools.models = async () => ({options:[],autoEfforts:[]});
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dirs.shift()] });
    dialog.showMessageBox = async () => ({ response: 0 });
    dialog.showMessageBoxSync = () => { prompts++; return confirmClose ? 1 : 0; };
  }
}, async ({ win, js, check, waitFor, consoleErrors, delay }) => {
  const wait = () => waitFor(() => js('!codeSpace.hasAttribute("aria-busy")'));
  const click = async selector => {
    await wait();
    await js('document.querySelector(' + JSON.stringify(selector) + ').click();true');
    await wait();
  };
  const button = name => click('[data-code="' + name + '"]');
  const list = () => js('ovcr.code.list()');
  const profiles = [];
  const paths = [...dirs];
  const visible = () => js('document.querySelectorAll(".code-session:not([hidden])").length');
  const pane = i => '[data-session="' + profiles[i].id + '"]';
  const inspect = (i, prop) => js('document.querySelector(' + JSON.stringify(pane(i)) + ')' + prop);
  const output = i => inspect(i, '?.querySelector(".xterm-rows")?.textContent || ""');
  const draft = (i, text) => inspect(i, '.querySelector(".code-composer textarea").value = ' + JSON.stringify(text)
    + ';document.querySelector(' + JSON.stringify(pane(i)) + ').querySelector(".code-composer textarea").dispatchEvent(new Event("input"));true');
  const choose = i => click('[data-profile="' + profiles[i].id + '"]');
  await click('#btnCodeSpace');
  await button('terminal-view');
  win.setContentSize(1400, 850);
  for (const [i, name] of names.entries()) {
    const tool = i % 2 ? 'claude' : 'codex';
    const result = await js('ovcr.code.add(' + JSON.stringify(tool) + ',' + JSON.stringify(name) + ')');
    profiles.push(result);
    await js('ovcr.code.project(' + JSON.stringify(result.id) + ',null)');
  }
  await button('refresh');
  for (let i = 0; i < names.length; i++) {
    await choose(i);
    await button('start');
    if (!await js('!!document.querySelector(' + JSON.stringify(pane(i)) + ')')) {
      throw new Error('démarrage ' + await js('codeMessage.textContent') + ' ' + JSON.stringify(consoleErrors));
    }
    await waitFor(async () => (await output(i)).includes(names[i]), 10000, 'rendu du terminal ' + i);
    const proof = JSON.parse(fs.readFileSync(path.join(paths[i], 'preuve.json')));
    check('processus et dossier dédiés à ' + names[i], proof.home.includes(profiles[i].id) && !!proof.pid);
    if (!i) await draft(0, 'BrouillonAtlas');
    if (i === 1) {
      check('deux outils visibles côte à côte', await visible() === 2);
      await draft(1, 'BonjourLune');
      await click(pane(1) + ' [data-session-action=insert]');
      await waitFor(async () => (await output(1)).includes('BonjourLune'), 5000, 'insertion');
      check('texte destiné au second terminal uniquement', !(await output(0)).includes('BonjourLune'));
      check('brouillon du premier inchangé', await inspect(0, '.querySelector(".code-composer textarea").value') === 'BrouillonAtlas');
    }
  }
  const state = await list();
  const tokens = state.profiles.map(p => p.sessionId);
  const pids = paths.map(dir => JSON.parse(fs.readFileSync(path.join(dir, 'preuve.json'))).pid);
  const exited = pid => {
    try { process.kill(pid, 0); return false; } catch (e) { return e.code === 'ESRCH'; }
  };
  check('un processus par profil', new Set(pids).size === names.length);
  check('cinq jetons distincts et cinq sessions actives', tokens.every(Boolean) && new Set(tokens).size === 5);
  check('saisie croisée refusée', !await js('ovcr.code.input(' + JSON.stringify(profiles[0].id) + ',' + JSON.stringify(tokens[2]) + ',"Interdit")'));
  await button('split');
  await choose(0);
  await waitFor(async () => (await output(0)).includes(names[0]), 4000, 'rendu après redimensionnement');
  check('retour au premier compte en vue simple', await visible() === 1 && !await inspect(0, '.hidden'));
  await button('close');
  await click('#btnCodeSpace');
  check('le retour aux comptes web laisse les sessions intactes', (await list()).profiles.every((p,i) => p.sessionId === tokens[i]));
  await button('split');
  win.setContentSize(1000, 600);
  await delay(250);
  check('aucun débordement à la taille minimale', await js('codeDeck.scrollWidth === codeDeck.clientWidth && codeSpace.scrollHeight === codeSpace.clientHeight'));
  await click(pane(0) + ' [data-session-action=settings]');
  check('la note de projet reste accessible en cours de session', await js('!codePanel.hidden && !!document.querySelector("#codeNote")'));
  await button('back');
  await js('window.confirm = () => true;true');
  await click(pane(0) + ' [data-session-action=stop]');
  await waitFor(async () => !(await list()).profiles[0].sessionId, 7000, 'arrêt ciblé');
  await waitFor(() => exited(pids[0]), 5000, 'fin du processus ciblé');
  check('arrêter un profil ne coupe aucun autre terminal', (await list()).profiles.slice(1).every((p,i) => p.sessionId === tokens[i+1]));
  await choose(1);
  await draft(1, 'QUITTER');
  await click(pane(1) + ' [data-session-action=insert]');
  await waitFor(async () => !(await list()).profiles[1].sessionId, 5000, 'sortie normale');
  await waitFor(() => js('!document.querySelector(' + JSON.stringify(pane(1)) + ')'),5000,'destruction de la vue du terminal');
  await choose(2);
  await waitFor(() => inspect(2,'.classList.contains("is-current")'),5000,'ciblage du terminal de test');
  await draft(2, 'PANNE');
  await click(pane(2) + ' [data-session-action=insert]');
  await waitFor(() => js('!!document.querySelector("#codeFailure")'), 6000, 'affichage du diagnostic');
  const report = await js('codeFailure.textContent');
  check('code natif et diagnostic conservés en cas de panne', report.includes('23') && report.includes('SUN_LEN') && report.includes('limite Windows'), report);
  check('erreur affichée comme texte', report.includes('<b>test</b>') && await js('!codeFailure.querySelector("b")'));
  await choose(0);
  check('diagnostic invisible sur les autres profils', !await js('!!document.querySelector("#codeFailure")'));
  await choose(2);
  await button('dismiss');
  check('diagnostic effaçable', !await js('!!document.querySelector("#codeFailure")'));
  win.webContents.reload();
  await waitFor(() => prompts > 0, 4000, 'confirmation avant rechargement');
  check('un rechargement refusé laisse les autres sessions intactes', (await list()).profiles[3].sessionId === tokens[3]);
  confirmClose = true;
  const ready = new Promise(resolve => win.webContents.once('did-finish-load', resolve));
  win.webContents.reload();
  await ready;
  await waitFor(() => js('!!document.querySelector("#accountsList > *")'));
  await waitFor(() => pids.every(exited), 8000, 'fermeture de tous les processus de travail');
  check('rechargement sans session orpheline', (await list()).profiles.every(p => !p.sessionId));
  check('aucune erreur de console', !consoleErrors.length, consoleErrors);
});
