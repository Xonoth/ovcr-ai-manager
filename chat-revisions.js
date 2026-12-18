// Comparaison du projet avant et après un tour, puis restauration. Seuls les
// fichiers texte modifiés sont conservés (voir chat-points.js). Les chemins sont
// choisis côté processus principal.
const fs=require('node:fs/promises');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {deflateRawSync,inflateRawSync}=require('node:zlib');
const {validName}=require('./chat-context');
const {list,plan,content,reason,restorable,blocking,coverage,limits}=require('./chat-coverage');
const {checked,verify,replace}=require('./code-duo');
const {diffLines}=require('./line-diff');
const MB=1024*1024, perFile=limits.file, perTurn=6*MB;
const fail=error=>({ok:false,error});
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
function encode(file) {
  return file ? {hash:file.hash,mode:file.mode,body:deflateRawSync(file.bytes,{level:3}).toString('base64')} : null;
}
function decode(file) {
  if (!file) return null;
  const bytes=inflateRawSync(Buffer.from(file.body,'base64'),{maxOutputLength:perFile});
  if (digest(bytes)!==file.hash || content(bytes)) throw new Error('revision');
  return {bytes,mode:file.mode};
}
const kindOf=(before,after)=>!before?'add':!after?'delete':'edit';
function collect() {
  let size=0;
  const batch={entries:[],partial:false,missed:[]},folders=new Map();
  // Un changement non restaurable est toujours nommé. Seul un texte manquant
  // rend le point partiel : une image modifiée n'interrompt pas une mission.
  function miss(name,kind,why) {
    if (blocking.has(why)) batch.partial=true;
    const folder=why==='generated' && /^((?:.*\/)?(?:dist|build|target))\//i.exec(name)?.[1];
    if (folder) {
      const known=folders.get(folder);
      if (known) {known.count++;return;}
      const group={name:folder+'/',kind:'edit',why,count:1};
      folders.set(folder,group);
      batch.missed.push(group);
    } else if (batch.missed.length<200) batch.missed.push({name,kind,why});
    else batch.partial=true;
  }
  function add(name,before,after) {
    if (before?.hash===after?.hash) return;
    const cost=(before?.bytes?.length || 0)+(after?.bytes?.length || 0);
    const why=reason(name) || before && content(before.bytes) || after && content(after.bytes) ||
      (size+cost>perTurn || batch.entries.length>=200?'budget':null);
    if (why) return miss(name,kindOf(before,after),why);
    batch.entries.push({name,before:encode(before),after:encode(after)});
    size+=cost;
  }
  return {batch,add,miss};
}

// Lecture d'un fichier de l'inventaire. Une absence est rendue par undefined.
async function load(dir,name) {
  try {
    const file=path.join(dir,name),info=await fs.lstat(file);
    if (!info.isFile() || info.isSymbolicLink() || info.nlink!==1) return {why:'link'};
    if (info.size>perFile) return {why:'size'};
    const bytes=await fs.readFile(file);
    return {bytes,hash:digest(bytes),mode:info.mode,why:content(bytes)};
  } catch (e) {return ['ENOENT','ENOTDIR'].includes(e.code)?undefined:{why:'unreadable'};}
}

