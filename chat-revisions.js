// Points de restauration dans l'archive chiffrée du profil. Seuls les fichiers
// texte modifiés sont conservés. Les chemins sont choisis côté processus principal.
const {randomUUID,createHash}=require('node:crypto');
const {isUtf8}=require('node:buffer');
const {deflateRawSync,inflateRawSync}=require('node:zlib');
const {validName}=require('./chat-context');
const {scan,checked,verify,replace}=require('./code-duo');
const {diffLines}=require('./line-diff');
const MB=1024*1024, perFile=512*1024, perTurn=6*MB, perArchive=4*MB;
const fail=error=>({ok:false,error});
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
function supported(file) {
  if (!file) return true;
  const {bytes}=file;
  if (!bytes || bytes.length>perFile || bytes.includes(0) || !isUtf8(bytes)) return false;
  let count=0;
  for (let i=bytes.indexOf(10);i!==-1;i=bytes.indexOf(10,i+1)) if (++count>20000) return false;
  return true;
}
function encode(file) {
  return file ? {hash:file.hash,mode:file.mode,body:deflateRawSync(file.bytes,{level:3}).toString('base64')} : null;
}
function decode(file) {
  if (!file) return null;
  const bytes=inflateRawSync(Buffer.from(file.body,'base64'),{maxOutputLength:perFile});
  if (digest(bytes)!==file.hash || !supported({bytes})) throw new Error('revision');
  return {bytes,mode:file.mode};
}
function collect() {
  let size=0;
  const batch={entries:[],partial:false};
  function add(name,before,after) {
    if (before?.hash===after?.hash) return;
    const cost=(before?.bytes?.length || 0)+(after?.bytes?.length || 0);
    if (!validName(name) || !supported(before) || !supported(after) || size+cost>perTurn || batch.entries.length>=200) {
      batch.partial=true;
      return;
    }
    batch.entries.push({name,before:encode(before),after:encode(after)});
    size+=cost;
  }
  return {batch,add};
}

// Le chat en écriture peut modifier des fichiers via une commande du CLI.
// Une comparaison locale couvre également ces changements sans dépendre de Git.
async function observe(dir) {
  const snapshot=new Map();
  let total=0;
  const {found}=await scan(dir,[],{include:validName,file(name,file) {
    if (total+file.bytes.length>32*MB || !supported(file)) return;
    total+=file.bytes.length;
    snapshot.set(name,file);
  }});
  const finish=compare(dir,snapshot,found);
  finish.pack=()=>[...found].map(([name,hash])=>[name,hash,encode(snapshot.get(name))]);
  return finish;
}
async function recover(dir,items) {
  const snapshot=new Map(),found=new Map();
  let total=0;
  for (const [name,hash,file] of items) {
    if (!validName(name) || found.has(name) || found.size>=8000) throw new Error('checkpoint');
    found.set(name,hash);
    if (!file) continue;
    const data=decode(file);
    total+=data.bytes.length;
    if (hash!==file.hash || total>32*MB) throw new Error('checkpoint');
    snapshot.set(name,{...data,hash});
  }
  const batch=await compare(dir,snapshot,found)();
  // Après un arrêt brutal, l’origine des nouveaux fichiers est inconnue.
  // Ne jamais proposer de les supprimer à la reprise.
  if (batch.entries.some(e=>!e.before)) {
    batch.partial=true;
    batch.entries=batch.entries.filter(e=>e.before);
  }
  return batch;
}
function compare(dir,snapshot,found) {
  return async ()=>{
    const {batch,add}=collect();
    const seen=new Set();
    function processFile(name,file) {
      if (found.get(name)===file?.hash) return;
      if (found.has(name) && !snapshot.has(name)) {batch.partial=true;return;}
      add(name,snapshot.get(name),file);
    }
    await scan(dir,[],{include:validName,file(name,file) {
      seen.add(name);
      processFile(name,file);
    }});
    for (const name of found.keys()) if (!seen.has(name)) processFile(name);
    return batch;
  };
}

// Une intégration possède déjà les empreintes des fichiers réellement écrits.
// Les autres changements observés sur le disque ne font pas partie de ce lot.
async function integrated(dir,backup,items) {
  const {batch,add}=collect();
  for (const {name,before,after} of items) {
    if (!validName(name) || batch.entries.length>=200) {batch.partial=true;continue;}
    try {add(name,await verify(backup,name,before),await verify(dir,name,after));}
    catch {batch.partial=true;}
  }
  return batch;
}

function attach(archive,turnId,batch) {
  if (!batch || (!batch.entries.length && !batch.partial)) return;
  const list=archive.revisions ||= [];
  const previous=list.find(item=>item.turnId===turnId);
  const record={turnId,token:randomUUID(),entries:[],partial:!!(previous?.partial || batch.partial)};
  let size=0;
  for (const item of [...(previous?.entries || []),...batch.entries]) {
    const cost=Buffer.byteLength(JSON.stringify(item))+1;
    if (size+cost>perArchive-4096 || record.entries.length>=200) {record.partial=true;continue;}
    record.entries.push(item);
    size+=cost;
  }
  archive.revisions=[record,...list.filter(item=>item!==previous)];
}

