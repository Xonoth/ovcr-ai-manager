// Fenêtre et IPC réels. Seuls le profil et les réponses sont simulés.
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {dialog}=require('electron');
const {scenario}=require('./harness');
const {captureChat}=require('../helpers/chat-frame');
const tools=require('../../code-tools');
const runner=require('../../chat-runner');
const space=require('../../code-space');
const calls=[];
let dir,afterRead,holdList;
const create=space.createCodeSpace;
space.createCodeSpace=options=>{
  const instance=create(options),history=instance.chat.history,list=instance.list;
  instance.list=async(...args)=>{
    const result=await list(...args);
    if (holdList) await holdList;
    return result;
  };
  instance.chat.history=async(...args)=>{
    const snapshot=await history(...args);
    if (afterRead && snapshot.turns?.at(-1)?.pending) {
      const publish=afterRead;
      afterRead=null;
      await publish();
    }
    return snapshot;
  };
  return instance;
};
runner.runChat=(_ctx,update)=>{
  let resolve;
  const done=new Promise(r=>{resolve=r;});
  calls.push({resolve,update});
  return {cancel(){resolve({error:'cancelled'});},done};
};
scenario('Espace Code · lecture et suivi de la réponse en cours',{
  seed(user) {
    dir=path.join(path.dirname(user),'Chargeuse');
    fs.mkdirSync(dir);
  },
  beforeWindow() {
    tools.detect=async()=>({codex:process.env.OVCR_TEST_NODE});
    tools.models=async()=>({options:[{id:'demo',label:'Démo',efforts:[]}],autoEfforts:[]});
    tools.status=async()=>'subscription';
    tools.usage=async()=>({at:Date.now(),rows:[{name:'5 h',percent:25}]});
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[dir]});
    dialog.showMessageBox=async()=>({response:0,checkboxChecked:true});
  }
},async({win,js,check,waitFor,delay,consoleErrors})=>{
  const when=(code,label)=>waitFor(()=>js(code),8000,label);
  const frame=(id,turn,full)=>captureChat({win,js,waitFor},id,turn,full);
  const capture=async name=>{
    if (!process.env.OVCR_CHAT_CAPTURE) return;
    const image=await frame(profile.id,await js('chatFeed.lastElementChild.dataset.turn'),true);
    fs.writeFileSync(path.join(process.env.OVCR_CHAT_CAPTURE,name+'.png'),image.toPNG());
  };
  const remote=randomUUID();
  const send=async text=>{
    const n=calls.length;
    await js('chatPrompt.value='+JSON.stringify(text)+';chatPrompt.dispatchEvent(new Event("input"));true');
    await when('!chatSend.disabled && !codeSpace.hasAttribute("aria-busy")','envoi possible');
    await js('chatSend.click();true');
    await waitFor(()=>calls.length>n,8000,'traitement');
    await when('chatFeed.children.length==='+ (n+1) +' && !!chatFeed.querySelector(".chat-working")','nouvelle réponse');
    return calls[n];
  };
  const finish=async(call,answer)=>{
    call.resolve({answer,remote});
    await when('chatStop.hidden && !chatFeed.querySelector(".chat-working") && !!chatFeed.lastElementChild.querySelector(".chat-copy")','réponse enregistrée');
    await delay(120);
  };
  const end='chatScroll.scrollHeight-chatScroll.scrollTop-chatScroll.clientHeight < 2';
  const profile=await js('ovcr.code.add("codex","Personnel")');
  await js('ovcr.code.project("'+profile.id+'",null)');
  const other=await js('ovcr.code.add("codex","Deuxième profil")');
  const thirdProfile=await js('ovcr.code.add("codex","Troisième profil")');
  win.setContentSize(1600,900);
  await js('btnCodeSpace.click();true');
  await when('!chatModel.disabled','projet');
  await finish(await send('Quel véhicule est ouvert ?'),'La chargeuse compacte.');
  const second=await send('Comment vérifier que le godet se vide complètement ?');
  second.update({answer:'Je consulte les réglages…',activity:'thinking'});
  await when('chatFeed.textContent.includes("réglages")','début du flux');
  const text='## Essai du godet\nPlace la chargeuse sur un terrain plat, puis remplis le godet.\n\n- Avance les bras à mi-hauteur.\n- Bascule le godet jusqu’à la butée.\n- Vérifie que le dos du godet arrive à la verticale.';
  second.update({answer:text,activity:'thinking'});
  await when('chatFeed.textContent.includes("verticale")','suite du flux');
  check('un seul texte à jour, avec mise en forme pendant la rédaction',await js('!chatFeed.textContent.includes("réglages") && !!chatFeed.querySelector(".chat-heading")'));
  await finish(second,text+'\n\nLe godet doit être **entièrement vide** à la fin de la manœuvre.');
  await capture('conversation');
  check('la dernière question commence en haut, la première demeure dans l’historique',await js(
    'chatFeed.firstElementChild.textContent.includes("compacte") && chatFeed.firstElementChild.getBoundingClientRect().bottom<=chatScroll.getBoundingClientRect().top+1 && '+end));
  check('le fil et la saisie utilisent la largeur du panneau',await js(
    'chatFeed.clientWidth>chatScroll.clientWidth*0.9 && chatPrompt.closest(".chat-bottom").clientWidth>chatScroll.clientWidth*0.9'));
  win.setContentSize(1024,680);
  await delay(150);
  check('petite fenêtre sans débordement horizontal',await js(
    'chatScroll.scrollWidth===chatScroll.clientWidth && chatSend.getBoundingClientRect().right<=innerWidth'));
  const third=await send('Détaille chaque mesure.');
  third.update({answer:'Préparation',activity:'thinking'});
  await when('chatFeed.textContent.includes("Préparation")','avant actualisation');
  afterRead=async()=>{
    third.update({answer:'Nouvelles données',activity:'thinking'});
    await delay(120);
  };
  await js('document.querySelector("[data-code=refresh]").click();true');
  await waitFor(()=>!afterRead,5000,'instantané lu');
  await when('!chatAccess.disabled || !chatStop.hidden','fin de rechargement');
  check('réponse actualisée pendant le rechargement de l’historique',await js(
    'chatFeed.textContent.includes("Nouvelles données") && !chatFeed.textContent.includes("Préparation")'));
  const lines=Array.from({length:80},(_,i)=>'Mesure '+(i+1)).join('\n');
  third.update({answer:lines.split('\n').slice(0,40).join('\n'),activity:'thinking'});
  await when('chatFeed.textContent.includes("Mesure 40")','premières mesures');
  await js('chatFeed.lastElementChild.querySelector(".chat-line").dataset.first="1";true');
  third.update({answer:lines,activity:'thinking'});
  await when('chatFeed.textContent.includes("Mesure 80")','réponse longue');
  await delay(120);
  check('la rédaction défile jusqu’à la dernière ligne',await js(end));
  check('les 80 lignes se complètent sans recréer la première',await js(
    'chatFeed.lastElementChild.querySelectorAll(".chat-line").length===80 && !!chatFeed.querySelector("[data-first]")'));
  win.setContentSize(1440,840);
  await delay(180);
  check('la dernière ligne reste visible après redimensionnement',await js(end));
  await js('chatScroll.scrollTop=6;true');
  await delay(100);
  third.update({answer:lines+'\nDernier relevé',activity:'thinking'});
  await when('chatFeed.textContent.includes("Dernier relevé")','fin du flux');
  check('la relecture est stable pendant la rédaction',await js('chatScroll.scrollTop<10'));
  await finish(third,lines+'\nTerminé');
  check('la relecture est stable après enregistrement',await js('chatScroll.scrollTop<10 && chatFeed.textContent.includes("Terminé")'));
  check('le bouton de retour au dernier message est accessible',await js('!!document.querySelector("#chatLatest:not([hidden])")'));
  await capture('historique');
  await js('document.getElementById("chatLatest")?.click();true');
  await delay(100);
  check('le retour rétablit le suivi',await js(end+' && !!document.querySelector("#chatLatest[hidden]")'));
  const turn=await js('chatFeed.lastElementChild.dataset.turn');
  const before=(await frame(profile.id,turn)).toBitmap();
  const pick=id=>js('(()=>{const b=document.querySelector('+JSON.stringify('[data-profile="'+id+'"]')+');'+
    'const r=b.getBoundingClientRect(),hit=document.elementFromPoint(r.left+10,r.top+10);'+
    'hit?.click();return hit?.closest("[data-profile]")===b})()');
  let release;
  holdList=new Promise(resolve=>{release=resolve;});
  win.webContents.send('chat:event',other.id,randomUUID(),randomUUID(),{type:'done',source:'subscription'});
  await when('codeSpace.hasAttribute("aria-busy")','rechargement de la liste des profils');
  try {
    check('les clics de profil restent accessibles pendant une fin de réponse',
      await pick(other.id) && await pick(thirdProfile.id) && await pick(other.id));
    check('le fil précédent est masqué en attendant la sélection',await js('getComputedStyle(chatScroll).visibility==="hidden"'));
  } finally {holdList=null;release();}
  const otherImage=await frame(other.id,null);
  check('le dernier profil demandé est affiché sans le texte précédent',!otherImage.toBitmap().equals(before) &&
    await js('chatIdentity.textContent.includes("Deuxième profil") && !chatFeed.textContent.includes("Mesure 80")'));
  await pick(profile.id);
  const back=await frame(profile.id,turn);
  check('le retour affiche les mêmes pixels et les mêmes réponses',back.toBitmap().equals(before) &&
    await js('chatFeed.querySelectorAll(".chat-turn").length===3 && chatFeed.textContent.includes("Terminé")'));
  await require('../helpers/chat-markdown')({win,js,check,when,delay,profile,other,pick,send,finish,capture});
  check('aucune erreur de rendu',!consoleErrors.length,consoleErrors);
});
