// Une seule écriture par profil. Le point préalable est remplacé par le diff
// chiffré du tour dès que la réponse et ses modifications sont enregistrées.
const fs=require('node:fs/promises');
const {writeAtomicText}=require('./atomic-file');
const revisions=require('./chat-revisions');
function create({file,storage,keyReady,save,running,projectReady,overlap,reserved,points}) {
  const name=archive=>file(archive.profileId,archive.source==='subscription')+'.checkpoint';
  const clear=archive=>fs.unlink(name(archive)).catch(()=>{});
  async function begin(archive,thread,turn,snapshot) {
    if (!snapshot || !await keyReady()) return false;
    const raw=JSON.stringify({profile:archive.profileId,source:archive.source,project:thread.projectId,
      thread:thread.id,turn:turn.id,items:snapshot.pack()});
    const bytes=await storage.encryptStringAsync(raw);
    await writeAtomicText(name(archive),bytes.toString('base64'));
    return true;
  }
  async function recover(data,archive) {
    if (running.has(archive.profileId)) return true;
    const path=name(archive);
    try {
      const stat=await fs.lstat(path).catch(e=>{if(e.code!=='ENOENT') throw e;});
      if (!stat) return true;
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size>96*1024*1024) return false;
      const bytes=Buffer.from(await fs.readFile(path,'utf8'),'base64');
      const stored=JSON.parse((await storage.decryptStringAsync(bytes)).result);
      if (stored.profile!==archive.profileId || stored.source!==archive.source) return false;
      const thread=archive.threads.find(t=>t.id===stored.thread && t.projectId===stored.project);
      const turn=thread?.turns.find(t=>t.id===stored.turn);
      if (turn && (turn.error==='interrupted' || turn.revisionUnavailable) && !turn.recovered) {
        const dir=data.projects.find(item=>item.id===stored.project)?.dir;
        if (!dir) {await clear(archive);return true;}
        if (!await projectReady(dir) || reserved(data,dir,archive.profileId) ||
            [...running.values()].some(t=>t.dir && overlap(t.dir,dir))) return false;
        const batch=await revisions.recover(dir,stored.items);
        await points.attach(archive,turn.id,batch);
        delete turn.revisionUnavailable;
        turn.checkpointCount=batch.entries.length;
        if (batch.missed.length) turn.checkpointMissed=batch.missed.length;
        turn.recovered=true;
        if (turn.mission && turn.error==='interrupted') turn.mission.status='interrupted';
        if (!(await save(archive)).ok) return false;
      }
      await clear(archive);
      return true;
    } catch {return false;}
  }
  return {begin,clear,recover};
}
module.exports={create};
