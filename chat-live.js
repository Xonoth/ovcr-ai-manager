// Échanges bidirectionnels d’un seul tour. Les paramètres d’une demande
// restent dans le processus principal, le chat ne renvoie qu'un choix booléen.
const {randomUUID}=require('node:crypto');
const path=require('node:path');
const {scrub}=require('./project-tests');
const {claudeInput}=require('./chat-images');
const {validName}=require('./chat-context');
const safeText=t=>typeof t==='string' && t.length>0 && t.length<=8192 &&
  !/[\x00-\x08\x0b-\x1f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/.test(t);
function inProject(root,file) {
  if (!safeText(file) || /[\t\n]/.test(file)) return false;
  const rel=path.relative(root,path.resolve(root,file));
  return !path.isAbsolute(rel) && validName(rel.split(path.sep).join('/'));
}

function createLive(ctx,io) {
  const waiting=new Map(),directions=[],pending=new Map();
  let active=false,ended=false,closing,transport;
  const report=()=>{if (!ended) io.report();};
  function view(final=false) {
    return {...(!final?{live:active && !ended,permissions:[...waiting.values()].map(x=>x.card)}:{}),
      ...(directions.length?{directions:directions.map(d=>({...d}))}:{})};
  }
  function decide(id,allow) {
    const item=waiting.get(id);
    if (!item || ended || typeof allow!=='boolean') return false;
    clearTimeout(item.timer);
    waiting.delete(id);
    item.respond(allow);
    report();
    return true;
  }
  function revoke(nativeId) {
    for (const [id,item] of waiting) if (item.nativeId===nativeId) {
      clearTimeout(item.timer);
      waiting.delete(id);
      report();
    }
  }
  function ask(nativeId,card,respond) {
    if (!ctx.interactive || !ctx.edit || !active || ended || waiting.size>=6 ||
        !safeText(card.detail) || [...waiting.values()].some(x=>x.nativeId===nativeId)) return respond(false);
    const id=randomUUID(),expires=Date.now()+120000;
    const timer=setTimeout(()=>decide(id,false),120000);
    timer.unref?.();
    waiting.set(id,{nativeId,card:{...card,id,expires},timer,respond});
    report();
  }
  function acknowledge(key,ok) {
    const entry=pending.get(key);
    if (!entry) return;
    clearTimeout(entry.timer);
    pending.delete(key);
    entry.row.state=ok?'received':'uncertain';
    entry.resolve(ok?{ok:true}:{ok:false,error:'liveUncertain'});
    report();
  }
  function steer(text) {
    if (!active || ended || !transport || pending.size || waiting.size) return {ok:false,error:'liveUnavailable'};
    if (typeof text!=='string' || !text.trim() || text.includes('\0') || text.length>4000 ||
        directions.length>=12 || directions.reduce((n,x)=>n+x.text.length,text.length)>12000) {
      return {ok:false,error:'liveLimit'};
    }
    const key=randomUUID(),row={text:text.trim(),state:'sending'};
    directions.push(row);
    return new Promise(resolve=>{
      const timer=setTimeout(()=>acknowledge(key,false),12000);
      timer.unref?.();
      pending.set(key,{row,timer,resolve});
      transport.send(key,row.text);
      report();
    });
  }
  function dispose() {
    if (ended) return;
    ended=true;
    active=false;
    clearTimeout(closing);
    for (const item of waiting.values()) clearTimeout(item.timer);
    waiting.clear();
    for (const key of pending.keys()) acknowledge(key,false);
  }
  function close() {
    dispose();
    io.close();
  }
  const link={...io,acknowledge,ask,revoke,close,inProject,safeText,
    ready:()=>{active=true;report();}};
  function claude() {
    const user=(text,uuid,images=[])=>io.write({...JSON.parse(claudeInput({text,images})),uuid});
    const init=randomUUID();
    let started=false,draining=false;
    function control(m) {
      const r=m.request,id=m.request_id;
      if (typeof id!=='string' || id.length>256) return io.stop('provider');
      const respond=allow=>io.write({type:'control_response',response:{subtype:'success',request_id:id,
        response:allow?{behavior:'allow',updatedInput:r.input}:{behavior:'deny',message:'Action refusée dans AI Manager.'}}});
      if (r?.subtype!=='can_use_tool' || !started || !ctx.interactive || !ctx.edit) return respond(false);
      const shell=r.tool_name==='Bash';
      if (shell && (!safeText(r.input?.command) || r.input.run_in_background || r.input.dangerouslyDisableSandbox)) return respond(false);
      if (!shell && (!['Edit','Write'].includes(r.tool_name) || !inProject(ctx.cwd,r.input?.file_path))) return respond(false);
      const detail=shell?r.input.command:r.input.file_path+'\n'+JSON.stringify(r.input,null,2);
      ask(id,{kind:shell?'command':'file',detail,cwd:ctx.cwd,reason:scrub(String(r.input?.description || '')).slice(0,320)},respond);
    }
    return {
      start(){io.write({type:'control_request',request_id:init,request:{subtype:'initialize'}});},
      send:(key,text)=>user(text,key),
      receive(m) {
        if (m.type==='control_response' && m.response?.request_id===init && !started) {
          if (m.response.subtype!=='success') return io.stop('version');
          started=true;
          user(ctx.text,randomUUID(),ctx.images);
          return;
        }
        if (m.type==='control_request') return control(m);
        if (m.type==='control_cancel_request') return revoke(m.request_id);
        if (!started) return;
        if (m.type==='system' && m.subtype==='init') link.ready();
        if (m.type==='user' && pending.has(m.uuid)) {
          acknowledge(m.uuid,true);
          clearTimeout(closing);
          draining=false;
        }
        io.event(m);
        if (m.type==='result') {
          if (!pending.size || m.is_error || draining) return close();
          // Une consigne reçue en fin de réponse peut encore être dans la file native.
          draining=true;
          active=false;
          closing=setTimeout(close,12000);
        }
      }
    };
  }
  transport=ctx.tool==='codex'?require('./chat-live-codex').codex(ctx,link):claude();
  return {start:transport.start,receive:m=>{if (!ended) transport.receive(m);},view,steer,decide,dispose};
}
module.exports={createLive};
