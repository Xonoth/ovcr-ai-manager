// Les autorisations viennent uniquement du registre chiffré du projet.
// Les messages et les journaux des agents ne peuvent pas les rétablir.
const fs=require('node:fs/promises');
const {createHash}=require('node:crypto');
const hash=s=>typeof s==='string' && /^[a-f0-9]{64}$/.test(s);

function valid(entries,uuid) {
  return entries===undefined || Array.isArray(entries) && entries.every(e=>e && uuid(e.thread) &&
    hash(e.scope) && typeof e.preferMxc==='boolean' &&
    (e.project===undefined || typeof e.project==='boolean') && (e.attachments===undefined || typeof e.attachments==='boolean') &&
    (e.hooks===undefined || hash(e.hooks)) && (e.checks===undefined || require('./chat-checks').valid(e.checks) &&
      hash(e.checks.signature) && (e.checks.runner?hash(e.checks.key):e.checks.key==='')) &&
    Array.isArray(e.profiles) && e.profiles.length>=2 && e.profiles.length<=5 && e.profiles.every(uuid)) &&
    new Set(entries.map(e=>e.thread)).size===entries.length;
}
// Les droits de la scène, du lancement des logiciels et du projet sont indépendants.
function validStudio(entries,uuid) {
  return entries===undefined || Array.isArray(entries) && entries.every(e=>e && uuid(e.thread) &&
    hash(e.scope) && hash(e.installation) && hash(e.scene) && typeof e.label==='string' && e.label.length<=360 &&
    typeof e.temporary==='boolean' && Array.isArray(e.profiles) && e.profiles.length>=2 &&
    e.profiles.length<=5 && e.profiles.every(uuid)) && new Set(entries.map(e=>e.thread)).size===entries.length;
}
function removeStudio(project,id) {
  if (!project?.studioEdits?.some(e=>e.thread===id)) return false;
  project.studioEdits=project.studioEdits.filter(e=>e.thread!==id);
  if (!project.studioEdits.length) delete project.studioEdits;
  return true;
}
const seats=squad=>[squad.leader,...squad.members];
function describe(squad) {
  return seats(squad).map(m=>'@'+m.alias+' · '+(m.tool==='codex'?'Codex':'Claude Code')+' · '+m.name);
}
async function scope(project,thread,paths) {
  if (!project || !thread?.squad || thread.projectId!==project.id) return null;
  const stat=await fs.lstat(project.dir,{bigint:true}).catch(()=>null);
  if (!stat?.isDirectory() || stat.isSymbolicLink()) return null;
  const roster=seats(thread.squad).map(m=>[m.id,m.tool,paths[m.tool]]);
  const memory=project.memory;
  // Une suppression suivie de la création d'un autre dossier au même chemin
  // exige un nouvel accord. Une modification ordinaire des fichiers est admise.
  return createHash('sha256').update(JSON.stringify(['team-edits-v1',project.id,project.dir,
    String(stat.dev),String(stat.ino),String(stat.birthtimeNs),thread.id,roster,thread.squad.worktrees,
    memory?.enabled && memory.text.trim()?memory.version:null])).digest('hex');
}
function find(project,thread) {
  return project?.teamEdits?.find(e=>e.thread===thread.id);
}
function remove(project,entry) {
  if (!entry) return false;
  project.teamEdits=project.teamEdits.filter(e=>e!==entry);
  if (!project.teamEdits.length) delete project.teamEdits;
  return true;
}
function grant(project,thread,key,preferMxc,choices) {
  const previous=find(project,thread);
  // L'ancien bouton individuel ne change que le droit de modifier le projet.
  choices ||= {...(previous?.scope===key?previous:{}),project:true};
  remove(project,previous);
  if (!choices.project && !choices.attachments && !choices.hooks && !choices.checks) return;
  (project.teamEdits ||= []).push({thread:thread.id,scope:key,preferMxc:preferMxc===true,project:choices.project,
    ...(choices.attachments?{attachments:true}:{}),...(choices.hooks?{hooks:choices.hooks}:{}),
    ...(choices.checks?{checks:choices.checks}:{}),
    profiles:seats(thread.squad).map(m=>m.id)});
}
function revokeProject(project,thread) {
  const entry=find(project,thread);
  if (entry?.attachments || entry?.hooks || entry?.checks) entry.project=false;
  else remove(project,entry);
}
function clearProfile(data,id) {
  let changed=false;
  for (const project of data.projects) {
    if (project.scriptGrants?.some(g=>g.profiles.includes(id))) {
      project.scriptGrants=project.scriptGrants.filter(g=>!g.profiles.includes(id));
      if (!project.scriptGrants.length) delete project.scriptGrants;
      changed=true;
    }
    for (const entry of project.studioEdits || []) if (entry.profiles.includes(id)) {
      removeStudio(project,entry.thread);
      changed=true;
    }
    for (const entry of project.teamEdits || []) {
      if (entry.profiles.includes(id)) {
        remove(project,entry);
        changed=true;
      } else if (entry.checks?.reviewer===id) {
        delete entry.checks;
        changed=true;
      }
    }
  }
  return changed;
}
module.exports={valid,scope,find,remove,grant,revokeProject,clearProfile,describe,validStudio,removeStudio};
