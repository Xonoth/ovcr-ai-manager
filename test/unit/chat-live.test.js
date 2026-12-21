const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {randomUUID}=require('node:crypto');
const {EventEmitter}=require('node:events');
const {PassThrough}=require('node:stream');
const {createLive}=require('../../chat-live');
const {command,isId,runChat}=require('../../chat-runner');
const {createActivity}=require('../../chat-activity');
const {create}=require('../../chat-notifications');

function fixture(tool,options={}) {
  const threadId=randomUUID(),turnId=randomUUID(),cwd=process.cwd();
  const messages=[],events=[],errors=[];
  const job=createLive({tool,edit:true,interactive:true,cwd,text:'Commencer',remote:null,...options},{
    write:m=>messages.push(m),event:m=>events.push(m),stop:r=>errors.push(r),
    paths:[],report(){},plan(){},isId,close(){},classify:()=> 'provider'
  });
  const reply=(result,id=messages.at(-1).id)=>job.receive({id,result});
  function request(id,overrides={}) {
    if (tool==='codex') job.receive({id,method:'item/commandExecution/requestApproval',params:{
      threadId,turnId,itemId:randomUUID(),cwd,command:'npm test',...overrides}});
    else job.receive({type:'control_request',request_id:id,request:{
      subtype:'can_use_tool',tool_name:'Bash',input:{command:'npm test'},...overrides}});
  }
  job.start();
  if (tool==='codex') {
    reply({userAgent:'test'});
    reply({thread:{id:threadId},cwd,sandbox:{type:options.edit===false?'readOnly':'workspaceWrite'}});
    if(!errors.length) reply({turn:{id:turnId}});
  } else {
    job.receive({type:'control_response',response:{request_id:messages.at(-1).request_id,subtype:'success'}});
    job.receive({type:'system',subtype:'init',session_id:threadId});
  }
  return {job,request,messages,events,errors,reply,threadId,turnId};
}

test('Direct Codex · les fragments et les messages gardent leur identifiant et leur phase',()=>{
  const {job,events,threadId,turnId}=fixture('codex');
  const send=(method,params)=>job.receive({method,params:{threadId,turnId,...params}});
  const item={id:'a',type:'agentMessage',phase:'commentary',text:'En cours'};
  send('item/started',{item});
  send('item/agentMessage/delta',{itemId:item.id,delta:'En'});
  send('item/completed',{item});
  assert.equal(events.at(-3).item.id,'a');
  assert.equal(events.at(-2).itemId,'a');
  assert.equal(events.at(-1).item.phase,'commentary');
  job.dispose();
});

async function stream(t,tool) {
  t.mock.timers.enable({apis:['setTimeout']});
  const child=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),stderr:new PassThrough()});
  const remote=randomUUID(),updates=[];
  const task=runChat({tool,remote,text:'question'},m=>updates.push(m.answer),()=>child,async()=>({args:[],env:{}}));
  await new Promise(resolve=>child.stdin.once('finish',resolve));
  function send(...events) {
    for (const msg of events) child.stdout.write(JSON.stringify(msg)+'\n');
    t.mock.timers.tick(80);
    return updates.at(-1);
  }
  return {send,finish(msg){
    send({...msg,session_id:remote});
    child.emit('close',0);
    return task.done;
  }};
}

test('Codex · seule la réponse courante progresse et le texte final ne se répète pas',async t=>{
  const {send,finish}=await stream(t,'codex');
  const full=(id,text,phase)=>({type:'item.completed',item:{type:'agent_message',id,text,phase}});
  const delta=(itemId,text)=>({type:'live.delta',itemId,text});
  assert.equal(send(full('a','Analyse…','commentary')),'Analyse…');
  assert.equal(send(full('b','Vérification…')),'Vérification…');
  assert.equal(send(delta('c','Tout'),delta('b','tardif'),delta('c',' va')),'Tout va');
  assert.equal(send(full('c','Tout va bien','final_answer'),full('c','Tout va bien','final_answer')),'Tout va bien');
  assert.equal((await finish({type:'turn.completed'})).answer,'Tout va bien');
});

test('Claude · les étapes et les sous-agents restent distincts des blocs de la réponse',async t=>{
  const {send,finish}=await stream(t,'claude');
  const start={type:'stream_event',event:{type:'message_start'}};
  const delta=(text,index=0)=>({type:'stream_event',event:{type:'content_block_delta',index,delta:{type:'text_delta',text}}});
  assert.equal(send(start,delta('Lecture…')),'Lecture…');
  assert.equal(send(start,delta('Tout'),{...delta('interne'),parent_tool_use_id:'agent'},delta(' va',1)),'Tout va');
  assert.equal(send({type:'result',parent_tool_use_id:'agent',session_id:randomUUID(),subtype:'success',result:'Interne'}),'Tout va');
  assert.equal((await finish({type:'result',subtype:'success',result:'Tout va bien'})).answer,'Tout va bien');
});

