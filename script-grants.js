// Accords pour local_run en équipe persistante. L'identité du fil et les
// empreintes viennent du processus principal et jamais des arguments MCP.
const {randomUUID,createHash}=require('node:crypto');
const software=require('./local-software');
const edits=require('./team-edits');
const scriptable=e=>['blender','node','python'].includes(e.kind);
const fail=error=>({ok:false,error});
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const hash=s=>typeof s==='string' && /^[a-f0-9]{64}$/.test(s);
function valid(list,uuid) {
  return list===undefined || Array.isArray(list) && list.every(g=>g && uuid(g.id) && uuid(g.thread) &&
    hash(g.scope) && hash(g.installation) && Array.isArray(g.profiles) && g.profiles.length>=2 &&
    g.profiles.length<=5 && g.profiles.every(uuid) && (g.path===null?g.signature===null:
      typeof g.path==='string' && g.path.length>0 && g.path.length<=240 && hash(g.signature))) &&
    new Set(list.map(g=>g.id)).size===list.length;
}
function remove(project,thread,match=()=>true) {
  if (!project?.scriptGrants) return [];
  const deleted=project.scriptGrants.filter(g=>g.thread===thread.id && match(g));
  project.scriptGrants=project.scriptGrants.filter(g=>!deleted.includes(g));
  if (!project.scriptGrants.length) delete project.scriptGrants;
  return deleted;
}
function assign(project,thread,scope,installation,path=null,signature=null) {
  // Un accès global à cet interpréteur remplace les accords plus étroits.
  remove(project,thread,g=>g.installation===installation && (path===null || g.path===path || g.scope!==scope));
  const {leader,members}=thread.squad;
  const grant={id:randomUUID(),thread:thread.id,profiles:[leader,...members].map(m=>m.id),scope,installation,path,signature};
  (project.scriptGrants ||= []).push(grant);
  return grant;
}
function view(project,thread,scope) {
  if (!project) return [];
  const full=software.conversation(project,thread);
  const items=software.describe(project,(project.software || []).filter(e=>e.shared && scriptable(e)));
  const included=new Set(software.describe(project,full).map(e=>e.key));
  return items.map(e=>({...e,included:included.has(e.key),
    grants:(project.scriptGrants || []).filter(g=>g.thread===thread.id && g.installation===e.key)
      .map(g=>({id:g.id,path:g.path,active:!!scope && g.scope===scope}))}));
}
function create({operation,decision,running,confirm,generation,cliPaths,projectReady,save}) {
  const scope=async(project,thread)=>edits.scope(project,thread,await cliPaths());
  const crew=thread=>({title:thread.title,roster:edits.describe(thread.squad)});
  async function change(data,project,thread,action) {
    if (action.revoke!==undefined) {
      if (typeof action.revoke!=='string') return fail('invalid');
      const deleted=remove(project,thread,g=>action.revoke==='all' || action.revoke===g.id);
      if (!deleted.length) return fail('invalid');
      const result=await save(data);
      const task=running.get(thread.squad.leader.id);
      if (result.ok && task?.threadId===thread.id) {
        for (const g of deleted) (task.revokedScripts ||= new Set()).add(g.id);
      }
      return result;
    }
    const owner=generation();
    const available=(project.software || []).filter(e=>scriptable(e) && !software.conversation(project,thread).includes(e));
    const selected=await software.selectMission(project.id,available,action.keys);
    if (!selected.ok) return selected;
    const key=await scope(project,thread);
    if (!key) return fail('folder');
    const result=await confirm({action:'scriptGrant',name:thread.squad.leader.name,dir:project.dir,
      crew:crew(thread),detail:selected.files.join('\n')});
    if (result?.approveScripts!=='program' || owner!==generation()) return fail('cancelled');
    if (!await projectReady(project.dir) || key!==await scope(project,thread)) return fail('folder');
    const checked=await software.selectMission(project.id,available,action.keys);
    if (!checked.ok) return checked;
    if (owner!==generation()) return fail('cancelled');
    for (const installation of action.keys) assign(project,thread,key,installation);
    return save(data);
  }
  // Trois temps : contrôle, question, enregistrement. La question est posée hors
  // du verrou et les demandes des agents se suivent. Tout est contrôlé à nouveau
  // sur des données relues avant d'enregistrer l'accord. L'exécution du programme
  // a lieu ensuite dans la copie propre au participant.
  async function examine(data,thread,request) {
    const {entry,input,hashes,alive}=request;
    const id=thread?.squad?.leader.id,task=running.get(id);
    const project=data.projects.find(p=>p.id===thread?.projectId);
    if (!project || !task?.crew || task.threadId!==thread.id || !alive() ||
        !data.profiles.some(p=>p.id===id && !p.archived && p.projectId===project.id)) return fail('cancelled');
    const registered=project.software?.find(e=>e.shared && scriptable(e) && e.kind===entry.kind && e.file===entry.file && e.hash===entry.hash);
    if (!registered || !input.script) return fail('denied');
    const [program]=software.describe(project,[registered]);
    const key=await scope(project,thread);
    if (!key || !alive()) return fail('cancelled');
    const signature=digest([input.script,hashes,input.args || [],input.scene || '',input.render || '',input.save || '']);
    const found=project.scriptGrants?.find(g=>g.thread===thread.id && g.scope===key &&
      g.installation===program.key && (g.path===null || g.path===input.script && g.signature===signature));
    const approved=g=>({ok:true,grant:g.path===null?'program':'script',current:()=>!task.revokedScripts?.has(g.id)});
    if (found) return approved(found);
    return {ok:true,ask:true,project,program,key,signature,approved};
  }
  const check=operation(examine,{background:true});
  const record=operation(async(data,thread,request,asked,kind)=>{
    try {await request.verify();} catch {return fail('changed');}
    const now=await examine(data,thread,request);
    if (!now.ok || !now.ask) return now;
    if (!request.alive() || now.key!==asked.key || now.program.key!==asked.program.key || now.signature!==asked.signature) return fail('cancelled');
    const grant=kind==='program'?assign(now.project,thread,now.key,now.program.key):
      assign(now.project,thread,now.key,now.program.key,request.input.script,now.signature);
    const result=await save(data);
    return result.ok?now.approved(grant):fail('scriptStorage');
  },{background:true});
  const permit=decision(async(thread,request)=>{
    const {dir,actor,input,alive,prompt}=request;
    const asked=await check(thread,request);
    if (!asked.ok || !asked.ask) return asked;
    prompt();
    const choice=await confirm({action:'scriptRun',name:actor,dir,exe:asked.program.file,method:asked.program.label,
      crew:crew(thread),detail:JSON.stringify(input,null,2)});
    if (!alive()) return fail('cancelled');
    if (choice===true) return {ok:true};
    if (!['script','program'].includes(choice?.approveScripts)) return fail('denied');
    return record(thread,request,asked,choice.approveScripts);
  });
  return {change,permit};
}
module.exports={valid,view,remove,create,assign};
