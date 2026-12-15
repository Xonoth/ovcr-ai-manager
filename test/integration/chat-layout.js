// Écran et scripts du projet réels. Aucun compte distant, deux profils simulés.
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {dialog}=require('electron');
const {scenario}=require('./harness');
const tools=require('../../code-tools');
const runner=require('../../chat-runner');
const calls=[];
let dir;
runner.runChat=(ctx,update)=>{
  let resolve;
  const done=new Promise(r=>{resolve=r;});
  calls.push({ctx,resolve,update});
  return {cancel(){resolve({error:'cancelled'});},done};
};
scenario('Interface · saisie du chat, redimensionnement et fenêtres de l’Espace Code',{
  seed(user) {
    dir=path.join(path.dirname(user),'Galerie de photographies de voyage');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir,'controle.cjs'),'console.log("Contrôle local",process.env.AI_MANAGER_PROVIDER);');
    fs.writeFileSync(path.join(dir,'package.json'),JSON.stringify({scripts:{lint:'node controle.cjs',format:'node controle.cjs'}}));
  },
  beforeWindow() {
    tools.detect=async()=>({codex:process.env.OVCR_TEST_NODE,claude:process.env.OVCR_TEST_NODE});
    tools.models=async()=>({options:[{id:'demo',label:'Modèle de démonstration',efforts:['high']}],autoEfforts:['high']});
    tools.status=async()=>'subscription';
    tools.claudeSession=async()=>({auth:'subscription',account:'demo'});
    tools.usage=async()=>({at:Date.now(),rows:[{name:'5 h',percent:25},{name:'7 jours',percent:48}]});
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[dir]});
    dialog.showMessageBox=async()=>({response:0,checkboxChecked:true});
    dialog.showMessageBoxSync=()=>1;
  }
},async({win,js,check,waitFor,delay,consoleErrors})=>{
  const when=(code,label)=>waitFor(()=>js(code),9000,label);
  const idle=()=>when('!codeSpace.hasAttribute("aria-busy") && !crewDialog.inert && !studioDialog.inert','repos');
  const click=async selector=>{
    await idle();
    await js('document.querySelector('+JSON.stringify(selector)+').click();true');
    await idle();
  };
  const set=(id,value)=>js(id+'.value='+JSON.stringify(value)+';'+id+'.dispatchEvent(new Event("input",{bubbles:true}));true');
  const capture=async name=>{
    if (!process.env.OVCR_CHAT_CAPTURE) return;
    await delay(300);
    fs.writeFileSync(path.join(process.env.OVCR_CHAT_CAPTURE,'interface-'+name+'.png'),(await win.webContents.capturePage()).toPNG());
  };
  const resize=async(w,h)=>{
    win.setContentSize(w,h);
    await delay(200);
  };
  const measure=async label=>{
    await delay(80);
    const report=await js(`(()=>{
      const box=n=>document.querySelector(n).getBoundingClientRect();
      const cut=['.code-bar','.code-grid','.chat-head','.chat-usage','.chat-bottom','.chat-box','.chat-tools',
        '.chat-dispatch','.chat-settings','.chat-bottom-line','.chat-account','.chat-panels',
        '#chatPrompt','#chatSend','#chatSuggestions','#workbench','.code-foot'].filter(selector=>{
        const node=document.querySelector(selector);
        const b=box(selector);
        return b.height && (b.right>innerWidth+1 || b.left<-1 || b.bottom>innerHeight+1 || b.top<-1 || node.scrollWidth>node.clientWidth+1);
      });
      const actions=[chatModel,chatEffort,chatFolder,chatAccess,chatSend,chatStop,chatSteer].filter(el=>el.offsetWidth);
      const bounds=box('.chat-box');
      const overlap=actions.some((el,i)=>{
        const a=el.getBoundingClientRect();
        return a.left<bounds.left || a.right>bounds.right || a.top<box('#chatPrompt').bottom+6 ||
          a.bottom>bounds.bottom || actions.slice(i+1).some(other=>{
            const b=other.getBoundingClientRect();
            return a.left<b.right && b.left<a.right && a.top<b.bottom && b.top<a.bottom;
          });
      });
      return {cut,overlap,h:Math.round(box('#chatScroll').height),prompt:chatPrompt.clientHeight,total:chatPrompt.scrollHeight,
        below:chatPrompt.scrollHeight-chatPrompt.clientHeight-chatPrompt.scrollTop,
        bottom:box('.chat-bottom-line').bottom,footer:box('.code-foot').top,focus:getComputedStyle(chatPrompt).boxShadow};
    })()`);
    check(label+' · commandes séparées et envoi visible',!report.cut.length && !report.overlap &&
      report.bottom<=report.footer+1 && report.h>=79 && report.focus==='none',report);
    return report;
  };
  const first=await js('ovcr.code.add("codex","Personnel")');
  const second=await js('ovcr.code.add("claude","Claude Pro · Studio")');
  for(const p of [first,second]) await js('ovcr.code.project("'+p.id+'",null)');
  await resize(1400,900);
  await capture('accueil');
  await click('#btnCodeSpace');
  await when('!chatModel.disabled','projet');
  const question='Sur la page de la galerie, adapte le menu aux petits écrans et vérifie que le champ de recherche reste accessible au clavier.';
  // Reproduire :focus-visible dans cette fenêtre de test sans activer la fenêtre Windows.
  const emulation=win.webContents.debugger;
  emulation.attach();
  try {
    await emulation.sendCommand('Emulation.setFocusEmulationEnabled',{enabled:true});
    const border=await js('chatPrompt.blur();getComputedStyle(chatPrompt.closest(".chat-box")).borderColor');
    await js('chatPrompt.focus();true');
    await measure('Champ vide');
    check('focus clavier sur le cadre extérieur uniquement',await js(`chatPrompt.matches(':focus-visible') &&
      getComputedStyle(chatPrompt).boxShadow==='none' && getComputedStyle(chatPrompt.closest('.chat-box')).borderColor!==${JSON.stringify(border)}`));
    await capture('vide');
    await win.webContents.insertText(question);
    await measure('Bureau');
    check('barre sur une ligne avec un projet long',await js('Math.abs(chatModel.getBoundingClientRect().top-chatSend.getBoundingClientRect().top)<3'));
    await capture('saisie');
  } finally { emulation.detach(); }
  await click('#chatSend');
  await waitFor(()=>calls.length,6000,'démarrage');
  calls[0].resolve({answer:'Le menu s’adapte à la largeur de la galerie. La recherche est accessible au clavier.',remote:randomUUID()});
  await when('chatStop.hidden && !chatPrompt.readOnly && chatFeed.textContent.includes("galerie")','réponse');
  await click('[data-profile="'+second.id+'"]');
  await when('chatIdentity.textContent.includes("Studio") && !chatAccess.disabled','profil Claude');
  await resize(1024,600);
  await set('chatPrompt','Je souhaite modifier la couleur des titres et le comportement des boutons de navigation.');
  await js('chatPrompt.focus();true');
  await measure('Compact');
  await capture('claude-compact');
  await js('chatAccess.value="edit";chatAccess.dispatchEvent(new Event("change"));chatModel.value="demo";chatModel.dispatchEvent(new Event("change"));true');
  await measure('Modèle et autorisations longs');
  await capture('modele');
  await click('[data-profile="'+first.id+'"]');
  await when('chatIdentity.textContent.includes("Personnel") && !chatAccess.disabled','profil Codex');
  for(const [name,trigger,dlg,close] of [
    ['outils','chatStudio','studioDialog','studioClose'],['agents','crewOpen','crewDialog','crewClose'],
    ['duo','codeDuo','duoDialog','duoClose'],['memoire','projectMemory','projectDialog','projectClose'],
    ['git','projectGit','projectDialog','projectClose'],['historique','codeLibrary','library','libraryClose'],
    ['import','chatSync','chatImport','chatImportClose']
  ]) {
    await click('#'+trigger);
    await when(dlg+'.open',name);
    await delay(140);
    await capture(name);
    check(name+' · fenêtre sans débordement horizontal',await js(dlg+'.scrollWidth<='+dlg+'.clientWidth+1'));
    if (name==='agents') check('lancement et fermeture visibles simultanément',await js(
      'crewStart.getBoundingClientRect().bottom<=crewDialog.getBoundingClientRect().bottom && crewClose.getBoundingClientRect().top>=crewDialog.getBoundingClientRect().top'));
    await click('#'+close);
    await when('!'+dlg+'.open','fermeture');
  }
  await set('chatPrompt',question+' '+question);
  const wide=await measure('Avant ouverture de l’éditeur');
  await click('#workToggle');
  await when('!workbench.hidden && !!workTree.querySelector("button")','explorateur');
  await js('chatPrompt.focus();true');
  const narrow=await measure('Après réduction');
  check('brouillon ajusté sans nouvelle frappe',narrow.prompt>wide.prompt && narrow.prompt===narrow.total && await js('chatPrompt.value')===question+' '+question,narrow);
  await capture('partage');
  await set('chatPrompt','/');
  await measure('Suggestions');
  await capture('suggestions');
  const long=Array.from({length:14},(_,i)=>(i+1)+'. Vérifier les boutons et leurs libellés.').join('\n');
  await set('chatPrompt','');
  await js('chatPrompt.focus();true');
  await win.webContents.insertText(long);
  await set('chatAccess','mission');
  await js('chatAccess.dispatchEvent(new Event("change"));chatPrompt.focus();true');
  const mission=await measure('Mission');
  check('dernière ligne du brouillon visible après changement de mode',mission.total>mission.prompt && mission.below<=1,mission);
  await capture('mission');
  await resize(1000,560);
  await measure('Mission à hauteur minimale');
  await capture('minimum');
  await set('chatAccess','read');
  await js('chatAccess.dispatchEvent(new Event("change"));true');
  await click('#workClose');
  await resize(1280,720);
  await click('[data-code="terminal-view"]');
  await capture('projet');
  await click('[data-code="chat-view"]');
  await when('!chatAccess.disabled && !chatPrompt.readOnly','retour');
  await set('chatPrompt',question);
  await click('#chatSend');
  await waitFor(()=>calls.length===2,6000,'agent');
  calls[1].update({answer:'Je vérifie la navigation.',live:true,permissions:[],actions:[]});
  await when('!chatSteer.hidden','direct');
  await set('chatPrompt','Pense aussi aux contrastes.');
  await click('#chatSend');
  await when('!chatQueue.hidden','file');
  await set('chatPrompt',long);
  await js('chatPrompt.focus();true');
  await measure('File');
  await capture('file');
  await click('#workToggle');
  await resize(1000,560);
  await measure('File dans le volet latéral');
  await capture('file-compact');
  calls[1].update({answer:'Je vérifie la navigation.',live:true,permissions:[{id:randomUUID(),kind:'command',
    detail:'npm test',cwd:dir,expires:Date.now()+60000}],actions:[]});
  await when('!chatPermission.hidden','permission');
  await measure('Autorisation avec la file ouverte');
  await capture('permission');
  check('demande de permission accessible',await js(`document.querySelector('.live-ask-head').getBoundingClientRect().bottom<=
    document.querySelector('.chat-box').getBoundingClientRect().top`));
  await js("document.querySelector('.live-ask-actions').scrollIntoView({block:'nearest'});true");
  check('les deux décisions restent accessibles au-dessus du brouillon',await js(`[...chatPermission.querySelectorAll('button')].every(b=>
    b.getBoundingClientRect().bottom<=document.querySelector('.chat-box').getBoundingClientRect().top+1 &&
    b.getBoundingClientRect().top>=document.querySelector('.chat-panels').getBoundingClientRect().top-1)`));
  await click('#chatStop');
  await when('chatStop.hidden','fin');
  check('aucune erreur de console',!consoleErrors.length,consoleErrors);
});
