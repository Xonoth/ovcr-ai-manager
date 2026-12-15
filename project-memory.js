// Seules les consignes saisies explicitement sont partagées entre profils.
// Les notes privées de chaque profil n'entrent jamais dans le prompt.
const {randomUUID}=require('node:crypto');
const {member}=require('./code-duo');
const valid=m=>m===undefined || !!m && typeof m.enabled==='boolean' && typeof m.text==='string'
  && m.text.length<=8000 && !m.text.includes('\0') && typeof m.version==='string' && m.version.length===36;
function target(data,p) {
  const id=member(data,p.id)?.source || p.projectId;
  return data.projects.find(project=>project.id===id);
}
function active(data,p) {
  const m=target(data,p)?.memory;
  return m?.enabled && m.text.trim()?m:null;
}
function create({operation,save}) {
  return operation(async (data,id,projectId,change)=>{
    const p=data.profiles.find(x=>x.id===id && !x.archived && x.projectId===projectId);
    if (!p || !projectId) return {ok:false,error:'folder'};
    const project=target(data,p);
    if (!project) return {ok:false,error:'folder'};
    if (change!==undefined) {
      if (!change || change.version!==(project.memory?.version || null)) return {ok:false,error:'memoryChanged'};
      const patch={text:change.text,enabled:change.enabled,version:randomUUID()};
      if (!valid(patch) || patch.enabled && !patch.text.trim()) return {ok:false,error:'invalid'};
      if (patch.text.trim()) project.memory=patch;
      else delete project.memory;
      const saved=await save(data);
      if (!saved.ok) return saved;
    }
    return {ok:true,dir:project.dir,...(project.memory || {enabled:false,text:'',version:null})};
  });
}
module.exports={valid,create,active};
