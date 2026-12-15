// Images synthétiques dans Electron et deux processus de test hors ligne.
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {dialog} = require('electron');
const {scenario} = require('./harness');
const tools = require('../../code-tools');
const runner = require('../../chat-runner');
const actual = runner.runChat, calls = [], prompts = [];
let dir, accept = true;
runner.runChat = (ctx,update)=>actual(ctx,update,undefined,async (context,paths)=>{
  const remote=ctx.remote || randomUUID();
  calls.push({tool:ctx.tool,paths,remote,images:ctx.images.length});
  return {args:['agent.cjs',ctx.tool,remote,...paths],env:tools.environment(process.env,ctx.tool,ctx.home)};
});

scenario('Chat · images, presse-papiers, aperçu, comptes et envoi',{
  seed(user) {
    dir = path.join(path.dirname(user),'Galerie');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir,'agent.cjs'),`
      const [,,tool,id,...paths]=process.argv;
      let prompt='';
      const emit=obj=>console.log(JSON.stringify(obj));
      process.stdin.setEncoding('utf8');
      process.stdin.on('data',d=>prompt+=d);
      process.stdin.on('end',()=>{
        if (tool==='codex') {
          if (!paths.every(p=>require('node:fs').readFileSync(p).subarray(1,4).toString()==='PNG')) process.exit(2);
          emit({type:'thread.started',thread_id:id});
          emit({type:'item.completed',item:{type:'agent_message',text:paths.length+' images reçues.'}});
          emit({type:'turn.completed'});
        } else {
          const content=JSON.parse(prompt).message.content;
          if (content[0].source.media_type!=='image/png' || content[0].type!=='image' ||
              Buffer.from(content[0].source.data,'base64').subarray(1,4).toString()!=='PNG' ||
              content[1].text!==${JSON.stringify(require('../../chat-context').withSuggestion('Analyse cette image.'))}) process.exit(3);
          emit({type:'result',session_id:id,subtype:'success',result:'1 image reçue.\\n[[AI_NEXT]] Compare la galerie sur mobile.'});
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
  async function attach(how,name) {
    await js('('+String(async (how,name)=>{
      const {document,DataTransfer,ClipboardEvent,DragEvent}=globalThis;
      const canvas=document.createElement('canvas');
      canvas.width=680;canvas.height=420;
      const ctx=canvas.getContext('2d');
      ctx.fillStyle=how==='drop'?'#25193c':'#152738';
      ctx.fillRect(0,0,680,420);
      ctx.fillStyle='#f9f8ff';ctx.font='bold 34px sans-serif';ctx.fillText('Galerie photo',45,70);
      for (let i=0;i<6;i++) {
        ctx.fillStyle=['#a2c6e4','#a795d8','#e6b893','#e1b5b3','#9eadae','#8fcabc'][i];
        ctx.fillRect(45+i%3*200,110+Math.floor(i/3)*139,182,120);
      }
      const blob=await new Promise(r=>canvas.toBlob(r));
      const data=new DataTransfer();
      data.items.add(new File([blob],name,{type:'image/png'}));
      const prompt=document.getElementById('chatPrompt');
      if (how==='pick') {
        const input=document.getElementById('chatImageInput');
        input.click=()=>{};
        document.getElementById('chatImageAttach').click();
        delete input.click;
        input.files=data.files;
        input.dispatchEvent(new Event('change'));
      } else {
        const event=how==='paste' ? new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true})
          : new DragEvent('drop',{dataTransfer:data,bubbles:true,cancelable:true});
        prompt.dispatchEvent(event);
      }
      return true;
    })+')('+JSON.stringify(how)+','+JSON.stringify(name)+')');
    await when('!chatImages.querySelector("small") && chatImages.textContent.includes('+JSON.stringify(name)+')','image '+name);
  }
  await attach('paste','Capture.png');
  await when('chatImages.querySelector("img").naturalWidth>0','miniature chargée');
  check('collage et message sans texte',await js('!chatSend.disabled && !chatPrompt.value && chatImages.querySelector("img").naturalWidth>0'));
  await click('.chat-picture-open');
  await when('chatImageView.querySelector("img").naturalWidth>0','aperçu chargé');
  check('aperçu avant envoi',await js('chatImageDialog.open && chatImageView.querySelector("img").naturalWidth===680'));
  await click('#chatImageClose');
  await attach('drop','Mobile.png');
  await set('Compare les deux captures et propose une navigation adaptée au mobile.');
  await capture('images');
  await click('[data-profile="'+second.id+'"]');
  await when('chatIdentity.textContent.includes("Claude Pro") && !chatImageAttach.disabled','Claude');
  check('brouillon du compte Codex isolé',await js('chatImages.hidden && !chatPrompt.value && chatSend.disabled'));
  await attach('pick','Galerie.png');
  await click('.chat-picture-remove');
  check('retrait sans envoi',!calls.length && await js('chatImages.hidden && chatSend.disabled'));
  await attach('paste','Galerie.png');
  accept=false;
  await click('#chatSend');
  check('refus avant lancement et brouillon conservé',!calls.length && prompts.at(-1).detail.includes('Galerie.png') && await js('!chatImages.hidden'));
  accept=true;
  await click('#chatSend');
  await when('chatFeed.textContent.includes("1 image reçue.") && !chatAccess.disabled','Claude JSONL');
  await when('chatFeed.querySelector(".chat-sent-pictures img")?.naturalWidth>0','miniature enregistrée');
  check('suggestion Claude après une image sans texte',await js('!chatNext.hidden && chatPrompt.placeholder==="Compare la galerie sur mobile." && !chatFeed.textContent.includes("AI_NEXT")'));
  await click('#chatNext');
  check('un clic insère la suggestion sans lancer Claude',calls.length===1 && await js('chatPrompt.value==="Compare la galerie sur mobile." && chatNext.hidden'));
  await set('');
  check('miniature du chat et remise à zéro',await js('chatImages.hidden && chatFeed.querySelector(".chat-sent-pictures img").naturalWidth===224'));
  await capture('claude-image');
  await click('[data-profile="'+first.id+'"]');
  await when('chatImages.childElementCount===2 && !chatSend.disabled','brouillon Codex');
  await click('#chatSend');
  await when('chatFeed.textContent.includes("2 images reçues.") && !chatAccess.disabled','Codex fichiers');
  check('les deux images jointes et nettoyées hors du projet',calls[1].paths.length===2 &&
    calls[1].paths.every(file=>!file.startsWith(dir) && !fs.existsSync(file)) && prompts.at(-1).detail.includes('Mobile.png'));
  await set('Que faut-il changer ?');
  await click('#chatSend');
  await when('chatFeed.textContent.includes("0 images reçues.") && !chatAccess.disabled','suite');
  check('les images ne sont pas jointes de nouveau',calls.length===3 && !calls[2].images && calls[1].remote===calls[2].remote);
  await js(`(()=>{
    const data=new DataTransfer();
    for (let i=0;i<5;i++) data.items.add(new File(['x'],'image'+i+'.png',{type:'image/png'}));
    chatPrompt.dispatchEvent(new DragEvent('drop',{dataTransfer:data,bubbles:true,cancelable:true}));
    return true;
  })()`);
  check('un dépôt dépassant la limite est refusé en entier',await js('chatImages.hidden && chatNotice.textContent.includes("4 images")'));
  await js(`(()=>{
    const data=new DataTransfer();
    data.items.add(new File(['x'],'image.png',{type:'image/png'}));
    chatPrompt.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));
    return true;
  })()`);
  await when('chatNotice.textContent.includes("Impossible de lire")','image illisible');
  check('image corrompue refusée sans envoi',calls.length===3 && await js('chatImages.hidden && chatSend.disabled'));
  check('aucune erreur de console',!consoleErrors.length,consoleErrors);
});
