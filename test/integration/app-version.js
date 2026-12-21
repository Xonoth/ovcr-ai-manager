// Même version et mêmes notes dans les trois configurations de la fenêtre.
const fs = require('node:fs');
const path = require('node:path');
const { scenario } = require('./harness');
const { version } = require('../../package.json');
const tools = require('../../code-tools');
tools.detect = async () => ({ codex: null, claude: null });
tools.usage = async () => ({ at: Date.now(), rows: [] });

scenario('Numéro de version et nouveautés', {}, async ({ win, js, check, waitFor, delay, consoleErrors }) => {
  const capture = async name => {
    if (!process.env.OVCR_CHAT_CAPTURE) return;
    await delay(200);
    fs.writeFileSync(path.join(process.env.OVCR_CHAT_CAPTURE, name + '.png'), (await win.webContents.capturePage()).toPNG());
  };
  await waitFor(() => js('!!document.querySelector(".side-foot .version-button:not([hidden])")'));
  check('version identique au diagnostic', await js('ovcr.diag.get().then(d => d.app.version)') === version);
  const open = async location => {
    const selector = JSON.stringify(location + ' .version-button');
    const text = await js(`(() => {
      const b = document.querySelector(${selector});
      const r = b.getBoundingClientRect();
      if (document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) !== b) return null;
      b.focus();
      b.click();
      return b.textContent;
    })()`);
    check('version visible et accessible dans ' + location, text === 'v' + version, text);
    check('fiche de la version courante', await js('versionDialog.open && versionTitle.innerText') === 'AI Manager ' + version);
    check('notes renseignées pour cette version', await js('!!versionDialog.querySelector("[data-release]:not([hidden]) li") && versionDialog.querySelector(".version-fallback").hidden'));
  };
  win.setContentSize(1120, 720);
  await delay(250);
  await capture('accueil');
  await open('.side-foot');
  await capture('nouveautes');
  await js('versionDialog.querySelector("button").click()');
  check('fermeture et retour au bouton', await js('!versionDialog.open && document.activeElement.matches(".side-foot .version-button")'));
  win.setContentSize(1000, 600);
  await js('document.querySelector(".side-head [data-cmd=toggle-dashboard]").click()');
  await delay(300);
  await capture('barre-repliee');
  check('barre repliée sans débordement', await js('document.querySelector(".workspace-header").scrollWidth <= document.querySelector(".workspace-header").clientWidth'));
  await open('.workspace-header');
  check('fiche lisible dans une petite fenêtre', await js('versionDialog.scrollWidth <= versionDialog.clientWidth && versionDialog.scrollHeight <= versionDialog.clientHeight'));
  await js('versionDialog.requestClose()');
  await waitFor(() => js('!versionDialog.open'));
  await js('btnCodeSpace.click()');
  await waitFor(() => js('codeSpace.open && !codeSpace.hasAttribute("aria-busy")'));
  await capture('code');
  await open('.code-foot');
  win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
  win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
  await waitFor(() => js('!versionDialog.open'));
  check('le retour laisse l’Espace Code ouvert', await js('codeSpace.open && document.activeElement.matches(".code-foot .version-button")'));
  check('aucune erreur de rendu', !consoleErrors.length, consoleErrors);
});
