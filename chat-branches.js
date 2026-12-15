// Une branche possède son propre fil. La copie de texte ne contient jamais
// les fichiers, permissions, images ni points de restauration du fil d'origine.
const {randomUUID}=require('node:crypto');
const {isId}=require('./chat-runner');
const limit=24000;
const fail=error=>({ok:false,error});
function excerpt(parent,count) {
  let text='',truncated=false;
  for (let i=count-1;i>=0;i--) {
    const turn=parent.turns[i];
    const part='Utilisateur\n'+turn.question+'\n\nAssistant\n'+turn.answer;
    text=part+(text?'\n\n'+text:'');
    if (text.length>limit) {truncated=true;break;}
  }
  if (!truncated && parent.branch?.text) {
    text=parent.branch.text+(text?'\n\n'+text:'');
    truncated=parent.branch.truncated || text.length>limit;
  }
  return {text:text.slice(-limit).replace(/^[\uDC00-\uDFFF]/,''),truncated};
}
function valid(b) {
  return b===undefined || !!b && isId(b.parent) && isId(b.turn) && ['after','retry'].includes(b.kind)
    && Number.isSafeInteger(b.position) && b.position>0 && typeof b.native==='boolean'
    && typeof b.truncated==='boolean' && typeof b.text==='string' && b.text.length<=limit
    && (b.seed===undefined || typeof b.seed==='string' && b.seed.length<=32000);
}
function nativeParent(archive,thread) {
  const b=thread?.branch;
  if (!b?.native || thread.remote || b.kind!=='after') return null;
  const parent=archive.threads.find(t=>t.id===b.parent);
  const last=parent?.turns.at(-1);
  // Ne jamais inclure les messages ajoutés depuis la création du brouillon.
  if (!parent?.remote || parent.projectId!==thread.projectId || last?.id!==b.turn ||
      last.error || excerpt(parent,parent.turns.length).text!==b.text) return null;
  return parent.remote;
}
function start(archive,thread) {
  const b=thread?.branch;
  if (!b || thread.remote) return null;
  const forkFrom=nativeParent(archive,thread);
  return {forkFrom,text:forkFrom?'':b.text,truncated:b.truncated};
}
function view(archive,thread) {
  const b=thread?.branch;
  if (!b) return;
  const parent=archive.threads.find(t=>t.id===b.parent);
  return {...b,parentTitle:parent?.title || null,native:thread.remote?b.native:!!nativeParent(archive,thread)};
}
function createBranches({operation,profile,allowed,read,save,personal,verify,running,validTitle,projectReady,generation}) {
  return operation(async (data,id,source,parentId,turnId,kind,title,native)=>{
    const p=profile(data,id),owner=generation();
    if (!allowed(p,source) || !isId(parentId) || !isId(turnId) || !['after','retry'].includes(kind)
        || !validTitle(title) || typeof native!=='boolean') return fail('invalid');
    if (running.has(id)) return fail('busy');
    const dir=data.projects.find(proj=>proj.id===p.projectId)?.dir;
    if (!dir || !await projectReady(dir)) return fail('folder');
    const pro=personal(p,source),archive=await read(id,pro);
    if (!archive) return fail('unreadable');
    if (pro) {
      const blocked=await verify(p,archive);
      if (blocked) return fail(blocked);
    }
    const parent=archive.threads.find(t=>t.id===parentId);
    if (!parent || parent.projectId && parent.projectId!==p.projectId) return fail('invalid');
    const i=parent.turns.findIndex(t=>t.id===turnId);
    if (i<0) return fail('invalid');
    const turn=parent.turns[i];
    if (kind==='after' && (!turn.answer || turn.error)) return fail('invalid');
    const branch={parent:parentId,turn:turnId,position:i+1,kind,native,...excerpt(parent,i+(kind==='after'?1:0))};
    if (kind==='retry') branch.seed=turn.question;
    const thread={id:randomUUID(),title:title.trim(),projectId:p.projectId,model:parent.model || '',effort:parent.effort || '',
      remote:null,updated:Date.now(),turns:[],branch};
    if (native && !nativeParent(archive,thread)) return fail('branchChanged');
    if (owner!==generation()) return fail('cancelled');
    archive.threads.push(thread);
    const result=await save(archive);
    return result.ok?{ok:true,id:thread.id}:result;
  });
}
module.exports={valid,start,view,createBranches};
