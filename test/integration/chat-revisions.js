// Projet temporaire réel, réponse simulée et restauration par le pont Electron.
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {dialog}=require('electron');
const {scenario}=require('./harness');
const tools=require('../../code-tools');
const runner=require('../../chat-runner');
const prompts=[], calls=[];
let dir,finishMission;
const before=[
  'export function galerie(photos) {',
  '  const liste = document.createElement("ul");',
  '  liste.className = "galerie";',
  '  for (const photo of photos) {',
  '    const image = new Image();',
  '    image.src = photo.url;',
  '    image.alt = "";',
  '    liste.append(image);',
  '  }',
  '  return liste;',
  '}',
  ''
].join('\n');
const after=before.replace('    image.alt = "";','    image.alt = photo.description || photo.titre;\n    image.loading = "lazy";\n    image.decoding = "async";');
const write=(name,text)=>fs.writeFileSync(path.join(dir,name),text);
const read=()=>fs.readFileSync(path.join(dir,'galerie.js'),'utf8');
runner.runChat=opts=>{
  calls.push(opts);
  return {cancel(){},done:(async()=>{
    if (opts.text.includes('Mode autonome AI Manager')) {
      if (opts.text.includes('Étape 1 sur')) {
        write('galerie.js',after.replace('image.loading = "lazy";','image.loading = "lazy";\n    image.tabIndex = 0;'));
        return {answer:'Chaque photo peut maintenant recevoir le focus au clavier.\n[[AI-MANAGER:CONTINUE]]',remote:opts.remote};
      }
      write('navigation.test.js','// La touche Tab doit atteindre la première photo.\n');
      return new Promise(resolve=>{finishMission=()=>resolve({
        answer:'Le scénario de navigation au clavier est prêt à être vérifié.\n[[AI-MANAGER:CONTINUE]]',remote:opts.remote});});
    }
    write('galerie.js',after);
    write('navigation.test.js','// Navigation avec les flèches du clavier');
    fs.unlinkSync(path.join(dir,'styles.css'));
    write('logo.png','nouvelle image');
    return {answer:'La galerie charge les photos à la demande.',remote:randomUUID()};
  })()};
};
scenario('Chat · comparer et restaurer un seul fichier',{
  seed(user) {
    dir=path.join(path.dirname(user),'Galerie');
    fs.mkdirSync(dir);
    write('galerie.js',before);
    write('styles.css','.photo { color: red; }');
    write('logo.png','image');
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
  const ready=()=>when('revisionDialog.open && !revisionRefresh.disabled && revisionFiles.querySelectorAll("button").length===3','diff');
  const send=async text=>{
    await js('chatPrompt.value='+JSON.stringify(text)+'; chatPrompt.dispatchEvent(new Event("input"));true');
    await click('#chatSend');
  };
  await when('!chatStudio.disabled','initialisation');
  await js('chatAccess.value="edit";chatAccess.dispatchEvent(new Event("change"));true');
  await send('Optimise le chargement des photos et améliore les descriptions.');
  await when('!!chatFeed.querySelector(".revision-open") && !chatStudio.disabled','réponse');
  check('limites du point annoncées avant l’envoi',prompts.at(-1).detail.includes('logo.png') && prompts.at(-1).detail.includes('non restaurables'));
  check('changement non restaurable visible dans le chat',await js('chatFeed.querySelector(".revision-open").textContent.includes("3 fichiers · 1 non restaurable")'));
  await click('.revision-open');
  await ready();
  check('fichier non restaurable nommé avec sa raison',await js('revisionFiles.querySelector(".revision-missed").textContent.includes("logo.png") && revisionFiles.querySelector(".revision-missed").textContent.includes("image") && revisionKept.textContent.startsWith("1 point dans cette discussion")'));
  check('lignes ajoutées et supprimées',await js('revisionStats.textContent==="+3−1" && revisionLines.textContent.includes("photo.titre") && revisionName.textContent==="galerie.js"'));
  await capture('diff');
  await click('#revisionApply');
  await when('!revisionApply.disabled && revisionApply.textContent.includes("Rétablir")','annulation');
  check('annulation ciblée et confirmée',read()===before && fs.existsSync(path.join(dir,'navigation.test.js')) &&
    !fs.existsSync(path.join(dir,'styles.css')) && prompts.at(-1).detail.includes('galerie.js'));
  await capture('annulation');
  await click('#revisionApply');
  await when('!revisionApply.disabled && revisionApply.textContent.includes("Annuler")','rétablissement');
  check('rétablissement fidèle',read()===after);
  await click('#revisionFiles button:nth-child(2)');
  await ready();
  check('suppression explicite pour un ajout',await js('revisionName.textContent==="navigation.test.js" && revisionApply.textContent.includes("Supprimer")'));
  await click('#revisionClose');
  await send('/diff');
  await ready();
  write('galerie.js','travail manuel');
  const count=prompts.length;
  await click('#revisionApply');
  await ready();
  check('fichier retouché protégé, commande locale sans appel au fournisseur',read()==='travail manuel' &&
    count===prompts.length && calls.length===1 && await js('revisionApply.disabled && revisionStatus.textContent.includes("changé")'));
  await click('#revisionClose');
  write('galerie.js',after);
  await send('/auto Rends les photos accessibles au clavier et prépare un test de navigation.');
  check('limites proposées avant envoi',await js('!missionSettings.hidden && missionSteps.value==="4" && missionMinutes.value==="10" && chatAccess.value==="mission"') && calls.length===1);
  await capture('autonome');
  await click('#missionMore');
  await js('goalCriteria.value="Vérifier la navigation au clavier et la présence du test.";true');
  check('seuil de jetons et durée longue proposés',await js('goalDialog.open && [...missionMinutes.options].some(o=>o.value==="240") && goalBudget.options.length>3'));
  await capture('objectif');
  await click('#goalApply');
  await click('#chatSend');
  await when('!!chatFeed.querySelector(".mission-state button") && chatFeed.querySelectorAll(".mission-state").length===2','seconde étape');
  await waitFor(()=>!!finishMission,8000,'agent en attente');
  check('même session et accord limité à la mission',calls.length===3 && calls[1].remote===calls[2].remote &&
    prompts.at(-1).detail.includes('Mission autonome') && await js('chatAccess.value==="read"'));
  await click('.mission-state button');
  await when('chatFeed.innerText.includes("Pause demandée")','pause');
  finishMission();
  await when('chatFeed.innerText.includes("Préparer la reprise") && !chatStudio.disabled','pause effective');
  check('arrêt en fin de deuxième étape',calls.length===3 && await js('chatFeed.innerText.includes("En pause") && !chatFeed.innerText.includes("AI-MANAGER:")'));
  await capture('mission');
  await click('#projectCheckpoints');
  await when('revisionDialog.open && !revisionRefresh.disabled && revisionFiles.childElementCount===2','point de mission');
  check('les deux fichiers sont regroupés',await js('revisionTurn.value.startsWith("mission:") && !revisionBatch.hidden && !revisionBatch.disabled'));
  await capture('checkpoints');
  await click('#revisionBatch');
  await when('revisionBatch.innerText.includes("Rétablir") && !revisionBatch.disabled','restauration');
  check('restauration groupée confirmée',read()===after && prompts.at(-1).message.includes('2 fichier') &&
    fs.readFileSync(path.join(dir,'navigation.test.js'),'utf8').includes('flèches'));
  await click('#revisionBatch');
  await when('revisionBatch.innerText.includes("Restaurer") && !revisionBatch.disabled','rétablissement');
  check('rétablissement groupé',read().includes('tabIndex') && fs.readFileSync(path.join(dir,'navigation.test.js'),'utf8').includes('touche Tab'));
  await click('#revisionClose');
  await click('.mission-state button');
  check('reprise avec accord distinct',calls.length===3 && await js('!missionSettings.hidden && chatPrompt.value.includes("accessibles au clavier")'));
  check('aucune erreur de console',!consoleErrors.length,consoleErrors);
});
