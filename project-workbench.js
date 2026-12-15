// Accès relatif au projet sélectionné. Même contrôle de liens et même
// remplacement atomique avec empreinte que pour les intégrations Duo.
const fs=require('node:fs/promises');
const path=require('node:path');
const {isUtf8}=require('node:buffer');
const {checked,replace}=require('./code-duo');
const {validName}=require('./chat-context');
const limit=2*1024*1024;
const fail=error=>({ok:false,error});
const digest=/^[a-f0-9]{64}$/;
async function directory(root,name) {
  let dir=root;
  for (const part of name?name.split('/'):[]) {
    dir=path.join(dir,part);
    const info=await fs.lstat(dir);
    if (!info.isDirectory() || info.isSymbolicLink() || path.relative(dir,await fs.realpath(dir))) throw new Error('folder');
  }
  return dir;
}
async function list(root,name) {
  const dir=await directory(root,name);
  const items=[];
  const handle=await fs.opendir(dir);
  let partial=false;
  for await (const entry of handle) {
    const file=name?name+'/'+entry.name:entry.name;
    if (!validName(file) || entry.isSymbolicLink() || (!entry.isDirectory() && !entry.isFile())) continue;
    if (items.length>=1500) { partial=true;break; }
    items.push({name:entry.name,dir:entry.isDirectory()});
  }
  items.sort((a,b)=>Number(b.dir)-Number(a.dir) || a.name.localeCompare(b.name,'fr',{numeric:true}));
  return {ok:true,items,partial};
}
function content(file) {
  if (!file) return fail('missing');
  if (file.bytes.length>limit) return fail('large');
  if (!isUtf8(file.bytes) || file.bytes.includes(0)) return fail('binary');
  const raw=file.bytes.toString('utf8');
  const bom=raw.charCodeAt(0)===0xfeff;
  const text=bom?raw.slice(1):raw;
  const mixed=/\r(?!\n)/.test(text) || (text.includes('\r\n') && /(^|[^\r])\n/.test(text));
  return {ok:true,text,hash:file.hash,mixed,bom};
}
function create({operation,projectReady,reserved,running,overlap,generation,confirm,preview}) {
  const grants=new Map();
  const servers=require('./project-server').create({confirm,overlap});
  function reset() {grants.clear();servers.reset();preview?.reset();}
  const project=operation(async (data,id,projectId,request)=>{
    const owner=generation();
    const key=id+'/'+projectId;
    if (request?.action==='release' && grants.has(key)) return servers.release(key);
    const p=data.profiles.find(x=>x.id===id && x.projectId===projectId && !x.archived);
    const dir=data.projects.find(item=>item.id===projectId)?.dir;
    if (!p || !dir || !await projectReady(dir)) return fail('folder');
    if (reserved(data,dir,id)) return fail('busy');
    const {action,name=''}=request || {};
    if (action==='open') {
      if (grants.get(key)!==dir) {
        const accepted=await confirm({action:'editor',tool:p.tool,name:p.name,dir});
        if (!accepted || owner!==generation()) return fail('cancelled');
        grants.set(key,dir);
      }
      return {ok:true};
    }
    if (grants.get(key)!==dir) return fail('access');
    if (['servers','serverStart','serverStatus','serverStop'].includes(action)) {
      if (action==='serverStart' && running.has(id)) return fail('busy');
      return servers.handle(key,dir,p,request,async()=>await projectReady(dir) && generation()===owner);
    }
    if (action==='pick') return preview?.pick(key,request) || fail('preview');
    if (action==='preview') {
      if (!preview) return fail('preview');
      return preview.open({key,dir,profile:p.name,tool:p.tool,request,valid:()=>owner===generation()});
    }
    if (!(action==='list' && name==='') && !validName(name)) return fail('invalid');
    try {
      if (action==='list') return await list(dir,name);
      if (!['read','save'].includes(action)) return fail('invalid');
      const current=await checked(dir,name);
      if (action==='read') return content(current);
      if (running.has(id) || [...running.values()].some(t=>t.dir && overlap(dir,t.dir))) return fail('busy');
      const {expected,text}=request;
      if (expected!==null && (typeof expected!=='string' || !digest.test(expected))) return fail('invalid');
      if ((current?.hash ?? null)!==expected) return fail('changed');
      const previous=current && content(current);
      if (current && (!previous.ok || previous.mixed)) return fail('binary');
      if (typeof text!=='string' || text.includes('\0') || text.length>limit || !text.isWellFormed()) return fail('invalid');
      const bytes=Buffer.from((previous?.bom?'\ufeff':'')+text);
      if (bytes.length>limit) return fail('large');
      if (generation()!==owner || !await projectReady(dir)) return fail('folder');
      await replace(dir,name,{bytes,mode:current?.mode || 0o600},current?.hash);
      const saved=await checked(dir,name);
      if (!saved?.bytes.equals(bytes)) return fail('changed');
      return content(saved);
    } catch (e) {return fail(e.duoError==='duoStale'?'changed':e.duoError==='duoLimit'?'large':'access');}
  });
  return {project,reset};
}
module.exports={create};
