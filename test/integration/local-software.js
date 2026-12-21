// Profils simulés, relais MCP et programmes locaux réels. Blender est facultatif en CI.
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {dialog}=require('electron');
const {scenario}=require('./harness');
const tools=require('../../code-tools');
const runner=require('../../chat-runner');
const calls=[],prompts=[];
const blender=process.env.OVCR_TEST_BLENDER;
const {OVCR_TEST_NODE:node,OVCR_TEST_PYTHON:python,OVCR_TEST_PYTHON_ALT:otherPython,OVCR_TEST_GIT:git}=process.env;
const automatic=[node,python,git,blender].filter(Boolean).map(file=>fs.realpathSync(file));
let dir,pick,refuse=false,authorizeMission=false,authorizeConversation=false,scriptChoice;
const missionButton='Autoriser la sélection pour la mission';
const conversationButton='Autoriser pour la conversation';
runner.runChat=(ctx,update)=>{
  let resolve;
  const done=new Promise(r=>{resolve=r;});
  calls.push({ctx,resolve,update});
  return {cancel(){resolve({error:'cancelled'});},done};
};
async function rpc(job,name,args) {
  const response=await fetch(job.ctx.relay,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({jsonrpc:'2.0',id:10,method:name?'tools/call':'tools/list',params:{name,arguments:args}})});
  const msg=await response.json();
  if (msg.error) throw Error(msg.error.message);
  return msg.result;
}
scenario('Logiciels locaux · activation, relais direct, équipe en direct et rendu', {
  seed(user) {
    dir=path.join(path.dirname(user),'Atelier transports');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir,'essai.cjs'),'console.log("Test du logiciel local",process.argv[2]);');
    fs.writeFileSync(path.join(dir,'essai.py'),'print("python-mission")');
  },
  beforeWindow() {
    tools.detect=async()=>({codex:process.env.OVCR_TEST_NODE,claude:process.env.OVCR_TEST_NODE});
    tools.models=async()=>({options:[],autoEfforts:[]});
    tools.status=async()=>'subscription';
    tools.claudeSession=async()=>({auth:'subscription',account:'demo'});
    tools.usage=async()=>({at:Date.now(),rows:[]});
    dialog.showOpenDialog=async(_,options)=>({canceled:false,filePaths:[options.properties.includes('openDirectory')?dir:pick]});
    dialog.showMessageBox=async(_,opts)=>{
      prompts.push(opts);
      if (scriptChoice && opts.buttons.includes(scriptChoice)) return {response:opts.buttons.indexOf(scriptChoice)};
      const selection=opts.buttons.includes('Logiciels pour la conversation')?
        (blender?'Projet et logiciels pour la conversation':'Logiciels pour la conversation'):conversationButton;
      if (authorizeConversation && opts.buttons.includes(selection)) return {response:opts.buttons.indexOf(selection)};
      const approve=authorizeMission && opts.buttons?.includes(missionButton);
      return {response:refuse?opts.cancelId:approve?opts.buttons.indexOf(missionButton):0,checkboxChecked:true};
    };
    dialog.showMessageBoxSync=()=>1;
  }
},async({win,js,check,waitFor,delay,consoleErrors})=>{
  const when=(code,label)=>waitFor(()=>js(code),10000,label);
  const idle=()=>when('!codeSpace.hasAttribute("aria-busy") && !crewDialog.inert && !softwareDialog.inert && !studioDialog.inert','repos');
  const click=async selector=>{
    await idle();
    await js('document.querySelector('+JSON.stringify(selector)+').click();true');
    await idle();
  };
  const set=(id,value)=>js(id+'.value='+JSON.stringify(value)+';'+id+'.dispatchEvent(new Event("input",{bubbles:true}));true');
  const individual=async()=>{
    await click('#teamAccess');
    await when('accessDialog.open && !accessFine.disabled','panneau du fil');
    await click('#accessFine');
    await when('!teamDetail.hidden','réglages individuels');
  };
  const closeTeam=async()=>{await click('#accessClose');await click('#teamClose');};
  const ready=n=>waitFor(()=>calls.length===n,10500,'appel '+n);
  const capture=async name=>{
    if (!process.env.OVCR_CHAT_CAPTURE) return;
    await delay(350);
    fs.writeFileSync(path.join(process.env.OVCR_CHAT_CAPTURE,'logiciels-'+name+'.png'),(await win.webContents.capturePage()).toPNG());
  };
  const first=await js('ovcr.code.add("codex","Coordination")');
  await js('ovcr.code.add("claude","Création 3D")');
  if (blender) await js('ovcr.code.add("codex","Contrôle 3D")');
  await js('ovcr.code.project("'+first.id+'",null)');
  win.setContentSize(1360,960);
  await click('#btnCodeSpace');
  await when('!chatStudio.disabled && !chatPrompt.readOnly','projet');
  await click('#chatStudio');
  await click('#studioSoftware');
  await when('softwareDialog.open && !softwareSave.disabled','logiciels');
  const choose=async(file,share)=>{
    pick=file;
    await click('#softwareAdd');
    await js('(()=>{const row=[...softwareList.children].find(r=>r.querySelector("small").textContent.toLowerCase()==='+
      JSON.stringify(fs.realpathSync(file).toLowerCase())+'); if (!row) throw Error("logiciel manquant");row.querySelector('+
      JSON.stringify(share?'.software-sharing input':'input')+').click()})()');
  };
  await choose(process.env.OVCR_TEST_NODE,!blender);
  if (blender) await choose(blender,true);
  check('partage explicite avec les agents',await js('softwareList.querySelectorAll(".software-sharing input:checked").length===1'));
  await capture('selection');
  await click('#softwareSave');
  await when('!softwareDialog.open','permissions');
  await click('#studioClose');
  await js('chatAccess.value="software";chatAccess.dispatchEvent(new Event("change"));true');
  await when('softwareDialog.open && !softwareDialog.inert','réouverture');
  check('permissions enregistrées',await js('softwareList.querySelectorAll(".software-sharing input:checked").length===1'));
  await click('#softwareBlender');
  await when('blendDialog.open && !blendDialog.hasAttribute("aria-busy")','panneau Studio');
  check('Studio est limité au logiciel du projet',await js('!blendLink.hidden && blendStart.disabled==='+String(!blender)));
  let live;
  if (blender) {
    await click('#blendAttach');
    await when('!blendGuide.hidden && !!blendScript.value','script de connexion local');
    const script=await js('blendScript.value');
    live=require('node:child_process').spawn(blender,['--background','--factory-startup','--disable-autoexec','--python-exit-code','1','--python',script],
      {windowsHide:true,stdio:'ignore',cwd:dir});
    live.unref();
    process.on('exit',()=>{if (live.exitCode===null) live.kill();});
    await when('!blendTools.hidden && !blendDialog.hasAttribute("aria-busy") && blendObjects.length>=3','inspection de la scène ouverte');
    check('scène réelle inspectée',await js('blendState.textContent.includes("Blender 5") && [...blendObjects.options].some(o=>o.value==="Cube")'));
    const readyStudio=()=>when('!blendDialog.hasAttribute("aria-busy")','action Studio');
    await click('#blendRender');
    await readyStudio();
    await js('blendShape.value="cylinder";blendShape.dispatchEvent(new Event("change"));blendName.value="Roue";blendXYZ.querySelector("input").value=2;true');
    await click('#blendApply');
    await readyStudio();
    check('primitive et version préventive',await js('blendObjects.value==="Roue" && blendVersions.textContent.includes(".blend")'));
    await click('#blendRender');
    await readyStudio();
    check('comparaison des deux rendus locaux',await js('blendCompare.querySelectorAll("img").length===2 && blendDialog.scrollWidth<=blendDialog.clientWidth'));
    await capture('studio');
  }
  await click('#blendClose');
  await click('#softwareClose');
  await set('chatPrompt','Vérifie Node.js sur le projet.');
  await click('#chatSend');
  await ready(1);
  const direct=calls[0];
  if (live) {
    const scene=await rpc(direct,'blender_studio',{action:'inspect'});
    check('lecture via le relais de l’agent',!scene.isError && scene.content[0].text.includes('Roue'));
    refuse=true;
    const edit=await rpc(direct,'blender_studio',{action:'update',name:'Roue',position:[5,0,0]});
    refuse=false;
    check('refus de modification respecté dans la scène ouverte',edit.isError);
    const owner=(await js('ovcr.code.list()')).profiles.find(p=>p.id===first.id);
    await js('ovcr.code.blender('+JSON.stringify(first.id)+','+JSON.stringify(owner.projectId)+',{action:"detach"})');
    await delay(450);
  }
  check('accès direct en écriture et relais dédié',direct.ctx.edit && direct.ctx.text.includes('local_run') && !!direct.ctx.relay);
  refuse=true;
  const rejected=await rpc(direct,'local_run',{program:'node',script:'essai.cjs'});
  refuse=false;
  check('refus Windows respecté',rejected.isError && rejected.content[0].text.includes('refusé'));
  const executed=await rpc(direct,'local_run',{program:'node',script:'essai.cjs',args:['atelier']});
  check('exécution Node réelle dans le projet',!executed.isError && executed.content[0].text.includes('Test du logiciel local atelier'),executed);
  direct.resolve({answer:'Node.js est prêt.',remote:randomUUID()});
  await when('chatStop.hidden && chatFeed.textContent.includes("Node.js est prêt")','retour direct');
  check('résultats du programme dans le chat',await js('chatFeed.querySelectorAll(".software-run").length==='+String(live?4:2)+' && chatAccess.value==="read"'));
  await click('#crewOpen');
  await when('!crewForm.hidden && !!crewPeople.children.length','équipe');
  await when('crewSoftwareStatus.textContent.includes("Partagés avec les agents")','contrôle des exécutables');
  check('statut des logiciels vérifiés',await js('crewSoftwareStatus.textContent.includes(' +JSON.stringify(blender?'Blender':'Node.js')+')'));
  await click('#crewSoftware');
  await when('softwareDialog.open && !softwareDialog.inert','outils de la mission');
  check('même sélection depuis Agents',await js('softwareList.querySelectorAll(".software-sharing input:checked").length===1'));
  if (blender) {
    await click('.software-sharing input:checked');
    await click('#softwareSave');
    await set('crewGoal','Vérifie le rendu extérieur dans Blender.');
    await when('crewSoftwareStatus.textContent.includes("Blender non partagé")','avertissement en l’absence de partage');
    check('aucun test sur le logiciel privé',await js('!crewSoftwareStatus.querySelector("button")'));
    await click('#crewSoftware');
    await when('softwareDialog.open && !softwareDialog.inert','rétablir le partage');
    await js('[...softwareList.children].find(r=>r.querySelector("input").checked && r.textContent.includes("Blender")).querySelector(".software-sharing input").click();true');
    await choose(node,true);
  }
  for (const program of [python,otherPython,git].filter(Boolean)) await choose(program,true);
  await click('#softwareSave');
  await when('!softwareDialog.open && crewSoftwareStatus.textContent.includes("Partagés avec les agents")','statut après enregistrement');
  if (blender) {
    await click('.crew-test button');
    await when('crewSoftwareStatus.textContent.includes("lancement réussi")','test local de Blender');
    check('test de Blender avant la mission sans appel IA',calls.length===1 && prompts.at(-1).detail.includes('"version": true'));
  }
  check('sélection vide par défaut',await js('!crewGrants.hidden && !crewGrantList.querySelector("input:checked")'));
  await js('for (const row of crewGrantList.children) if ('+JSON.stringify(automatic)+'.includes(row.title)) row.querySelector("input").click();true');
  await set('crewGoal','Construis un camion-benne à six roues et montre son rendu dans le chat.');
  check('sélection conservée pendant la saisie',await js('crewGrantList.querySelectorAll("input:checked").length')===automatic.length);
  check('choix accessibles sans défilement horizontal',await js('crewGrantList.scrollWidth <= crewGrantList.clientWidth'));
  await click('#crewPeople input[type=checkbox]');
  if (blender) {
    await click('#crewPeople article:nth-child(2) input[type=checkbox]');
  }
  await capture('mission');
  refuse=true;
  await click('#crewStart');
  refuse=false;
  const confirmation=prompts.at(-1);
  check('annulation par défaut, sélection exacte et conséquences visibles, aucun agent lancé',calls.length===1 &&
    confirmation.defaultId===2 && confirmation.cancelId===2 && confirmation.buttons[1]===missionButton &&
    automatic.every(file=>confirmation.detail.includes(file)) && (!otherPython || !confirmation.detail.includes(fs.realpathSync(otherPython))) &&
    confirmation.detail.includes('droits Windows'));
  authorizeMission=true;
  await click('#crewStart');
  authorizeMission=false;
  await ready(2);
  check('aucun droit d’exécution lors de la répartition',!calls[1].ctx.relay && !calls[1].ctx.edit);
  check('partage décrit au coordinateur',calls[1].ctx.text.includes('local_run'));
  const plan={agent1:'Créer et vérifier la scène dans ta copie'};
  if (blender) plan.agent2='Vérifier la version de Blender pour le projet';
  const n=Object.keys(plan).length;
  calls[1].resolve({answer:JSON.stringify(plan)});
  await ready(2+n);
  check('concertation informée sans lancement de logiciel',!calls[2].ctx.relay && !calls[2].ctx.edit && calls[2].ctx.text.includes('local_run'));
  for (const note of calls.slice(2)) note.resolve({answer:'Je prépare les fichiers de la scène.'});
  await ready(2+2*n);
  const workers=calls.slice(2+n),agent=workers.find(job=>job.ctx.tool==='claude'),list=(await rpc(agent)).tools;
  await when('crewCards.textContent.includes("Outils reçus")','découverte du relais');
  const choices=list.find(x=>x.name==='local_run').inputSchema.properties.program.enum;
  check('Claude reçoit les logiciels partagés et les outils de coordination',agent.ctx.tool==='claude' && agent.ctx.cwd!==dir &&
    list.some(t=>t.name==='team_send') && list.some(t=>t.name==='team_sync') && choices.length===automatic.length+Number(!!otherPython) && choices.includes('node'));
  const folder=agent.ctx.cwd;
  if (otherPython && python) {
    const manual=prompts.length;
    refuse=true;
    const denied=await rpc(agent,'local_run',{program:'python_2',script:'essai.py'});
    refuse=false;
    check('seconde installation Python soumise à confirmation et refus respecté',prompts.length===manual+1 &&
      prompts.at(-1).detail.includes(fs.realpathSync(otherPython)) && denied.isError && denied.content[0].text.includes('refusé'));
  }
  const before=prompts.length;
  check('aucun lancement hors de la copie', (await rpc(agent,'local_run',{program:'node',script:'../secret.cjs'})).isError && before===prompts.length);
  const results=await Promise.all(workers.map(job=>rpc(job,'local_run',{program:'node',script:'essai.cjs',args:['mission']})));
  check('Node.js autorisé pour chaque agent',prompts.length===before && results.every(r=>!r.isError && r.content[0].text.includes('local mission')));
  if (python) {
    const result=await rpc(agent,'local_run',{program:'python',script:'essai.py'});
    check('lancement Python autorisé',prompts.length===before && !result.isError && result.content[0].text.includes('python-mission'),result);
  }
  if (git) {
    require('node:child_process').execFileSync(git,['init','-q'],{cwd:folder,windowsHide:true});
    const result=await rpc(agent,'local_run',{program:'git',git:'status'});
    check('statut Git autorisé dans la copie',prompts.length===before && !result.isError && result.content[0].text.includes('essai.cjs'),result);
    check('commande Git en écriture toujours interdite',(await rpc(agent,'local_run',{program:'git',git:'push'})).isError && prompts.length===before);
  }
  check('portée de l’accord visible pendant la mission',await js('crewCards.textContent.includes("Autorisés pour la mission")'));
  if (blender) {
    const versions=await Promise.all(workers.map(job=>rpc(job,'local_run',{program:'blender',version:true})));
    check('un accord pour les deux lancements Blender simultanés par Claude et Codex',prompts.length===before &&
      versions.length===2 && workers.some(job=>job.ctx.tool==='codex') &&
      versions.every(v=>!v.isError && /Blender \d+\./.test(v.content[0].text)),versions);
    await when('crewCards.textContent.includes("Version vérifiée")','confirmation du binaire');
    fs.copyFileSync(path.join(__dirname,'../helpers/software-scene.py'),path.join(folder,'modele.py'));
    const output=await rpc(agent,'local_run',{program:'blender',script:'modele.py',render:'camion.png',save:'camion.blend'});
    check('rendu Blender et scène dans la copie',!output.isError && fs.existsSync(path.join(folder,'camion.blend')) && !fs.existsSync(path.join(dir,'camion.blend')),output);
    check('lancement du script et rendu sans redemander',prompts.length===before);
    await when('crewCards.textContent.includes("Exécution terminée")','exécution visible');
    await capture('agents');
  } else {
    const bitmap=require('electron').nativeImage.createFromBitmap(Buffer.alloc(16*16*4,255),{width:16,height:16});
    fs.writeFileSync(path.join(folder,'camion.png'),bitmap.toPNG());
    const output=await rpc(agent,'local_preview',{file:'camion.png'});
    check('aperçu local depuis la copie',!output.isError,output);
  }
  for (const worker of workers) worker.resolve({answer:worker===agent?'Le rendu est prêt.':'Version vérifiée.'});
  await ready(3+2*n);
  check('réexamen informé des outils',calls.at(-1).ctx.text.includes('local_run'));
  const decision=blender?{reason:'Contre-vérification',tasks:{agent2:'Confirmer la version sur la copie après réexamen'}}:
    {reason:'Terminé',tasks:{}};
  calls.at(-1).resolve({answer:JSON.stringify(decision)});
  await ready(4+2*n);
  if (blender) {
    const retry=calls.at(-1);
    const version=await rpc(retry,'local_run',{program:'blender',version:true});
    check('reprise sur un nouveau relais couverte par le même accord',!version.isError && prompts.length===before &&
      retry.ctx.edit && workers.every(w=>w.ctx.relay!==retry.ctx.relay));
    retry.resolve({answer:'Version confirmée.'});
    await ready(5+2*n);
  }
  check('bilan informé des appels observés',calls.at(-1).ctx.text.includes('outilsDemandés') &&
    (!blender || calls.at(-1).ctx.text.includes('"program":"blender","state":"done"')));
  calls.at(-1).resolve({answer:'Le camion est prêt. Le rendu est enregistré dans camion.png.',remote:randomUUID()});
  await when('crewStage.textContent.includes("Terminé")','fin');
  await when('crewCards.textContent.includes("Accord de mission terminé")','fin de l’autorisation');
  check('fin de l’autorisation visible',await js('crewCards.textContent.includes("Accord de mission terminé")'));
  await click('#crewChat');
  await when('!!chatFeed.querySelector(".software-picture img") && chatStop.hidden','aperçu dans le chat');
  await when('chatFeed.querySelector(".software-picture img").naturalWidth>0','chargement de la vignette');
  check('rendu intégré et vignette lisible après réouverture',fs.existsSync(path.join(dir,'camion.png')) &&
    (!blender || fs.existsSync(path.join(dir,'camion.blend'))));
  win.setContentSize(1400,985);
  await delay(180);
  await js('chatFeed.querySelector(".software-picture").scrollIntoView({block:"center"});true');
  await capture('chat');
  await click('.software-picture');
  await when('chatImageDialog.open','agrandissement');
  await capture('rendu');
  await click('#chatImageClose');
  if (blender) {
    check('traçabilité des lancements',await js('[...chatFeed.querySelectorAll(".software-run")].filter(r=>r.textContent.includes("Accord unique de la mission")).length')>=4+n+Number(!!python)+Number(!!git));
    await click('#crewOpen');
    await when('!crewForm.hidden && !!crewPeople.children.length','nouvelle mission');
    await when('!crewGrants.hidden','permissions de la seconde mission');
    check('aucune présélection à la mission suivante',await js('!crewGrantList.querySelector("input:checked")'));
    await js('[...crewGrantList.children].find(r=>r.title==='+JSON.stringify(fs.realpathSync(blender))+').querySelector("input").click();true');
    await set('crewGoal','Vérifie la version dans une nouvelle mission.');
    await js('[...crewPeople.querySelectorAll("input[type=checkbox]")].forEach((b,i)=>{if(b.checked!==(i===0)) b.click()});if(crewLive.checked) crewLive.click();true');
    const base=calls.length;
    await click('#crewStart');
    await ready(base+1);
    check('nouvel accord proposé à chaque mission',prompts.at(-1).buttons.includes(missionButton));
    calls.at(-1).resolve({answer:'{"agent1":"Vérifier Blender"}'});
    await ready(base+2);
    calls.at(-1).resolve({answer:'Je vérifie la version.'});
    await ready(base+3);
    const count=prompts.length;
    refuse=true;
    const denied=await rpc(calls.at(-1),'local_run',{program:'blender',version:true});
    refuse=false;
    check('mission suivante en validation individuelle, refus respecté',prompts.length===count+1 &&
      denied.isError && denied.content[0].text.includes('refusé'));
    calls.at(-1).resolve({answer:'Vérification refusée.'});
    await ready(base+4);
    calls.at(-1).resolve({answer:'Aucun lancement.',remote:randomUUID()});
    await when('crewStage.textContent.includes("Terminé")','fin de la seconde mission');
  }
  if (await js('crewDialog.open')) await click('#crewClose');
  async function sceneLink(file) {
    const owner=(await js('ovcr.code.list()')).profiles.find(p=>p.id===first.id);
    const call=q=>js('ovcr.code.blender('+JSON.stringify(first.id)+','+JSON.stringify(owner.projectId)+','+JSON.stringify(q)+')');
    await call({action:'detach'});
    const connection=await call({action:'attach',shared:true});
    if (!connection.script) throw Error(connection.error);
    const child=require('node:child_process').spawn(blender,['--background','--factory-startup','--disable-autoexec',
      path.join(dir,file),'--python-exit-code','1','--python',connection.script],{windowsHide:true,stdio:'ignore',cwd:dir});
    child.unref();
    process.on('exit',()=>{if (child.exitCode===null) child.kill();});
    await waitFor(async()=>(await call({action:'status'})).connected,12000,'connexion à la scène enregistrée');
  }
  if (blender) await sceneLink('camion.blend');
  await click('#crewOpen');
  await when('!crewForm.hidden && !crewGrants.hidden && !!crewPeople.children.length','logiciels du fil');
  await click('#crewPersistent');
  await set('crewGoal','Vérifie les outils pour notre projet de transport.');
  await js('[...crewPeople.querySelectorAll("input[type=checkbox]")].forEach((b,i)=>{if(b.checked!==(i===0)) b.click()});true');
  await click('#crewAccess');
  await when('accessDialog.open && !accessApply.disabled && !!accessList.querySelector("select")','panneau des autorisations');
  check('aucune présélection ni cumul dans le panneau',await js('crewGrants.hidden && !accessProject.checked && !accessStudio.checked && [...accessList.querySelectorAll("select")].every(s=>!s.value)'));
  await js('accessList.querySelector("select").dataset.beforeCatalog="1";true');
  await click('#accessCatalog');
  await when('softwareDialog.open && !softwareDialog.inert','catalogue depuis la vue groupée');
  await click('#softwareClose');
  await when('!accessApply.disabled && !!accessList.querySelector("select:not([data-before-catalog])") && !accessList.querySelector("[data-before-catalog]")','actualisation après fermeture du catalogue');
  if (blender) {
    await click('#accessProject');
    await click('#accessStudio');
    check('scène liée à la création',await js('accessStudio.checked && accessScene.textContent.includes("camion.blend")'));
  }
  await js('for (const row of accessList.children) if ('+JSON.stringify(automatic)+'.includes(row.querySelector("small").textContent)){ const s=row.querySelector("select"); s.value=row.textContent.includes("Node.js")?"scripts":"programs";s.dispatchEvent(new Event("change"))}true');
  check('le choix de scripts seuls est disponible pour Node.js',await js('!!accessList.querySelector("option[value=scripts]:checked")'));
  await capture('droits-creation');
  win.setContentSize(890,632);
  await delay(150);
  check('petite fenêtre · validation visible et panneau sans débordement horizontal',await js('accessBody.scrollWidth<=accessBody.clientWidth && accessApply.getBoundingClientRect().bottom<=innerHeight && accessClose.getBoundingClientRect().top>=0'));
  await capture('droits-compact');
  win.setContentSize(1400,985);
  await click('#accessApply');
  await when('!accessDialog.open && crewAccessCount.textContent.includes("Scripts")','choix retenus');
  const start=calls.length;
  refuse=true;
  await click('#crewStart');
  refuse=false;
  check('refus global sans lancement et sans perte du brouillon',calls.length===start && await js('crewAccessCount.textContent.includes("Scripts") && !!crewGoal.value'));
  await click('#crewStart');
  await ready(start+1);
  const grant=prompts.at(-1);
  check('un récapitulatif explicite et annulation par défaut',grant.buttons[0]==='Créer et envoyer' &&
    grant.buttons.length===2 && grant.defaultId===1 && grant.cancelId===1 && grant.detail.includes('Scripts seuls') &&
    automatic.every(file=>grant.detail.includes(file)));
  async function work(base) {
    calls.at(-1).resolve({answer:'{"agent1":"Tester les logiciels locaux"}'});
    await ready(base+2);
    calls.at(-1).resolve({answer:'Je prépare les vérifications.'});
    await ready(base+3);
    const worker=calls.at(-1),count=prompts.length;
    const commands=[{program:'node',script:'essai.cjs'}];
    if (blender) commands.push({program:'blender',version:true});
    if (python) commands.push({program:'python',script:'essai.py'});
    if (git) {
      require('node:child_process').execFileSync(git,['init','-q'],{cwd:worker.ctx.cwd,windowsHide:true});
      commands.push({program:'git',git:'status'});
    }
    for (const command of commands) {
      const answer=await rpc(worker,'local_run',command);
      check('conversation, lancement sans nouvelle validation de '+command.program,!answer.isError && prompts.length===count,answer);
    }
    return worker;
  }
  async function finish(base) {
    calls.at(-1).resolve({answer:'Versions vérifiées.'});
    await ready(base+4);
    calls.at(-1).resolve({answer:JSON.stringify({reason:'RAS',tasks:{}})});
    await ready(base+5);
    calls.at(-1).resolve({answer:'Vérification terminée.',remote:randomUUID()});
  }
  const firstWorker=await work(start);
  if (blender) {
    const beforeScene=prompts.length;
    const saved=await rpc(firstWorker,'blender_studio',{action:'save'});
    check('scène autorisée dès le premier tour',!saved.isError && prompts.length===beforeScene,saved);
    const active=(await js('ovcr.chat.history("'+first.id+'")')).active;
    const removal=await js('ovcr.chat.team("'+first.id+'","'+active+'",{type:"studio",member:"'+first.id+'",value:false})');
    check('seul le droit de scène est retiré',removal.ok && !removal.squad.studio.active && removal.squad.projectEdits);
    const initial=prompts.length;
    const update={action:'create',name:'Benne test',shape:'cube'};
    refuse=true;
    const denied=await rpc(firstWorker,'blender_studio',update);
    refuse=false;
    check('la permission de lancement ne suffit pas pour modifier la scène',denied.isError && prompts.length===initial+1 &&
      prompts.at(-1).buttons.includes(conversationButton) && prompts.at(-1).cancelId===prompts.at(-1).defaultId &&
      prompts.at(-1).detail.includes('camion.blend') && prompts.at(-1).detail.includes('@Claude1'));
    const once=await rpc(firstWorker,'blender_studio',{action:'save'});
    check('autorisation ponctuelle de la scène',!once.isError && prompts.length===initial+2);
    authorizeConversation=true;
    const creation=await rpc(firstWorker,'blender_studio',update);
    authorizeConversation=false;
    const move=await rpc(firstWorker,'blender_studio',{action:'update',name:'Benne test',position:[1,2,3]});
    check('accord de scène pour le fil dès la première demande',!creation.isError && !move.isError && prompts.length===initial+3,{creation,move});
  }
  await finish(start);
  await when('crewStage.textContent.includes("Terminé")','fin du premier tour');
  await click('#crewChat');
  await when('!teamBar.hidden && chatStop.hidden && !chatPrompt.readOnly','fil persistant');
  if (blender) await sceneLink('camion.blend');
  win.setContentSize(1400,1170);
  await click('#teamManage');
  await click('#teamAccess');
  await when('accessDialog.open && !accessApply.disabled && !!accessList.querySelector("option[value=scripts]:checked")','droits de création retrouvés');
  check('panneau commun à la création et à la gestion',await js('accessProject.checked==='+String(!!blender)+' && accessStudio.checked==='+String(!!blender)+' && accessDialog.scrollWidth<=accessDialog.clientWidth'));
  await js('for (const s of accessList.querySelectorAll("select")) if (s.value==="scripts") {s.value="programs";s.dispatchEvent(new Event("change"))}true');
  await click('#accessApply');
  await when('!accessDialog.open && !teamPrograms.inert','mise à jour groupée des accords');
  check('modification groupée confirmée une fois',prompts.at(-1).buttons[0]==='Appliquer au fil');
  await individual();
  await click('#teamPrograms summary');
  await when('teamDialog.open && !!teamGrantList.querySelector("input:checked")','liste des autorisations');
  check('autorisations visibles et sans débordement',await js('teamGrantList.querySelectorAll("input:checked").length')===automatic.length &&
    await js('teamDialog.scrollWidth<=teamDialog.clientWidth'));
  await capture('conversation');
  if (blender) {
    await when('teamStudioState.textContent==="Accord actif" && teamStudioHint.textContent.includes("camion.blend")','accord de la scène après reconnexion');
    check('statut distinct de la scène',await js('teamManage.textContent.includes("Scène autorisée") && !teamStudioToggle.disabled'));
    await capture('accord-studio');
  }
  await closeTeam();
  const next=calls.length,count=prompts.length;
  await set('chatPrompt','@Tous Vérifie à nouveau les outils.');
  await click('#chatSend');
  await ready(next+1);
  if (blender) check('accord combiné, aucune nouvelle validation à l’envoi',prompts.length===count);
  else check('seul l’envoi reste à confirmer',prompts.length===count+1 && !prompts.at(-1).buttons.includes(conversationButton) &&
    prompts.at(-1).detail.includes('Déjà autorisés'));
  const worker=await work(next);
  if (blender) {
    const saved=await rpc(worker,'blender_studio',{action:'save'});
    check('même fil et même scène au tour suivant sans autorisation supplémentaire',!saved.isError && count===prompts.length);
  }
  await when('!teamBar.hidden && !chatStop.hidden','second tour en direct');
  await click('#teamManage');
  await individual();
  await click('#teamPrograms summary');
  if (blender) {
    await js('[...teamGrantList.children].find(r=>r.title==='+JSON.stringify(fs.realpathSync(blender))+').querySelector("input").click();true');
    await click('#teamGrantSave');
    await when('!teamPrograms.inert && teamGrantList.querySelectorAll("input:checked").length==='+String(automatic.length-1),'révocation partielle');
    refuse=true;
    const denied=await rpc(worker,'local_run',{program:'blender',version:true});
    const allowed=await rpc(worker,'local_run',{program:'node',script:'essai.cjs'});
    refuse=false;
    check('seul Blender retrouve sa confirmation',denied.isError && !allowed.isError && prompts.length===count+1);
  }
  const beforeRevoke=prompts.length;
  await click('#teamGrantRevoke');
  await when('!teamPrograms.inert && !teamGrantList.querySelector("input:checked") && teamGrantRevoke.hidden','révocation en direct');
  if (blender) {
    const saved=await rpc(worker,'blender_studio',{action:'save'});
    check('la scène et le lancement de Blender sont indépendants',!saved.isError && prompts.length===beforeRevoke);
    await click('#teamStudioToggle');
    await when('teamStudioState.textContent==="À chaque action" && teamStudioToggle.disabled','révocation de la scène en cours de travail');
    refuse=true;
    const sceneDenied=await rpc(worker,'blender_studio',{action:'save'});
    const inspect=await rpc(worker,'blender_studio',{action:'inspect'});
    refuse=false;
    check('retrait immédiat pour le même agent et inspection maintenue',sceneDenied.isError && !inspect.isError && prompts.length===beforeRevoke+1);
    check('l’accord sur le projet reste indépendant',await js('teamEditsState.textContent==="Accord actif"'));
    await click('#teamEditsToggle');
    await when('teamEditsState.textContent==="À chaque envoi" && teamEditsToggle.disabled','retrait du projet pendant le travail');
  }
  await closeTeam();
  refuse=true;
  const after=await rpc(worker,'local_run',{program:'node',script:'essai.cjs'});
  refuse=false;
  check('après révocation le même agent doit redemander',after.isError && prompts.length===beforeRevoke+(blender?2:1) && after.content[0].text.includes('refusé'));
  await finish(next);
  await when('chatStop.hidden && !chatPrompt.readOnly','fin du second tour');
  // Nouveau tour pour respecter le plafond d'appels du relais local.
  const narrow=calls.length;
  await set('chatPrompt','@Tous Test du script Node.js.');
  await click('#chatSend');
  await ready(narrow+1);
  calls.at(-1).resolve({answer:'{"agent1":"Tester le script Node.js"}'});
  await ready(narrow+2);
  calls.at(-1).resolve({answer:'Préparation'});
  await ready(narrow+3);
  const scriptWorker=calls.at(-1);
  const command={program:'node',script:'essai.cjs'};
  const checkpoint=prompts.length;
  scriptChoice='Ce script pour le fil';
  const once=await rpc(scriptWorker,'local_run',command);
  scriptChoice=null;
  const same=await rpc(scriptWorker,'local_run',command);
  check('un accord explicite pour les appels identiques',!once.isError && !same.isError && prompts.length===checkpoint+1 &&
    prompts.at(-1).buttons[2]==='Tous les scripts pour le fil' && prompts.at(-1).defaultId===3 && prompts.at(-1).cancelId===3,once);
  refuse=true;
  const changed=await rpc(scriptWorker,'local_run',{...command,args:['autre']});
  refuse=false;
  check('une modification des paramètres rétablit la confirmation',changed.isError && prompts.length===checkpoint+2);
  await finish(narrow);
  await when('chatStop.hidden && !chatPrompt.readOnly','fin du test Node.js');
  await click('#teamManage');
  await individual();
  await click('#teamScripts summary');
  await when('teamScriptList.textContent.includes("essai.cjs") && !teamScriptRevoke.hidden','autorisation par script');
  check('installations compatibles uniquement et pas de débordement',await js('!teamScriptList.textContent.includes("git.exe") && teamDialog.scrollWidth<=teamDialog.clientWidth'));
  await js('teamScriptList.querySelectorAll("input").forEach(i=>i.click());true');
  await capture('scripts');
  refuse=true;
  await click('#teamScriptSave');
  await when('!teamScripts.inert','refus des scripts');
  refuse=false;
  check('refus de la sélection sans perdre le droit individuel',await js('teamScriptList.textContent.includes("essai.cjs")') &&
    prompts.at(-1).cancelId===1 && prompts.at(-1).defaultId===1);
  authorizeConversation=true;
  await click('#teamScriptSave');
  await when('!teamScripts.inert && teamScriptSave.hidden && !teamScriptList.textContent.includes("essai.cjs")','accord sur les interpréteurs');
  authorizeConversation=false;
  await closeTeam();
  const third=calls.length;
  await set('chatPrompt','@Tous Test des scripts externes.');
  await click('#chatSend');
  await ready(third+1);
  calls.at(-1).resolve({answer:'{"agent1":"Tester les scripts"}'});
  await ready(third+2);
  calls.at(-1).resolve({answer:'Préparation'});
  await ready(third+3);
  const runnerJob=calls.at(-1);
  const scriptsBefore=prompts.length;
  const cases=[{...command,args:['autre']}];
  if (python) cases.push({program:'python',script:'essai.py'});
  if (blender) {
    fs.writeFileSync(path.join(runnerJob.ctx.cwd,'test-bpy.py'),'import bpy\nprint(bpy.app.version_string)');
    cases.push({program:'blender',script:'test-bpy.py'});
  }
  for (const script of cases) {
    const result=await rpc(runnerJob,'local_run',script);
    check('droit de script seul au tour suivant pour '+script.program,!result.isError && prompts.length===scriptsBefore,result);
  }
  if (blender) {
    refuse=true;
    const version=await rpc(runnerJob,'local_run',{program:'blender',version:true});
    refuse=false;
    check('lancement sans script toujours soumis à accord',version.isError && prompts.length===scriptsBefore+1);
  }
  await click('#teamManage');
  await individual();
  await click('#teamScripts summary');
  await click('#teamScriptRevoke');
  await when('teamScriptRevoke.hidden && !teamScripts.inert','révocation de tous les scripts pendant le tour');
  await closeTeam();
  refuse=true;
  const again=await rpc(runnerJob,'local_run',command);
  refuse=false;
  check('retrait effectif pour le même participant',again.isError && prompts.at(-1).buttons.includes('Ce script pour le fil'));
  await finish(third);
  await when('chatStop.hidden && !chatPrompt.readOnly','fin du tour des scripts');
  await click('#teamManage');
  await individual();
  await click('#teamPrograms summary');
  await when('!!teamGrantList.querySelector("input")','sélection manuelle');
  if (blender) {
    refuse=true;
    await click('#teamStudioToggle');
    await when('!teamStudio.inert','annulation de l’accord de scène');
    refuse=false;
    check('aucune autorisation après annulation',await js('teamStudioState.textContent==="À chaque action"') && prompts.at(-1).cancelId===1);
    authorizeConversation=true;
    await click('#teamStudioToggle');
    await when('teamStudioState.textContent==="Accord actif" && !teamStudio.inert','autorisation de la scène depuis le panneau');
    authorizeConversation=false;
    fs.copyFileSync(path.join(dir,'camion.blend'),path.join(dir,'copie.blend'));
    await closeTeam();
    await sceneLink('copie.blend');
    await click('#teamManage');
    await individual();
    await when('!teamStudioForget.hidden && teamStudioHint.textContent.includes("copie.blend")','scène distincte');
    check('aucun transfert automatique au second fichier',await js('teamStudioState.textContent==="À chaque action"'));
    await click('#teamStudioForget');
    await when('teamStudioForget.hidden && !teamStudio.inert','oubli de la scène précédente');
    await click('#teamPrograms summary');
    await when('!!teamGrantList.querySelector("input")','logiciels après changement de scène');
  }
  await click('#teamGrantList input');
  refuse=true;
  await click('#teamGrantSave');
  await when('!teamPrograms.inert','refus de la confirmation');
  refuse=false;
  check('annulation sans nouvel accès',prompts.at(-1).defaultId===1 && await js('teamGrantRevoke.hidden'));
  authorizeConversation=true;
  await click('#teamGrantSave');
  await when('!teamPrograms.inert && !teamGrantRevoke.hidden','enregistrement depuis le fil');
  authorizeConversation=false;
  check('autorisation depuis une conversation existante',await js('teamGrantList.querySelectorAll("input:checked").length===1'));
  const authorized=await js('teamGrantList.querySelector("input:checked").parentElement.title');
  await click('#teamSoftware');
  await when('softwareDialog.open && !softwareDialog.inert','logiciels du projet depuis le fil');
  await js('[...softwareList.children].find(r=>r.querySelector("small").textContent==='+JSON.stringify(authorized)+').querySelector(".software-sharing input").click();true');
  await click('#softwareSave');
  await when('!softwareDialog.open && teamGrantRevoke.hidden','retrait du partage');
  check('accès retiré dans la conversation dès le retrait du partage',await js('teamDialog.open && !teamGrantList.querySelector("input:checked")'));
  await click('#accessOverview');
  await when('!accessApply.disabled && !accessProject.checked','retour à la vue groupée');
  await click('#accessProject');
  // Rouvrir dès le retrait de l'attribut open, avant l'événement close différé.
  await js(`(()=>{
    const observer=new MutationObserver(()=>{
      if (accessDialog.open) return;
      observer.disconnect();
      teamAccess.click();
    });
    observer.observe(accessDialog,{attributes:true,attributeFilter:['open']});
    return true;
  })()`);
  // Livrer la fermeture différée des logiciels de la vue individuelle pendant
  // l'enregistrement. Elle ne doit ni effacer le choix ni invalider la validation.
  await js('accessApply.click();softwareDialog.dispatchEvent(new Event("close"));true');
  await when('teamAccessCount.textContent.includes("Projet")','accord de projet depuis la vue groupée');
  await when('accessDialog.open && !accessApply.disabled && accessProject.checked','réouverture immédiate avant retrait global');
  check('accord Projet conservé après une fermeture tardive',await js('teamManage.textContent.includes("Projet autorisé") && accessProject.checked'));
  await js('window.confirm=()=>false;true');
  await click('#accessReset');
  check('annulation du retrait sans perte des droits',await js('accessDialog.open && accessProject.checked'));
  await js('window.confirm=()=>true;true');
  await click('#accessReset');
  await when('!accessDialog.open && teamAccessCount.textContent.includes("à la demande")','retrait groupé');
  check('retrait global visible sur le fil',await js('!teamManage.textContent.includes("Projet autorisé")'));
  check('aucune erreur de console',!consoleErrors.length,consoleErrors);
});
