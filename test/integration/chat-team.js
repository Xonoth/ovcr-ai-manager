// Trois processus distincts modifient de vrais fichiers dans les copies de test.
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {dialog}=require('electron');
const {scenario}=require('./harness');
const tools=require('../../code-tools');
const runner=require('../../chat-runner');
const run=runner.runChat, calls=[], prompts=[];
let dir,gate;
runner.runChat=(ctx,update)=>run(ctx,update,undefined,async options=>{
  calls.push(options);
  const env=tools.environment(process.env,ctx.tool,ctx.home);
  return {args:['agent.cjs',randomUUID(),ctx.child?path.basename(ctx.cwd):'principal',gate],env};
});
scenario('Chat · sous-agents en écriture dans leurs copies',{
  seed(user) {
    dir=path.join(path.dirname(user),'Galerie');
    gate=path.join(path.dirname(user),'fin');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir,'titre.js'),'const titre = "Studio";');
    fs.writeFileSync(path.join(dir,'ancien.css'),'body {}');
    fs.writeFileSync(path.join(dir,'agent.cjs'),[
      "const fs=require('node:fs');",
      "const [,,id,role,gate]=process.argv;",
      "const emit=event=>console.log(JSON.stringify(event));",
      "process.stdin.resume();",
      "emit({type:'thread.started',thread_id:id});",
      "const titles={explore:'Expo photo',review:'Galerie',tests:'Photos'};",
      "if(role!=='principal') fs.writeFileSync('titre.js','const titre = '+JSON.stringify(titles[role])+';');",
      "if(role==='explore')fs.writeFileSync('galerie.js','const photos=[];');",
      "if(role==='review')fs.unlinkSync('ancien.css');",
      "if(role==='tests')fs.writeFileSync('galerie.test.js','// Test galerie');",
      "const interval=setInterval(()=>{if(!fs.existsSync(gate))return;clearInterval(interval);",
      "emit({type:'item.completed',item:{type:'agent_message',text:role==='principal'?'Trois propositions à comparer.':'Copie prête.'}});",
      "emit({type:'turn.completed'});},50);"
    ].join('\n'));
  },
  beforeWindow() {
    tools.detect=async()=>({codex:process.env.OVCR_TEST_NODE,claude:process.env.OVCR_TEST_NODE});
    tools.models=async()=>({options:[],autoEfforts:[]});
    tools.status=async()=>'subscription';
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
  const capture=async name=>{
    if (!process.env.OVCR_CHAT_CAPTURE) return;
    await delay(240);
    fs.writeFileSync(path.join(process.env.OVCR_CHAT_CAPTURE,name+'.png'),(await win.webContents.capturePage()).toPNG());
  };
  const account=await js('ovcr.code.add("codex","Personnel")');
  await js('ovcr.code.project("'+account.id+'",null)');
  win.setContentSize(1320,880);
  await click('#btnCodeSpace');
  await when('!chatStudio.disabled','initialisation');
  await click('#chatStudio');
  await click('[data-studio=agents]');
  check('lecture seule par défaut',await js('!studioCopies.checked && !studioCopies.disabled'));
  await click('#studioCopies');
  check('au moins un rôle nécessaire',await js('studioApply.disabled'));
  const tasks=['Développe la galerie dans galerie.js','Vérifie le titre et retire les styles obsolètes','Ajoute les tests de navigation au clavier'];
  for (const [i,mission] of tasks.entries()) {
    await click('#studioRoles .studio-mission:nth-child('+(i+1)+') input[type=checkbox]');
    await js('var input=studioRoles.querySelectorAll(".form-input")['+i+'];input.value='+JSON.stringify(mission)+';input.dispatchEvent(new Event("input"));true');
  }
  await capture('missions');
  await click('#studioApply');
  check('accès explicite et trois rôles',await js('chatAccess.value==="copies" && studioChips.childElementCount===4'));
  await js('chatPrompt.value="Améliore la galerie, propose un titre et ajoute les tests.";chatPrompt.dispatchEvent(new Event("input"));true');
  await click('#chatSend');
  const title=folder=>fs.readFileSync(path.join(folder,'titre.js'),'utf8');
  try {
    await waitFor(()=>calls.length===3 && calls.every(c=>!title(c.cwd).includes('Studio')),8500,'écritures simultanées');
    check('trois auteurs en parallèle avec des dossiers et consignes distincts',new Set(calls.map(c=>c.cwd)).size===3 &&
      calls.every((c,i)=>c.edit && c.child && c.text.includes(tasks[i]) && c.cwd!==dir));
    check('confirmation avec chemin de destination et projet préservé',prompts.at(-1).detail.includes('AI-Agents-') && title(dir).includes('Studio'));
    await when('chatFeed.querySelectorAll(".studio-report").length===3','rapports actifs');
    await capture('parallele');
    await click('#codeDuo');
    check('comparaison verrouillée pendant les écritures',await js('duoSubmit.disabled && duoStatus.textContent.includes("fin des réponses")'));
    await click('#duoClose');
  } finally {fs.writeFileSync(gate,'ok');}
  await when('chatFeed.textContent.includes("Trois propositions") && !!chatNotice.querySelector("button")','synthèse');
  check('synthèse en lecture seule et accès réinitialisé',calls.length===4 && calls[3].cwd===dir && !calls[3].edit &&
    await js('chatAccess.value==="read" && studioChips.hidden'));
  await click('#chatNotice button');
  await when('duoRows.querySelectorAll(".duo-line").length===4','comparaison');
  await click('#duoSafe');
  check('deux ajouts sélectionnés, suppression et conflit non cochés',await js('duoSubmit.textContent.includes("(2)") && duoSummary.textContent.includes("1 conflit")'));
  await click('#duoRows .duo-line:has(.conflict) button');
  await when('duoCompare.querySelectorAll(".duo-full pre").length===4','quatre versions');
  await capture('comparaison');
  await js('var pick=duoRows.querySelector(".duo-line:has(.conflict) select"); pick.value="review";pick.dispatchEvent(new Event("change"));true');
  await click('#duoSubmit');
  await when('!duoDialog.open && !chatStudio.disabled','intégration');
  check('seule la version choisie est appliquée et la suppression est ignorée',
    title(dir).includes('Galerie') && ['galerie.js','galerie.test.js','ancien.css'].every(file=>fs.existsSync(path.join(dir,file))));
  check('retour à la discussion après validation',await js('chatFeed.textContent.includes("Trois propositions") && codeDuo.textContent.trim()==="Duo"'));
  check('aucune erreur de console',!consoleErrors.length,consoleErrors);
});
