// Processus de test strictement local, aucun accès au réseau ni au shell.
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const path=require('node:path');
const [tool,threadId]=process.argv.slice(2);
const turnId=randomUUID();
const emit=m=>console.log(JSON.stringify(m));
const event=(method,params)=>emit({method,params:{threadId,turnId,...params}});
const tasks=['Lire le module de recherche','Ajouter le filtre par titre','Vérifier la navigation au clavier'];
function plan(done) {
  if (tool==='codex') return event('turn/plan/updated',{plan:tasks.map((step,i)=>({step,status:i<done?'completed':i===done?'inProgress':'pending'}))});
  const id='plan-'+done;
  emit({type:'assistant',message:{content:[{type:'tool_use',id,name:'TodoWrite',input:{
    todos:tasks.map((content,i)=>({content,status:i<done?'completed':i===done?'in_progress':'pending'}))
  }}]}});
  emit({type:'user',message:{content:[{type:'tool_result',tool_use_id:id}]}});
}
let sent=false;
const command='npm test -- recherche';
const text=ok=>ok?'Tous les tests de recherche sont passés.':'Commande refusée. Les tests restent à lancer.';
function codex(m) {
  const reply=result=>emit({id:m.id,result});
  if(m.method==='initialize') return reply({userAgent:'test'});
  if(m.method==='initialized') return;
  if(m.method==='thread/start') {
    assert.equal(m.params.approvalPolicy,'untrusted');
    assert.equal(m.params.sandbox,'workspace-write');
    return reply({thread:{id:threadId},sandbox:{type:'workspaceWrite'},cwd:process.cwd()});
  }
  if(m.method==='turn/start') {
    assert.equal(m.params.threadId,threadId);
    reply({turn:{id:turnId}});
    event('turn/started',{turn:{id:turnId}});
    plan(1);
    event('item/started',{item:{id:'read',type:'commandExecution',command:'git status --short'}});
    event('item/commandExecution/outputDelta',{itemId:'read',delta:'M src/recherche.js'});
    event('item/agentMessage/delta',{delta:'Je prépare le filtre de recherche.'});
    return;
  }
  if(m.method==='turn/steer') {
    assert.equal(m.params.expectedTurnId,turnId);
    assert.ok(m.params.input[0].text.includes('clavier'));
    reply({turnId});
    plan(2);
    event('item/completed',{item:{id:'read',type:'commandExecution',command:'git status --short',exitCode:0}});
    emit({id:93,method:'item/commandExecution/requestApproval',params:{threadId,turnId,itemId:'test',cwd:process.cwd(),command,reason:'Lancer les tests du module de recherche.'}});
    return;
  }
  assert.equal(m.id,93);
  const ok=m.result.decision==='accept';
  if(ok) plan(3);
  event('item/completed',{item:{type:'agentMessage',id:'answer',text:text(ok)}});
  event('turn/completed',{turn:{id:turnId,status:'completed'}});
}
function claude(m) {
  if(m.type==='control_request') return emit({type:'control_response',response:{request_id:m.request_id,subtype:'success',response:{}}});
  if(m.type==='user') {
    if(!sent) {
      sent=true;
      emit({type:'system',subtype:'init',session_id:threadId});
      plan(1);
      emit({type:'assistant',message:{content:[{type:'tool_use',id:'read',name:'Read',input:{file_path:path.join(process.cwd(),'src/recherche.js')}}]}});
      return;
    }
    assert.ok(m.message.content[0].text.includes('clavier'));
    emit({...m,isReplay:true});
    plan(2);
    emit({type:'user',message:{content:[{type:'tool_result',tool_use_id:'read'}]}});
    return emit({type:'control_request',request_id:'abc',request:{subtype:'can_use_tool',tool_name:'Bash',input:{command}}});
  }
  assert.equal(m.response.request_id,'abc');
  const ok=m.response.response.behavior==='allow';
  if(ok) {
    assert.deepEqual(m.response.response.updatedInput,{command});
    plan(3);
  }
  emit({type:'result',session_id:threadId,subtype:'success',result:text(ok)});
}
require('node:readline').createInterface({input:process.stdin}).on('line',line=>(tool==='codex'?codex:claude)(JSON.parse(line)));
