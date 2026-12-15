// Une commande issue du manifeste local et validée par l'utilisateur.
// Aucun PID, chemin, shell ou argument libre fourni par la fenêtre.
const path=require('node:path');
const {spawn,execFile}=require('node:child_process');
const {checked}=require('./code-duo');
const {npmRuntime,scrub}=require('./project-tests');
const {environment}=require('./code-tools');
const {localUrl}=require('./project-preview');
const win=process.platform==='win32';
const fail=error=>({ok:false,error});
async function commands(dir) {
  const pkg=await checked(dir,'package.json').catch(()=>null);
  if (!pkg || pkg.bytes.length>1024*1024) return [];
  let scripts;
  try {scripts=JSON.parse(pkg.bytes.toString().replace(/^\uFEFF/,'')).scripts;} catch {return [];}
  const runtime=await npmRuntime(dir);
  if (!runtime) return [];
  const result=[];
  for (const id of ['dev','start','serve','preview']) {
    if (typeof scripts?.[id]!=='string' || !scripts[id].trim()) continue;
    const script=['pre'+id,id,'post'+id].filter(k=>scripts[k]).map(k=>k+' → '+scripts[k]).join('\n');
    if (script.length>3000 || /[\u202a-\u202e\u2066-\u2069]/.test(script)) continue;
    result.push({...runtime,id,script,hash:pkg.hash});
  }
  return result;
}
function create({confirm,overlap}) {
  const jobs=new Map();
  function stop(job) {
    if (!job?.running || job.stopping || !job.child.pid) return;
    const child=job.child;
    job.stopping=true;
    if (win) {
      execFile(path.join(process.env.SystemRoot,'System32','taskkill.exe'),['/pid',String(child.pid),'/t','/f'],
        {windowsHide:true,timeout:6000},err=>{
          if (err && child.exitCode===null && !child.killed) child.kill();
        });
    } else {
      try {process.kill(-child.pid,'SIGTERM');} catch {child.kill();}
    }
  }
  function status(key) {
    const job=jobs.get(key);
    if (!job) return {ok:true,running:false,log:''};
    const log=scrub(job.log).slice(-10000);
    const urls=log.match(/http:\/\/(?:localhost|127\.0\.0\.1):[0-9]{1,5}(?=\/|\s|$)/ig) || [];
    const url=job.running && urls.map(localUrl).find(Boolean)?.href;
    return {ok:true,running:job.running,stopping:job.stopping,id:job.id,log,url:url||'',code:job.code};
  }
  function release(key) {
    const job=jobs.get(key);
    stop(job);
    if (job?.running) job.release=true;
    else jobs.delete(key);
    return {ok:true};
  }
  async function handle(key,dir,profile,request,valid) {
    const {action,script}=request;
    if (action==='serverStop') {stop(jobs.get(key));return status(key);}
    if (action==='serverStatus') return status(key);
    const scripts=await commands(dir);
    if (action==='servers') return {...status(key),scripts:scripts.map(s=>s.id)};
    if (action!=='serverStart') return fail('invalid');
    const spec=scripts.find(s=>s.id===script);
    if (!spec) return fail('serverScript');
    if ([...jobs.values()].some(j=>j.running && overlap(dir,j.dir))) return fail('busy');
    if (!await confirm({action:'serverStart',dir,name:profile.name,tool:profile.tool,method:script,detail:spec.script})) return fail('cancelled');
    if (!await valid() || (await checked(dir,'package.json'))?.hash!==spec.hash) return fail('serverScript');
    const child=spawn(spec.node,[spec.cli,'run',script],{
      cwd:dir,windowsHide:true,detached:!win,shell:false,stdio:['ignore','pipe','pipe'],
      env:{...environment(process.env),HOST:'127.0.0.1',BROWSER:'none',NO_COLOR:'1',npm_config_audit:'false',npm_config_fund:'false'}
    });
    const job={child,dir,id:script,running:true,log:'',stopping:false};
    jobs.set(key,job);
    for (const stream of [child.stdout,child.stderr]) {
      stream.setEncoding('utf8');
      stream.on('data',data=>{job.log=(job.log+data).slice(-16000);});
    }
    child.once('error',()=>{job.log+='\nImpossible de lancer npm.';});
    child.once('close',code=>{
      job.running=false;
      job.code=code;
      if (job.release && jobs.get(key)===job) jobs.delete(key);
    });
    return status(key);
  }
  return {handle,release,reset(){for (const key of jobs.keys()) release(key);}};
}
module.exports={create,commands};
