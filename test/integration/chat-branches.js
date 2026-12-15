// Les deux sessions sont simulées, avec les archives réelles du profil temporaire.
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {dialog} = require('electron');
const {scenario} = require('./harness');
const tools = require('../../code-tools');
const runner = require('../../chat-runner');
const calls=[],prompts=[];
let dir;
runner.runChat=opts=>{
  const remote=opts.remote || randomUUID();
  calls.push({opts,remote});
  const answers=['Je propose une grille de trois colonnes avec un filtre par catégorie.','Je recommande un chargement progressif pour les photos.\n\n**Priorité au premier écran**\nAffiche les premières images immédiatement. Ajoute `loading="lazy"` aux photos situées plus bas.\n\n**Stabilité de la page**\nIndique la largeur et la hauteur pour réserver la place de chaque image.','Une liste compacte faciliterait la lecture sur mobile.','Je propose deux colonnes et des images WebP.\n\n**Sur mobile**\nUtilise `srcset` pour laisser le navigateur choisir une image adaptée à la largeur de l’écran.\n\n**Vérification**\nTeste la galerie sur une connexion lente et mesure les octets transférés.'];
  return {done:Promise.resolve({answer:answers[calls.length-1],remote}),cancel(){}};
};


scenario('Chat · branches indépendantes et modification d’une ancienne consigne',{
  seed(user) {
    dir=path.join(path.dirname(user),'Galerie');
    fs.mkdirSync(dir);
  },
  beforeWindow() {
    tools.detect = async()=>({codex:process.env.OVCR_TEST_NODE,claude:process.env.OVCR_TEST_NODE});
    tools.models = async({tool})=>({options:[{id:'demo',label:tool==='claude'?'Sonnet':'GPT',efforts:['high']}],autoEfforts:['high']});
    tools.status = async()=>'subscription';
    tools.claudeSession = async()=>({auth:'subscription',account:'demo'});
    tools.usage = async()=>({at:Date.now(),rows:[{name:'5 h',percent:15},{name:'7 jours',percent:22}]});
    dialog.showOpenDialog = async()=>({canceled:false,filePaths:[dir]});
    dialog.showMessageBox = async(_,options)=>{prompts.push(options);return {response:0,checkboxChecked:true};};
    dialog.showMessageBoxSync = ()=>1;
  }
},async ({win,js,check,waitFor,delay,consoleErrors})=>{
  const when = (code,label)=>waitFor(()=>js(code),8500,label);
  const idle = ()=>when('!codeSpace.hasAttribute("aria-busy")','repos');
  const click = async selector=>{
    await idle();
    await js('document.querySelector('+JSON.stringify(selector)+').click();true');
    await idle();
  };
  const set = text=>js('chatPrompt.focus();chatPrompt.value='+JSON.stringify(text)+';chatPrompt.dispatchEvent(new Event("input"));true');
  const capture = async name=>{
    if (!process.env.OVCR_CHAT_CAPTURE) return;
    await delay(280);
    fs.writeFileSync(path.join(process.env.OVCR_CHAT_CAPTURE,name+'.png'),(await win.webContents.capturePage()).toPNG());
  };
  const first = await js('ovcr.code.add("codex","Personnel")');
  const second = await js('ovcr.code.add("claude","Claude Pro · Studio")');
  for (const id of [first.id,second.id]) await js('ovcr.code.project("'+id+'",null)');
  win.setContentSize(1320,840);
  await click('#btnCodeSpace');
  await when('!chatModel.disabled','initialisation');
  const enter=async text=>{
    await set(text);
    await js('chatPrompt.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true,cancelable:true}));true');
    await idle();
  };

  const waitTurns=n=>when('chatFeed.querySelectorAll(".chat-turn").length==='+n+' && !chatPrompt.readOnly && chatStop.hidden && !chatStudio.disabled','messages '+n);
  await enter('Propose une mise en page pour la galerie photo.');
  await waitTurns(1);
  await enter('Comment accélérer le chargement des photos ?');
  await waitTurns(2);
  await click('.chat-turn:nth-child(2) .branch-fork');
  check('choix de la branche native sans envoi',calls.length===2 && await js('branchDialog.open && branchNative.checked && !branchOption.hidden'));
  await js('branchName.value="Galerie en liste";true');
  await capture('creer-branche');
  await click('#branchCreate');
  await waitTurns(0);
  check('brouillon distinct et projet inchangé',calls.length===2 && await js('chatTitle.textContent==="Galerie en liste" && chatAccess.value==="read" && !!chatFeed.querySelector(".branch-parent")'));
  await enter('Et si on utilisait une liste plutôt qu’une grille ?');
  await waitTurns(1);
  check('branche du dernier message en session distincte',calls[2].opts.forkFrom===calls[0].remote && calls[2].remote!==calls[0].remote &&
    !calls[2].opts.remote && prompts.at(-1).detail.includes('session séparée'));
  await capture('branche');
  await click('.branch-parent');
  await waitTurns(2);
  check('original intact et lien de retour',await js('!!chatFeed.querySelector(".branch-children") && chatFeed.textContent.includes("chargement progressif")'));
  await enter('/retry');
  await when('branchDialog.open','raccourci réessayer');
  check('aucune reprise du fil complet pour une nouvelle formulation',await js('!branchNative.checked && branchOption.hidden'));
  await click('#branchCreate');
  await waitTurns(0);
  check('question modifiable et contexte limité',calls.length===3 && await js('chatPrompt.value.includes("accélérer") && chatFeed.textContent.includes("trois colonnes") && !chatFeed.textContent.includes("chargement progressif")'));
  await click('.branch-preview summary');
  await capture('variante');
  await enter('Comment alléger cette galerie sur les petits écrans ?');
  await waitTurns(1);
  check('nouvelle demande isolée de la suite',calls.length===4 && !calls[3].opts.remote && !calls[3].opts.forkFrom &&
    calls[3].opts.text.includes('trois colonnes') && !calls[3].opts.text.includes('chargement progressif') &&
    prompts.at(-1).detail.includes('extrait'));
  await click('.branch-compare');
  await when('branchCompare.open','comparaison');
  check('réponses côte à côte sans requête',calls.length===4 && await js('branchColumns.firstChild.querySelector(".chat-reply").textContent.includes("chargement progressif") && branchColumns.lastChild.textContent.includes("WebP")'));
  await capture('comparaison');
  await js('const choice=branchColumns.querySelector("select");choice.selectedIndex=0;choice.dispatchEvent(new Event("change"));true');
  check('choix de la réponse originale',await js('branchColumns.firstChild.querySelector(".chat-reply").textContent.includes("trois colonnes")'));
  await click('#compareClose');
  await click('.branch-parent');
  await waitTurns(2);
  await enter('/fork');
  await when('branchDialog.open','raccourci de branche');
  await click('#branchClose');
  check('annulation sans nouveau fil ni appel au modèle',calls.length===4 && await js('chatTotal.textContent==="3"'));
  check('aucune erreur de console',!consoleErrors.length,consoleErrors);
});
