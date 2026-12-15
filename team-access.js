// Une seule sélection par installation. Les identifiants sont vérifiés dans
// le catalogue du projet. Les droits ne sont enregistrés qu’après accord natif.
const software=require('./local-software');
const scripts=require('./script-grants');
const edits=require('./team-edits');
const checks=require('./chat-checks');
const rules=require('./studio-rules');
const fail=error=>({ok:false,error});
const token=k=>typeof k==='string' && /^[a-f0-9]{64}$/.test(k);
const lists=['programs','scripts','once','keep'];
function valid(value,creating) {
  if (!value || typeof value!=='object' || Array.isArray(value) ||
      Object.keys(value).some(k=>!['project','studio','attachments','hooks','checks',...lists].includes(k)) ||
      value.attachments!==undefined && typeof value.attachments!=='boolean' ||
      value.hooks!=null && !token(value.hooks) ||
      value.checks!=null && (!checks.valid(value.checks) ||
        Object.keys(value.checks).some(k=>!['runner','reviewer','retries','key'].includes(k)) ||
        !(value.checks.runner?token(value.checks.key):value.checks.key==='')) ||
      typeof value.project!=='boolean' || !(value.studio===null || token(value.studio) || !creating && value.studio==='keep') ||
      lists.some(k=>!Array.isArray(value[k]) || value[k].length>12 || !value[k].every(token))) return false;
  const keys=lists.flatMap(k=>value[k]);
  return keys.length<=12 && new Set(keys).size===keys.length && !(creating?value.keep:value.once).length;
}
function settings({runner,retries,reviewer}) {
  return {runner,retries,reviewer};
}
async function prepare(project,thread,value,scope,blender,creating,{data,p,quality,plan,hooks}) {
  if (!scope || !valid(value,creating)) return fail('invalid');
  const keys=lists.flatMap(k=>value[k]);
  const selected=keys.length?await software.selectMission(project.id,project.software || [],keys):{ok:true,entries:[]};
  if (!selected.ok) return selected;
  const items=software.describe(project,selected.entries);
  const modes=Object.fromEntries(lists.map(mode=>[mode,selected.entries.filter((_,i)=>value[mode].includes(items[i].key))]));
  if (modes.scripts.some(e=>!['node','python','blender'].includes(e.kind))) return fail('invalid');
  const saved=scripts.view(project,thread,scope);
  if (value.keep.some(key=>!saved.some(e=>e.key===key && e.grants.some(g=>g.active && g.path)))) return fail('softwareRefresh');
  const scene=value.studio && value.studio!=='keep'?await blender.binding(project,thread):null;
  if (value.studio==='keep') {
    if (!project.studioEdits?.some(e=>e.thread===thread.id)) return fail('studioWaiting');
  } else if (value.studio && (scene?.s.temporary!==value.studio || scene.scope!==scope)) return fail('studioWaiting');
  const lines=['Modifications du projet · '+(value.project?'pour les envois du fil':'confirmation à chaque envoi')];
  if (value.attachments) lines.push('Pièces jointes · les fichiers et images joints aux messages, y compris ceux en file, pourront être transmis aux modèles sans nouvel accord.');
  if (value.hooks) {
    const active=hooks?.key?hooks:await rules.prepare(data,p);
    if (!active.ok) return active;
    if (active.key!==value.hooks) return fail('teamAccessChanged');
    lines.push('Hooks autorisés pour le fil · uniquement cette configuration.'+active.detail);
  }
  if (value.checks) {
    plan ||= await quality.prepare(data,p,project.dir,settings(value.checks));
    if (!plan.ok) return plan;
    if (plan.key!==value.checks.key) return fail('teamAccessChanged');
    lines.push('Vérifications autorisées pour le fil · après chaque fusion réussie. Le code testé et ses dépendances peuvent évoluer.\n'+
      plan.detail.split('\n').slice(1).join('\n').trim());
  }
  if (scene) lines.push('Blender Studio · '+scene.identity.label+' · '+(scene.identity.temporary?'jusqu’à déconnexion':'pour cette scène du fichier')+
    '\nCréation, modification, copies, rendus et exports GLB. '+scene.s.entry.file);
  else lines.push('Blender Studio · '+(value.studio?'accord mémorisé conservé':'confirmation à chaque action'));
  const labels={programs:'Logiciel et scripts pour le fil',scripts:'Scripts seuls pour le fil',once:'Premier tour seulement',keep:'Scripts individuels conservés'};
  for (const mode of lists) for (const e of items.filter(x=>value[mode].includes(x.key))) {
    lines.push(labels[mode]+' · '+e.label+(e.kind==='git'?' (lecture seule)':'')+'\n'+e.file);
  }
  if (keys.length) lines.push('Les programmes et scripts, y compris les nouveaux scripts autorisés, utilisent vos droits Windows et peuvent accéder au réseau et à vos fichiers hors du projet. Les sorties sont partagées avec les agents.');
  if (value.project) lines.push('Les agents peuvent modifier et supprimer des fichiers dans leurs copies. Les changements sans conflit sont intégrés au projet après sauvegarde. Tout accès supplémentaire reste soumis à confirmation.');
  lines.push('Les accords du fil concernent tous ses membres et persistent après redémarrage. Retirez-les dans Équipe persistante → Gérer les autorisations.');
  return {ok:true,detail:lines.join('\n'),modes,scene,scope,value,signature:plan?.signature};
}
function apply(project,thread,plan,blender,preferMxc) {
  const {value,scope,modes,scene}=plan;
  if (scene && !blender.grant(project,thread,scene)) return false;
  if (!value.studio) edits.removeStudio(project,thread.id);
  edits.grant(project,thread,scope,preferMxc,{...value,checks:value.checks && {...value.checks,signature:plan.signature}});
  scripts.remove(project,thread,g=>!value.keep.includes(g.installation) || g.scope!==scope);
  for (const key of value.scripts) scripts.assign(project,thread,scope,key);
  software.setConversation(project,thread,modes.programs);
  return true;
}
module.exports={valid,prepare,apply,settings};
