// Commandes de test prédéfinies. Le renderer ne choisit ni un exécutable
// ni des arguments. Les scripts npm restent du code du projet, à confirmer.
const fs=require('node:fs/promises');
const path=require('node:path');
const {spawn,execFile}=require('node:child_process');
const {environment}=require('./code-tools');
const {checked}=require('./code-duo');
const windows=process.platform==='win32';
const safePath=(dir,full)=>{
  const rel=path.relative(dir,full);
  return path.isAbsolute(rel) || rel==='..' || rel.startsWith('..'+path.sep);
};
async function executable(dir,names) {
  for (const base of (process.env.PATH || '').split(path.delimiter)) {
    if (!path.isAbsolute(base) || base.startsWith('\\\\') || /\\WindowsApps(?:\\|$)/i.test(base)) continue;
    for (const name of names) {
      const file=await fs.realpath(path.join(base,name+(windows?'.exe':''))).catch(()=>null);
      if (file && safePath(dir,file) && (await fs.stat(file).catch(()=>null))?.isFile()) return file;
    }
  }
}
async function npmRuntime(dir,node) {
  node ||= await executable(dir,['node']);
  if (!node) return;
  for (const prefix of ['node_modules','../lib/node_modules','../share/nodejs']) {
    const cli=await fs.realpath(path.join(path.dirname(node),prefix,'npm','bin','npm-cli.js')).catch(()=>null);
    if (cli && safePath(dir,cli)) return {node,cli};
  }
}
async function discover(dir) {
  const commands=[];
  const file=async name=>checked(dir,name).catch(()=>null);
  const pkg=await file('package.json');
  const node=await executable(dir,['node']);
  if (node) {
    if (pkg && pkg.bytes.length<1024*1024) {
      let scripts;
      try {scripts=JSON.parse(pkg.bytes.toString().replace(/^\uFEFF/,'')).scripts;} catch { /* projet incomplet */ }
      if (typeof scripts?.test==='string' && scripts.test.trim()) {
        const runtime=await npmRuntime(dir,node);
        if (runtime) {
          const script=['pretest','test','posttest'].filter(k=>scripts[k]).map(k=>k+' → '+scripts[k]).join('\n');
          commands.push({id:'npm',label:'npm test',exe:node,args:[runtime.cli,'test'],script});
        }
      }
    }
    commands.push({id:'node',label:'node --test',exe:node,args:['--test']});
  }
  for (const [manifest,names,id,label,args] of [
    [null,['python3','python'],'pytest','python -m pytest',['-m','pytest','-q']],
    ['Cargo.toml',['cargo'],'cargo','cargo test',['test']],
    ['go.mod',['go'],'go','go test ./...',['test','./...']]
  ]) {
    if (manifest && !await file(manifest)) continue;
    const exe=await executable(dir,names);
    if (exe) commands.push({id,label,exe,args});
  }
  return commands;
}
function scrub(text) {
  return text.replace(/\x1b\[[\d;?]*[a-zA-Z]/g,'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\u202a-\u202e\u2066-\u2069]/g,'')
    .replace(/(https?:\/\/)[^\s/@]+@/gi,'$1[masqué]@')
    .replace(/\b(?:sk-[a-zA-Z0-9_-]{12,}|gh[pousr]_[a-zA-Z0-9_]{12,}|github_pat_\S+)/g,'[masqué]')
    .replace(/((?:authorization|bearer|[\w-]*(?:password|api[_-]?key|token|secret))["']?\s*[:= ]\s*)(?:bearer\s+)?[^\s,;]+/gi,'$1[masqué]');
}
function run(dir,command,signal,timeout=120000,metadata={}) {
  const start=Date.now();
  return new Promise(resolve=>{
    if (signal.aborted) return resolve({error:'cancelled'});
    const child=spawn(command.exe,command.args,{cwd:dir,shell:false,windowsHide:true,detached:!windows,
      stdio:['ignore','pipe','pipe'],env:{...environment(process.env),...metadata,CI:'1',NO_COLOR:'1',GIT_TERMINAL_PROMPT:'0'}});
    let output='',failure,timer;
    for (const stream of [child.stdout,child.stderr]) {
      stream.setEncoding('utf8');
      stream.on('data',data=>{
        output=command.versionOnly?(output+data).slice(0,2048):(output+data).slice(-20000);
      });
    }
    function stop(error) {
      if (failure || !child.pid || child.exitCode!==null) return;
      failure=error;
      if (windows) {
        execFile(path.join(process.env.SystemRoot,'System32','taskkill.exe'),['/pid',String(child.pid),'/t','/f'],
          {windowsHide:true,timeout:5000},err=>{if(err) child.kill();});
      } else {
        try {process.kill(-child.pid,'SIGKILL');} catch {child.kill();}
      }
    }
    const cancel=()=>stop('cancelled');
    signal.addEventListener('abort',cancel,{once:true});
    timer=setTimeout(()=>stop('testTimeout'),timeout);
    child.once('error',()=>{failure='testLaunch';});
    child.once('close',code=>{
      clearTimeout(timer);
      signal.removeEventListener('abort',cancel);
      const log=scrub(output).trim().slice(-5000);
      const empty=command.id==='node' && /^(?:ℹ|#)\s+tests\s+0\s*$/m.test(log) ||
        command.id==='pytest' && code===5 || command.id==='go' && code===0 && log.split(/\r?\n/).every(s=>s.includes('[no test files]'));
      const missing=command.id==='pytest' && /No module named pytest/i.test(log);
      resolve({code,ms:Date.now()-start,log,
        error:failure || (missing?'testLaunch':empty?'noTests':code===0?null:'testsFailed')});
    });
  });
}
module.exports={discover,run,scrub,npmRuntime,executable};
