// Chaque outil est remplacé par un enfant Node interactif avec entrée et sortie réelles.
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {dialog}=require('electron');
const {scenario}=require('./harness');
const tools=require('../../code-tools');
const runner=require('../../chat-runner');
const run=runner.runChat,launched=[],consents=[];
let dir;
runner.runChat=(ctx,update)=>run(ctx,update,undefined,async context=>{
  launched.push(context);
  const remote=ctx.remote || randomUUID();
  return {live:true,args:[path.resolve(__dirname,'../helpers/live-agent.cjs'),ctx.tool,remote],env:tools.environment(process.env,ctx.tool,ctx.home)};
});
scenario('Chat · pilotage en direct des deux outils et validation unique',{
  seed(user) {
    dir=path.join(path.dirname(user),'Catalogue');
    fs.mkdirSync(dir);
  },
  beforeWindow() {
    tools.detect=async()=>({codex:process.env.OVCR_TEST_NODE,claude:process.env.OVCR_TEST_NODE});
    tools.models=async()=>({options:[],autoEfforts:[]});
    tools.status=async()=>'subscription';
    tools.claudeSession=async()=>({auth:'subscription',account:'demo'});
    tools.usage=async()=>({at:Date.now(),rows:[{name:'5 h',percent:15},{name:'7 jours',percent:22}]});
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[dir]});
    dialog.showMessageBox=async(_,options)=>{consents.push(options);return {response:0,checkboxChecked:true};};
    dialog.showMessageBoxSync=()=>1;
  }
},async({win,js,check,waitFor,delay,consoleErrors})=>{
  const when=(code,label)=>waitFor(()=>js(code),9000,label);
  const idle=()=>when('!codeSpace.hasAttribute("aria-busy")','repos');
  const click=async selector=>{
    await idle();
    await js('document.querySelector('+JSON.stringify(selector)+').click();true');
    await idle();
  };
  const draft=text=>js('chatPrompt.value='+JSON.stringify(text)+';chatPrompt.dispatchEvent(new Event("input"));true');
  const capture=async name=>{
    if (!process.env.OVCR_CHAT_CAPTURE) return;
    await delay(240);
    fs.writeFileSync(path.join(process.env.OVCR_CHAT_CAPTURE,name+'.png'),(await win.webContents.capturePage()).toPNG());
  };
  const first=await js('ovcr.code.add("codex","Personnel")');
  const second=await js('ovcr.code.add("claude","Studio")');
  for(const id of [first.id,second.id]) await js('ovcr.code.project("'+id+'",null)');
  win.setContentSize(1320,940);
  await click('#btnCodeSpace');
  await when('!chatAccess.disabled','initialisation');
  check('notifications désactivées par défaut',await js('chatAlerts.getAttribute("aria-pressed")==="false"'));
  for (const profile of [first,second]) {
    const codex=profile===first;
    if (!codex) await click('[data-profile="'+second.id+'"]');
    await when('!chatAccess.disabled','accès');
    await js('chatAccess.value="ask";chatAccess.dispatchEvent(new Event("change"));true');
    await draft('Ajoute une recherche par titre dans le catalogue et vérifie le résultat.');
    await click('#chatSend');
    await when('!chatSteer.hidden && !!chatFeed.querySelector(".live-tasks")','plan en direct');
    check('mode interactif confirmé et appliqué au seul tour',launched.at(-1).interactive && launched.at(-1).live &&
      consents.at(-1).detail.includes('Validation interactive') && await js('chatAccess.value==="read"'));
    check('tâches et activité en direct',await js('chatFeed.innerText.includes("1 / 3") && chatFeed.textContent.includes("recherche.js")'));
    await draft('Pense aussi à la navigation au clavier.');
    if (codex) {
      await capture('direct');
      await click('#chatSteer');
    } else await js('chatPrompt.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",ctrlKey:true,cancelable:true,bubbles:true}));true');
    await when('!chatPermission.hidden && !chatPending.hidden && !chatPrompt.value','autorisation dans le chat');
    check('accusé de réception et permission sans envoi en file',await js('chatFeed.innerText.includes("Consigne reçue en direct") && chatPermission.innerText.includes("npm test") && chatQueue.hidden && chatSteer.disabled'));
    if (codex) {
      await capture('permissions');
      await click('[data-profile="'+second.id+'"]');
      check('autorisation absente de l’autre compte',await js('chatPermission.hidden && !chatPending.hidden && !chatFeed.textContent.includes("clavier")'));
      await click('#chatPending');
      await when('!chatPermission.hidden','retour à la demande');
    }
    await click(codex?'#chatPermission .btn--primary':'#chatPermission .btn-sm');
    await when('chatStop.hidden && chatPermission.hidden && chatPending.hidden && chatSteer.hidden','fin du tour');
    check('choix transmis au programme et plan actualisé',await js(codex?
      'chatFeed.innerText.includes("Tous les tests") && chatFeed.textContent.includes("3 / 3")':
      'chatFeed.innerText.includes("Commande refusée") && chatFeed.textContent.includes("2 / 3")'));
    check('historique sans commande ni sortie',await js('!chatFeed.textContent.includes("git status") && !chatFeed.textContent.includes("npm test") && chatFeed.textContent.includes("Consigne reçue en direct")'));
    if(codex) await capture('taches-direct');
  }
  check('deux processus pour deux conversations, aucun doublon',launched.length===2);
  check('aucune erreur de console',!consoleErrors.length,consoleErrors);
});