// Ne jamais empêcher l'enregistrement du chat pour conserver un ancien point.
function serialize(data,capacity) {
  if (!data.revisions) return JSON.stringify(data);
  const {revisions,...rest}=data;
  const room=Math.min(perArchive,capacity-Buffer.byteLength(JSON.stringify(rest))-32);
  const ids=new Set(data.threads.flatMap(t=>t.turns.map(m=>m.id)));
  const kept=[];
  let size=0;
  for (const item of revisions) {
    if (!ids.has(item.turnId)) continue;
    const cost=Buffer.byteLength(JSON.stringify(item))+1;
    if (size+cost>room || kept.length>=20) break;
    kept.push(item);
    size+=cost;
  }
  if (kept.length) data.revisions=kept;
  else delete data.revisions;
  return JSON.stringify(data);
}
function list(data,turnId) {
  const record=data.revisions?.find(item=>item.turnId===turnId);
  if (!record) return;
  return {count:record.entries.length,partial:record.partial};
}
function combined(archive,thread,turnId) {
  const mission=thread.turns.find(t=>t.id===turnId)?.mission;
  if (!mission) return;
  const entries=new Map(),tokens=[];
  for (const turn of thread.turns.filter(t=>t.mission?.id===mission.id)) {
    const record=archive.revisions?.find(r=>r.turnId===turn.id);
    if (turn.revisionUnavailable || turn.recovered || turn.checkpointPartial || record?.partial ||
        (!record && turn.checkpointCount!==0)) return;
    if (!record) continue;
    tokens.push(record.token);
    for (const file of record.entries) {
      const prior=entries.get(file.name);
      if (prior && prior.after?.hash!==file.before?.hash) return;
      entries.set(file.name,{...file,before:prior?prior.before:file.before});
    }
  }
  const files=[...entries.values()].filter(f=>f.before?.hash!==f.after?.hash);
  if (!files.length || files.length>200) return;
  return {token:digest(JSON.stringify(tokens)),entries:files,partial:false};
}

async function batchState(dir,record) {
  const undo=[],redo=[],names=new Set();
  for (const item of record.entries) {
    if (!validName(item.name) || names.has(item.name.toLowerCase())) return null;
    names.add(item.name.toLowerCase());
    const file=await checked(dir,item.name);
    if (file?.hash===item.after?.hash) undo.push(item);
    else if (file?.hash===item.before?.hash) redo.push(item);
    else return null;
  }
  return {undo,redo};
}
async function restoreBatch(dir,record,items,undo,guard) {
  const changed=[];
  try {
    const state=await batchState(dir,record);
    const expected=state && (undo?state.undo:state.redo);
    if (!expected || expected.length!==items.length || expected.some((x,i)=>items[i]!==x)) return fail('revisionChanged');
    let total=0;
    const writes=items.map(item=>{
      const before=undo?item.after:item.before,after=undo?item.before:item.after;
      const target=decode(after),original=decode(before);
      total+=(target?.bytes.length || 0)+(original?.bytes.length || 0);
      if (total>32*MB) throw new Error('size');
      return {name:item.name,original,target,from:before?.hash,to:after?.hash};
    });
    for (const file of writes) {
      if (!guard()) throw new Error('cancelled');
      await replace(dir,file.name,file.target,file.from);
      changed.push(file);
    }
    return {ok:true,count:changed.length};
  } catch {
    let failed=false;
    for (const file of changed.reverse()) {
      try {await replace(dir,file.name,file.original,file.to);} catch {failed=true;}
    }
    return fail(failed?'checkpointPartial':'revisionChanged');
  }
}

