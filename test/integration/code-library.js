// Services Web simulés dans deux vraies partitions Electron. Aucun trafic externe.
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {session,dialog,webContents} = require('electron');
const {scenario,plainEnvelope,sampleAccount} = require('./harness');
const tools = require('../../code-tools');
let project;
scenario('Historique unifié · navigation Web et code', {
  seed(dir) {
    fs.writeFileSync(path.join(dir,'accounts.json'),plainEnvelope([sampleAccount(1),sampleAccount(2)]));
    project = path.join(path.dirname(dir),'Atelier');
    fs.mkdirSync(project);
  },
  beforeWindow() {
    tools.detect = async () => ({codex:process.env.OVCR_TEST_NODE,claude:process.env.OVCR_TEST_NODE});
    tools.status = async () => 'subscription';
    tools.claudeSession = async () => ({auth:'subscription',account:'dev'});
    tools.usage = async () => ({at:Date.now(),rows:[]});
    tools.models = async () => ({options:[],autoEfforts:[]});
    dialog.showOpenDialog = async () => ({canceled:false,filePaths:[project]});
  }
},async ({win,js,check,waitFor,delay,userData,consoleErrors}) => {
  for (const n of [1,2]) session.fromPartition('persist:profil_'+n).protocol.handle('https',() =>
    new Response('<!doctype html><title>Accueil</title><p>Service de test</p>',{headers:{'content-type':'text/html'}}));
  const wait = (code,name) => waitFor(() => js(code),7000,name);
  const click = selector => js('document.querySelector('+JSON.stringify(selector)+').click();true');
  const list = id => js('ovcr.library.history("acc_'+id+'")');
  async function visit(n,service,pathname,title) {
    await js('openService("acc_'+n+'","'+service+'");true');
    const page = await waitFor(async () => {
      const guest = webContents.getAllWebContents().find(w=>w.getType()==='webview' && !w.isDestroyed()
        && w.session===session.fromPartition('persist:profil_'+n) && !w.isLoading()
        && w.getURL().startsWith(service === 'claude' ? 'https://claude.ai/' : 'https://chatgpt.com/'));
      return guest;
    },6000,'page simulée');
    await page.executeJavaScript('history.pushState(null,"",'+JSON.stringify(pathname)+');document.title='+JSON.stringify(title)+';true');
    await waitFor(async () => (await list(n)).rows.some(r => r.title === title),5000,'indexation '+title);
    return page;
  }
  const uuid = randomUUID();
  const page = await visit(1,'claude','/chat/'+uuid+'?token=ignorer#texte','Architecture du studio');
  await page.executeJavaScript('document.title="Architecture de l’atelier";true');
  await waitFor(async () => (await list(1)).rows[0].title.includes('atelier'),5000,'titre ajusté');
  const first = (await list(1)).rows[0];
  const info = await js('ovcr.library.action("acc_1","'+first.id+'","open")');
  check('URL canonique et titre mis à jour sans doublon',info.url==='https://claude.ai/chat/'+uuid && (await list(1)).rows.length===1);
  check('vue refusée si la partition ne correspond pas',!(await js('ovcr.library.attach("acc_2","claude",'+page.id+')')).ok);
  check('lien rejeté sur autre compte',!(await js('ovcr.library.action("acc_2","'+first.id+'","open")')).ok);
  await visit(2,'claude','/chat/'+uuid,'Conversation du second compte');
  await visit(1,'chatgpt','/c/'+randomUUID(),'Préparer une revue de code');
  const local = await js('ovcr.code.add("claude","Développement")');
  await js('ovcr.code.project("'+local.id+'",null)');
  const home = path.join(userData,'code-profiles',local.id,'config','projects','atelier');
  fs.mkdirSync(home,{recursive:true});
  const remote = randomUUID();
  const turn = (role,content) => JSON.stringify({sessionId:remote,cwd:project,type:role,message:{role,content},timestamp:new Date().toISOString()});
  fs.writeFileSync(path.join(home,remote+'.jsonl'),[turn('user','Plan du module de recherche'),turn('assistant','Réponse locale')].join('\n'));
  await click('#btnLibrary');
  await wait('libraryList.querySelectorAll(".library-item").length===2','liens du premier compte');
  check('séparation des comptes et des profils non associés',await js('!libraryList.textContent.includes("second compte") && !libraryList.textContent.includes("module")'));
  await click('#librarySettings');
  await js('const choice=document.querySelector("#libraryChoices select");choice.selectedIndex=1;choice.dispatchEvent(new Event("change"));true');
  await wait('libraryList.textContent.includes("module")','lecture automatique du terminal');
  check('association explicite et index des sessions locales',(await js('ovcr.library.catalog()')).accounts[0].links[0]===local.id);
  await click('.library-fav');
  await wait('!!document.querySelector(".library-fav[aria-pressed=true]")','favori');
  if (process.env.OVCR_CHAT_CAPTURE) {
    win.setContentSize(1280,822);
    await delay(240);
    fs.writeFileSync(path.join(process.env.OVCR_CHAT_CAPTURE,'historique.png'),(await win.webContents.capturePage()).toPNG());
  }
  await click('[data-tab="favorites"]');
  check('filtre des favoris',await js('libraryList.querySelectorAll(".library-item").length===1'));
  await click('[data-tab="web"]');
  check('filtre Web',await js('libraryList.querySelectorAll(".library-item").length===2'));
  await js('librarySearch.value="PREPARER";librarySearch.dispatchEvent(new Event("input"));true');
  check('recherche sans accents',await js('libraryList.querySelectorAll(".library-item").length===1 && libraryList.textContent.includes("revue")'));
  await js('libraryAccount.value="web/acc_2";libraryAccount.dispatchEvent(new Event("change"));true');
  await wait('libraryList.textContent.includes("second compte")','autre compte');
  check('changement de compte sans fuite des résultats',await js('!librarySearch.value && libraryList.querySelectorAll(".library-item").length===1'));
  await click('.library-open');
  await wait('!library.open && document.querySelector("#pane1 webview").getAttribute("src").includes("/chat/")','réouverture Web');
  check('la page Web est rouverte sur la partition d’origine',await js('document.querySelector("#pane1 webview").getAttribute("partition")==="persist:profil_2"'));
  await click('#btnLibrary');
  await wait('libraryAccount.value==="web/acc_2" && !libraryRefresh.disabled','compte actif');
  await js('libraryAccount.value="web/acc_1";libraryAccount.dispatchEvent(new Event("change"));true');
  await wait('libraryList.textContent.includes("module")','profil associé retrouvé');
  await click('[data-tab="code"]');
  await click('.library-open');
  await wait('codeSpace.open && chatFeed.textContent.includes("Réponse locale")','ouverture de la discussion locale');
  check('la session locale est ouverte dans le bon profil',await js('chatIdentity.textContent.includes("Développement")'));
  await wait('chatThreads.textContent.includes("atelier")','liens du profil dans la barre du chat');
  check('la barre latérale filtre les liens par compte et fournisseur',await js('chatTotal.textContent==="2" && !chatThreads.textContent.includes("revue") && !chatThreads.textContent.includes("second compte")'));
  check('index Web chiffré',!fs.readFileSync(path.join(userData,'web-history.dat'),'utf8').includes('atelier'));
  check('aucune erreur de console',!consoleErrors.length,consoleErrors);
});
