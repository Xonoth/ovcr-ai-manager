// Écran et scripts du projet réels. Aucun compte distant, deux CLI simulés.
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {dialog}=require('electron');
const {scenario}=require('./harness');
const tools=require('../../code-tools');
const runner=require('../../chat-runner');
const calls=[],prompts=[];
let dir;
runner.runChat=ctx=>{
  calls.push(ctx);
  return {cancel(){},done:(async()=>{
    if (ctx.edit) fs.writeFileSync(path.join(ctx.cwd,'page.js'),'export const theme = "sombre";');
    return {answer:'La page a été vérifiée.',remote:randomUUID()};
  })()};
};
scenario('Studio · Skills et Hooks de projet',{
  seed(user) {
    dir=path.join(path.dirname(user),'Horizons');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir,'controle.cjs'),'console.log("Contrôle local",process.env.AI_MANAGER_PROVIDER);');
    fs.writeFileSync(path.join(dir,'package.json'),JSON.stringify({scripts:{lint:'node controle.cjs',format:'node controle.cjs'}}));
  },
  beforeWindow() {
    tools.detect=async()=>({codex:process.env.OVCR_TEST_NODE,claude:process.env.OVCR_TEST_NODE});
    tools.models=async()=>({options:[],autoEfforts:[]});
    tools.status=async()=>'subscription';
    tools.claudeSession=async()=>({auth:'subscription',account:'demo'});
    tools.usage=async()=>({at:Date.now(),rows:[]});
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[dir]});
    dialog.showMessageBox=async(_,options)=>{prompts.push(options);return {response:0,checkboxChecked:true};};
    dialog.showMessageBoxSync=()=>1;
  }
},async({win,js,check,waitFor,delay,consoleErrors})=>{
  const when=(code,label)=>waitFor(()=>js(code),9000,label);
  const idle=()=>when('!codeSpace.hasAttribute("aria-busy") && !studioDialog.inert','repos');
  const click=async selector=>{
    await idle();
    await js('document.querySelector('+JSON.stringify(selector)+').click();true');
    await idle();
  };
  const set=(id,value)=>js(id+'.value='+JSON.stringify(value)+';'+id+'.dispatchEvent(new Event("input",{bubbles:true}));true');
  const capture=async name=>{
    if (!process.env.OVCR_CHAT_CAPTURE) return;
    await delay(300);
    fs.writeFileSync(path.join(process.env.OVCR_CHAT_CAPTURE,name+'.png'),(await win.webContents.capturePage()).toPNG());
  };
  const first=await js('ovcr.code.add("codex","Personnel")');
  const second=await js('ovcr.code.add("claude","Claude Pro")');
  for (const id of [first.id,second.id]) await js('ovcr.code.project("'+id+'",null)');
  win.setContentSize(1400,900);
  await click('#btnCodeSpace');
  await when('!chatStudio.disabled && !chatPrompt.readOnly','projet');
  await set('chatPrompt','/skills');
  await click('#chatSend');
  await when('studioDialog.open && !studioRules.hidden && !studioDialog.inert','bibliothèque');
  check('ouverture par commande sans envoyer de message',!calls.length && await js('ruleTitle.textContent.includes("Skills")'));
  await click('#ruleList button');
  check('exemple modifiable',await js('ruleName.value==="design" && skillText.value.includes("$ARGUMENTS")'));
  await capture('skill-edition');
  await click('#ruleSave');
  await when('ruleForm.hidden && ruleList.textContent.includes("/design")','commande projet');
  await click('#ruleNew');
  await set('ruleName','revue-ui');
  await set('skillDescription','Vérifier l’accessibilité et la navigation au clavier');
  await set('skillText','Contrôle les contrastes et la navigation dans $ARGUMENTS.');
  await set('ruleScope','global');
  await click('#ruleSave');
  await when('ruleList.children.length===2','commande globale');
  await capture('skills');
  const markdown='---\nname: extrait\ndescription: Lire le code\nhooks: ignore\n---\nDocumente $ARGUMENTS';
  await js('var transfer=new DataTransfer();transfer.items.add(new File(['+JSON.stringify(markdown)+'],"SKILL.md",{type:"text/markdown"}));ruleFile.files=transfer.files;ruleFile.dispatchEvent(new Event("change"));true');
  await when('!ruleForm.hidden && ruleName.value==="extrait"','import Markdown');
  check('import en brouillon du texte seul',await js('skillText.value==="Documente $ARGUMENTS" && skillDescription.value==="Lire le code" && ruleList.children.length===2'));
  await click('#ruleCancel');
  await click('#studioClose');
  await set('chatPrompt','/hooks');
  await click('#chatSend');
  await when('studioDialog.open && !studioRules.hidden && !studioDialog.inert','Hooks');
  check('accès direct aux Hooks sans envoi',!calls.length && await js('ruleTitle.textContent.includes("Hooks")'));
  await click('#ruleNew');
  await set('ruleName','Vérification du style');
  await set('hookEvent','changed');
  await set('hookScript','lint');
  await click('#ruleSave');
  await when('ruleForm.hidden && ruleList.textContent.includes("npm run lint")','hook');
  await click('#ruleNew');
  await set('ruleName','Contrôle avant publication');
  await set('hookEvent','commit');
  await set('hookRunner','node');
  await set('hookFile','controle.cjs');
  await click('#ruleSave');
  await when('ruleForm.hidden && ruleList.children.length===2','hook Git');
  await capture('hooks');
  await click('#ruleList .rule-card button:nth-child(2)');
  check('suspension du premier Hook',await js('ruleList.textContent.includes("En pause")'));
  await click('#ruleList .rule-card button:nth-child(2)');
  await click('#studioClose');
  await set('chatPrompt','/dev-inconnu');
  await click('#chatSend');
  check('commande inconnue bloquée',!calls.length);
  await set('chatPrompt','/revue-');
  await when('chatSuggestions.textContent.includes("/revue-ui")','suggestion Skill');
  await click('#chatSuggestions [role=option]');
  check('insertion de la commande sans envoi',await js('chatPrompt.value==="/revue-ui "') && calls.length===0);
  await set('chatPrompt','/revue-ui la page d’accueil');
  await js('chatAccess.value="edit";chatAccess.dispatchEvent(new Event("change"));true');
  await click('#chatSend');
  await when('chatFeed.querySelector(".hook-reports summary.ok") && chatStop.hidden','fin du script');
  check('Codex reçoit les arguments et le script npm s’exécute',calls[0].text.includes('navigation dans la page d’accueil.') &&
    await js('chatFeed.querySelector(".hook-reports").textContent.includes("Contrôle local codex")'));
  check('consentement précis',prompts.at(-1).detail.includes('node controle.cjs') && prompts.at(-1).detail.includes('/revue-ui'));
  await click('.hook-reports summary');
  await capture('hook-resultat');
  await click('[data-profile="'+second.id+'"]');
  await when('chatIdentity.textContent.includes("Claude Pro") && !chatAccess.disabled','Claude');
  await set('chatPrompt','/design la galerie');
  await click('#chatSend');
  await when('chatFeed.querySelector(".skill-sent") && chatStop.hidden','fin Claude');
  check('Skill de projet partagée avec Claude',calls[1].tool==='claude' && calls[1].text.includes('Examine la galerie.'));
  check('lecture seule sans Hook et historiques distincts',await js('!chatFeed.querySelector(".hook-reports details") && !chatFeed.textContent.includes("revue-ui")'));
  check('aucune erreur de console',!consoleErrors.length,consoleErrors);
});
