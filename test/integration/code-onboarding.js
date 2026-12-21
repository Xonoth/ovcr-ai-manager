// Première utilisation de l'Espace Code : outil absent, compte, projet, envoi.
const path=require('node:path');
const fs=require('node:fs');
const {dialog,shell}=require('electron');
const {scenario}=require('./harness');
const tools=require('../../code-tools');
let dir,auth='signedOut',finish,detections=0,picked=false;
const found={codex:null,claude:null},opened=[],prompts=[],calls=[],launches=[];
tools.usage=async()=>({at:Date.now(),rows:[]});
tools.models=async()=>({options:[],autoEfforts:[]});
require('../../chat-runner').runChat=options=>{
  calls.push(options);
  return {done:Promise.resolve({answer:'Bienvenue !',remote:'11111111-1111-4111-8111-111111111111'}),cancel(){}};
};

scenario('Espace Code · première utilisation',{
  seed(userData) {
    dir=path.join(path.dirname(userData),'Mon projet');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir,'galerie.js'),'const galerie=1;');
  },
  beforeWindow() {
    tools.detect=async()=>{detections++;return {...found};};
    tools.status=async()=>auth;
    tools.claudeSession=async()=>({auth,account:'a'.repeat(64),hint:'ess…@exemple.test'});
    tools.launch=async(ctx,done)=>{launches.push(ctx);finish=done;};
    shell.openExternal=async url=>{opened.push(url);};
    dialog.showOpenDialog=async()=>({canceled:!picked,filePaths:picked?[dir]:[]});
    dialog.showMessageBox=async(_win,options)=>{prompts.push(options);return {response:0,checkboxChecked:false};};
  }
},async({win,js,check,waitFor,consoleErrors})=>{
  win.setSize(1400,900);
  const capture=async name=>{
    if (!process.env.OVCR_CHAT_CAPTURE) return;
    await new Promise(resolve=>setTimeout(resolve,400));
    fs.writeFileSync(path.join(process.env.OVCR_CHAT_CAPTURE,name+'.png'),(await win.webContents.capturePage()).toPNG());
  };
  const wait=()=>waitFor(()=>js('!codeSpace.hasAttribute("aria-busy") && (codeChat.hidden || chatTitle.textContent!=="Chargement…")'));
  const click=async selector=>{await js('document.querySelector('+JSON.stringify(selector)+').click();true');await wait();};
  const step=()=>js('document.querySelector(".setup-steps .active")?.dataset.step || null');
  const until=id=>waitFor(async()=>await step()===id,10000,'étape '+id);

  await click('#btnCodeSpace');
  check('état de chaque outil annoncé dès le premier profil',await js('[...document.querySelectorAll(".code-choice small")].every(s=>s.textContent==="À installer") && codeName.value==="Perso"'));
  await capture('accueil-profil');
  await js('document.querySelector("input[value=codex]").checked=true;true');
  await click('#codeForm button[type=submit]');
  await until('tool');
  check('une seule action visible, sans message en double',await js('document.querySelectorAll(".setup-steps .btn--primary").length===1 && (chatNotice.hidden || !chatNotice.textContent)'));
  check('commande officielle de Codex',await js('document.querySelector(".setup-command code").textContent.includes("chatgpt.com/codex/install.ps1")'));
  await capture('accueil-outil');
  await click('[data-code="install-page"]');
  check('page officielle ouverte dans le navigateur',opened.length===1 && opened[0]==='https://developers.openai.com/codex/cli');
  check('adresse libre refusée',await js('ovcr.code.installHelp("https://exemple.test")')===false && opened.length===1);
  await click('.setup-steps [data-code="refresh"]');
  check('outil toujours absent expliqué',await js('codeMessage.textContent.includes("pas encore détecté")') && await step()==='tool');
  const before=detections;
  found.codex=process.env.OVCR_TEST_NODE;
  await js('window.dispatchEvent(new Event("focus"));true');
  await until('account');
  check('outil trouvé au retour dans la fenêtre',detections===before+1);
  await js('window.dispatchEvent(new Event("focus"));true');
  check('plus de recherche une fois l’outil trouvé',detections===before+1);

  await click('.setup-steps [data-code="login"]');
  check('connexion lancée en un clic',launches.length===1 && launches[0].action==='login');
  await waitFor(()=>js('document.querySelector(".setup-steps .active")?.textContent.includes("fenêtre qui vient de s’ouvrir")'));
  await capture('accueil-connexion');
  auth='subscription';
  finish(true);
  await until('project');
  check('compte vérifié sans autre clic',(await js('ovcr.code.list()')).profiles[0].auth==='subscription');
  await capture('accueil-projet');
  await click('.setup-steps [data-code="chat-folder"]');
  check('choix annulé sans quitter l’étape',await step()==='project');
  picked=true;
  await click('.setup-steps [data-code="chat-folder"]');
  await waitFor(()=>js('!document.querySelector(".setup-steps") && chatFeed.textContent.includes("Sur quoi travaillons-nous")'));
  check('préparation terminée',true);
  await js('chatPrompt.value="Bonjour";chatPrompt.dispatchEvent(new Event("input",{bubbles:true}));true');
  await js('chatSend.click();true');
  await waitFor(()=>calls.length===1,10000,'envoi du premier message');
  check('premier message envoyé',calls[0].cwd===dir && calls[0].edit===false);
  // La question apparaît avant la réponse. Pendant son enregistrement,
  // l’Espace Code peut encore ignorer le clic sur « Ajouter un profil ».
  await waitFor(()=>js(`!codeSpace.hasAttribute('aria-busy') && !chatFeed.hasAttribute('aria-busy')
    && chatStop.hidden && !chatFeed.querySelector('.chat-working')
    && !!chatFeed.querySelector('.chat-turn .chat-copy')`),10000,'première réponse enregistrée');
  check('réponse Codex affichée avant de créer le profil Claude',await js('chatFeed.querySelector(".chat-reply")?.textContent.trim()==="Bienvenue !"'));
  if (process.env.OVCR_CHAT_CAPTURE) fs.writeFileSync(path.join(process.env.OVCR_CHAT_CAPTURE,'accueil-dialogues.json'),JSON.stringify(prompts,null,2));

  // Profil existant : l'état inconnu après un redémarrage ne relance pas l'accueil.
  auth='signedOut';
  await click('.code-empty[data-tool=claude]');
  await waitFor(()=>js('!!document.querySelector("#codeForm input[value=claude]:checked")'),10000,'formulaire du profil Claude');
  await js('codeName.value="Studio";true');
  await click('#codeForm button[type=submit]');
  await until('tool');
  check('commande officielle de Claude Code',await js('document.querySelector(".setup-command code").textContent==="irm https://claude.ai/install.ps1 | iex"'));
  found.claude=process.env.OVCR_TEST_NODE;
  await click('.setup-steps [data-code="refresh"]');
  await until('account');
  check('besoin d’un abonnement annoncé',await js('document.querySelector(".setup-steps .active").textContent.includes("abonnement Claude payant")'));
  win.setSize(1000,640);
  await capture('accueil-compact');
  check('carte lisible dans une petite fenêtre',await js('(()=>{const s=document.querySelector(".chat-scroll"),b=document.querySelector(".setup-steps .btn--primary");b.scrollIntoView({block:"nearest"});const r=b.getBoundingClientRect(),q=s.getBoundingClientRect();return r.top>=q.top && r.bottom<=q.bottom+1 && s.scrollWidth<=s.clientWidth+1})()'));
  check('aucune erreur dans la page',!consoleErrors.length,consoleErrors.join('\n'));
});
