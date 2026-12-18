// Seules les demandes de la discussion active peuvent créer une file.
// Les demandes d'abonnement sont chiffrées. Après une relance, toute file
// restaurée attend une reprise explicite, même si le fil a un accord durable.
const fs=require('node:fs/promises');
const path=require('node:path');
const {writeAtomicText}=require('./atomic-file');
const {randomUUID}=require('node:crypto');
const {isId}=require('./chat-runner');
const {validOptions}=require('./chat-context');
const {readImages}=require('./chat-images');
const fail=error=>({ok:false,error});
const maxBytes=48*1024*1024;

function createQueue({operation,profile,allowed,running,sendTurn,validText,root,storage,keyReady,read,personal}) {
  const queues=new Map();
  const file=path.join(root,'code-inbox.dat');
  let loaded=false,damaged=false;
  async function persist() {
    if (damaged || !loaded || !await keyReady()) throw Error('storage');
    const list=[...queues.values()].filter(q=>q.source==='subscription' && q.items.length);
    const payload=await storage.encryptStringAsync(JSON.stringify({version:1,list}));
    await writeAtomicText(file,payload.toString('base64'));
  }
  async function load(data) {
    if (loaded) return;
    try {
      if ((await fs.stat(file)).size>maxBytes*2) throw Error('limit');
      const payload=Buffer.from(await fs.readFile(file,'utf8'),'base64');
      const value=JSON.parse((await storage.decryptStringAsync(payload)).result);
      if (value.version!==1 || !Array.isArray(value.list)) throw Error('invalid');
      const archives=new Map(),restored=[];
      let total=0;
      for (const q of value.list) {
        const p=profile(data,q.owner);
        if (!p || q.source!=='subscription' || !isId(q.thread) || !isId(q.projectId)) continue;
        if (!archives.has(p.id)) archives.set(p.id,await read(p.id,personal(p,q.source)));
        const thread=archives.get(p.id)?.threads.find(t=>t.id===q.thread && t.projectId===q.projectId);
        if (!thread) continue;
        if (!Array.isArray(q.items) || q.items.length>10) throw Error('invalid');
        const items=q.items.filter(item=>!thread.turns.some(t=>t.queuedId===item.id));
        for (const item of items) {
          if (!isId(item.id) || !validText(item.text) || !permitted(item.edit,item.options)) throw Error('invalid');
          item.size=Buffer.byteLength(item.text)+Buffer.byteLength(JSON.stringify(item.options));
          if ((total+=item.size)>maxBytes) throw Error('limit');
        }
        if (items.length) restored.push({...q,items,paused:true,reason:'restored'});
      }
      for (const q of restored) queues.set(key(q.owner,q.source,q.thread),q);
    } catch (e) {damaged=e.code!=='ENOENT';}
    loaded=true;
  }
  function permitted(edit,options) {
    if (typeof edit!=='boolean' || !options || options.mission ||
        options.skill!==undefined && (typeof options.skill!=='string' || options.skill.length!==36) ||
        options.team!==undefined && (options.team!==true || edit || options.mode!=='chat' || options.skill) ||
        Object.keys(options).some(k=>!['files','mode','images','checks','skill','team'].includes(k))) return false;
    return validOptions(options.team?{...options,autoTeam:true}:options,edit) && !!readImages(options.images);
  }
  const key=(id,source,thread)=>id+'/'+source+'/'+thread;
  function get(id,source,thread) {return queues.get(key(id,source,thread));}
  function count(id) {
    let n=0;
    for (const q of queues.values()) if (!id || id===q.owner) n+=q.items.length;
    return n;
  }
  function clear(id,source,thread) {
    for (const [k,q] of queues) {
      if ((!id || q.owner===id) && (!source || q.source===source) && (!thread || q.thread===thread)) queues.delete(k);
    }
  }
  function view(q) {
    if (!q?.items.length) return null;
    return {paused:q.paused,reason:q.reason,items:q.items.map(({id,text,edit,options})=>({
      id,text,edit,mode:options.mode,files:[...options.files],images:options.images.map(x=>x.name),
      ...(options.checks?{tests:!!options.checks.runner,crossReview:!!options.checks.reviewer}:{} )
    }))};
  }
  function pause(q,reason) {
    q.paused=true;
    q.reason=reason;
  }
  function room(cost) {
    for (const q of queues.values()) for (const item of q.items) cost+=item.size;
    return cost<=maxBytes;
  }
  // Ne retirer la tête qu'après le contrôle du compte, des permissions,
  // du projet et l'enregistrement de la question par le chemin normal.
  async function dispatch(data,q) {
    const item=q.items[0];
    const {owner,projectId,thread,source}=q;
    const result=await sendTurn(data,owner,projectId,thread,item.text,item.edit,source,
      undefined,undefined,item.options,undefined,item.id).catch(()=>fail('storage'));
    if (!result.ok) {
      pause(q,result.error);
      return result;
    }
    q.items.shift();
    if (!q.items.length) clear(owner,source,thread);
    // L'identifiant de la demande est déjà inscrit avec le tour, avant tout
    // lancement. Une panne entre ces deux écritures ne le remet pas en file.
    if (source==='subscription') await persist().catch(()=>{damaged=true;});
    return result;
  }
  const advance=operation(async(data,q)=>{
    if (get(q.owner,q.source,q.thread)!==q || q.paused) return {ok:true};
    return dispatch(data,q);
  },{background:true});
  async function completed(id,task,error) {
    const q=get(id,task.source,task.threadId);
    if (!q) return;
    if (error || task.stopping) return pause(q,task.stopping?'cancelled':error);
    if (q.paused) return;
    const result=await advance(q);
    if (!result.ok) pause(q,result.error);
  }

  const modify=async (data,id,source,thread,action)=>{
    const p=profile(data,id);
    if (!allowed(p,source) || !isId(thread) || !action || typeof action!=='object') return fail('invalid');
    const active=running.get(id);
    const same=active?.action==='chat' && active.threadId===thread && active.source===source;
    let q=get(id,source,thread);
    if (action.type==='add') {
      if (!q && (!same || action.turnId!==active.turnId)) return fail('queueChanged');
      if (active && (!same || active.stopping)) return fail('busy');
      if (q && q.projectId!==p.projectId) return fail('folder');
      if (q?.items.length>=10) return fail('queueFull');
      const {text,edit,options}=action;
      if (!validText(text) || !permitted(edit,options)) return fail('invalid');
      const size=Buffer.byteLength(text)+Buffer.byteLength(JSON.stringify(options));
      if (!room(size)) return fail('queueFull');
      q ||= {owner:id,projectId:p.projectId,source,thread,items:[],paused:false,reason:null};
      q.items.push({id:randomUUID(),text,edit,size,options:{mode:options.mode,files:options.files,images:options.images || [],
        checks:options.checks,...(options.team?{team:true}:{skill:options.skill})}});
      queues.set(key(id,source,thread),q);
    } else {
      if (!q) return fail('queueChanged');
      if (action.type==='pause') {
        if (action.id && !q.items.some(x=>x.id===action.id)) return fail('queueChanged');
        pause(q,null);
      }
      else if (action.type==='resume') {
        if (!q.paused) return fail('queueChanged');
        if (active && (!same || active.stopping)) return fail('busy');
        q.paused=false;
        q.reason=null;
        if (!same) {
          const started=await dispatch(data,q);
          if (!started.ok) return {...started,queue:view(q)};
          return {...started,queue:view(q),started:true};
        }
      } else if (action.type==='clear') q.items.length=0;
      else {
        const index=q.items.findIndex(item=>item.id===action.id);
        if (index<0) return fail('queueChanged');
        const item=q.items[index];
        if (action.type==='remove') q.items.splice(index,1);
        else if (action.type==='edit' && validText(action.text)) {
          if (action.skill!==undefined) {
            const skill=require('./studio-rules').resolve(data,p,action.text,action.skill);
            if (!skill.ok) return skill;
          } else if (item.options.skill && /^\/[a-z][a-z0-9_-]*(?:\s|$)/i.test(action.text)) return fail('skillChanged');
          const difference=Buffer.byteLength(action.text)-Buffer.byteLength(item.text);
          if (!room(difference)) return fail('queueFull');
          item.text=action.text;
          item.options.skill=action.skill;
          item.size+=difference;
        } else if (action.type==='up' && index>0 || action.type==='down' && index<q.items.length-1) {
          q.items.splice(index,1);
          q.items.splice(action.type==='up'?index-1:index+1,0,item);
        } else return fail('invalid');
      }
      if (!q.items.length) clear(id,source,thread);
    }
    return {ok:true,queue:view(q)};
  };
  const change=operation(async(data,id,source,thread,action)=>{
    if (source!=='subscription') return modify(data,id,source,thread,action);
    if (damaged) return fail('queueUnreadable');
    const previous=get(id,source,thread);
    const before=previous && {...previous,items:previous.items.map(i=>({...i,options:{...i.options}}))};
    const result=await modify(data,id,source,thread,action);
    if (!result.ok || result.started) return result;
    try {await persist();} catch {
      if (before) queues.set(key(id,source,thread),before);
      else clear(id,source,thread);
      return fail('storage');
    }
    return result;
  });
  async function discard(id,source,thread) {
    const original=count(id);
    clear(id,source,thread);
    if (source!=='api' && original!==count(id)) await persist();
  }
  return {change,completed,clear,discard,load,count,reset:()=>{queues.clear();loaded=damaged=false;},
    damaged:()=>damaged,view:(...args)=>view(get(...args)),
    size:(...args)=>get(...args)?.items.length || 0};
}
module.exports={createQueue};
