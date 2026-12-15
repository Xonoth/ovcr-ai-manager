// Aucune commande libre ou chemin fourni par la fenêtre.
// Une écriture exige le dernier état du dépôt affiché.
const remote=require('./git-remote');
const conflicts=require('./git-conflicts');
const fs=require('node:fs/promises');
const path=require('node:path');
const {execFile}=require('node:child_process');
const {createHash}=require('node:crypto');
const {isUtf8}=require('node:buffer');
const {checked}=require('./code-duo');
const fail=error=>({ok:false,error});
function reject(code) {throw Object.assign(new Error(code),{gitError:code});}
function hash(value) {return createHash('sha256').update(value).digest('hex');}
const clean=name=>name && !/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(name);
async function executable(dir,overlap) {
  const windows=process.platform==='win32';
  const names=windows?[process.env.ProgramFiles,process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA,'Programs')]
    .filter(Boolean).map(base=>path.join(base,'Git','cmd')):['/usr/bin','/usr/local/bin'];
  for (const base of [...names,...(process.env.PATH || '').split(path.delimiter)]) {
    if (!path.isAbsolute(base) || base.startsWith('\\\\')) continue;
    const exe=await fs.realpath(path.join(base,windows?'git.exe':'git')).catch(()=>null);
    if (exe && !overlap(dir,exe) && (await fs.stat(exe)).isFile()) return exe;
  }
  reject('gitMissing');
}
function client(exe,dir) {
  const env={};
  for (const [k,v] of Object.entries(process.env)) if (!/^GIT_/i.test(k)) env[k]=v;
  Object.assign(env,{LC_ALL:'C',GIT_TERMINAL_PROMPT:'0',GIT_LITERAL_PATHSPECS:'1',GIT_NO_LAZY_FETCH:'1',
    GIT_OPTIONAL_LOCKS:'0',GIT_CEILING_DIRECTORIES:path.dirname(dir)});
  return (args,accepted=[0])=>new Promise((resolve,reject)=>{
    const network=args[0]==='push' || args[0]==='fetch';
    const child=execFile(exe,['--no-pager','-c','core.quotePath=false','-c','core.fsmonitor=false','-c','color.ui=false',
      '-c','log.showSignature=false','-c','submodule.recurse=false',...args],{
      env:network?{...env,GIT_ALLOW_PROTOCOL:'https:ssh:file'}:env,cwd:dir,windowsHide:true,shell:false,
      timeout:network?120000:25000,maxBuffer:3*1024*1024,encoding:args[0]==='cat-file' && args[1]==='blob'?'buffer':'utf8'},
    (err,out,stderr)=>{
      if (!err || accepted.includes(err.code)) return resolve(out);
      const code=err.code==='ERR_CHILD_PROCESS_STDIO_MAXBUFFER'?'gitLimit':
        network && err.killed?'gitTimeout':
        /authentication failed|could not read (?:username|password)|permission denied|access denied|terminal prompts disabled|error: (?:401|403)/i.test(stderr)?'gitAuth':
        /couldn't find remote ref/i.test(stderr)?'gitRemoteBranch':
        /non-fast-forward|fetch first|not possible to fast-forward|diverging branches/i.test(stderr+'\n'+out)?'gitDiverged':
        /remote rejected|protected branch|pre-receive hook declined/i.test(stderr+'\n'+out)?'gitRejected':
        /could not resolve|connection refused|failed to connect|unable to access|could not read from remote|repository .*not found|does not appear to be a git repository|host key verification failed/i.test(stderr)?'gitNetwork':
        /identity unknown|unable to auto-detect email|empty ident name/i.test(stderr)?'gitIdentity':
        /index\.lock|unable to create.*lock/i.test(stderr)?'gitLock':
        /would be overwritten|local changes|unmerged files|resolve your current index/i.test(stderr)?'gitDirty':
        /invalid branch|not a valid branch|already exists/i.test(stderr)?'gitName':
        /dubious ownership/i.test(stderr)?'gitTrust':'gitFailure';
      reject(Object.assign(new Error(code),{gitError:code}));
    });
    child.stdin.on('error',()=>{/* Le programme ne demande aucune saisie. */});
    child.stdin.end();
  });
}
async function repository(dir,git) {
  const meta=await fs.lstat(path.join(dir,'.git')).catch(e=>{if(e.code!=='ENOENT')throw e;});
  if (!meta) {
    for (let cursor=path.dirname(dir);;cursor=path.dirname(cursor)) {
      if (await fs.lstat(path.join(cursor,'.git')).catch(()=>null)) reject('gitRoot');
      if (cursor===path.dirname(cursor)) break;
    }
    return {ok:true,initialized:false,token:hash(dir)};
  }
  if (meta.isSymbolicLink() || !(meta.isDirectory() || meta.isFile())) reject('gitRoot');
  const top=(await git(['rev-parse','--show-toplevel'])).trimEnd();
  if (!top || path.relative(dir,top)) reject('gitRoot');
  const base=(await git(['rev-parse','--absolute-git-dir'])).trimEnd();
  if (!base || !path.isAbsolute(base)) reject('gitRoot');
  const [branchRef,head,raw,staged,refs,config]=await Promise.all([
    git(['symbolic-ref','-q','HEAD'],[0,1]),git(['rev-parse','--verify','-q','HEAD'],[0,1]),
    git(['status','--porcelain=v1','--no-renames','-z','--untracked-files=all']),
    git(['diff','--cached','--raw','--no-abbrev','--no-renames','--no-ext-diff','-z']),
    git(['for-each-ref','--format=%(refname:strip=2)%09%(objectname)','refs/heads/']),remote.config(git)
  ]);
  const branch=branchRef.trim().replace(/^refs\/heads\//,'');
  const branches=refs.split('\n').filter(Boolean).map(s=>s.split('\t')[0]);
  const files=raw.split('\0').filter(Boolean).map(s=>({name:s.slice(3),x:s[0],y:s[1]}));
  if (files.length>3000 || branches.length>1000) reject('gitLimit');
  if (files.some(f=>!clean(f.name) || f.name.includes('\uFFFD') || f.name.includes('\\') ||
      path.isAbsolute(f.name) || f.name.split('/').some(s=>s==='.' || s==='..' || s==='.git' || !s))) reject('gitPath');
  const unresolved=conflicts.mark(files);
  const pending=await Promise.all(['MERGE_HEAD','CHERRY_PICK_HEAD','REVERT_HEAD','rebase-apply','rebase-merge','sequencer','BISECT_LOG']
    .map(name=>fs.lstat(path.join(base,name)).then(()=>true,e=>e.code!=='ENOENT')));
  const [unmerged,mergeRef]=await Promise.all([
    unresolved?git(['ls-files','--unmerged','-z']):'',
    pending[0]?git(['rev-parse','--verify','-q','MERGE_HEAD'],[0,1]):''
  ]);
  const merging=!!mergeRef && !pending.slice(1).some(Boolean);
  const sequence=pending[3] || pending[4]?'rebase':pending[1]?'cherry-pick':pending[2]?'revert':null;
  const unsupported=pending.some(Boolean) && !merging && !sequence;
  const locked=!!unresolved || pending.some(Boolean);
  const recent=head?(await git(['log','-20','--no-show-signature','--format=%H%x09%as%x09%s'])).split('\n').filter(Boolean)
    .map(line=>{const [id,date,...subject]=line.split('\t');return {id,date,subject:subject.join(' ').slice(0,250)};}):[];
  return {ok:true,initialized:true,token:hash(JSON.stringify([dir,base,head,branch,raw,staged,refs,config,pending,unmerged,mergeRef])),
    branch,head:head.trim(),branches,files,locked,unresolved,merging,sequence,unsupported,
    incoming:merging?mergeRef.trim().slice(0,10):'',recent,remotes:remote.list(config,branch)};
}
const indexed=f=>f.x!==' ' && f.x!=='?';
const diffOptions=['--no-ext-diff','--no-textconv','--no-renames','--no-color','--unified=3'];
async function preview(dir,git,state,action) {
  const {index,side}=action;
  if (!Number.isInteger(index)) reject('invalid');
  let diff;
  if (side==='log') {
    const id=state.recent[index]?.id;
    if (!id || !/^[a-f0-9]{40,64}$/.test(id)) reject('invalid');
    diff=await git(['show','--format=',...diffOptions,id,'--']);
  } else {
    const file=state.files[index];
    if (!file || !['working','staged'].includes(side)) reject('invalid');
    if (side==='working' && file.x==='?') {
      const current=await checked(dir,file.name).catch(()=>null);
      if (!current || current.bytes.length>512*1024 || current.bytes.includes(0) || !isUtf8(current.bytes)) reject('gitPreview');
      diff='@@ Nouveau fichier @@\n+'+current.bytes.toString('utf8').replace(/\n/g,'\n+');
    } else diff=await git(['diff',...diffOptions,...(side==='staged'?['--cached']:[]),'--',file.name]);
  }
  return {ok:true,diff:diff.slice(0,240000),truncated:diff.length>240000};
}
function createGit({operation,projectReady,running,overlap,reserved,generation,confirm,suggest}) {
  const handle=operation(async(data,id,projectId,action)=>{
    const owner=generation();
    const p=data.profiles.find(p=>p.id===id && !p.archived && p.projectId===projectId);
    const dir=data.projects.find(proj=>proj.id===projectId)?.dir;
    if (!p || !dir || !await projectReady(dir)) return fail('folder');
    if (!action || typeof action.type!=='string') return fail('invalid');
    const busy=()=>running.has(id) || [...running.values()].some(t=>t.dir && overlap(dir,t.dir)) || reserved(data,dir,id);
    try {
      const git=client(await executable(dir,overlap),dir);
      const state=await repository(dir,git);
      const {type,index}=action;
      const view=async s=>{
        if (s.initialized) await remote.counts(git,s);
        return {...s,busy:busy()};
      };
      if (type==='status') return await view(state);
      if (action.token!==state.token) return fail('gitChanged');
      if (type==='diff' && state.initialized) return await preview(dir,git,state,action);
      if (type==='conflict' && state.initialized && !state.unsupported) return await conflicts.inspect(dir,git,state,index);
      if (busy()) return fail('busy');
      if (type==='suggest' && state.initialized && !state.unsupported) {
        const view=await conflicts.inspect(dir,git,state,index);
        if (action.stamp!==view.stamp) return fail('gitChanged');
        return await suggest(p,dir,view,action);
      }
      if (state.locked && (state.unsupported || !(type==='resolve' && state.unresolved ||
          state.merging && (type==='abortMerge' || type==='finishMerge' && !state.unresolved)))) return fail('gitConflict');
      if (state.initialized===(type==='init')) return fail('invalid');
      const startMerge=type==='mergeRemote' || type==='mergeLocal';
      let args,detail,transfer,resolution;
      if (startMerge) {
        ({args,detail}=await conflicts.start(git,state,action));
      } else if (type==='resolve') {
        resolution=await conflicts.resolution(dir,git,state,action);
        detail=resolution.detail;
      } else if (type==='abortMerge') {
        if (!state.merging) return fail('invalid');
        args=['merge','--abort'];
        detail='Abandonner la fusion en cours sur '+state.branch+' ?\n\nGit tentera de rétablir l’état antérieur. Les résolutions et les modifications réalisées depuis le début de la fusion peuvent être perdues.';
      } else if (type==='push' || type==='pull') {
        transfer=await remote.prepare(git,state,type,index);
        ({args,detail}=transfer);
      } else if (type==='link') {
        if (state.remotes.length) return fail('gitRemote');
        ({args,detail}=remote.link(action.address));
      } else if (type==='init') {
        args=['init','--initial-branch=main'];
        detail='Initialiser un dépôt Git local dans ce dossier ?';
      } else if (type==='stage' || type==='unstage') {
        const f=state.files[index];
        if (!Number.isInteger(index) || !f || (type==='stage'?f.y===' ':!indexed(f))) return fail('invalid');
        if (type==='stage') args=['add','--',f.name];
        else args=state.head?['restore','--staged','--',f.name]:['update-index','--force-remove','--',f.name];
      } else if (type==='commit' || type==='finishMerge') {
        const files=state.files.filter(indexed),message=action.message;
        if (type==='finishMerge' && !state.merging) return fail('invalid');
        if ((!files.length && !state.merging) || typeof message!=='string' || !message.trim() || message.length>4000 || message.includes('\0')) return fail('invalid');
        args=['commit','-m',message.trim()];
        detail=(state.merging?'Terminer la fusion par un commit sur ':'Créer un commit local sur ')+(state.branch || state.head.slice(0,10))+' ?\n\n'+message.trim().slice(0,400)+
          '\n\n'+files.length+' fichier(s) dans l’index\n'+files.slice(0,20).map(f=>f.name).join('\n')+(files.length>20?'\n…':'');
      } else if (type==='create' || type==='switch') {
        if (!state.head) return fail('gitEmpty');
        const name=type==='create'?action.name:state.branches[index];
        if (typeof name!=='string' || !clean(name) || name.length>200 || /^[-@]/.test(name) || name.includes('..') ||
            name.startsWith('refs/') || type==='switch' && !Number.isInteger(index)) return fail('gitName');
        if (type==='switch' && state.files.length) return fail('gitDirty');
        if (type==='create') {
          if (state.branches.includes(name)) return fail('gitName');
          try { await git(['check-ref-format','--branch',name]); } catch {return fail('gitName');}
        }
        args=['switch','--no-guess','--no-overwrite-ignore',...(type==='create'?['-c']:[]),name];
        detail=(type==='create'?'Créer et activer la branche locale ':'Passer sur la branche locale ')+name+' ?';
      } else return fail('invalid');
      const unchanged=async()=>generation()===owner && await projectReady(dir) && !busy() && (await repository(dir,git)).token===state.token;
      const hooks=['commit','finishMerge'].includes(type)?await require('./studio-rules').prepare(data,p,true):null;
      if (hooks && !hooks.ok) return hooks;
      if (hooks?.detail) detail+=hooks.detail;
      if (detail) {
        const approved=await confirm({action:transfer?'remoteGit':'localGit',method:type,dir,detail,name:p.name,tool:p.tool});
        if (!approved) return fail('cancelled');
        if (!await unchanged()) return fail('gitChanged');
      }
      if (generation()!==owner) return fail('cancelled');
      const reports=[];
      if (hooks?.list.length) {
        const abort=new AbortController();
        const timer=setInterval(()=>{if (generation()!==owner) abort.abort();},200);
        try {
          const error=await require('./studio-rules').run(hooks,'commit',dir,p.tool,abort.signal,unchanged,
            item=>{if (reports.at(-1)!==item) reports.push(item);});
          if (error || !await unchanged()) return {...fail(error || 'gitChanged'),hooks:reports};
        } finally {clearInterval(timer);}
      }
      let out;
      if (resolution) await resolution.apply();
      else if (startMerge) {
        try {await git(args);}
        catch (e) {
          // Git signale les conflits par un code de sortie non nul.
          const next=await repository(dir,git);
          if (!next.merging || !next.unresolved) throw e;
          return await view(next);
        }
      } else out=await git(args);
      if (type==='pull') {
        // Pendant le transfert un éditeur externe a pu modifier la copie locale.
        if (!await unchanged()) return fail('gitChanged');
        await remote.advance(git,transfer.local);
      }
      const result=await view(await repository(dir,git));
      if (reports.length) result.hooks=reports;
      if (transfer) result.upToDate=type==='push'?/^=\t/m.test(out):state.head===result.head;
      return result;
    } catch (e) {return fail(e.gitError || 'gitFailure');}
  });
  return async(...args)=>{
    const result=await handle(...args);
    return result.pending || result;
  };
}
module.exports={createGit,executable,client};