function createRevisions({operation,profile,allowed,read,personal,verifyAccount,projectReady,overlap,running,reserved,confirm,generation}) {
  const access=operation(async (data,id,source,threadId,turnId,index,token,action,scope)=>{
    const owner=generation(), p=profile(data,id);
    const blocks=action?.type==='blocks';
    if (!allowed(p,source) || (!blocks && !['view','undo','redo','undoAll','redoAll'].includes(action)) ||
        !['step','mission'].includes(scope)) return fail('invalid');
    const pro=personal(p,source);
    const archive=await read(id,pro);
    if (!archive) return fail('unreadable');
    if (pro) {
      const blocked=await verifyAccount(p,archive);
      if (blocked) return fail(blocked);
    }
    const thread=archive.threads.find(t=>t.id===threadId);
    if (!thread?.turns.some(m=>m.id===turnId)) return fail('invalid');
    const record=scope==='mission'?combined(archive,thread,turnId):archive.revisions?.find(item=>item.turnId===turnId);
    if (!record || (token!==null && token!==record.token)) return fail('revisionMissing');
    if (!Number.isInteger(index) || !record.entries[index]) return fail('invalid');
    const item=record.entries[index];
    if (!validName(item.name)) return fail('invalid');
    const dir=data.projects.find(proj=>proj.id===thread.projectId)?.dir;
    const unavailable=!dir || p.projectId!==thread.projectId || !await projectReady(dir);
    const busy=!unavailable && (running.has(id) || [...running.values()].some(t=>t.dir && overlap(t.dir,dir)) || reserved(data,dir,id));
    let state=unavailable?'project':busy?'busy':'changed';
    let file;
    if (!unavailable && !busy) {
      try {
        file=await checked(dir,item.name);
        if (file?.hash===item.after?.hash) state='undo';
        else if (file?.hash===item.before?.hash) state='redo';
      } catch { state='changed'; }
    }
    let parts,picks;
    if ((action==='view' || blocks) && file && item.before && item.after && file.bytes.length<=perFile) {
      parts=require('./line-blocks').review(decode(item.before).bytes.toString('utf8'),decode(item.after).bytes.toString('utf8'));
      const text=file.bytes.toString('utf8');
      if (Buffer.from(text).equals(file.bytes)) picks=parts.match(text);
      if (picks && state==='changed') state='mixed';
    }
    if (blocks) {
      if (!picks || !token || action.hash!==file.hash) return fail('revisionChanged');
      const text=parts.compose(action.picks);
      if (text===undefined || Buffer.byteLength(text)>perFile || !supported({bytes:Buffer.from(text)})) return fail('invalid');
      const count=picks.filter((yes,i)=>yes!==action.picks[i]).length;
      if (!count) return {ok:true};
      const ok=await confirm({action:'restoreBlocks',tool:p.tool,name:p.name,dir,files:[item.name],count});
      if (!ok || owner!==generation()) return fail('cancelled');
      if (!await projectReady(dir)) return fail('revisionChanged');
      try {
        await replace(dir,item.name,{bytes:Buffer.from(text),mode:file.mode},file.hash);
        return {ok:true};
      } catch {return fail('revisionChanged');}
    }
    const batch=!unavailable && !busy && (action==='view' || action.endsWith('All'))?
      await batchState(dir,record).catch(()=>null):null;
    if (action==='view') {
      const diff=parts?.diff || diffLines(decode(item.before)?.bytes.toString('utf8'),decode(item.after)?.bytes.toString('utf8'));
      return {ok:true,token:record.token,index,state,diff,partial:record.partial,
        ...(picks?{blocks:{picks,hash:file.hash}}:{}),
        batch:batch?{undo:batch.undo.length,redo:batch.redo.length}:null,
        entries:record.entries.map(file=>({name:file.name,kind:!file.before?'add':!file.after?'delete':'edit'}))};
    }
    if (action.endsWith('All')) {
      const undo=action==='undoAll',items=undo?batch?.undo:batch?.redo;
      if (!token || !items?.length) return fail('revisionChanged');
      const approved=await confirm({action:'restoreCheckpoint',tool:p.tool,name:p.name,dir,undo,
        files:items.map(x=>x.name),deletions:items.filter(x=>!(undo?x.before:x.after)).map(x=>x.name),
        detail:record.partial?'Seuls les fichiers enregistrés dans ce point partiel seront traités.':''});
      if (!approved || generation()!==owner) return fail('cancelled');
      if (!await projectReady(dir)) return fail('revisionChanged');
      return restoreBatch(dir,record,items,undo,()=>generation()===owner);
    }
    if (!token || state!==action) return fail('revisionChanged');
    const target=action==='undo'?item.before:item.after;
    const current=action==='undo'?item.after:item.before;
    const ok=await confirm({action:'restoreFile',tool:p.tool,name:p.name,dir,files:[item.name],
      undo:action==='undo',remove:!target});
    if (!ok || generation()!==owner) return fail('cancelled');
    if (!await projectReady(dir)) return fail('revisionChanged');
    try {
      await replace(dir,item.name,decode(target),current?.hash);
      return {ok:true};
    } catch (e) {return fail(e.duoError?'revisionChanged':'duoIo');}
  });
  return {
    revision:(id,source,thread,turn,index,token=null,scope='step')=>access(id,source,thread,turn,index,token,'view',scope),
    restore:(id,source,thread,turn,index,token,action,scope='step')=>access(id,source,thread,turn,index,token,action,scope)
  };
}
// Extrait du tour courant uniquement. Les archives, les autres conversations et
// les versions intégrales des fichiers ne sont pas incluses dans la revue.
function review(batch,limit=32000) {
  const files=[];
  let room=limit,partial=!!batch?.partial;
  for (const item of batch?.entries || []) {
    if (room<200 || files.length>=40) {partial=true;break;}
    const diff=diffLines(decode(item.before)?.bytes.toString('utf8'),decode(item.after)?.bytes.toString('utf8'));
    let text='';
    for (const r of diff.rows) {
      const line=r.kind==='gap'?'…\n':r.kind+(r.right || r.left)+' '+r.text+'\n';
      text+=line.slice(0,room);
      room-=line.length;
      if (room<=0) {partial=true;break;}
    }
    files.push({name:item.name,before:diff.before,after:diff.after,text});
    room-=item.name.length;
  }
  return {files,partial};
}
module.exports={observe,recover,integrated,attach,serialize,list,combined,createRevisions,review};
