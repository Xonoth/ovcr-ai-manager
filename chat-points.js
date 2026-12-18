// Points de restauration conservés hors de l'archive du chat. Chaque point est
// un fichier chiffré, l'archive ne garde qu'un index. Un projet chargé ne fait
// donc plus disparaître l'historique des autres.
const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {writeAtomicText}=require('./atomic-file');
const MB=1024*1024;
const limits={point:10*MB,count:100,project:64*MB,profile:256*MB,index:MB,missed:200};
const short=file=>file?file.hash.slice(0,16):0;
const summary=entries=>entries.map(f=>[f.name,short(f.before),short(f.after)]);
const isToken=token=>/^[0-9a-f-]{36}$/.test(token);
// Temps laissé à une écriture concurrente avant de traiter un fichier en orphelin.
const orphanAge=3600000;

// Reprend les points enregistrés par les versions précédentes.
function adopt(archive) {
  if (!archive?.revisions) return archive;
  archive.points=[...(archive.points || []),...archive.revisions.map(r=>({turnId:r.turnId,token:r.token,partial:!!r.partial,
    files:summary(r.entries),body:{entries:r.entries,missed:[]}}))];
  delete archive.revisions;
  return archive;
}

// Le plus récent d'abord. Un projet qui atteint son plafond perd ses points les
// plus anciens, sans trou dans la suite et sans toucher aux autres projets.
function select(data,room) {
  const projects=new Map(data.threads.flatMap(t=>t.turns.map(m=>[m.id,t.projectId])));
  const kept=[],used=new Map();
  let total=0,index=0;
  for (const item of data.points || []) {
    if (!projects.has(item.turnId)) continue;
    const project=projects.get(item.turnId);
    if (!used.has(project)) used.set(project,{count:0,size:0,full:false});
    const own=used.get(project),{body,...light}=item;
    const size=body?Buffer.byteLength(JSON.stringify(body))*4/3:item.size;
    const cost=Buffer.byteLength(JSON.stringify(light))+24;
    if (own.full || own.count>=limits.count || own.size+size>limits.project || total+size>limits.profile ||
        index+cost>Math.min(limits.index,room)) {own.full=true;continue;}
    own.count++;
    own.size+=size;
    total+=size;
    index+=cost;
    kept.push(item);
  }
  return kept;
}

function create({file,storage}) {
  const folder=archive=>file(archive.profileId,archive.source==='subscription')+'.points';
  const target=(archive,token)=>path.join(folder(archive),token+'.dat');

  async function load(archive,point) {
    if (point.body) return point.body;
    if (!isToken(point.token)) throw Error('revision');
    const name=target(archive,point.token),stat=await fs.lstat(name);
    if (!stat.isFile() || stat.size>limits.point*3) throw Error('revision');
    const bytes=Buffer.from(await fs.readFile(name,'utf8'),'base64');
    const body=JSON.parse((await storage.decryptStringAsync(bytes)).result);
    if (body.token!==point.token || body.turnId!==point.turnId || !Array.isArray(body.entries) || !Array.isArray(body.missed)) throw Error('revision');
    return body;
  }

  async function attach(archive,turnId,batch) {
    if (!batch || !batch.entries.length && !batch.partial && !batch.missed?.length) return;
    const points=archive.points ||= [];
    const previous=points.find(item=>item.turnId===turnId);
    let body={entries:[],missed:[]},lost=false;
    if (previous) body=await load(archive,previous).catch(()=>{lost=true;return body;});
    const record={turnId,token:randomUUID(),partial:!!(lost || previous?.partial || batch.partial)};
    const entries=[];
    let size=0;
    for (const item of [...body.entries,...batch.entries]) {
      const cost=Buffer.byteLength(JSON.stringify(item))+1;
      if (size+cost>limits.point-65536 || entries.length>=200) {record.partial=true;continue;}
      entries.push(item);
      size+=cost;
    }
    const missed=new Map([...body.missed,...(batch.missed || [])].map(m=>[m.name,m]));
    record.files=summary(entries);
    if (missed.size) record.missed=missed.size;
    record.body={entries,missed:[...missed.values()].slice(0,limits.missed)};
    // L'ancien fichier n'est retiré qu'une fois le nouvel index enregistré.
    if (previous) record.old=[...(previous.old || []),...(previous.body?[]:[previous.token])];
    archive.points=[record,...points.filter(item=>item!==previous)];
  }

  // Les points sont écrits avant l'index. Un arrêt entre les deux laisse un
  // fichier sans référence, retiré plus tard, jamais un index sans fichier.
  async function pack(data,capacity) {
    adopt(data);
    const {points,...rest}=data;
    if (!points) return {text:JSON.stringify(data),gone:[]};
    // Ne jamais empêcher l'enregistrement du chat pour conserver un ancien point.
    const kept=select(data,capacity-Buffer.byteLength(JSON.stringify(rest))-32);
    const gone=points.flatMap(p=>[...(p.old || []),...(kept.includes(p) || p.body?[]:[p.token])]);
    for (const point of kept) {
      delete point.old;
      if (!point.body) continue;
      const sealed=await storage.encryptStringAsync(JSON.stringify({turnId:point.turnId,token:point.token,...point.body}));
      const text=sealed.toString('base64');
      await fs.mkdir(folder(data),{recursive:true,mode:0o700});
      await writeAtomicText(target(data,point.token),text);
      point.size=text.length;
      delete point.body;
    }
    if (kept.length) data.points=kept;
    else delete data.points;
    return {text:JSON.stringify(data),gone};
  }

  async function sweep(data,gone) {
    const known=new Set((data.points || []).map(p=>p.token+'.dat')),dir=folder(data);
    for (const name of await fs.readdir(dir).catch(()=>[])) {
      if (known.has(name) || !/^[0-9a-f-]{36}\.dat(?:\.tmp)?$/.test(name)) continue;
      const full=path.join(dir,name);
      const old=gone.includes(name.slice(0,36)) || await fs.lstat(full).then(s=>Date.now()-s.mtimeMs>orphanAge,()=>false);
      if (old) await fs.unlink(full).catch(()=>{});
    }
  }
  return {load,attach,pack,sweep};
}
module.exports={create,adopt,select,limits};
