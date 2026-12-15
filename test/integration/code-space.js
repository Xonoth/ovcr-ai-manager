// IPC, chiffrement et UI réels. Doubles pour les CLI et les dialogues natifs.
const path = require('node:path');
const fs = require('node:fs');
const { dialog } = require('electron');
const { scenario } = require('./harness');
const tools = require('../../code-tools');
tools.usage = async () => ({at:Date.now(),rows:[]});
tools.models = async () => ({options:[],autoEfforts:[]});
let projectDir, finish, auth = 'signedOut', accept = false;
let confirmation, preferMxc = true;
const launches = [];
require('../../code-terminal').session = async (ctx, output, done) => {
  launches.push(ctx);
  finish = done;
  return { write() {}, resize() {}, stop() { done(true); } };
};

scenario('Espace Code · parcours local', {
  seed(dir) {
    projectDir = path.join(path.dirname(dir), 'Mon projet [démo] & test');
    fs.mkdirSync(projectDir);
    fs.writeFileSync(path.join(projectDir, 'exemple.js'), 'const exemple = 1;');
  },
  beforeWindow() {
    tools.detect = async () => ({ codex: process.execPath, claude: process.execPath });
    tools.status = async () => auth;
    tools.launch = async (ctx, onExit) => { launches.push(ctx); finish = onExit; };
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [projectDir] });
    dialog.showMessageBox = async (_window, options) => {
      confirmation = options;
      return { response: accept ? 0 : 1, checkboxChecked: preferMxc };
    };
  }
}, async ({ win, js, check, waitFor, consoleErrors, userData }) => {
  const wait = () => waitFor(() => js('!document.querySelector("#codeSpace").hasAttribute("aria-busy")'));
  const click = async selector => {
    await js('document.querySelector(' + JSON.stringify(selector) + ').click(); true');
    await wait();
  };
  const button = name => click('[data-code="' + name + '"]');
  const list = () => js('ovcr.code.list()');
  const fill = (selector, value) => js(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); el.value = ${JSON.stringify(value)}; el.dispatchEvent(new Event('input',{bubbles:true})); return true; })()`);
  await click('#btnCodeSpace');
  await button('terminal-view');
  check('création proposée sur un profil vierge', await js('codeSpace.open && !!document.querySelector("#codeName")'));
  for (const [tool, label] of [['codex', 'Perso'], ['codex', 'Studio'], ['codex', 'Association'], ['claude', 'Perso'], ['claude', '<b>Studio</b>']]) {
    await button('add');
    await click('input[value="' + tool + '"]');
    await fill('#codeName', label);
    await click('#codeForm button[type=submit]');
  }
  let state = await list();
  check('5 profils distincts', state.profiles.length === 5 && new Set(state.profiles.map(p => p.id)).size === 5);
  check('nom traité comme texte', await js('!codePanel.querySelector("b") && codePanel.textContent.includes("<b>Studio</b>")'));
  check('aucun terminal au chargement', !launches.length);
  const last = state.profiles[4];
  await button('choose');
  state = await list();
  const project = state.projects[0];
  check('dossier choisi côté main', project.dir === projectDir && state.profiles[4].projectId === project.id);
  check('aucune autorisation de lecture implicite', !await js('ovcr.files.listDirectory(' + JSON.stringify(projectDir) + ').then(r=>r.ok)'));
  await button('start');
  check('pas de lancement déconnecté', !launches.length && (await list()).profiles[4].auth === 'signedOut');
  await button('login');
  check('confirmation refusée', !launches.length);
  accept = true;
  await button('login');
  check('connexion hors du projet', launches.length === 1 && launches[0].action === 'login' && launches[0].cwd !== projectDir);
  finish(true);
  await waitFor(() => js('!document.querySelector("[data-code=check]").disabled'));
  auth = 'subscription';
  await button('check');
  await fill('#codeNote', 'Relire la palette et les raccourcis.');
  await button('note');
  const bytes = fs.readFileSync(path.join(userData, 'code-space.dat'), 'utf8');
  check('les noms, chemins et notes ne sont pas en clair', !/Studio|Mon projet|Relire/.test(bytes));
  win.setContentSize(1000, 600);
  check('le sélecteur reste dans le panneau', await js('codePanel.scrollWidth === codePanel.clientWidth'));
  await button('resume');
  check('Claude ne reçoit pas les options Windows de Codex', !confirmation.checkboxLabel && !launches[1].preferMxc);
  check('sélecteur de reprise associé au bon profil', launches.length === 2 && launches[1].action === 'resume'
    && launches[1].cwd === projectDir && launches[1].home === launches[0].home && launches[1].home.includes(last.id));
  const first = state.profiles[0];
  await click('[data-profile="' + first.id + '"]');
  await js('codeProject.value=' + JSON.stringify(project.id) + '; codeProject.dispatchEvent(new Event("change",{bubbles:true}));true');
  await wait();
  check('note invisible sur un autre profil du même projet', await js('codeNote.value === ""'));
  await button('start');
  check('second agent bloqué dans le même dossier', launches.length === 2 && await js('codeMessage.textContent.includes("déjà")'));
  finish(true);
  await waitFor(() => js('!document.querySelector("#codeProfiles").textContent.includes("Terminal ouvert")'));
  await click('[data-profile="' + last.id + '"]');
  check('note retrouvée', await js('codeNote.value.startsWith("Relire")'));
  await button('archive');
  check('archive réversible', (await list()).profiles[4].archived && !await js('!!document.querySelector("[data-code=start]")'));
  await button('archive');
  await button('editor');
  check('éditeur ouvert après confirmation', await js('!codeSpace.open && !idePanel.classList.contains("collapsed") && fileList.textContent.includes("exemple.js")'));
  await js('openPalette();paletteInput.value="espace code";filterPalette();true');
  await click('[data-pcmd="open-code"]');
  check('ouverture par la palette', await js('codeSpace.open'));
  await button('close');
  win.webContents.reload();
  await waitFor(() => js('!!document.querySelector("#accountsList > *")'));
  await click('#btnCodeSpace');
  await button('terminal-view');
  check('profils et notes persistants, aucun lancement automatique', (await list()).profiles[4].notes[0].text.includes('Relire')
    && await js('document.querySelectorAll("[data-profile]").length === 5') && launches.length === 2);
  await click('[data-profile="' + first.id + '"]');
  await button('start');
  check('préférence MXC proposée au démarrage de Codex', confirmation.checkboxLabel?.includes('MXC') && confirmation.checkboxChecked && launches.at(-1).preferMxc);
  finish(true);
  await waitFor(() => js('!!document.querySelector("[data-code=resume]")'));
  preferMxc = false;
  await button('resume');
  check('choix de reprendre avec les réglages habituels', launches.at(-1).action === 'resume' && launches.at(-1).preferMxc === false);
  finish(true);
  await waitFor(() => js('!!document.querySelector("[data-code=resume]")'));
  check('aucune erreur de console', !consoleErrors.length, consoleErrors);
});
