// Une sauvegarde appartient au profil et au projet d'origine. Elle ne contient
// ni configuration d'exécution ni accord. Une restauration crée un autre fil.
const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {writeAtomicText}=require('./atomic-file');
const summary=require('./chat-summary');
const fail=error=>({ok:false,error});
const slots=['auto','manual','beforeDelete'];
function create({root,storage,keyReady,read,save,verify,valid,running,queue,file,confirm,generation}) {
  const name=(p,project,slot)=>path.join(root,'code-backup-'+p.id+'-'+project.id+'-'+slot+'.dat');
  const failed=new Set();
  async function snapshot(p,project,archive,slot='auto') {
    const target=name(p,project,slot);
    try {
      if (!await keyReady()) throw Error('key');
      const threads=archive.threads.filter(t=>t.projectId===project.id);
      const data={version:1,id:randomUUID(),at:Date.now(),profileId:p.id,tool:p.tool,account:archive.account,
        projectId:project.id,threads,memory:project.memory?.text || '',note:p.notes.find(n=>n.projectId===project.id)?.text || ''};
      const sealed=await storage.encryptStringAsync(JSON.stringify(data));
      await writeAtomicText(target,sealed.toString('base64'));
      failed.delete(target);
      return true;
    } catch {failed.add(target);return false;}
  }
  async function fetchSlot(p,project,slot,archive) {
    const file=name(p,project,slot);
    try {
      if ((await fs.stat(file)).size>26*1024*1024) throw Error('limit');
      const raw=Buffer.from(await fs.readFile(file,'utf8'),'base64');
      const value=JSON.parse((await storage.decryptStringAsync(raw)).result);
      if (!valid(value,p.id) || value.projectId!==project.id || value.tool!==p.tool ||
        value.threads.some(t=>t.projectId!==project.id) || !Number.isSafeInteger(value.at)) throw Error('invalid');
      if (value.account && value.account!==archive.account) return fail('accountChanged');
      return value;
    } catch (e) {return e.code==='ENOENT'?null:fail('unreadable');}
  }
  async function manage(data,p,project,change) {
    if (!['list','save','recover','remove'].includes(change?.action)) return fail('invalid');
    if (change.action!=='list' && (running.has(p.id) || queue.count(p.id))) return fail('busy');
    const owner=generation();
    const pro=p.tool==='claude';
    const primary=await read(p.id,pro);
    if (!primary && change.action!=='list' && change.action!=='recover') return fail('unreadable');
    const archive=primary || {version:1,profileId:p.id,source:pro?'subscription':undefined,threads:[]};
    if (p.tool==='claude') {
      const error=await verify(p,archive);
      if (error) return fail(error);
    }
    const {action,slot}=change;
    if (action==='save' && !await snapshot(p,project,archive,'manual')) return fail('storage');
    if (action==='recover' || action==='remove') {
      if (!slots.includes(slot)) return fail('invalid');
      const copy=await fetchSlot(p,project,slot,archive);
      if (copy?.error) return copy;
      if (!copy || !copy.id || change.id!==copy.id) return fail('backupChanged');
      if (action==='remove') {
        await fs.unlink(name(p,project,slot));
      } else {
        const original=copy.threads.find(t=>t.id===change.thread);
        if (!original) return fail('invalid');
        const t=structuredClone(original);
        t.id=randomUUID();
        t.remote=null;
        t.updated=Date.now();
        t.title=('Reprise · '+t.title).slice(0,100).trim();
        for (const key of ['origin','key','sessionOffset','branch','favorite']) delete t[key];
        for (const m of t.turns) {
          m.id=randomUUID();
          delete m.queuedId;
          delete m.checkpointCount;
          delete m.checkpointPartial;
          delete m.checkpointMissed;
        }
        if (t.turns.length) {
          const info=summary.details(t);
          t.context={auto:info.auto,threshold:info.threshold,through:t.turns.length,at:t.updated,pending:true,summary:summary.summarize(t)};
        }
        if (!primary) {
          if (!change.repair || !await confirm({action:'recoverArchive',name:p.name,dir:project.dir}) ||
              generation()!==owner) return fail('cancelled');
          if (await read(p.id,pro)) return fail('backupChanged');
          const damaged=file(p.id,pro);
          await fs.copyFile(damaged,damaged+'.'+randomUUID()+'.damaged',fs.constants.COPYFILE_EXCL);
        }
        if (generation()!==owner) return fail('cancelled');
        archive.threads.push(t);
        const result=await save(archive);
        return result.ok?{ok:true,thread:t.id}:result;
      }
    }
    const backups=[];
    for (const slot of slots) {
      const copy=await fetchSlot(p,project,slot,archive);
      if (!copy) continue;
      if (copy.error) {backups.push({slot,error:copy.error});continue;}
      backups.push({slot,id:copy.id,at:copy.at,note:copy.note,memory:copy.memory,
        threads:copy.threads.map(({id,title,squad,turns,updated})=>({id,title,team:!!squad,count:turns.length,updated})).sort((a,b)=>b.updated-a.updated)});
    }
    return {ok:true,backups,repair:!primary,failed:slots.some(s=>failed.has(name(p,project,s)))};
  }
  return {snapshot,manage};
}
module.exports={create};
