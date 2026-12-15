// Les réponses sont déclenchées par le test pour contrôler exactement l'ordre.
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
  let resolve;
  const done=new Promise(finish=>{resolve=finish;});
  calls.push({opts,finish:answer=>resolve({answer,remote:opts.remote || randomUUID()})});
  return {done,cancel:()=>resolve({error:'cancelled'})};
};

scenario('Chat · file de messages, pause, arrêt et reprise sur les deux profils',{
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
  const waitRows=n=>when('queueRows.childElementCount==='+n+' && !chatPrompt.readOnly','file '+n);
  const sent=async n=>waitFor(()=>calls.length>=n,7000,'envoi '+n);
  await enter('Ajoute une galerie de photos à la page d’accueil.');
  await when('!chatStop.hidden && !chatPrompt.readOnly','réponse');
  await js('chatAccess.value="edit";chatAccess.dispatchEvent(new Event("change"));true');
  await enter('Adapte la galerie aux petits écrans.');
  await waitRows(1);
  await js('chatAccess.value="review";chatAccess.dispatchEvent(new Event("change"));true');
  await set('Vérifie la navigation au clavier et relève les anomalies.');
  await click('#chatSend');
  await waitRows(2);
  check('Entrée et bouton mettent en attente sans interrompre',calls.length===1 && await js('!chatStop.hidden && chatSend.disabled && queueNext.textContent.includes("Après")'));
  await capture('file-attente');
  await click('.queue-row:nth-child(2) .queue-up');
  check('réorganisation',await js('queueRows.firstElementChild.textContent.includes("clavier")'));
  await click('.queue-question');
  await when('queueEditDialog.open','édition');
  await js('queueText.value="Vérifie les raccourcis clavier.";queueText.dispatchEvent(new Event("input"));true');
  await click('#queueSave');
  await when('!queueEditDialog.open && queueRows.textContent.includes("raccourcis")','modification');
  check('pause avant modification',await js('queuePause.textContent==="Reprendre"'));
  calls[0].finish('La galerie est prête.');
  await when('chatStop.hidden && chatFeed.textContent.includes("galerie est prête") && !chatPrompt.readOnly','tour terminé');
  check('pause conservée',calls.length===1 && await js('queueRows.childElementCount===2'));
  await capture('file-pause');
  await click('#chatStudio');
  await when('studioDialog.open && !studioDialog.inert && !studioRules.hidden','Hooks de la file en pause');
  check('règles accessibles sans changer les outils en attente',await js('ruleTitle.textContent.includes("Hooks") && document.querySelector("[data-studio=mcp]").disabled'));
  await click('[data-studio=skills]');
  await when('!studioDialog.inert && ruleTitle.textContent.includes("Skills")','Skills de la file en pause');
  await click('#studioClose');
  check('aucune reprise implicite',calls.length===1 && await js('queuePause.textContent==="Reprendre"'));
  await click('#queuePause');
  await sent(2);
  await waitRows(1);
  check('reprise dans la session Codex en mode revue',calls[1].opts.tool==='codex' && calls[1].opts.remote &&
    calls[1].opts.text.includes('raccourcis') && !calls[1].opts.edit && calls[1].opts.text.includes('Revue en lecture seule'));
  await click('[data-profile="'+second.id+'"]');
  await when('chatIdentity.textContent.includes("Claude Pro") && !chatImageAttach.disabled','Claude');
  check('aucune fuite dans le second profil',await js('chatQueue.hidden && !queueRows.childElementCount && chatStop.hidden'));
  calls[1].finish('Les raccourcis fonctionnent.');
  await sent(3);
  check('la suite est exécutée hors du profil affiché avec son accès initial',calls[2].opts.text.includes('petits écrans') &&
    calls[2].opts.edit && calls[2].opts.remote===calls[1].opts.remote);
  calls[2].finish('Le mobile est prêt.');
  await when('!chatPrompt.readOnly && !codeSpace.hasAttribute("aria-busy")','repos');
  await waitFor(async()=>!(await js('ovcr.code.list()')).profiles[0].running,7000,'libération du projet');
  await when('!chatPrompt.readOnly && !codeSpace.hasAttribute("aria-busy")','repos Claude');
  await enter('Relis la galerie.');
  await sent(4);
  await when('!chatStop.hidden && !chatPrompt.readOnly','tour Claude');
  await attach('paste','Capture.png');
  await enter('Vérifie cette capture.');
  await waitRows(1);
  await enter('Consigne à retirer');
  await waitRows(2);
  await click('.queue-row:nth-child(2) .queue-remove');
  check('retrait individuel et image jointe',await js('queueRows.childElementCount===1 && queueRows.textContent.includes("Capture.png")'));
  await click('#chatStop');
  await when('chatStop.hidden && queuePause.textContent==="Reprendre"','arrêt Claude');
  check('un arrêt ne déclenche aucun nouveau message',calls.length===4 && await js('queueReason.textContent.includes("interrompu")'));
  await click('#queuePause');
  await sent(5);
  await when('!chatStop.hidden && chatQueue.hidden','reprise Claude');
  check('pièce jointe et autorisation à son tour',calls[4].opts.tool==='claude' && calls[4].opts.images.length===1 &&
    prompts.at(-1).detail.includes('Capture.png'));
  calls[4].finish('La capture est lisible.');
  await when('chatStop.hidden && chatFeed.textContent.includes("capture est lisible")','terminé');
  check('retour à l’envoi normal',await js('chatQueue.hidden && chatSend.textContent.includes("Envoyer")'));
  check('aucune erreur de console',!consoleErrors.length,consoleErrors);

  async function attach(how,name) {
    await js(`(async()=>{
      const canvas=document.createElement('canvas');
      const blob=await new Promise(r=>canvas.toBlob(r));
      const data=new DataTransfer();
      data.items.add(new File([blob],${JSON.stringify(name)},{type:'image/png'}));
      chatPrompt.dispatchEvent(new ClipboardEvent(${JSON.stringify(how)},{clipboardData:data,bubbles:true,cancelable:true}));
      return true;
    })()`);
    await when('chatImages.childElementCount===1 && !chatImages.querySelector("small")','image');
  }
});
