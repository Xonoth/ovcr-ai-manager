// Règles d'AI Manager. Aucune découverte ou exécution implicite de fichiers
// de configuration du dépôt ou des profils des deux CLI.
const {randomUUID,createHash}=require('node:crypto');
const path=require('node:path');
const {checked,member}=require('./code-duo');
const {validName}=require('./chat-context');
const tests=require('./project-tests');
const fail=error=>({ok:false,error});
const digest=s=>createHash('sha256').update(s).digest('hex');
const builtins=new Set('plan review memory context compact git checks auto checkpoints fork retry diff undo rewind mention mcp agents equipe automations model effort permissions new resume status usage help skills hooks'.split(' '));
const events={before:'Avant la demande',changed:'Après modification de fichiers',success:'Après réussite',failure:'Après échec',commit:'Avant un commit'};
const applies=(item,p)=>item.enabled && (item.tool==='both' || item.tool===p.tool);
const safe=(v,n)=>typeof v==='string' && v.length<=n && !/[\x00-\x08\x0b\x0c\x0e-\x1f\u202a-\u202e\u2066-\u2069]/.test(v);
const oneLine=(v,n)=>safe(v,n) && !/[\r\n\t]/.test(v);
const scriptName=s=>typeof s==='string' && /^[a-zA-Z0-9][a-zA-Z0-9:_.-]{0,80}$/.test(s);
const jsFile=s=>validName(s) && /\.(cjs|mjs|js)$/i.test(s);
function fields(item,hook) {
  if (!item || !['both','claude','codex'].includes(item.tool) || typeof item.enabled!=='boolean') return false;
  if (hook) return oneLine(item.name,60) && !!item.name.trim() && typeof item.event==='string' && Object.hasOwn(events,item.event)
    && (item.runner==='npm'?scriptName(item.command):item.runner==='node' && jsFile(item.command));
  return typeof item.name==='string' && /^[a-z][a-z0-9_-]{0,39}$/.test(item.name) && !builtins.has(item.name)
    && oneLine(item.description,200) && safe(item.text,12000) && !!item.text.trim();
}
function valid(data,uuid) {
  const ids=new Set();
  function check(list=[],hook=false) {
    const names=new Set();
    if (!Array.isArray(list) || list.length>(hook?10:60)) return false;
    for (const i of list) {
      if (!fields(i,hook) || !uuid(i.id) || !uuid(i.version) || ids.has(i.id) || names.has(i.name.toLowerCase())) return false;
      if (hook && !/^[0-9a-f]{64}$/.test(i.hash)) return false;
      names.add(i.name.toLowerCase());
      ids.add(i.id);
    }
    return true;
  }
  return check(data.skills) && data.projects.every(proj=>check(proj.skills) && check(proj.hooks,true));
}
function project(data,p) {
  const target=member(data,p.id)?.source || p.projectId;
  return data.projects.find(q=>q.id===target);
}
function available(data,p) {
  const items=new Map();
  for (const skill of [...(data.skills || []),...(project(data,p)?.skills || [])]) {
    if (applies(skill,p)) items.set(skill.name,skill);
  }
  return items;
}
function catalog(data,p) {
  return [...available(data,p).values()].map(({name,description,version})=>({name,description,version}));
}
function resolve(data,p,text,version) {
  const m=text.match(/^\/([a-z][a-z0-9_-]*)(?:\s+([\s\S]*))?$/i);
  const skill=m && available(data,p).get(m[1].toLowerCase());
  if (!skill || skill.version!==version) return fail('skillChanged');
  const args=(m[2] || '').trim();
  const tokens=skill.text.match(/\$ARGUMENTS\b/g);
  if (tokens && tokens.length*args.length>32000) return fail('skillLength');
  const prompt=tokens?skill.text.replace(/\$ARGUMENTS\b/g,()=>args):skill.text+(args?'\n\n'+args:'');
  if (prompt.length>32000 || !prompt.trim()) return fail('skillLength');
  return {ok:true,name:skill.name,prompt,description:skill.description};
}
async function scripts(dir) {
  const file=await checked(dir,'package.json').catch(()=>null);
  if (!file || file.bytes.length>1024*1024) return {};
  try {
    const value=JSON.parse(file.bytes.toString().replace(/^\uFEFF/,'')).scripts;
    return value && typeof value==='object' && !Array.isArray(value)?value:{};
  } catch {return {};}
}
async function resolveHook(dir,spec) {
  const runtime=spec.runner==='node'?{node:await tests.executable(dir,['node'])}:await tests.npmRuntime(dir);
  if (!runtime?.node) return;
  const {command}=spec;
  let args,label,detail,hash;
  if (spec.runner==='node') {
    const file=await checked(dir,command).catch(()=>null);
    if (!file || file.bytes.length>1024*1024) return;
    label='node ./'+command;
    args=[path.join(dir,command)];
    detail=label;
    hash=file.hash;
  } else {
    const manifest=await scripts(dir);
    if (!Object.hasOwn(manifest,command) || typeof manifest[command]!=='string' || !manifest[command].trim()) return;
    const steps=['pre'+command,command,'post'+command].filter(k=>Object.hasOwn(manifest,k));
    if (steps.some(k=>!oneLine(manifest[k],1200))) return;
    label='npm run '+command;
    detail=label+'\n'+steps.map(k=>k+' → '+manifest[k]).join('\n');
    if (detail.length>1800) return;
    args=[runtime.cli,'run',command];
    hash=digest(detail);
  }
  return {id:'hook',exe:runtime.node,args,label,detail,hash:digest(JSON.stringify([hash,runtime,label]))};
}
function create({operation,save,projectReady}) {
  return operation(async(data,id,projectId,change)=>{
    const p=data.profiles.find(q=>q.id===id && !q.archived && q.projectId===projectId);
    if (!p) return fail('folder');
    const target=project(data,p);
    const duo=!!member(data,id);
    if (change!==undefined) {
      if (!change || !['skill','hook'].includes(change.kind) || !['save','remove','toggle'].includes(change.action)) return fail('invalid');
      const hook=change.kind==='hook',prop=hook?'hooks':'skills';
      if (hook && (change.global || duo) || typeof change.global!=='boolean') return fail('invalid');
      const holder=change.global?data:target;
      if (!holder) return fail('folder');
      const list=holder[prop] ||= [];
      const old=list.find(entry=>entry.id===change.id);
      if (old?old.version!==change.version:change.id!==undefined || change.action!=='save') return fail('ruleChanged');
      if (change.action==='remove') list.splice(list.indexOf(old),1);
      else {
        const input=change.action==='toggle'?{...old,enabled:!old.enabled}:change.value;
        if (!fields(input,hook)) return fail('ruleInvalid');
        const {name,enabled,tool,description,text,runner,command,event}=input;
        if (list.some(i=>i!==old && i.name.toLowerCase()===name.toLowerCase())) return fail('ruleDuplicate');
        if (!old && list.length>=(hook?10:60)) return fail('limit');
        const entry={id:old?.id || randomUUID(),version:randomUUID(),name,enabled,tool};
        if (hook) {
          Object.assign(entry,{runner,command,event});
          if (change.action==='toggle' && !enabled) entry.hash=old.hash;
          else {
            if (!await projectReady(target.dir)) return fail('folder');
            const spec=await resolveHook(target.dir,entry);
            if (!spec) return fail('hookMissing');
            if (change.action==='toggle' && old.hash!==spec.hash) return fail('hookChanged');
            entry.hash=spec.hash;
          }
        } else Object.assign(entry,{description,text});
        if (old) list[list.indexOf(old)]=entry;
        else list.push(entry);
      }
      const result=await save(data);
      if (!result.ok) return result;
    }
    const manifest=target && !duo && await projectReady(target.dir)?await scripts(target.dir):{};
    return {ok:true,dir:target?.dir,duo,skills:[...(target?.skills || []).map(s=>({...s,global:false})),
      ...(data.skills || []).map(s=>({...s,global:true}))],catalog:catalog(data,p),
      hooks:duo?[]:target?.hooks || [],scripts:Object.keys(manifest).filter(scriptName).sort().slice(0,200)};
  });
}
async function prepare(data,p,commit=false) {
  if (member(data,p.id)) return {ok:true,list:[]};
  const target=project(data,p),list=[];
  for (const hook of target?.hooks || []) {
    if (!applies(hook,p) || (hook.event==='commit')!==commit) continue;
    const command=await resolveHook(target.dir,hook);
    if (!command || command.hash!==hook.hash) return fail('hookChanged');
    list.push({...hook,spec:command});
  }
  const detail=list.length?'\n\nHooks du projet · exécution locale avec vos droits Windows. Vérifiez le projet et les dépendances.\n\n'+
    list.map(h=>events[h.event]+' · '+h.name+'\n'+h.spec.detail).join('\n\n'):'';
  // La version change aussi lors d'une réactivation ou d'un changement d'événement.
  const key=list.length?digest(JSON.stringify(list.map(h=>[h.id,h.version,h.event,h.tool,h.spec.hash]))):null;
  return {ok:true,list,detail,key};
}
async function run(hooks,event,dir,tool,signal,valid,report,allowed=()=>true) {
  for (const hook of hooks.list.filter(h=>h.event===event)) {
    if (signal.aborted) return 'cancelled';
    const item={name:hook.name,event,label:hook.spec.label,status:'running'};
    report(item);
    try {
      const current=await valid() && await resolveHook(dir,hook);
      if (!allowed()) item.status='teamAccessRevoked';
      else if (!current || current.hash!==hook.hash) item.status='hookChanged';
      else if (signal.aborted) item.status='cancelled';
      else {
        const result=await tests.run(dir,current,signal,60000,{AI_MANAGER_EVENT:event,AI_MANAGER_PROVIDER:tool});
        item.status=result.error==='testTimeout'?'hookTimeout':result.error==='cancelled'?'cancelled':result.error?'hookFailed':'ok';
        item.ms=result.ms;
        item.code=result.code;
        item.log=result.log.slice(-1800);
      }
    } catch {item.status='hookFailed';}
    report(item);
    if (item.status!=='ok') return item.status;
  }
}
module.exports={valid,catalog,resolve,create,prepare,run};
