// Écran réel, serveur MCP local et réponses de modèle simulées.
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID}=require('node:crypto');
const {dialog} = require('electron');
const {scenario} = require('./harness');
const {serverFixture}=require('../helpers/studio-server');
const tools = require('../../code-tools');
const runner = require('../../chat-runner');
const calls=[], prompts=[];
let dir;
runner.runChat=ctx=>{
  calls.push(ctx);
  return {cancel(){},done:(async()=>{
    await new Promise(resolve=>setTimeout(resolve,240));
    if (ctx.child) return {answer:'Analyse de la suite de tests du projet.'};
    if (ctx.relay) {
      const result=await (await fetch(ctx.relay,{method:'POST',body:JSON.stringify({jsonrpc:'2.0',id:1,
        method:'tools/call',params:{name:'rechercher',arguments:{query:'galerie'}}})})).json();
      return {remote:randomUUID(),answer:result.result.content[0].text};
    }
    return {remote:randomUUID(),answer:'Revue programmée terminée.'};
  })()};
};
scenario('Chat · MCP, sous-agents et tâches', {
  seed(user) {
    dir=path.join(path.dirname(user),'Galerie');
    fs.mkdirSync(dir,{recursive:true});
  },
  beforeWindow() {
    tools.detect=async()=>({codex:process.env.OVCR_TEST_NODE,claude:process.env.OVCR_TEST_NODE});
    tools.models=async()=>({options:[{id:'demo',label:'Modèle du profil',efforts:['high']}],autoEfforts:[]});
    tools.status=async()=>'subscription';
    tools.claudeSession=async()=>({auth:'subscription',account:'demo'});
    tools.usage=async()=>({at:Date.now(),rows:[]});
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[dir]});
    dialog.showMessageBox=async(_,options)=>{prompts.push(options);return {response:0,checkboxChecked:true};};
    dialog.showMessageBoxSync=()=>1;
  }
},async({win,js,check,waitFor,delay,consoleErrors})=>{
  const when=(code,label)=>waitFor(()=>js(code),8000,label);
  const idle=()=>when('!codeSpace.hasAttribute("aria-busy") && !studioDialog.inert','repos');
  const click=async selector=>{
    await idle();
    await js('document.querySelector('+JSON.stringify(selector)+').click();true');
    await idle();
  };
  const set=text=>js('chatPrompt.focus();chatPrompt.value='+JSON.stringify(text)+';chatPrompt.dispatchEvent(new Event("input"));true');
  const capture=async name=>{
    if (!process.env.OVCR_CHAT_CAPTURE) return;
    await delay(280);
    fs.writeFileSync(path.join(process.env.OVCR_CHAT_CAPTURE,name+'.png'),(await win.webContents.capturePage()).toPNG());
  };
  const first=await js('ovcr.code.add("codex","Personnel")');
  const second=await js('ovcr.code.add("claude","Claude Pro")');
  for (const id of [first.id,second.id]) await js('ovcr.code.project("'+id+'",null)');
  win.setContentSize(1320,840);
  const server=await serverFixture();
  try {
    await click('#btnCodeSpace');
    await when('!chatModel.disabled','initialisation');
    await set('/agents');
    await js('chatPrompt.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true,cancelable:true}));true');
    await when('studioDialog.open && !studioAgents.hidden && studioRoles.childElementCount===3','sous-agents');
    await click('#studioRoles label:first-child input');
    await click('#studioRoles label:last-child input');
    await capture('agents');
    await click('[data-studio=mcp]');
    await js('studioServerName.value="Documentation";studioServerUrl.value='+JSON.stringify(server.url)+';studioServerForm.requestSubmit();true');
    await idle();
    check('découverte MCP dans le profil',await js('studioServers.querySelectorAll("input").length===2'),await js('studioStatus.textContent'));
    await click('#studioServers input');
    await capture('mcp');
    await click('#studioApply');
    check('choix appliqué au brouillon',await js('studioChips.childElementCount===3'));
    await set('Résume la documentation du projet');
    await click('#chatSend');
    await when('chatFeed.textContent.includes("Documentation du projet") && !chatAccess.disabled','réponse avec outil');
    check('analyses en lecture seule et synthèse principale',calls.length===3 && calls[0].child && calls[1].child && !calls[0].edit &&
      !calls[0].relay && calls[2].text.includes('Analyse de la suite'));
    check('appel explicitement autorisé',server.calls.length===1 && prompts.some(p=>p.detail?.includes('galerie') && p.detail.includes('rechercher')));
    check('rapports conservés et outils retirés',await js('studioChips.hidden && chatFeed.querySelectorAll(".studio-report").length===2'));
    await click('[data-profile="'+second.id+'"]');
    await when('chatIdentity.textContent.includes("Claude Pro") && !chatStudio.disabled','profil Claude');
    await click('#chatStudio');
    check('autre profil sans serveur ni sélection',await js('!studioServers.childElementCount && !studioRoles.querySelector("input:checked")'));
    await click('[data-studio=automations]');
    await js('studioTaskName.value="Revue du matin";studioFrequency.value="daily";studioPrompt.value="Analyse les changements récents et propose les tests prioritaires.";studioTaskForm.requestSubmit();true');
    await idle();
    check('planification confirmée',await js('studioTasks.textContent.includes("Revue du matin")'),await js('studioStatus.textContent'));
    await capture('taches');
    await click('.studio-actions button:nth-child(2)');
    check('pause de la récurrence',await js('studioTasks.textContent.includes("En pause")'));
    await click('.studio-actions button');
    await when('chatThreads.textContent.includes("Auto · Revue du matin") && !chatStudio.disabled','résultat de la tâche');
    await click('#studioReload');
    await click('.studio-log summary');
    await click('.studio-log button');
    await when('chatFeed.textContent.includes("Revue programmée terminée.")','discussion générée');
    check('tâche avec le bon profil en lecture seule',calls.length===4 && calls[3].tool==='claude' && !calls[3].edit && !calls[3].relay);
    const projectId=(await js('ovcr.code.list()')).profiles.find(p=>p.id===first.id).projectId;
    const spec={projectId,model:'',effort:'',frequency:'once',name:'Bilan',prompt:'Résume les changements.',next:Date.now()+1500};
    const scheduled=await js('ovcr.chat.task("'+first.id+'","add",'+JSON.stringify(spec)+')');
    check('échéance ponctuelle enregistrée',scheduled.ok);
    const before=prompts.length;
    await waitFor(async()=>{
      const state=await js('ovcr.chat.studio("'+first.id+'","subscription")');
      return state.tasks?.[0]?.runs[0]?.status==='done';
    },24000,'déclenchement réel du minuteur');
    check('automatisation en arrière-plan, sans redemander les droits ni changer de profil',
      prompts.length===before && calls.length===5 && calls[4].scheduled && calls[4].tool==='codex' &&
      await js('chatIdentity.textContent.includes("Claude Pro") && !chatThreads.textContent.includes("Auto · Bilan")'));
    check('aucune erreur de console',!consoleErrors.length,consoleErrors);
  } finally {server.close();}
});
