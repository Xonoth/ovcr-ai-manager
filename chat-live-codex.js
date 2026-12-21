// Client stdio de Codex App Server. Un seul fil et un seul tour par processus.
const path=require('node:path');
const {scrub}=require('./project-tests');
const textInput=text=>({type:'text',text,text_elements:[]});
const kinds={commandExecution:'command_execution',fileChange:'file_change',mcpToolCall:'mcp_tool_call',
  webSearch:'web_search',imageView:'image_view',contextCompaction:'context_compaction',collabAgentToolCall:'collab_tool_call'};
// Certaines installations ne proposent aucun outil update_plan. Seuls
// les messages de progression entièrement constitués de cases sont reconnus.
function checklist(text) {
  if (typeof text!=='string' || text.length>8192) return;
  const rows=text.trim().split(/\r?\n/);
  if (!rows.length || rows.length>40) return;
  const plan=[];
  for (const row of rows) {
    const match=/^\s*[-*] \[([ xX>])\]\s+(.{1,240})$/.exec(row);
    if (!match) return;
    plan.push({step:match[2],status:match[1]===' '?'pending':match[1]==='>'?'inProgress':'completed'});
  }
  return plan;
}
function codex(ctx,io) {
  let seq=0,threadId,turnId,starting=false,usage,nativePlan=false;
  const calls=new Map(),files=new Map(),output=new Map();
  function rpc(method,params,cb) {
    const id=++seq;
    calls.set(id,cb);
    io.write({id,method,params});
  }
  const policy={approvalPolicy:ctx.interactive?'untrusted':'never',approvalsReviewer:'user'};
  function start() {
    rpc('initialize',{clientInfo:{name:'ai_manager',version:'1.0.0',title:'AI Manager'}},result=>{
      if (!result) return io.stop('version');
      io.write({method:'initialized',params:{}});
      const method=ctx.forkFrom?'thread/fork':ctx.remote?'thread/resume':'thread/start';
      const source=ctx.forkFrom || ctx.remote;
      rpc(method,{...policy,cwd:ctx.cwd,sandbox:ctx.edit?'workspace-write':'read-only',
        ...(source?{threadId:source,excludeTurns:true}:{}),...(ctx.model?{model:ctx.model}:{}),
        developerInstructions:'Pour un travail en plusieurs étapes, tiens le plan à jour avec update_plan si disponible. Sinon, indique le plan et ses mises à jour dans des messages de progression (commentary) composés uniquement de lignes « - [ ] à faire », « - [>] en cours », « - [x] terminé » avec les vrais intitulés des tâches. Respecte la consigne de l’utilisateur.'},(session,error)=>{
        if (!session) return io.stop(io.classify(error?.message));
        threadId=session.thread?.id;
        if (!io.isId(threadId) || (ctx.remote && threadId!==ctx.remote) || ctx.forkFrom===threadId) return io.stop('missingThread');
        if (session.cwd && path.relative(ctx.cwd,session.cwd)) return io.stop('folder');
        if (session.sandbox && !['readOnly',...(ctx.edit?['workspaceWrite']:[])].includes(session.sandbox.type)) return io.stop('sandbox');
        io.event({type:'thread.started',thread_id:threadId,model:session.model});
        const input=[...io.paths.map(path=>({type:'localImage',path})),textInput(ctx.text)];
        starting=true;
        const sandboxPolicy=ctx.edit?{type:'workspaceWrite',writableRoots:[ctx.cwd],networkAccess:false,
          excludeSlashTmp:true,excludeTmpdirEnvVar:true}:{type:'readOnly',networkAccess:false};
        rpc('turn/start',{...policy,threadId,input,sandboxPolicy,...(ctx.effort?{effort:ctx.effort}:{}),...(ctx.model?{model:ctx.model}:{})},
          (r,err)=>r?.turn?begin(r.turn.id):io.stop(io.classify(err?.message)));
      });
    });
  }
  function begin(id) {
    if (!starting || typeof id!=='string' || !id || (turnId && turnId!==id)) return io.stop('missingThread');
    turnId=id;
    io.ready();
  }
  function send(key,text) {
    rpc('turn/steer',{threadId,expectedTurnId:turnId,input:[textInput(text)]},r=>io.acknowledge(key,r?.turnId===turnId));
  }
  function request(id,method,p) {
    const respond=allow=>io.write({id,result:{decision:allow?'accept':'decline'}});
    if (method==='item/permissions/requestApproval') return io.write({id,result:{permissions:{},scope:'turn'}});
    if (!['item/commandExecution/requestApproval','item/fileChange/requestApproval'].includes(method)) {
      return io.write({id,error:{code:-32601,message:'Unsupported request'}});
    }
    if (!turnId || threadId!==p.threadId || turnId!==p.turnId || !ctx.interactive || !ctx.edit) return respond(false);
    const reason=scrub(String(p.reason || '')).slice(0,320);
    if (method==='item/commandExecution/requestApproval') {
      if (!io.safeText(p.command) || !io.safeText(p.cwd) || p.networkApprovalContext) return respond(false);
      return io.ask(id,{kind:'command',detail:p.command,cwd:p.cwd,reason},respond);
    }
    const changes=files.get(p.itemId);
    if (p.grantRoot || !changes?.length || changes.some(c=>!io.inProject(ctx.cwd,c.path) || c.kind?.move_path)) return respond(false);
    io.ask(id,{kind:'file',detail:changes.map(c=>c.path+'\n'+c.diff).join('\n'),cwd:ctx.cwd,reason},respond);
  }
  function item(row,done) {
    if (!row || typeof row.id!=='string') return;
    if (row.type==='agentMessage') {
      const message={type:'agent_message',id:row.id,phase:row.phase};
      if (!done) return io.event({type:'item.started',item:message});
      const rows=row.phase==='commentary' && !nativePlan && checklist(row.text);
      if (rows) io.plan(rows);
      return io.event({type:'item.completed',item:{...message,text:rows?'':row.text}});
    }
    if (!Object.hasOwn(kinds,row.type)) return;
    if (row.type==='fileChange') {
      if (done) files.delete(row.id);
      else if (files.size<40 && Array.isArray(row.changes)) files.set(row.id,row.changes);
    }
    const action={type:kinds[row.type],id:row.id,status:row.status,command:row.command,
      exit_code:row.exitCode,aggregated_output:row.aggregatedOutput || output.get(row.id),
      changes:row.changes?.map(c=>({path:c.path,kind:c.kind?.type}))};
    if (done) output.delete(row.id);
    io.event({type:done?'item.completed':'item.started',item:action});
  }
  function receive(m) {
    const p=m.params || {};
    if (m.id!==undefined) {
      if (m.method) return request(m.id,m.method,p);
      const cb=calls.get(m.id);
      calls.delete(m.id);
      return cb?.(m.result,m.error);
    }
    if (!threadId || p.threadId!==threadId) return;
    if (m.method==='turn/started') return begin(p.turn?.id);
    if (!turnId || (p.turnId && p.turnId!==turnId)) return;
    switch(m.method) {
      case 'serverRequest/resolved':return io.revoke(p.requestId);
      case 'item/started':return item(p.item,false);
      case 'item/completed':return item(p.item,true);
      case 'item/agentMessage/delta':return io.event({type:'live.delta',itemId:p.itemId,text:p.delta});
      case 'item/commandExecution/outputDelta': {
        if (typeof p.delta!=='string' || output.size>=40 && !output.has(p.itemId)) return;
        const text=((output.get(p.itemId)||'')+p.delta).slice(-1800);
        output.set(p.itemId,text);
        return io.event({type:'item.updated',item:{type:'command_execution',id:p.itemId,aggregated_output:text}});
      }
      case 'thread/tokenUsage/updated':usage=p.tokenUsage?.last;break;
      case 'turn/plan/updated':nativePlan=true;io.plan(p.plan);io.report();break;
      case 'turn/completed':
        if (p.turn?.id!==turnId) return;
        if (p.turn.status==='completed') io.event({type:'turn.completed',usage:{input_tokens:usage?.inputTokens,output_tokens:usage?.outputTokens}});
        else io.event({type:'turn.failed',error:p.turn.error});
        io.close();
        break;
    }
  }
  return {start,send,receive};
}
module.exports={codex,checklist};
