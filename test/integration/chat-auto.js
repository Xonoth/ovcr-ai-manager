// Plan reçu d'un modèle simulé, copies et modifications réelles sur disque.
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {dialog}=require('electron');
const {scenario}=require('./harness');
const tools=require('../../code-tools');
const runner=require('../../chat-runner');
const prompts=[], calls=[];
let dir, round=0;
const title=()=>fs.readFileSync(path.join(dir,'titre.js'),'utf8');
runner.runChat=opts=>{
  calls.push(opts);
  return {cancel(){},done:(async()=>{
    await new Promise(resolve=>setTimeout(resolve,150));
    if (opts.planner) {
      round++;
      return {answer:JSON.stringify(round===1 ?
        {explore:'Créer la galerie dans galerie.js',tests:'Ajouter les tests dans galerie.test.js'} :
        {explore:'Adapter la galerie et proposer un titre.',review:'Vérifier le titre sur petit écran.'})};
    }
    const write=(file,text)=>fs.writeFileSync(path.join(opts.cwd,file),text);
    if (opts.child) {
      const role=path.basename(opts.cwd);
      if (round===1) {
        if (role==='explore') write('galerie.js','const photos = [];');
        if (role==='tests') write('galerie.test.js','// Test navigation');
      } else {
        write('titre.js',role==='explore'?'const titre = "Studio photo";':'const titre = "Galerie";');
        if (role==='explore') write('mobile.css','.galerie { display: grid; }');
      }
      return {answer:round===1?'Fichier créé et vérifié.':'Proposition prête.'};
    }
    return {answer:round===1?'La galerie et ses tests sont intégrés.':'Les styles mobiles sont intégrés. Deux titres sont proposés.',remote:opts.remote || randomUUID()};
  })()};
};
scenario('Chat · équipe auto, intégration et arbitrage des conflits',{
  seed(user) {
    dir=path.join(path.dirname(user),'Galerie');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir,'titre.js'),'const titre = "Photos";');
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
  const account=await js('ovcr.code.add("claude","Personnel")');
  await js('ovcr.code.project("'+account.id+'",null)');
  win.setContentSize(1320,880);
  await click('#btnCodeSpace');
  const send=async text=>{
    await when('!chatStudio.disabled','initialisation');
    if (round) {
      await js('chatPrompt.value='+JSON.stringify('/equipe '+text)+';chatPrompt.dispatchEvent(new Event("input"));true');
      await click('#chatSend');
      return;
    }
    await click('#chatStudio');
    await click('[data-studio=agents]');
    await click('#studioAutoTeam');
    check('mode automatique sans sélection manuelle',await js('!studioAutoInfo.hidden && studioRoles.hidden && !studioManual.offsetHeight && !studioApply.disabled'));
    if (!round) await capture('equipe-auto');
    await click('#studioApply');
    check('intégration visible dans le brouillon',await js('studioChips.textContent.includes("Intégration automatique") && chatAccess.value==="autoTeam"'));
    await js('chatPrompt.value='+JSON.stringify(text)+'; chatPrompt.dispatchEvent(new Event("input"));true');
    await click('#chatSend');
  };
  await send('Développe la galerie photo et ajoute les tests de navigation.');
  await when('chatFeed.textContent.includes("tests sont intégrés") && !chatStudio.disabled','fin sans conflit');
  check('un accord initial, aucun dialogue après le travail',prompts.length===1 && prompts[0].detail.includes('suppressions') &&
    await js('!duoDialog.open && !chatFolder.disabled && studioChips.hidden && chatAccess.value==="read"'));
  check('répartition du modèle puis deux dossiers et une synthèse',calls.length===4 && calls[0].planner && !calls[0].edit &&
    calls[1].text.includes('Créer la galerie') && calls[2].text.includes('Ajouter les tests') &&
    calls[1].cwd!==calls[2].cwd && !calls[3].edit && calls[3].text.includes('"count":2'));
  check('modifications et bilan',fs.existsSync(path.join(dir,'galerie.js')) && fs.existsSync(path.join(dir,'galerie.test.js')) &&
    await js('chatFeed.querySelector(".studio-merged").textContent.includes("2 fichiers") && chatFeed.querySelectorAll(".studio-report").length===2'));
  await click('.studio-report summary');
  await capture('bilan');
  await send('Adapte la galerie au mobile et trouve un titre court.');
  await when('duoDialog.open && duoRows.querySelectorAll(".duo-line").length===1','arbitrage automatique');
  check('raccourci /equipe sans deuxième autorisation, seul le titre est en conflit',prompts.length===1 && title().includes('Photos') &&
    fs.existsSync(path.join(dir,'mobile.css')) && await js('duoTitle.textContent.includes("conflits") && duoRows.textContent.includes("titre.js") && duoSafe.hidden'));
  await click('.duo-line button');
  await when('duoCompare.querySelectorAll(".duo-full pre").length===3','versions en conflit');
  await capture('conflit');
  await js('var pick=duoRows.querySelector("select"); pick.value="review";pick.dispatchEvent(new Event("change"));true');
  await click('#duoSubmit');
  await when('!duoDialog.open && !chatStudio.disabled','retour au projet');
  check('conflit tranché sans modifier les autres fichiers',title().includes('Galerie') && fs.existsSync(path.join(dir,'mobile.css')));
  check('aucune erreur de console',!consoleErrors.length,consoleErrors);
});
