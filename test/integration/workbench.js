// Éditeur Monaco, projet et serveur HTTP temporaires. Aucun accès aux abonnements.
const fs=require('node:fs');
const http=require('node:http');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {dialog}=require('electron');
const {scenario}=require('./harness');
const tools=require('../../code-tools');
const runner=require('../../chat-runner');
let dir;
const write=(name,body)=>fs.writeFileSync(path.join(dir,name),body);
const read=name=>fs.readFileSync(path.join(dir,name),'utf8');
const before=[
  'const title = "Sorties du mois";',
  'const count = 3;',
  '',
  'function showCollection() {',
  '  const container = document.querySelector("main");',
  '  container.dataset.mode = "list";',
  '  container.querySelector("h1").textContent = title;',
  '  return container;',
  '}',
  '',
  'showCollection();',
  'console.log("Galerie prête");',
  ''
].join('\n');
const after=before.replace('Sorties du mois','Carnets de voyage').replace('"list"','"grid"');
const prompts=[],turns=[];
const pilots=[];
let decline=true;
async function exercise(ctx) {
  const report={tool:ctx.tool};
  const call=async(name,args={})=>{
    const r=await fetch(ctx.relay,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})});
    const {result,error}=await r.json();
    if (!result || result.isError) throw new Error(name+' '+JSON.stringify(error || result?.content));
    const first=result.content[0];
    return first.type==='image'?first.mimeType:JSON.parse(first.text);
  };
  try {
    const snapshot=await call('web_snapshot');
    const field=snapshot.items.find(item=>item.tag==='input');
    const ref=snapshot.items.find(item=>item.tag==='button').ref;
    if (ctx.tool==='codex') {
      try {await call('web_click',{ref});} catch {report.refused=true;}
      try {await call('web_open',{path:'//example.invalid/'});} catch {report.external=true;}
    }
    if (field) report.fill=await call('web_fill',{ref:field.ref,text:'Alpes'});
    report.image=await call('web_screenshot');
    report.click=await call('web_click',{ref});
    report.logs=await call('web_console');
    if (field) {
      report.page=await call('web_open',{path:'/autre'});
      report.network=await call('web_network');
    }
  } catch(e) {report.error=String(e);}
  pilots.push(report);
  return {remote:randomUUID(),answer:'Vérification terminée.'};
}
runner.runChat=ctx=>{
  turns.push(ctx);
  if (ctx.relay) return {cancel(){},done:exercise(ctx)};
  write('src/galerie.js',after);
  return {cancel(){},done:Promise.resolve({remote:randomUUID(),answer:'J’ai mis à jour le titre et activé la grille. Les deux modifications sont disponibles dans le checkpoint.'})};
};
scenario('Atelier · explorateur, Monaco, blocs et aperçu Web isolé',{
  seed(user) {
    dir=path.join(path.dirname(user),'Horizons');
    fs.mkdirSync(path.join(dir,'src'),{recursive:true});
    write('src/galerie.js',before);
    write('package.json',JSON.stringify({name:'horizons',scripts:{dev:'node local.cjs',other:'echo impossible'}}));
    write('local.cjs',[
      'const http=require("node:http");',
      'const server=http.createServer((req,res)=>{res.setHeader("Content-Type","text/html");res.end('+
      JSON.stringify('<input><button>Valider</button><script>console.log("app-locale");document.querySelector("button").onclick=()=>console.log("clic "+document.querySelector("input").value)</script>')+');});',
      'server.listen(0,"127.0.0.1",()=>console.log("http://127.0.0.1:"+server.address().port+"/"));'
    ].join('\n'));
    write('.env','SECRET=exclu');
    write('README.md','# Horizons\n');
    write('index.html','<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="style.css"><main><small>HORIZONS &nbsp; / &nbsp; COLLECTION 03</small><h1>Voyages</h1><p>Un week-end sur les sentiers des Alpes.</p><button>Découvrir les étapes →</button></main><script src="src/galerie.js"></script><script>console.log("isolation "+typeof window.ovcr+" "+typeof require);</script>');
    write('style.css','body{background:#f1eee8;color:#1e3d3a;margin:0;font:16px Arial}main{padding:10%;min-height:320px;background:linear-gradient(150deg,#fbf8ee 58%,#b1ceba 58%,#b1ceba 73%,#658e80 73%)}h1{font:normal 54px/1 Georgia;letter-spacing:-2px}small{font-size:11px;letter-spacing:2px}button{border:none;border-radius:20px;padding:12px 20px;color:#fff;background:#1e3d3a}');
  },
  beforeWindow() {
    tools.detect=async()=>({codex:process.env.OVCR_TEST_NODE,claude:process.env.OVCR_TEST_NODE});
    tools.models=async()=>({options:[],autoEfforts:[]});
    tools.status=async()=>'subscription';
    tools.claudeSession=async()=>({auth:'subscription',account:'demo'});
    tools.usage=async()=>({at:Date.now(),rows:[{name:'5 h',percent:15},{name:'7 jours',percent:22}]});
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[dir]});
    dialog.showMessageBox=async(_,options)=>{
      prompts.push(options);
      if (decline && options.message.includes('web_click')) {decline=false;return {response:1};}
      return {response:0,checkboxChecked:true};
    };
    dialog.showMessageBoxSync=()=>1;
  }
},async({win,js,check,waitFor,delay,consoleErrors})=>{
  const when=(code,label)=>waitFor(()=>js(code),10000,label);
  const idle=()=>when('!codeSpace.hasAttribute("aria-busy")','repos');
  const click=async selector=>{
    await idle();
    await js('document.querySelector('+JSON.stringify(selector)+').click();true');
    await idle();
  };
  const draft=text=>js('chatPrompt.value='+JSON.stringify(text)+';chatPrompt.dispatchEvent(new Event("input"));true');
  const capture=async name=>{
    if (!process.env.OVCR_CHAT_CAPTURE) return;
    await delay(350);
    fs.writeFileSync(path.join(process.env.OVCR_CHAT_CAPTURE,name+'.png'),(await win.webContents.capturePage()).toPNG());
  };
  const first=await js('ovcr.code.add("codex","Personnel")');
  const second=await js('ovcr.code.add("claude","Studio")');
  for (const id of [first.id,second.id]) await js('ovcr.code.project("'+id+'",null)');
  win.setContentSize(1450,900);
  await click('#btnCodeSpace');
  await when('!workToggle.disabled && !chatAccess.disabled','projet');
  await js('chatAccess.value="edit";chatAccess.dispatchEvent(new Event("change"));true');
  await draft('Renomme la collection et affiche les voyages en grille.');
  await click('#chatSend');
  await when('!!chatFeed.querySelector(".revision-open") && chatStop.hidden','réponse');
  await click('#workToggle');
  await when('!workbench.hidden && !!workTree.querySelector("button")','explorateur');
  check('fichiers cachés exclus',await js('!workTree.textContent.includes(".env")'));
  await click('#workTree button[title="src"]');
  await when('workTree.textContent.includes("galerie.js")','dossier déplié');
  await click('#workTree button[title="src/galerie.js"]');
  const model='monaco.editor.getModels().find(m=>m.uri.path.endsWith("/src/galerie.js"))';
  await when('!!document.querySelector("#workMonaco .monaco-editor") && !!'+model,'Monaco');
  check('contenu exact et code coloré',await js(model+'.getValue()')===after && await js(model+'.getLanguageId()')==='javascript');
  await capture('editeur');
  await click('.revision-open');
  await when('revisionDialog.open && !revisionRefresh.disabled && !revisionBlocks.hidden','blocs');
  check('deux blocs indépendants',await js('revisionLines.querySelectorAll(".revision-block").length===2'));
  await click('.revision-block:first-of-type .tb');
  await capture('blocs');
  await click('#revisionBlocks');
  await when('!revisionRefresh.disabled && revisionStatus.innerText.includes("appliqués")','modification partielle');
  check('choix appliqué au seul premier bloc',read('src/galerie.js')===before.replace('"list"','"grid"') && prompts.at(-1).message.includes('1 bloc'));
  await click('#revisionClose');
  await when(model+'.getValue().includes("Sorties du mois")','relecture après checkpoint');
  await js(model+'.setValue('+model+'.getValue().replace("Sorties du mois","Carnets de voyage"));true');
  await click('#workSave');
  await when('workStatus.textContent.includes("Enregistré")','écriture');
  check('enregistrement atomique',read('src/galerie.js')===after);
  await js('monaco.editor.getEditors().find(e=>e.getModel()==='+model+').setSelection(new monaco.Range(1,1,1,12));true');
  await click('#workAsk');
  check('sélection en brouillon sans envoi',await js('chatPrompt.value.includes("const title") && chatPrompt.value.includes("galerie.js")') && turns.length===1);
  await draft('');
  await click('#workTree button[title="index.html"]');
  await when('workPath.textContent==="index.html"','HTML');
  check('onglets multiples',await js('workTabs.children.length===2'));
  await click('#workWeb');
  await when('workMessages.textContent.includes("Galerie prête") && workMessages.textContent.includes("isolation ")','aperçu HTML + script');
  check('aucun pont Electron dans la page',await js('workMessages.textContent.includes("isolation undefined undefined")'));
  await capture('apercu');
  await when('!workPick.disabled','ciblage disponible');
  await click('#workPick');
  await js('var box=pickLayer.getBoundingClientRect();pickLayer.dispatchEvent(new MouseEvent("click",{clientX:box.left+100,clientY:box.top+140}));true');
  await when('chatPrompt.value.includes("Sélecteur CSS") || workStatus.textContent.includes("inaccessible")','choix visuel');
  check('ciblage sans envoi',await js('chatPrompt.value.includes("Élément ciblé") && !pickFrame.hidden') && turns.length===1);
  await capture('ciblage');
  await draft('');
  const pilot=async task=>{
    const count=pilots.length;
    await click('#workPilot');
    await draft(task);
    await when('studioChips.textContent.includes("Pilotage IA") && !chatSend.disabled','pilotage prêt');
    await click('#chatSend');
    await waitFor(()=>pilots.length>count,10000,'outils navigateur');
    await when('chatStop.hidden && !chatAccess.disabled','fin de la vérification');
    return pilots.at(-1);
  };
  const codex=await pilot('Inspecte le bouton de la galerie.');
  check('Codex lit la page, capture et clique via MCP',codex.tool==='codex' && codex.image==='image/jpeg' && codex.click?.ok && !!codex.logs,codex.error);
  check('refus utilisateur et navigation extérieure respectés',!decline && codex.refused && codex.external);
  const partition=await js('workPage.firstChild.getAttribute("partition")');
  check('pilotage limité au tour',await js('!studioChips.textContent.includes("Pilotage IA")'));
  await js('workSize.value="390";workSize.dispatchEvent(new Event("change"));true');
  check('format mobile',await js('workPage.offsetWidth===390'));
  let externalRequests=0;
  const external=http.createServer((req,res)=>{externalRequests++;res.end('autre port');});
  await new Promise(resolve=>external.listen(0,'127.0.0.1',resolve));
  const server=http.createServer((req,res)=>{
    res.setHeader('content-type','text/html; charset=utf-8');
    res.end('<script>console.log("serveur-test");fetch("http://127.0.0.1:'+external.address().port+'/other",{mode:"no-cors"}).then(()=>console.log("autorisé"),()=>console.log("bloqué"))</script>');
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try {
    await js('workAddress.value="http://127.0.0.1:'+server.address().port+'/";workLoad.click();true');
    await when('workMessages.textContent.includes("serveur-test")','serveur local');
    check('serveur autorisé explicitement',prompts.at(-1).message.includes('127.0.0.1'));
    await when('workMessages.textContent.includes("bloqué") || workMessages.textContent.includes("autorisé")','autre origine');
    check('autre port bloqué',!externalRequests && await js('workMessages.textContent.includes("bloqué")'));
    await click('#workStop');
    check('fermeture de la page et de la console',await js('!workPage.childElementCount && !workMessages.textContent && workStop.disabled'));
  } finally {
    server.closeAllConnections();server.close();
    external.closeAllConnections();external.close();
  }
  await click('#workCode');
  await click('#workTree button[title="src/galerie.js"]');
  await js(model+'.setValue("brouillon");true');
  write('src/galerie.js','modification externe');
  await click('#workSave');
  await when('workStatus.textContent.includes("Brouillon conservé")','protection contre écrasement');
  check('retouche externe protégée',read('src/galerie.js')==='modification externe');
  await click('[data-code="profiles"]');
  await click('[data-profile="'+second.id+'"]');
  await when('workbench.hidden && !workToggle.disabled','profil Claude');
  await click('#workToggle');
  await when('!workbench.hidden && !!workTree.querySelector("button")','explorateur Claude');
  const profile=(await js('ovcr.code.list()')).profiles.find(p=>p.id===second.id);
  const wrong=await js('ovcr.code.workbench("'+second.id+'","'+profile.projectId+'",{action:"pick",partition:"'+partition+'",x:0.5,y:0.5})');
  check('ancienne page Codex inaccessible depuis Claude',!wrong.ok);
  check('onglets isolés, aperçu fermé',await js('!workTabs.childElementCount && !workPage.childElementCount && !chatPrompt.value'));
  await click('#workNew');
  await js('workName.value="src/nouveau.js";workName.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter"}));true');
  await when('workPath.textContent==="src/nouveau.js"','nouveau fichier');
  await js('monaco.editor.getModels().find(m=>m.uri.path.endsWith("/src/nouveau.js")).setValue("export const value = 2;");true');
  await click('#workSave');
  await when('workStatus.textContent.includes("Enregistré")','création');
  check('nouveau fichier depuis Claude',read('src/nouveau.js')==='export const value = 2;');
  await click('#workWeb');
  await click('#serverToggle');
  await when('!serverStart.disabled','scripts');
  check('seul le script de développement est proposé',await js('serverScript.options.length===1 && serverScript.value==="dev"'));
  await click('#serverStart');
  await when('!serverView.hidden','démarrage npm');
  check('script exact confirmé',prompts.at(-1).detail.includes('node local.cjs'));
  await click('#serverView');
  await when('workMessages.textContent.includes("app-locale") && !workPilot.disabled','application locale');
  await capture('serveur');
  const claude=await pilot('Teste la saisie et le bouton.');
  check('Claude saisit puis valide sur le serveur de test',claude.tool==='claude' && claude.fill?.ok && claude.click?.ok && await js('workMessages.textContent.includes("clic Alpes")'),claude.error);
  check('navigation locale et suivi HTTP',claude.page && claude.network?.some(e=>e.path==='/autre' && e.status===200),claude.error);
  await click('#serverStop');
  await when('!serverStart.disabled','arrêt npm');
  check('serveur arrêté',await js('serverView.hidden && serverStop.disabled'));
  await click('#workClose');
  await click('[data-profile="'+first.id+'"]');
  await click('#workToggle');
  await when('!workbench.hidden && !!'+model,'brouillon retrouvé');
  check('brouillon Codex intact',await js(model+'.getValue()==="brouillon"'));
  check('aucune erreur de console',!consoleErrors.length,consoleErrors);
});
