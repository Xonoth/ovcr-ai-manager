// Deux processus locaux écrivent en parallèle dans les copies. Aucun réseau.
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {dialog} = require('electron');
const {scenario} = require('./harness');
const tools = require('../../code-tools');
const runner = require('../../chat-runner');
const actual = runner.runChat;
const launches = [];
let dir, gate, confirm;
runner.runChat = (ctx,update) => actual(ctx,update,undefined,async context=>{
  launches.push(context);
  const env = tools.environment(process.env,ctx.tool,ctx.home);
  env.OVCR_DUO_TEST = gate;
  return {args:['agent.cjs',ctx.tool,randomUUID()],env};
});

scenario('Espace Code · Duo sur le même projet', {
  seed(user) {
    dir = path.join(path.dirname(user),'Studio');
    gate = path.join(path.dirname(user),'ready');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir,'accueil.js'),'const titre = "Studio";');
    fs.writeFileSync(path.join(dir,'menu.css'),'.menu { color: white; }');
    fs.writeFileSync(path.join(dir,'ancien.txt'),'à garder');
    fs.writeFileSync(path.join(dir,'agent.cjs'),`
      const fs=require('node:fs');
      const [,,tool,id]=process.argv;
      process.stdin.resume();
      const emit=obj=>console.log(JSON.stringify(obj));
      fs.writeFileSync('accueil.js','const titre = "' + (tool==='codex'?'Studio créatif':'Studio photo') + '";');
      if(tool==='codex'){
        fs.writeFileSync('menu.css','.menu { color: violet; }');
        fs.unlinkSync('ancien.txt');
        emit({type:'thread.started',thread_id:id});
      } else {
        fs.writeFileSync('galerie.js','const galerie = [];');
        emit({type:'system',subtype:'init',session_id:id});
      }
      const tick=setInterval(()=>{
        if(!fs.existsSync(process.env.OVCR_DUO_TEST))return;
        clearInterval(tick);
        if(tool==='codex') {
          emit({type:'item.completed',item:{type:'agent_message',text:'Navigation mise à jour.'}});
          emit({type:'turn.completed'});
        } else emit({type:'result',subtype:'success',result:'Galerie ajoutée.',session_id:id});
      },50);
    `);
  },
  beforeWindow() {
    tools.detect = async () => ({codex:process.env.OVCR_TEST_NODE,claude:process.env.OVCR_TEST_NODE});
    tools.models = async ({tool}) => ({options:tool==='codex'?
      [{id:'gpt-test',label:'GPT Test',efforts:['high']}]:[{id:'sonnet',label:'Sonnet',efforts:['low']}],autoEfforts:[]});
    tools.status = async () => 'subscription';
    tools.claudeSession = async () => ({auth:'subscription',account:'test'});
    tools.usage = async () => ({at:Date.now(),rows:[]});
    dialog.showOpenDialog = async()=>({canceled:false,filePaths:[dir]});
    dialog.showMessageBox = async(_,options)=>{confirm=options;return {response:0,checkboxChecked:true};};
    dialog.showMessageBoxSync = () => 1;
  }
},async ({win,js,check,waitFor,delay,consoleErrors})=>{
  const when = (code,label) => waitFor(()=>js(code),9000,label);
  const idle = () => when('!codeSpace.hasAttribute("aria-busy")','repos');
  const click = async selector=>{
    await idle();
    await js('document.querySelector('+JSON.stringify(selector)+').click();true');
    await idle();
  };
  const capture = async name=>{
    if (!process.env.OVCR_CHAT_CAPTURE) return;
    await delay(240);
    fs.writeFileSync(path.join(process.env.OVCR_CHAT_CAPTURE,name+'.png'),(await win.webContents.capturePage()).toPNG());
  };
  const first = await js('ovcr.code.add("codex","Personnel")');
  const second = await js('ovcr.code.add("claude","Claude Pro · Studio")');
  await js('ovcr.code.project("'+first.id+'",null)');
  win.setContentSize(1320,840);
  await click('#btnCodeSpace');
  await click('#codeDuo');
  check('choix du partenaire Claude',await js('duoDialog.open && duoPeer.value==="'+second.id+'" && !duoSubmit.disabled'));
  await when('duoMembers.querySelectorAll(".agent-models select:first-child:enabled").length===2','catalogues Duo');
  await js('duoMembers.querySelectorAll(".agent-models").forEach(row=>{const [m,e]=row.children;m.selectedIndex=1;m.dispatchEvent(new Event("change"));e.selectedIndex=1;e.dispatchEvent(new Event("change"));});true');
  await capture('duo-creation');
  await click('#duoSubmit');
  await when('!duoDialog.open && chatFolderName.textContent.includes("Duo")','création');
  check('confirmation avec chemin et profils',confirm.detail.includes(dir) && confirm.detail.includes('Claude Pro · Studio'));
  const list = () => js('ovcr.code.list()');
  const {projects,profiles} = await list();
  const copies = profiles.map(p=>projects.find(x=>x.id===p.projectId).dir);
  check('deux projets distincts, même Duo',copies[0]!==copies[1] && profiles[0].duo.id===profiles[1].duo.id);
  check('choix Codex du Duo repris dans le chat',await js('chatModel.value==="gpt-test" && chatEffort.value==="high"'));
  const send = async task=>{
    await when('!chatAccess.disabled && !chatPrompt.readOnly','projet accessible');
    await js('chatAccess.value="edit";chatAccess.dispatchEvent(new Event("change"));chatPrompt.value='+JSON.stringify(task)+';chatPrompt.dispatchEvent(new Event("input"));true');
    await click('#chatSend');
    await when('!!chatFeed.querySelector(".chat-working")','envoi');
  };
  await send('Améliore la navigation et propose un titre.');
  await click('[data-profile="'+second.id+'"]');
  await when('chatIdentity.textContent.includes("Claude Pro")','second profil');
  await when('chatModel.value==="sonnet" && chatEffort.value==="low"','choix Claude du Duo repris dans le chat');
  await send('Ajoute une galerie et propose un titre.');
  await waitFor(()=>copies.every(d=>fs.readFileSync(path.join(d,'accueil.js'),'utf8').includes('Studio ')),6000,'travail simultané');
  check('deux agents actifs dans des répertoires isolés',launches.length===2 && launches.every((ctx,i)=>ctx.edit && ctx.cwd===copies[i])
    && (await list()).profiles.every(p=>p.running==='chat'));
  check('projet préservé pendant les deux réponses',fs.readFileSync(path.join(dir,'accueil.js'),'utf8')==='const titre = "Studio";');
  check('modèles et niveaux propres à chaque rôle du Duo',launches[0].model==='gpt-test' && launches[0].effort==='high' &&
    launches[1].model==='sonnet' && launches[1].effort==='low');
  await capture('duo-actif');
  await click('#codeDuo');
  check('aucune intégration pendant le travail',await js('duoSubmit.disabled && duoStatus.textContent.includes("fin des réponses")'));
  await click('#duoClose');
  fs.writeFileSync(gate,'ok');
  await waitFor(async ()=>(await list()).profiles.every(p=>!p.running));
  await when('chatFeed.textContent.includes("Galerie ajoutée") && codeCount.textContent.startsWith("0")','fin des réponses');
  await click('#codeDuo');
  await when('duoRows.querySelectorAll(".duo-line").length===4','aperçu des fichiers');
  check('conflit signalé et aucun choix imposé',await js('duoSubmit.disabled && duoSummary.textContent.includes("1 conflit")'));
  await click('#duoSafe');
  check('changements sans conflit sélectionnés hors suppression',await js('duoSubmit.textContent.includes("(2)")'));
  await click('#duoRows .duo-line:has(.conflict) button');
  await when('duoCompare.querySelectorAll(".duo-full pre").length===3','trois versions');
  check('comparaison des deux réponses avec le projet',await js('duoCompare.textContent.includes("Studio créatif") && duoCompare.textContent.includes("Studio photo")'));
  await capture('duo-comparaison');
  await js('const choice=document.querySelector("#duoCompare .merge-row select");choice.value="claude";choice.dispatchEvent(new Event("change"));true');
  await click('#duoCompare .merge-choices .btn-sm');
  check('choix retenu par bloc',await js('duoRows.querySelector(".conflict + select").value==="blocks"'));
  await click('#duoSubmit');
  await when('!duoDialog.open && !chatFolderName.textContent.includes("Duo")','retour au projet');
  const read = name=>fs.readFileSync(path.join(dir,name),'utf8');
  check('intégration des deux contributions et arbitrage explicite',read('accueil.js').includes('Studio photo') && read('menu.css').includes('violet') && read('galerie.js').includes('galerie'));
  check('suppression ignorée, copies préservées',read('ancien.txt')==='à garder' && copies.every(x=>fs.existsSync(x)));
  check('profils de retour sur le projet d’origine',(await list()).profiles.every(p=>!p.duo && p.projectId===profiles[0].duo.source));
  check('aucune erreur de console',!consoleErrors.length,consoleErrors);
});
