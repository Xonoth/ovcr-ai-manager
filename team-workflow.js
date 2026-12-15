// Les dépendances portent sur des identifiants durables. Le modèle ne choisit
// ni les profils autorisés, ni les réservations, ni le nombre de relances.
const {goodPath}=require('./code-duo');
const validName=name=>goodPath(name) && name.length<=480;
const {randomUUID}=require('node:crypto');
const fail=error=>({ok:false,error});
function graph(tasks) {
  const ids=new Map(tasks.map(t=>[t.id,t]));
  const seen=new Set(),pending=new Set();
  function visit(t) {
    if (!t || pending.has(t.id)) return false;
    if (seen.has(t.id)) return true;
    pending.add(t.id);
    const ok=(t.after || []).every(id=>visit(ids.get(id)));
    pending.delete(t.id);
    seen.add(t.id);
    return ok;
  }
  return tasks.every(t=>Array.isArray(t.after || []) && (!t.after || t.after.length<=29 &&
    new Set(t.after).size===t.after.length && t.after.every(id=>typeof id==='string')) &&
    Array.isArray(t.files || []) && (!t.files || t.files.length<=8 && t.files.every(validName) &&
    new Set(t.files.map(f=>f.toLowerCase())).size===t.files.length) && visit(t));
}
function ready(tasks) {
  const done=new Set(tasks.filter(t=>t.state==='done').map(t=>t.id));
  return tasks.filter(t=>t.state==='todo' && (t.after || []).every(id=>done.has(id)));
}
const words=s=>new Set(s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').match(/[a-z0-9]{3,}/g) || []);
function match(t,m) {
  const tags=words(m.hint+' '+m.name),goal=words(t.title+' '+(t.files || []).join(' '));
  const quota=Math.max(0,...(m.usage || []).map(x=>Number(x.percent)||0));
  return [...tags].filter(w=>goal.has(w)).length*150-quota;
}
function assign(squad,available,policy) {
  if (!policy || ![1,2,3,6].includes(policy.rounds) || typeof policy.rebalance!=='boolean') return fail('invalid');
  const tasks=squad.workspace?.tasks || [];
  const candidates=ready(tasks).filter(t=>t.alias!=='Coordination');
  if (!candidates.length) return fail('noReady');
  const locks=new Map(),assignments=new Map();
  // Priorité aux responsables nommés avant les affectations libres.
  for (const t of candidates.sort((a,b)=>Number(a.alias==='Auto')-Number(b.alias==='Auto'))) {
    const named=available.find(m=>m.alias===t.alias);
    if (named && assignments.has(named.role) || !named && t.alias!=='Auto' && !policy.rebalance) continue;
    if (t.files?.some(f=>locks.has(f.toLowerCase()))) continue;
    const best=named || available.filter(m=>!assignments.has(m.role)).sort((a,b)=>match(t,b)-match(t,a))[0];
    if (!best) continue;
    assignments.set(best.role,t);
    for (const f of t.files || []) locks.set(f.toLowerCase(),best.role);
  }
  return assignments.size?{ok:true,assignments,locks}:fail('teamPaused');
}
function prepare(crew,policy,chain) {
  const plan=assign(crew.squad,crew.peers.map(p=>p.seat),policy);
  if (!plan.ok) return plan;
  const round=(chain?.round || 0)+1;
  crew.board.workflow={id:chain?.id || randomUUID(),round,rounds:policy.rounds,rebalance:policy.rebalance};
  crew.routing.smart=false;
  crew.routing.all=true;
  const skip=require('./persistent-crew').exclude;
  for (const peer of [...crew.peers]) {
    const task=plan.assignments.get(peer.seat.role);
    if (!task) {skip(crew,peer,'Aucune tâche disponible pour ce lot');continue;}
    const member=crew.board.members.find(m=>m.role===peer.seat.role);
    member.assignment={id:task.id,title:task.title,files:task.files || [],requested:task.alias};
  }
  const lines=crew.board.members.slice(1).map(m=>'@'+m.alias+' · '+m.assignment.title+
    (m.assignment.files.length?'\nFichiers réservés · '+m.assignment.files.join(', '):''));
  crew.detail+='\n\nTableau · lot '+round+'/'+policy.rounds+'\n'+lines.join('\n')+
    (policy.rebalance?'\nRéaffectation autorisée pour les responsables indisponibles.':'')+
    (policy.rounds>1?'\nAprès chaque fusion réussie sans conflit et les contrôles choisis, les tâches sont marquées terminées et le lot suivant peut partir automatiquement.':'\nUn lot, résultats à valider.');
  return plan;
}
function resolve(work,member,turn) {
  const t=work.tasks.find(task=>task.id===member.assignment.id);
  if (!t) return;
  const ok=member.state==='done' && !turn.error && turn.merge?.ok && !turn.merge.conflicts &&
    !turn.merge.skipped && !turn.checks?.error && !turn.checks?.skipped;
  t.state=ok?(turn.crew.workflow.rounds===1?'review':'done'):'blocked';
  t.alias=member.alias;
}
function schema(members) {
  const properties={title:{type:'string'},alias:{type:'string',enum:['Auto',...members.map(m=>m.alias)]},
    after:{type:'array',items:{type:'integer'}},files:{type:'array',items:{type:'string'}}};
  return {type:'object',additionalProperties:false,required:['tasks'],properties:{tasks:{type:'array',
    items:{type:'object',additionalProperties:false,required:Object.keys(properties),properties}}}};
}
function proposal(answer,squad) {
  if (typeof answer!=='string' || answer.length>64000) return;
  let items;
  try {items=JSON.parse(answer)?.tasks;} catch {return;}
  if (!Array.isArray(items) || !items.length || items.length>12) return;
  const tasks=[];
  for (const item of items) {
    if (!Array.isArray(item?.after) || item.after.length>tasks.length ||
        item.after.some(n=>!Number.isInteger(n) || n<1 || n>tasks.length) ||
        !Array.isArray(item.files) || item.files.length>8 || !item.files.every(validName) ||
        item.alias!=='Auto' && !squad.members.some(m=>m.alias===item.alias)) return;
    tasks.push({id:randomUUID(),title:item.title,alias:item.alias,state:'todo',
      after:item.after.map(n=>tasks[n-1].id),files:item.files});
  }
  return require('./persistent-crew').workspace(squad,{tasks,decisions:'',notes:{}})?.tasks;
}
module.exports={graph,ready,assign,prepare,resolve,schema,proposal};