test('Codex · une annonce de progression inachevée ne vaut pas réponse finale',async t=>{
  const {send,finish}=await stream(t,'codex');
  send({type:'item.started',item:{type:'agent_message',id:'a',phase:'commentary'}});
  assert.equal(send({type:'live.delta',itemId:'a',text:'En cours'}),'En cours');
  const result=await finish({type:'turn.completed'});
  assert.equal(result.answer,'');
  assert.equal(result.error,'provider');
});

for (const tool of ['codex','claude']) {
  test('Direct '+tool+' · accusé de réception, fin de session et consigne non confirmée',async()=>{
    const {job,messages,reply,turnId,threadId}=fixture(tool);
    assert.ok(job.view().live);
    assert.equal(job.steer('a'.repeat(4001)).error,'liveLimit');
    const pending=job.steer('Première précision');
    assert.equal(job.steer('Deuxième précision').ok,false);
    const sent=messages.at(-1);
    if(tool==='codex') {
      assert.equal(sent.params.threadId,threadId);
      assert.equal(sent.params.expectedTurnId,turnId);
      reply({turnId});
    } else {
      job.receive({type:'user',uuid:randomUUID()});
      assert.equal(job.view().directions[0].state,'sending');
      job.receive({type:'user',uuid:sent.uuid});
    }
    assert.ok((await pending).ok);
    const last=job.steer('Trop tard');
    job.dispose();
    assert.equal((await last).error,'liveUncertain');
    assert.deepEqual(job.view(true).directions.map(d=>d.state),['received','uncertain']);
    assert.equal(job.steer('Après').error,'liveUnavailable');
  });
  test('Direct '+tool+' · accord à usage unique et refus des demandes hors mode interactif',()=>{
    for (const allow of [false,true]) {
      const {job,messages,request}=fixture(tool);
      request('request-1');
      const [card]=job.view().permissions;
      assert.equal(card.detail,'npm test');
      assert.ok(isId(card.id));
      assert.equal(job.decide('request-1',true),false);
      assert.equal(job.decide(card.id,'true'),false);
      assert.equal(job.decide(card.id,allow),true);
      assert.equal(job.decide(card.id,true),false);
      const m=messages.at(-1);
      if (tool==='codex') assert.equal(m.result.decision,allow?'accept':'decline');
      else assert.equal(m.response.response.behavior,allow?'allow':'deny');
      assert.deepEqual(job.view(true),{});
    }
    const blocked=fixture(tool,{edit:false,interactive:false});
    blocked.request('second');
    assert.deepEqual(blocked.job.view().permissions,[]);
    const denied=blocked.messages.at(-1);
    assert.equal(tool==='codex'?denied.result.decision:denied.response.response.behavior,tool==='codex'?'decline':'deny');
  });
  test('Direct '+tool+' · fin du délai, annulation par le CLI et demande périmée',t=>{
    t.mock.timers.enable({apis:['setTimeout']});
    const {job,request,threadId,turnId,messages}=fixture(tool);
    request('a');
    const first=job.view().permissions[0].id;
    const length=messages.length;
    job.receive(tool==='codex'?{method:'serverRequest/resolved',params:{threadId,turnId,requestId:'a'}}:
      {type:'control_cancel_request',request_id:'a'});
    assert.equal(job.decide(first,true),false);
    assert.equal(messages.length,length);
    request('b');
    const second=job.view().permissions[0].id;
    t.mock.timers.tick(120001);
    assert.equal(messages.length,length+1);
    assert.equal(job.decide(second,true),false);
    assert.equal(job.view().permissions.length,0);
  });
}
test('Direct Codex · plan de progression facultatif lorsque le modèle ne fournit pas update_plan',()=>{
  const {checklist}=require('../../chat-live-codex');
  assert.deepEqual(checklist('- [x] Analyser\n- [>] Adapter\n- [ ] Tester').map(t=>t.status),['completed','inProgress','pending']);
  assert.equal(checklist('Voici un extrait\n- [ ] tâche'),undefined);
  assert.equal(checklist('texte'),undefined);
});
test('Direct Codex · session dérivée, politique explicite, rejet d’un autre tour et des droits étendus',()=>{
  const forkFrom=randomUUID();
  const {job,request,messages,threadId,turnId}=fixture('codex',{forkFrom});
  const fork=messages.find(x=>x.method==='thread/fork');
  assert.equal(fork.params.threadId,forkFrom);
  assert.equal(fork.params.approvalPolicy,'untrusted');
  assert.equal(messages.at(-1).params.sandboxPolicy.type,'workspaceWrite');
  request(1,{turnId:'autre'});
  assert.equal(messages.at(-1).result.decision,'decline');
  request(2,{networkApprovalContext:{host:'example.com'}});
  assert.equal(messages.at(-1).result.decision,'decline');
  job.receive({method:'item/permissions/requestApproval',id:3,params:{threadId,turnId}});
  assert.deepEqual(messages.at(-1).result,{permissions:{},scope:'turn'});
  assert.equal(fixture('codex',{remote:randomUUID()}).errors[0],'missingThread');
});
test('Direct Claude · choix des outils et permission de fichier bornée au projet',async()=>{
  const ctx={tool:'claude',source:'subscription',live:true,home:'test',remote:null,edit:false};
  const read=await command(ctx);
  assert.ok(read.args.includes('--restricted') && read.args.includes('--safe-mode'));
  assert.ok(!read.args[read.args.indexOf('--tools')+1].includes('Bash'));
  assert.equal(read.env.CLAUDE_CODE_ENABLE_TODO_TOOLS,'1');
  await assert.rejects(command({...ctx,interactive:true}));
  const ask=await command({...ctx,edit:true,interactive:true});
  assert.ok(ask.args.includes('--permission-prompt-tool'));
  assert.equal(ask.args[ask.args.indexOf('--permission-mode')+1],'default');
  const {job,request,messages}=fixture('claude');
  for(const file_path of ['../ailleurs.txt','.env','auth.json']) {
    request(randomUUID(),{tool_name:'Edit',input:{file_path}});
    assert.equal(messages.at(-1).response.response.behavior,'deny');
  }
  const input={file_path:'src/demo.js',new_string:'contenu'};
  request(randomUUID(),{tool_name:'Edit',input});
  const card=job.view().permissions[0];
  assert.ok(card.detail.includes('contenu'));
  job.decide(card.id,true);
  assert.deepEqual(messages.at(-1).response.response.updatedInput,input);
});
test('Activité · aucune commande ou sortie conservée, plan limité et secrets courants masqués',()=>{
  const log=createActivity({tool:'codex',cwd:process.cwd(),live:true});
  log.track({type:'item.completed',item:{type:'command_execution',id:'a',command:'git status',
    aggregated_output:'api_key=SECRET',exit_code:4}});
  assert.equal(log.snapshot()[0].command,'git status');
  assert.ok(!log.snapshot()[0].output.includes('SECRET'));
  assert.equal(log.snapshot(true)[0].code,4);
  assert.equal(log.snapshot(true)[0].output,undefined);
  assert.equal(log.snapshot(true)[0].command,undefined);
  log.plan(Array(48).fill({step:'Recherche',status:'inProgress'}));
  assert.equal(log.tasks().length,40);
  assert.equal(log.tasks()[0].state,'active');
});
test('Alertes · consentement Windows, contenu générique et clic vers le bon profil',async t=>{
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'ovcr-notif-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const sent=[],shown=[],shortcuts=[];
  let focused=true,consent=false;
  class Toast extends EventEmitter {
    static isSupported(){return true;}
    constructor(options){super();this.options=options;}
    show(){shown.push(this);}
    close(){this.emit('close');}
  }
  const win={isDestroyed:()=>false,isFocused:()=>focused,isMinimized:()=>false,show(){},focus(){},
    webContents:{send:(...args)=>sent.push(args)}};
  const alerts=create({platform:'win32',Notification:Toast,window:()=>win,
    app:{getPath:()=>dir,setAppUserModelId(){},isPackaged:true,toastActivatorCLSID:'test'},
    shell:{writeShortcutLink:(_file,_op,options)=>{shortcuts.push(options);return true;}},
    dialog:{showMessageBox:async()=>({response:consent?0:1})}});
  assert.equal((await alerts.settings(true)).enabled,false);
  assert.equal(shortcuts.length,0);
  consent=true;
  assert.ok((await alerts.settings(true)).enabled);
  assert.equal(shortcuts[0].target,process.execPath);
  const event=()=>alerts.event('profil','fil','tour',{type:'progress',alert:'permission',tool:'claude',
    source:'api',permissions:[{detail:'confidentiel'}],answer:'privé'});
  event();
  assert.equal(shown.length,0);
  focused=false;
  event();
  assert.equal(shown.length,1);
  assert.doesNotMatch(JSON.stringify(shown[0].options),/privé|confidentiel|profil/);
  shown[0].emit('click');
  assert.deepEqual(sent[0],['chat:event','profil','fil','tour',{type:'focusChat',source:'api'}]);
  assert.equal((await alerts.settings(false)).enabled,false);
  event();
  assert.equal(shown.length,1);
});