// Le chat en écriture peut modifier des fichiers via une commande du CLI.
// Une comparaison locale couvre également ces changements sans dépendre de Git.
async function observe(dir) {
  const before=await list(dir);
  const names=plan(before.files);
  for (let i=0;i<names.length;i+=32) {
    await Promise.all(names.slice(i,i+32).map(async name=>{
      const item=before.files.get(name),file=await load(dir,name);
      if (!file) before.files.delete(name);
      else if (file.why) item.why=file.why;
      else item.file=file;
    }));
  }
  const finish=compare(dir,before);
  finish.limited=before.limited;
  finish.pack=()=>({version:2,limited:before.limited,ignored:[...before.ignored],
    files:[...before.files].map(([name,f])=>[name,f.key,f.why || null,encode(f.file)])});
  return finish;
}
// Les versions précédentes laissaient une simple liste comme point temporaire.
function unpack(items) {
  const old=Array.isArray(items),rows=old?items.map(([name,,file])=>[name,null,file?null:'size',file]):items?.files;
  if (!Array.isArray(rows) || !old && (items.version!==2 || !Array.isArray(items.ignored)) || rows.length>limits.files) throw new Error('checkpoint');
  const files=new Map();
  let total=0;
  for (const [name,key,why,file] of rows) {
    if (typeof name!=='string' || files.has(name) || file && !restorable(name)) throw new Error('checkpoint');
    const item={key,why:why || undefined};
    if (file) {
      item.file={...decode(file),hash:file.hash};
      total+=item.file.bytes.length;
      if (total>limits.snapshot) throw new Error('checkpoint');
    }
    files.set(name,item);
  }
  // L'ancien format ne disait pas ce qu'il avait laissé de côté.
  return {files,ignored:new Set(old?[]:items.ignored),limited:old || !!items.limited};
}
async function recover(dir,items) {
  const batch=await compare(dir,unpack(items))();
  // Après un arrêt brutal, l’origine des nouveaux fichiers est inconnue.
  // Ne jamais proposer de les supprimer à la reprise.
  if (batch.entries.some(e=>!e.before)) {
    batch.partial=true;
    batch.entries=batch.entries.filter(e=>e.before);
  }
  return batch;
}
function compare(dir,before) {
  return async ()=>{
    const {batch,add,miss}=collect();
    const now=await list(dir);
    const aside=name=>[before,now].some(s=>s.ignored.size && name.split('/').some((_,i,p)=>s.ignored.has(p.slice(0,i+1).join('/'))));
    if (before.limited || now.limited) batch.partial=true;
    // Sous Windows, « menu.js » renommé « Menu.js » reste le même fichier.
    const casing=new Map([...before.files.keys()].map(name=>[name.toLowerCase(),name])),renamed=new Set();
    const rows=[];
    for (const [name,item] of now.files) {
      let prior=before.files.get(name);
      const former=prior?null:casing.get(name.toLowerCase());
      if (former && !now.files.has(former)) {prior=before.files.get(former);renamed.add(former);}
      if (aside(name)) continue;
      rows.push({name,item,prior,read:!item.why && (prior?!!prior.file:!before.limited)});
    }
    for (let i=0;i<rows.length;i++) {
      // Lecture par lots, traitement dans l'ordre de l'inventaire.
      if (i%32===0) {
        await Promise.all(rows.slice(i,i+32).map(async row=>{row.file=row.read?await load(dir,row.name):row.item;}));
      }
      const {name,item,prior,file}=rows[i];
      delete rows[i].file;
      if (prior?.file) {
        if (!file) add(name,prior.file);
        else if (file.why) {
          if (file.hash!==prior.file.hash) miss(name,'edit',file.why);
        } else add(name,prior.file,file);
      } else if (prior) {
        if (prior.key!==null && prior.key!==item.key) miss(name,'edit',prior.why || item.why);
      } else if (before.limited) {
        // L'inventaire de départ s'est arrêté avant : rien ne prouve un ajout.
        continue;
      } else {
        if (!file) continue;
        if (file.why) miss(name,'add',file.why);
        else add(name,undefined,file);
      }
    }
    for (const [name,prior] of before.files) {
      if (now.files.has(name) || renamed.has(name) || aside(name)) continue;
      // Un dossier devenu illisible ou un inventaire plafonné n'est pas une suppression.
      const gone=await fs.lstat(path.join(dir,name)).then(()=>false,e=>['ENOENT','ENOTDIR'].includes(e.code));
      if (!gone) {if (!now.limited) miss(name,'edit','unreadable');}
      else if (prior.file) add(name,prior.file);
      else if (prior.key!==null) miss(name,'delete',prior.why);
    }
    return batch;
  };
}

