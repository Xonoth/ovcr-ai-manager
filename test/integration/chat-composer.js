// Vrais flux JSONL de deux processus locaux, sans solliciter un abonnement.
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {dialog} = require('electron');
const {scenario} = require('./harness');
const tools = require('../../code-tools');
const runner = require('../../chat-runner');
const actual = runner.runChat, calls = [], prompts = [];
let dir, accept = true;
runner.runChat = (ctx,update)=>actual(ctx,update,undefined,async context=>{
  const remote = ctx.remote || randomUUID();
  calls.push({...context,remote});
  return {args:['agent.cjs',ctx.tool,remote],env:tools.environment(process.env,ctx.tool,ctx.home)};
});

scenario('Chat · mentions, plans, commandes et activité', {
  seed(user) {
    dir = path.join(path.dirname(user),'Studio');
    fs.mkdirSync(path.join(dir,'src'),{recursive:true});
    fs.writeFileSync(path.join(dir,'src','galerie.js'),'const images = ["portrait"];');
    fs.writeFileSync(path.join(dir,'src','galerie mobile.css'),'body { color: white; }');
    fs.writeFileSync(path.join(dir,'.env'),'CACHÉ');
    fs.writeFileSync(path.join(dir,'agent.cjs'),`
      const [,,tool,id]=process.argv;
      let prompt='';
      const emit=obj=>console.log(JSON.stringify(obj));
      process.stdin.on('data',d=>prompt+=d);
      process.stdin.on('end',()=>{
        if (tool==='codex') {
          emit({type:'thread.started',thread_id:id});
          emit({type:'item.started',item:{id:'a',type:'command_execution',command:'secret argument'}});
          setTimeout(()=>{
            emit({type:'item.completed',item:{id:'a',type:'command_execution',aggregated_output:'secret resultat',exit_code:0}});
            emit({type:'item.completed',item:{id:'b',type:'todo_list'}});
            const text = prompt.includes('Mode Plan') ? '## Plan de travail\\n\\n1. Identifier les images disponibles.\\n2. Adapter la galerie aux petits écrans.\\n3. Vérifier la navigation au clavier.' : 'Terminé.';
            emit({type:'item.completed',item:{id:'c',type:'agent_message',text}});
            emit({type:'turn.completed'});
          },1150);
        } else {
          emit({type:'system',subtype:'init',session_id:id});
          emit({type:'assistant',message:{content:[{type:'tool_use',name:'Read',id:'read',input:{file_path:'src/galerie.js'}}]}});
          emit({type:'user',message:{content:[{type:'tool_result',tool_use_id:'read',content:'masqué'}]}});
          emit({type:'assistant',message:{content:[{type:'tool_use',name:'Grep',id:'grep',input:{pattern:'masqué'}}]}});
          setTimeout(()=>{
            emit({type:'user',message:{content:[{type:'tool_result',tool_use_id:'grep'}]}});
            emit({type:'result',subtype:'success',result:'Revue terminée.',session_id:id});
          },1150);
        }
      });
    `);
  },
  beforeWindow() {
    tools.detect = async()=>({codex:process.env.OVCR_TEST_NODE,claude:process.env.OVCR_TEST_NODE});
    tools.models = async({tool})=>({options:[{id:'demo',label:tool==='claude'?'Sonnet':'GPT',efforts:['high']}],autoEfforts:['high']});
    tools.status = async()=>'subscription';
    tools.claudeSession = async()=>({auth:'subscription',account:'demo'});
    tools.usage = async()=>({at:Date.now(),rows:[{name:'5 h',percent:15},{name:'7 jours',percent:22}]});
    dialog.showOpenDialog = async()=>({canceled:false,filePaths:[dir]});
    dialog.showMessageBox = async(_,options)=>{prompts.push(options);return {response:accept?0:1,checkboxChecked:true};};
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
  const key = name=>js('chatPrompt.dispatchEvent(new KeyboardEvent("keydown",{key:'+JSON.stringify(name)+',bubbles:true,cancelable:true}));true');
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
  await set('/');
  check('palette de commandes disponible sans envoi',await js('!chatSuggestions.hidden && chatSuggestions.textContent.includes("/plan") && chatSuggestions.textContent.includes("/review")') && !calls.length);
  await capture('commandes');
  await key('Escape');
  check('Échap ferme les suggestions',await js('codeSpace.open && chatSuggestions.hidden'));
  await set('/pl');
  await key('Enter');
  check('mode Plan activé sans envoi',await js('chatAccess.value==="plan" && !chatPrompt.value') && !calls.length);
  await set('Comment adapter la galerie aux mobiles ? @gal');
  await when('chatSuggestions.querySelectorAll("[role=option]").length===2','suggestions du projet');
  await capture('fichiers');
  await key('Tab');
  check('fichier joint et texte préservé',await js('chatFiles.textContent.includes("galerie.js") && chatPrompt.value.trim().endsWith("?")'));
  await click('[data-profile="'+second.id+'"]');
  await when('chatIdentity.textContent.includes("Claude Pro")','profil Claude');
  check('brouillon, fichier et mode indépendants',await js('!chatPrompt.value && !chatFiles.childElementCount && chatAccess.value==="read"'));
  await click('[data-profile="'+first.id+'"]');
  await when('chatFiles.childElementCount===1','brouillon avec mention');
  accept = false;
  await click('#chatSend');
  check('confirmation avec chemin et refus sans envoi',!calls.length && prompts.at(-1).detail.includes('src/galerie.js') && await js('!!chatFiles.childElementCount'));
  accept = true;
  await click('#chatSend');
  await when('!!chatFeed.querySelector(".chat-activity li[data-state=active]")','commande Codex en cours');
  check('plan en lecture seule et contenu transmis',!calls[0].edit && calls[0].text.includes('portrait') && calls[0].text.includes('Mode Plan'));
  await when('!!chatFeed.querySelector(".chat-implement")','plan prêt');
  check('question, plan et activité sans arguments ni contenu du fichier',await js('chatFeed.textContent.includes("Plan de travail") && !/secret|portrait/.test(chatFeed.textContent) && chatFeed.querySelectorAll(".chat-activity li").length===2 && !chatFiles.childElementCount'));
  await click('.chat-activity summary');
  await capture('plan');
  await click('#newChat');
  await when('!!chatFeed.querySelector(".chat-welcome")','fil neuf');
  check('un autre fil démarre en lecture seule',await js('chatAccess.value==="read" && !chatFiles.childElementCount'));
  await click('#chatThreads .chat-thread');
  await when('!!chatFeed.querySelector(".chat-implement")','retour au plan');
  check('plan et actions retrouvés dans le fil',await js('chatAccess.value==="plan" && chatFeed.querySelectorAll(".chat-activity li").length===2'));
  await click('.chat-implement');
  check('validation préparée sans envoi automatique',calls.length===1 && await js('chatAccess.value==="edit" && chatPrompt.value.includes("Mets en œuvre")'));
  await click('#chatSend');
  await when('chatFeed.textContent.includes("Terminé.") && !chatAccess.disabled','exécution');
  check('reprise explicite du fil en écriture sans renvoyer les pièces',calls[1].edit && calls[1].remote===calls[0].remote && !calls[1].text.includes('portrait'));
  await set('/inconnue');
  await key('Enter');
  check('commande inconnue bloquée',calls.length===2 && await js('chatNotice.textContent.includes("inconnue")'));
  await click('[data-profile="'+second.id+'"]');
  await when('chatIdentity.textContent.includes("Claude Pro")','profil Claude');
  await set('/review Relis le module de galerie');
  await key('Enter');
  await when('!!chatFeed.querySelector(".chat-activity li[data-state=active]")','outil Claude en cours');
  check('lecture terminée et recherche active',await js('chatFeed.textContent.includes("src/galerie.js") && chatFeed.querySelector(".chat-activity li[data-state=done]")!==null && !chatFeed.textContent.includes("masqué")'));
  await capture('activite');
  await when('chatFeed.textContent.includes("Revue terminée.") && !chatAccess.disabled','revue terminée');
  check('revue Claude sans modification',!calls[2].edit && calls[2].text.includes('Revue en lecture seule'));
  await set('/status');
  await key('Enter');
  check('statut local',calls.length===3 && await js('chatNotice.textContent.includes("Claude Pro")'));
  await set('Deux fichiers @');
  await when('chatSuggestions.querySelectorAll("[role=option]").length===3','fichiers');
  await key('ArrowDown');
  await key('Enter');
  await click('#chatFiles button');
  check('pièce retirée avant envoi',await js('!chatFiles.childElementCount && !chatPrompt.readOnly'));
  check('aucune erreur de console',!consoleErrors.length,consoleErrors);
});
