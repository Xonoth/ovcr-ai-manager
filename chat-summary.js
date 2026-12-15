// Résumé extractif local. Aucun appel de modèle, accès réseau ou lecture de
// fichier supplémentaire. Le compteur estime le texte connu par AI Manager.
const limits=[4000,8000,16000,32000,64000,128000];
const defaultLimit=32000;
const maximum=6000;
const tokens=text=>Math.ceil((text?.length || 0)/4);
const clean=text=>text.replace(/[\x00-\x1f\s]+/g,' ').trim();
const clip=(text,n)=>text.length>n?text.slice(0,n-1).replace(/[\uD800-\uDBFF]$/,'')+'…':text;
function highlights(answer) {
  const lines=answer.split(/^[ \t]*```[^\n]*$/m).filter((_,i)=>!(i%2)).join('\n')
    .split(/\n+|(?<=[.!?])\s+/).map(clean).filter(Boolean);
  if (!lines.length) return 'Réponse composée de code. Voir le message complet.';
  const marked=lines.filter(line=>/\b(test|erreur|fail|décision|choix|attention|reste|todo|prochain|risque|blocage|à faire|vérifi|fichier|modifi|créé|ajout|corrig|fix|next|decision|important)|\.[a-z]{2,5}\b/i.test(line));
  return [...new Set([lines[0],...marked.slice(0,4),lines.at(-1)])].map(s=>clip(s,220)).join(' ');
}
function summarize(t) {
  const old=t.context;
  if (old?.summary && old.through===t.turns.length) return old.summary;
  const first=t.turns[0];
  const parts=['Objectif initial\n'+clip(clean(first.question),550)];
  if (old?.summary) {
    // Conserver les décisions et les dernières étapes du résumé précédent.
    const body=old.summary.startsWith(parts[0]+'\n\n')?old.summary.slice(parts[0].length+2):old.summary;
    const short=body.length>1800?body.slice(0,900)+'\n…\n'+body.slice(-850):body;
    if (short) parts.push('Contexte précédent\n'+short.replace(/^Contexte précédent\n/,''));
  } else if (t.branch?.text) parts.push('Extrait du fil d’origine\n'+t.branch.text.slice(-1100));
  const recent=[];
  let room=maximum-parts.join('\n\n').length-80;
  for (let i=t.turns.length-1;i>=(old?.through || 0) && room>180;i--) {
    const m=t.turns[i];
    const refs=[...new Set([...(m.files||[]),...(m.merge?.files||[]),...(m.actions||[]).map(a=>a.file).filter(Boolean)])];
    const record=[i===0?'Première réponse':'#'+(i+1)+' · '+clip(clean(m.question),310)];
    for (const extra of m.directions || []) if (extra.state==='received') record.push('Précision · '+clip(extra.text,260));
    if (m.answer) record.push(clip(highlights(m.answer),640));
    if (refs.length) record.push('Fichiers · '+clip(refs.join(', '),230));
    if (m.error) record.push('Tour interrompu ou en erreur.');
    const text=clip(record.join('\n'),room);
    recent.unshift(text);
    room-=text.length+2;
  }
  return clip([...parts,...recent].join('\n\n'),maximum);
}
function details(thread,memory) {
  const c=thread?.context;
  const through=c?.through || 0;
  let estimated=tokens(c?.summary || thread?.branch?.text);
  for (const m of thread?.turns.slice(through) || []) {
    estimated+=tokens(m.question)+tokens(m.answer)+(m.extraTokens || 0);
    for (const extra of m.directions || []) if (extra.state==='received') estimated+=tokens(extra.text);
  }
  return {estimated,memory:tokens(memory?.text),threshold:c?.threshold || defaultLimit,
    auto:c?.auto!==false,through,summary:c?.summary || '',pending:!!c?.pending,at:c?.at || null};
}
function valid(c,n) {
  return c===undefined || !!c && typeof c.auto==='boolean' && limits.includes(c.threshold)
    && typeof c.summary==='string' && c.summary.length<=maximum && Number.isInteger(c.through)
    && c.through>=0 && c.through<=n && typeof c.pending==='boolean' && (!c.pending || !!c.summary);
}
function compact(t,summary=summarize(t)) {
  const current=details(t);
  const previous=t.context?.pending?t.context.previous:t.context;
  t.context={auto:current.auto,threshold:current.threshold,summary,through:t.turns.length,pending:true,at:Date.now(),previous};
}
function updatePending(t) {
  if (t.context?.pending && t.context.through<t.turns.length) compact(t);
}
function automatic(t) {
  const c=details(t);
  if (c.auto && !c.pending && t.turns.length>c.through && c.estimated>=c.threshold) compact(t);
}
function create({operation,profile,allowed,personal,read,verify,running,save}) {
  return operation(async(data,id,source,threadId,action)=>{
    const p=profile(data,id);
    if (!allowed(p,source) || !action || typeof action!=='object') return {ok:false,error:'invalid'};
    const pro=personal(p,source),archive=await read(id,pro);
    if (!archive) return {ok:false,error:'unreadable'};
    if (pro) {
      const blocked=await verify(p,archive);
      if (blocked) return {ok:false,error:blocked};
    }
    const t=archive.threads.find(t=>t.id===threadId);
    if (!t || !t.projectId || !t.turns.length || p.projectId!==t.projectId) return {ok:false,error:'invalid'};
    if (running.has(id)) return {ok:false,error:'busy'};
    if (action.last!==t.turns.at(-1).id) return {ok:false,error:'contextChanged'};
    if (action.type==='preview') return {ok:true,text:summarize(t)};
    if (!limits.includes(action.threshold) || typeof action.auto!=='boolean') return {ok:false,error:'invalid'};
    t.context ||= {summary:'',through:0,pending:false};
    t.context.auto=action.auto;
    t.context.threshold=action.threshold;
    if (action.type==='compact') {
      if (typeof action.text!=='string' || !action.text.trim() || action.text.length>maximum || action.text.includes('\0')) return {ok:false,error:'invalid'};
      compact(t,action.text.trim());
    } else if (action.type==='settings') automatic(t);
    else if (action.type==='dismiss' && t.context.pending) {
      t.context=t.context.previous?{...t.context.previous,auto:false,threshold:action.threshold}:
        {auto:false,threshold:action.threshold,summary:'',through:0,pending:false};
    } else return {ok:false,error:'invalid'};
    return save(archive);
  });
}
module.exports={details,automatic,valid,create,tokens,updatePending,summarize};