// Une intégration possède déjà les empreintes des fichiers réellement écrits.
// Les autres changements observés sur le disque ne font pas partie de ce lot.
async function integrated(dir,backup,items) {
  const {batch,add,miss}=collect();
  for (const {name,before,after} of items) {
    try {add(name,await verify(backup,name,before),await verify(dir,name,after));}
    catch {miss(name,kindOf(before,after),'unreadable');}
  }
  return batch;
}

function stored(data,turnId) {
  const record=data.points?.find(item=>item.turnId===turnId);
  if (!record) return;
  return {count:record.files.length,partial:record.partial,...(record.missed?{missed:record.missed}:{})};
}
// Les étapes d'une mission se suivent sans rupture : l'index suffit à le savoir.
function steps(archive,thread,turnId) {
  const mission=thread.turns.find(t=>t.id===turnId)?.mission;
  if (!mission) return;
  const entries=new Map(),records=[];
  for (const turn of thread.turns.filter(t=>t.mission?.id===mission.id)) {
    const record=archive.points?.find(r=>r.turnId===turn.id);
    if (turn.revisionUnavailable || turn.recovered || turn.checkpointPartial || record?.partial ||
        (!record && turn.checkpointCount!==0)) return;
    if (!record) continue;
    records.push(record);
    for (const [name,before,after] of record.files) {
      const prior=entries.get(name);
      if (prior && prior.after!==before) return;
      entries.set(name,{before:prior?prior.before:before,after});
    }
  }
  const count=[...entries.values()].filter(f=>f.before!==f.after).length;
  if (count && count<=200) return records;
}
async function combined(archive,thread,turnId,open) {
  const records=steps(archive,thread,turnId);
  if (!records) return;
  const entries=new Map(),missed=new Map();
  for (const record of records) {
    const body=await open(archive,record);
    for (const item of body.missed) missed.set(item.name,item);
    for (const file of body.entries) {
      const prior=entries.get(file.name);
      if (prior && prior.after?.hash!==file.before?.hash) return;
      entries.set(file.name,{...file,before:prior?prior.before:file.before});
    }
  }
  return {token:digest(JSON.stringify(records.map(r=>r.token))),partial:false,missed:[...missed.values()],
    entries:[...entries.values()].filter(f=>f.before?.hash!==f.after?.hash)};
}

async function batchState(dir,record) {
  const undo=[],redo=[],names=new Set();
  for (const item of record.entries) {
    if (!restorable(item.name) || names.has(item.name.toLowerCase())) return null;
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

function createRevisions({operation,profile,allowed,read,personal,verifyAccount,projectReady,overlap,running,reserved,confirm,generation,open}) {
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
    const point=archive.points?.find(item=>item.turnId===turnId);
    const record=await (scope==='mission'?combined(archive,thread,turnId,open):
      point && open(archive,point).then(body=>({...body,token:point.token,partial:point.partial})))?.catch(()=>null);
    if (!record || (token!==null && token!==record.token)) return fail('revisionMissing');
    // Aucun fichier restaurable, mais des changements à signaler.
    if (!record.entries.length && action==='view') {
      return {ok:true,token:record.token,index:0,state:'none',diff:null,partial:record.partial,batch:null,entries:[],missed:record.missed};
    }
    if (!Number.isInteger(index) || !record.entries[index]) return fail('invalid');
    const item=record.entries[index];
    if (!restorable(item.name)) return fail('invalid');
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
      if (text===undefined || content(Buffer.from(text))) return fail('invalid');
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
        batch:batch?{undo:batch.undo.length,redo:batch.redo.length}:null,missed:record.missed,
        entries:record.entries.map(file=>({name:file.name,kind:kindOf(file.before,file.after)}))};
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
  let room=limit,partial=!!batch?.partial || !!batch?.missed?.some(m=>m.why!=='generated');
  for (const item of batch?.entries || []) {
    // Le point local couvre auth.js ou .gitignore. Le fournisseur, lui, ne les reçoit pas.
    if (!validName(item.name)) {partial=true;continue;}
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
module.exports={observe,recover,integrated,coverage,list:stored,steps,createRevisions,review};
