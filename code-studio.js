// État enregistré avec les profils dans code-space.dat. Les tâches ne sont
// exécutées que par le processus principal, jamais par un minuteur de la page.
const {randomUUID} = require('node:crypto');
const {endpoint,discover,safeTool} = require('./studio-mcp');
const {validModel,validEffort} = require('./chat-probe');
const {member} = require('./code-duo');
const fail = error=>({ok:false,error});
const nameOK = name=>typeof name==='string' && name.trim()===name && name.length>0 && name.length<=60
  && !/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(name);
const validSpec = spec=>spec && nameOK(spec.name) && typeof spec.prompt==='string' && spec.prompt.trim().length
  && spec.prompt.length<=1800 && !/[\x00\u202a-\u202e\u2066-\u2069]/.test(spec.prompt)
  && ['once','daily','weekly'].includes(spec.frequency) && Number.isSafeInteger(spec.next)
  && spec.next>0 && spec.next<8640000000000000 && (spec.model==='' || validModel(spec.model))
  && (spec.effort==='' || validEffort(spec.effort));
function nextTime(task,now) {
  if (task.frequency==='once') return null;
  const next = new Date(task.next);
  const days = task.frequency==='daily'?1:7;
  while (next.getTime()<=now) next.setDate(next.getDate()+days);
  return next.getTime();
}
function pause(data,id) {
  for (const task of data.tasks || []) if (task.owner===id) task.enabled=false;
}
function validStudio(data,uuid) {
  const {servers=[],tasks=[]} = data;
  const exists = id=>data.profiles.some(p=>p.id===id);
  return Array.isArray(servers) && Array.isArray(tasks)
    && servers.every(s=>s && uuid(s.id) && exists(s.owner) && ['api','subscription'].includes(s.source)
      && nameOK(s.name) && endpoint(s.url)===s.url && Array.isArray(s.tools) && s.tools.every(x=>safeTool(x.name)))
    && tasks.every(t=>validSpec(t) && uuid(t.id) && exists(t.owner) && data.projects.some(p=>p.id===t.projectId)
      && typeof t.enabled==='boolean' && typeof t.exe==='string' && Array.isArray(t.runs));
}
function selectedServer(data,id,source,choice,mode,approve) {
  if (!choice || mode!=='chat' || !Array.isArray(choice.tools) || !choice.tools.length || choice.tools.length>12) return null;
  const server = data.servers?.find(x=>x.owner===id && x.source===source && x.id===choice.id);
  if (!server || !choice.tools.every(name=>server.tools.some(t=>t.name===name))) return null;
  return {name:server.name,url:server.url,tools:[...new Set(choice.tools)],approve:(name,detail)=>approve(server,name,detail)};
}
function createStudio({operation,save,confirm,context,projectReady,allowed,running,generation,sendTask,now=Date.now}) {
  const inFlight = new Set();
  const profile = (data,id)=>data.profiles.find(p=>p.id===id && !p.archived);
  const get = operation(async (data,id,source='subscription')=>{
    if (!allowed(profile(data,id),source)) return fail('invalid');
    const servers = (data.servers || []).filter(s=>s.owner===id && s.source===source);
    const tasks = source==='api'?[]:(data.tasks || []).filter(t=>t.owner===id).map(task=>({
      id:task.id,name:task.name,prompt:task.prompt,projectId:task.projectId,next:task.next,enabled:task.enabled,
      frequency:task.frequency,model:task.model,effort:task.effort,
      runs:task.runs.map(r=>r.status==='running' && !inFlight.has(r.id)?{...r,status:'interrupted'}:r)
    }));
    return {ok:true,servers,tasks};
  });
  const server = operation(async (data,id,source,action,spec)=>{
    const owner = generation(), p = profile(data,id);
    if (!allowed(p,source) || !spec || !['add','refresh','remove'].includes(action)) return fail('invalid');
    if (running.has(id)) return fail('busy');
    const items = data.servers ||= [];
    const existing = action!=='add' && items.find(x=>x.owner===id && x.source===source && x.id===spec.id);
    if (action!=='add' && !existing) return fail('invalid');
    if (action==='remove') {
      data.servers = items.filter(s=>s!==existing);
      return save(data);
    }
    const url = existing?.url || endpoint(spec.url), name = existing?.name || spec.name;
    if (!url || !nameOK(name)) return fail('endpoint');
    if (!existing && items.some(s=>s.owner===id && s.source===source && (s.name===name || s.url===url))) return fail('duplicate');
    if (!existing && items.filter(x=>x.owner===id).length>=12) return fail('limit');
    if (!await confirm({action:'connectMcp',name:p.name,tool:p.tool,url,server:name}) || generation()!==owner) return fail('cancelled');
    let tools;
    try { tools = await discover(url); } catch { return fail('mcp'); }
    if (generation()!==owner) return fail('cancelled');
    if (existing) existing.tools = tools;
    else items.push({id:randomUUID(),owner:id,source,url,name,tools});
    return save(data);
  });

  // Appelée après la sauvegarde du tour dans l'historique du chat.
  const complete = operation(async (data,taskId,runId,threadId,error)=>{
    inFlight.delete(runId);
    const task = data.tasks?.find(t=>t.id===taskId);
    const run = task?.runs.find(r=>r.id===runId);
    if (!run) return fail('invalid');
    run.status = error || 'done';
    run.threadId = threadId;
    if (['auth','accountChanged','signedOut'].includes(error)) task.enabled = false;
    return save(data);
  },{background:true});
  async function execute(data,t,manual) {
    const at = now(), owner = generation(), runTime = t.next;
    const run = {id:randomUUID(),at,status:'running'};
    if (!manual) {
      const next = nextTime(t,at);
      if (next) t.next=next;
      else t.enabled=false;
      if (at-runTime>90000) run.status='missed';
    }
    t.runs.unshift(run);
    t.runs.length = Math.min(t.runs.length,8);
    // Réserver l'échéance sur disque avant de lancer un CLI.
    const claimed = await save(data);
    if (!claimed.ok || run.status==='missed') return claimed;
    if (owner!==generation()) return fail('cancelled');
    if (profile(data,t.owner)?.projectId!==t.projectId || member(data,t.owner)) {
      run.status='scheduleProject';
      return save(data);
    }
    inFlight.add(run.id);
    let result;
    try {
      result = await sendTask(data,t,(threadId,error)=>complete(t.id,run.id,threadId,error));
    } catch {result = fail('storage');}
    if (!result.ok) {
      inFlight.delete(run.id);
      run.status=result.error;
      if (['auth','signedOut','accountChanged','approval','missing'].includes(result.error)) t.enabled=false;
      await save(data);
    }
    return result;
  }

  const task = operation(async (data,id,action,spec)=>{
    const owner = generation(), p = profile(data,id);
    if (!p || !spec || !['add','pause','resume','remove','run'].includes(action)) return fail('invalid');
    const tasks = data.tasks ||= [];
    let t = tasks.find(x=>x.owner===id && x.id===spec.id);
    if (action!=='add' && !t) return fail('invalid');
    if (action==='pause') { t.enabled=false;return save(data); }
    if (action==='remove') {
      if (t.runs.some(r=>inFlight.has(r.id))) return fail('busy');
      data.tasks=tasks.filter(x=>x!==t);
      return save(data);
    }
    if (running.has(id) || member(data,id)) return fail('busy');
    if (action==='add') {
      if (!validSpec(spec) || spec.next<=now() || spec.next>now()+366*86400000) return fail('schedule');
      if (tasks.filter(x=>x.owner===id).length>=25) return fail('limit');
      t = {id:randomUUID(),owner:id,projectId:spec.projectId,name:spec.name,prompt:spec.prompt,
        frequency:spec.frequency,next:spec.next,model:spec.model,effort:spec.effort,runs:[]};
    }
    const dir = data.projects.find(q=>q.id===t.projectId)?.dir;
    if (!dir || p.projectId!==t.projectId || !await projectReady(dir)) return fail('scheduleProject');
    if (action!=='run' && t.next<=now()) {
      const next = nextTime(t,now());
      if (!next) return fail('schedule');
      t.next=next;
    }
    const ctx = await context(p);
    if (!ctx) return fail('missing');
    const accept = await confirm({action:'schedule',name:p.name,tool:p.tool,dir,exe:ctx.exe,spec:t,manual:action==='run'});
    if (!accept || owner!==generation()) return fail('cancelled');
    if (action==='run') return execute(data,{...t,exe:ctx.exe},true);
    t.exe=ctx.exe;
    t.enabled=true;
    if (action==='add') tasks.push(t);
    return save(data);
  });
  const checkNext = operation(async data=>{
    const at = now();
    const list = (data.tasks || []).filter(t=>t.enabled && t.next<=at && (!running.has(t.owner) || at-t.next>90000))
      .sort((a,b)=>a.next-b.next);
    if (!list.length) return {ok:true};
    const result = await execute(data,list[0],false);
    return {...result,more:list.length>1 && !['storage','key','cancelled','limit'].includes(result.error)};
  },{background:true});
  async function tick() {
    // Laisser passer les demandes de l’interface entre deux échéances.
    const owner = generation();
    let result;
    for (let i=0;i<12 && owner===generation();i++) {
      result = await checkNext();
      if (!result.more) break;
    }
    return result;
  }
  return {get,server,task,tick};
}
module.exports = {createStudio,validStudio,pause,selectedServer,nextTime};
