// Deux profils de test avec une seconde copie et un dépôt distant sur disque.
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {dialog} = require('electron');
const {scenario} = require('./harness');
const tools = require('../../code-tools');
const runner = require('../../chat-runner');
const calls=[],prompts=[],aux=[];
let dir,bare;
const {execFileSync}=require('node:child_process');
const git=(...args)=>execFileSync('git',args,{cwd:dir,windowsHide:true,encoding:'utf8'}).trim();
const original=[
  'export function vignette(photo) {',
  '  const image = new Image();',
  '  image.src = photo.url;',
  '  image.alt = "";',
  '  return image;',
  '}',
  ''
].join('\n');
const write=(name,text)=>fs.writeFileSync(path.join(dir,name),text);
runner.runChat=opts=>{
  const remote=opts.remote || randomUUID();
  if (opts.child) {
    aux.push(opts);
    let answer;
    if (opts.edit) {
      write('pagination.cjs','module.exports = total => Math.ceil(total / 24);\n');
      answer='La dernière page incomplète est maintenant prise en compte.';
    } else if (opts.text.includes('conflit Git')) {
      answer=JSON.stringify({blocks:['# Guide de la galerie\n','Afficher 24 photos par page.\n']});
    } else answer='La pagination de 25 photos produit bien deux pages. Ajouter un test pour une galerie vide.';
    return {done:Promise.resolve({answer,remote}),cancel(){}};
  }
  calls.push({opts,remote});
  if (opts.edit) {
    write('pagination.cjs','module.exports = total => Math.floor(total / 24);\n');
    return {done:Promise.resolve({answer:'J’ai ajouté le calcul du nombre de pages dans pagination.cjs.',remote}),cancel(){}};
  }
  const answer=['La galerie utilise des vignettes dans galerie.js.\n\nLes tests de navigation sont dans navigation.test.js.\n\nIl reste à améliorer les descriptions des photos et à vérifier le chargement mobile.',
    'Les descriptions reprennent maintenant le titre de la photo.',
    'Le résumé est bien pris en compte.','La galerie est compatible avec le clavier.'][calls.length-1];
  return {done:Promise.resolve({answer,remote}),cancel(){}};
};
scenario('Chat · mémoire du projet, gestion du contexte et Git avec Push et Pull',{
  seed(user) {
    dir=path.join(path.dirname(user),'Galerie');
    fs.mkdirSync(dir);
    git('init','--initial-branch=main');
    git('config','user.name','Local Test');
    git('config','user.email','fixture@example.invalid');
    git('config','commit.gpgsign','false');
    git('config','core.hooksPath',path.join(dir,'.git','test-hooks'));
    write('galerie.js',original);
    git('add','--','galerie.js');
    git('commit','-m','Créer la galerie de photos');
    bare=path.join(path.dirname(user),'galerie.git');
    git('init','--bare','--initial-branch=main',bare);
    write('galerie.js',original.replace('  image.alt = "";','  image.alt = photo.description || photo.titre;\n  image.loading = "lazy";\n  image.decoding = "async";'));
    write('styles.css','.galerie { display: grid; }');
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

  const settled=()=>when('projectDialog.open && projectDialog.getAttribute("aria-busy")!=="true"','onglet disponible');
  const ready=()=>when('!projectDialog.open && !chatPrompt.readOnly && !chatStudio.disabled && !projectBar.hidden','chat prêt');
  const edit=(id,value)=>js(id+'.value='+JSON.stringify(value)+';'+id+'.dispatchEvent(new Event("input"));true');
  const answered=async n=>{
    await when('chatFeed.querySelectorAll(".chat-turn").length==='+n+' && chatStop.hidden && !chatPrompt.readOnly && !chatStudio.disabled','réponse');
  };
  await enter('/memory');
  await settled();
  await edit('memoryText','Utiliser le français pour les textes de l’interface.\n\nConserver les composants existants et le thème sombre.\n\nAvant de terminer, lancer npm test et signaler les tests en échec.');
  await click('#memoryEnabled');
  await click('#memorySave');
  await settled();
  check('mémoire explicitement activée',await js('projectStatus.textContent.includes("active")'));
  await capture('memoire');
  // Observer la fermeture dans la même tâche, avant l'événement close différé.
  check('la saisie attend la nouvelle mémoire dès la fermeture',await js(
    'projectClose.click();!projectDialog.open && (chatPrompt.readOnly || projectMemory.classList.contains("active"))'));
  await ready();
  check('la mémoire est active dès que le chat accepte la saisie',await js('projectMemory.classList.contains("active")'));
  await enter('Examine la galerie et identifie les améliorations utiles.');
  await answered(1);
  check('mémoire Codex et accord',calls[0].opts.text.includes('thème sombre') && prompts.at(-1).detail.includes('consignes partagées'));
  await enter('Améliore les descriptions des photos.');
  await answered(2);
  await enter('/compact');
  await settled();
  check('résumé local sans requête',calls.length===2 && await js('summaryText.value.includes("Objectif initial") && summaryText.value.includes("galerie.js")'));
  await capture('contexte');
  await edit('summaryText','Conserver les textes alternatifs dans la galerie.');
  check('réglages et aperçu protègent le résumé modifié',await js('contextSave.disabled && summaryPreview.disabled && !summaryApply.disabled'));
  await js('contextLimit.value="16000";contextLimit.dispatchEvent(new Event("change"));true');
  await click('#summaryApply');
  await ready();
  await when('projectEstimate.textContent.includes("Résumé prêt")','résumé validé');
  await enter('/context');
  await settled();
  check('résumé et seuil enregistrés ensemble',await js('contextLimit.value==="16000" && summaryText.value.includes("textes alternatifs") && !contextSave.disabled'));
  await click('#projectClose');
  await ready();
  await enter('Continue la revue.');
  await answered(3);
  check('nouvelle session et historique intégral',calls[2].opts.remote===null && calls[2].opts.text.includes('textes alternatifs') &&
    calls[2].opts.text.includes('thème sombre') && await js('chatFeed.textContent.includes("Reprise par résumé")'));
  await click('[data-profile="'+second.id+'"]');
  await when('chatIdentity.textContent.includes("Claude Pro") && !chatImageAttach.disabled','second profil');
  await enter('Vérifie la navigation.');
  await answered(1);
  check('Claude partage uniquement les consignes',calls[3].opts.tool==='claude' && calls[3].opts.text.includes('thème sombre') &&
    !calls[3].opts.text.includes('textes alternatifs'));
  await enter('/git');
  await settled();
  await when('gitDiff.textContent.includes("photo.titre")','diff Git');
  check('diff et dernier commit Git',await js('gitHead.textContent.includes("main") && gitList.textContent.includes("Créer la galerie")'));
  await edit('gitAddress','https://example.invalid/studio/galerie.git');
  await capture('relier');
  await click('#gitLink');
  await settled();
  check('association initiale sans transfert',git('remote','get-url','origin')==='https://example.invalid/studio/galerie.git' &&
    await js('gitLinkRow.hidden && !gitSyncRow.hidden && gitAddress.value===""'));
  git('remote','set-url','origin',bare);
  git('push','--quiet','-u','origin','main');
  await click('#gitRefresh');
  await settled();
  await edit('gitName','feature/accessibilite');
  await click('#gitCreate');
  await settled();
  await when('gitHead.textContent.includes("feature/accessibilite")','branche');
  await click('#gitList .git-stage');
  await settled();
  await click('[data-side=staged] .git-pick');
  await when('gitDiff.textContent.includes("photo.titre")','changement préparé');
  await edit('gitMessage','Améliorer les descriptions et le chargement des photos');
  await capture('git');
  await click('#gitCommit');
  await settled();
  check('commit local sélectif après confirmation',git('branch','--show-current')==='feature/accessibilite' &&
    git('log','-1','--format=%s').startsWith('Améliorer') && git('status','--porcelain')==='?? styles.css' &&
    prompts.at(-1).message.includes('galerie.js'));
  check('Push autorisé, Pull bloqué sur un projet modifié',await js('gitPull.disabled && !gitPush.disabled && gitTarget.textContent==="origin/feature/accessibilite"'));
  await click('#gitPush');
  await settled();
  check('publication confirmée vers la bonne branche',prompts.at(-1).buttons[0]==='Push' &&
    prompts.at(-1).message.includes('origin/feature/accessibilite') &&
    git('--git-dir='+bare,'rev-parse','feature/accessibilite')===git('rev-parse','HEAD') &&
    await js('projectStatus.textContent.includes("Push terminé")'));
  await capture('push');
  const peer=path.join(path.dirname(dir),'seconde-copie');
  const other=(...args)=>git('-C',peer,...args);
  git('clone','-q','-b','feature/accessibilite',bare,peer);
  other('config','user.name','Collaborateur');
  other('config','user.email','peer@example.invalid');
  other('config','commit.gpgsign','false');
  other('config','core.hooksPath',path.join(peer,'.git','test-hooks'));
  const guide=['# Navigation au clavier','','- Entrée pour ouvrir une photo','- Échap pour fermer la galerie',
    '- Flèche gauche pour revenir','- Flèche droite pour avancer','','## Affichage','Afficher toutes les photos.',''].join('\n');
  fs.writeFileSync(path.join(peer,'guide.md'),guide);
  other('add','--','guide.md');
  other('commit','-m','Documenter les raccourcis clavier');
  other('push','--quiet','origin','feature/accessibilite');
  write('.git/info/exclude','styles.css\n');
  await click('#gitRefresh');
  await settled();
  check('aucune synchronisation à l’ouverture ou à l’actualisation',git('rev-parse','HEAD')===git('rev-parse','@{u}') &&
    await js('!gitPull.disabled && gitRemote.value==="origin"'));
  await click('#gitPull');
  await settled();
  await when('gitDiff.textContent.includes("Navigation au clavier")','nouveau commit');
  check('Pull confirmé depuis une seconde copie',prompts.at(-1).buttons[0]==='Pull' &&
    git('rev-parse','HEAD')===other('rev-parse','HEAD') &&
    await js('projectStatus.textContent.includes("Pull terminé") && gitList.textContent.includes("Documenter les raccourcis")'));
  await capture('pull');
  git('config','merge.conflictStyle','diff3');
  write('guide.md',guide.replace('Navigation au clavier','Raccourcis de la galerie').replace('toutes les photos','12 photos par page'));
  git('commit','-am','Préciser les raccourcis et la pagination');
  const localId=git('rev-parse','HEAD');
  fs.writeFileSync(path.join(peer,'guide.md'),guide.replace('Navigation au clavier','Parcourir les photos').replace('toutes les photos','24 photos par page'));
  other('commit','-am','Adapter le guide à la nouvelle grille');
  other('push','--quiet','origin','feature/accessibilite');
  const incomingId=other('rev-parse','HEAD');
  await click('#gitRefresh');
  await settled();
  await click('#gitPull');
  await settled();
  check('divergence sans fusion automatique',git('rev-parse','HEAD')===localId && await js('!gitMergeRemote.hidden && !gitMergeRemote.disabled'));
  await capture('divergence');
  await click('#gitMergeRemote');
  await settled();
  check('conflit signalé et commit bloqué',await js('!gitMergeBar.hidden && gitCommit.disabled && gitMergeState.textContent.includes("1 fichier")'));
  await capture('conflits');
  await click('#gitNextConflict');
  await settled();
  check('comparaison du premier bloc et de son ancêtre',await js('!gitResolver.hidden && conflictSave.disabled && conflictProgress.textContent.includes("1 sur 2") && conflictLeft.textContent.includes("Raccourcis") && conflictRight.textContent.includes("Parcourir") && conflictAncestor.textContent.includes("Navigation au clavier")'));
  await capture('comparaison-git');
  const before=git('ls-files','-u');
  const working=fs.readFileSync(path.join(dir,'guide.md'),'utf8');
  await click('#conflictSuggest');
  await settled();
  check('proposition de Claude sans écriture sur disque ni dans l’index',aux.length===1 && !aux[0].edit &&
    aux[0].tool==='claude' && aux[0].remote===null && aux[0].text.includes('24 photos') && aux[0].text.includes('12 photos') &&
    before===git('ls-files','-u') && working===fs.readFileSync(path.join(dir,'guide.md'),'utf8') &&
    await js('conflictResult.value.includes("Guide de la galerie") && conflictResult.value.includes("Flèche droite") && !conflictSave.disabled'));
  await capture('proposition-ia');
  await click('#conflictUndo');
  check('retour au brouillon après proposition',await js('conflictSave.disabled && conflictProgress.textContent.includes("1 sur 2")'));
  await click('#conflictNext');
  check('bloc suivant',await js('conflictLeft.textContent.includes("12 photos") && conflictRight.textContent.includes("24 photos")'));
  await click('#conflictPrev');
  await click('#conflictBoth');
  await click('#conflictUndo');
  check('annulation du choix sans écriture',await js('conflictProgress.textContent.includes("1 sur 2")') && !!git('ls-files','-u'));
  await click('#conflictOurs');
  await click('#conflictTheirs');
  check('deux blocs résolus, validation encore nécessaire',await js('!conflictSave.disabled && conflictResult.value.includes("24 photos") && conflictResult.value.includes("Raccourcis")') && !!git('ls-files','-u'));
  await edit('conflictResult',await js('conflictResult.value.replace("Raccourcis de la galerie","Raccourcis clavier de la galerie")'));
  await capture('resultat-git');
  await click('#conflictSave');
  await settled();
  check('résolution placée dans l’index',!git('ls-files','-u') && git('show',':guide.md').includes('Raccourcis clavier de la galerie') &&
    await js('gitResolver.hidden && !gitCommit.disabled && gitCommit.textContent.includes("Terminer")'));
  await edit('gitMessage','Fusionner les améliorations du guide');
  await click('#gitCommit');
  await settled();
  check('fusion terminée sans Push',git('rev-parse','HEAD^1')===localId && git('rev-parse','HEAD^2')===incomingId &&
    git('--git-dir='+bare,'rev-parse','feature/accessibilite')===incomingId && await js('gitMergeBar.hidden'));
  await click('#projectClose');
  check('aucun envoi IA pour les commandes locales',calls.length===4);
  await ready();
  write('pagination.test.cjs','require("node:assert/strict").equal(require("./pagination.cjs")(25),2,"La deuxième page doit exister");\n');
  await enter('/checks');
  await settled();
  await js('checksCommand.value="node";checksCommand.dispatchEvent(new Event("change"));checksRetries.value="1";checksRetries.dispatchEvent(new Event("change"));checksReviewer.value="'+first.id+'";checksReviewer.dispatchEvent(new Event("change"));true');
  await capture('verifications');
  await click('#checksSave');
  await ready();
  await js('chatAccess.value="edit";chatAccess.dispatchEvent(new Event("change"));true');
  await enter('Ajoute le calcul du nombre de pages de la galerie.');
  await when('chatFeed.querySelector(".checks-review") && chatStop.hidden','fin du cycle de vérification');
  check('accord pour les tests et la revue',prompts.some(p=>p.detail?.includes('node --test') && p.detail.includes('Codex · Personnel')));
  check('test réel, correction Claude, relance et revue Codex',aux.length===3 && aux[1].edit && aux[1].tool==='claude' &&
    aux[1].text.includes('La deuxième page') && !aux[2].edit && aux[2].tool==='codex' && aux[2].text.includes('Math.ceil') &&
    await js('chatFeed.querySelectorAll(".checks-run").length===2 && chatFeed.querySelector(".checks-review").textContent.includes("galerie vide")'));
  await capture('revue-croisee');
  await click('[data-profile="'+first.id+'"]');
  await when('chatIdentity.textContent.includes("Personnel") && !projectBar.hidden','profil Codex');
  check('réglages et résultats isolés par profil',await js('projectChecks.textContent==="Vérifications" && !chatFeed.querySelector(".checks-review")'));
  check('aucune erreur de console',!consoleErrors.length,consoleErrors);
});
