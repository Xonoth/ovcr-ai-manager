// Copies de travail indépendantes. Les chemins et les empreintes restent
// dans le processus principal. Le renderer renvoie des indices de l'aperçu.
const fs = require('node:fs/promises');
const path = require('node:path');
const {randomUUID,createHash} = require('node:crypto');
const {validRoles} = require('./chat-team');
const {validModel,validEffort}=require('./chat-probe');
const validChoice=c=>!!c && (c.model==='' || validModel(c.model)) && (c.effort==='' || validEffort(c.effort));

const MB = 1024 * 1024;
const mediaFile=/\.(?:blend\d*|fbx|glb|gltf|obj|stl|usd[acz]?|abc|exr|hdr|tiff?|dds|tga|png|jpe?g|webp|wav|mp4|mov)$/i;
const maxFile=name=>(mediaFile.test(name)?1024:32)*MB;
const maxProject=4*1024*MB;
const hash = buffer => createHash('sha256').update(buffer).digest('hex');
const fail = error => ({ok:false,error});
function reject(code) { throw Object.assign(new Error(code),{duoError:code}); }
const ignored = /^(?:\.git|\.hg|\.svn|node_modules|\.venv|venv|__pycache__|\.cache|\.next|\.nuxt|coverage|dist|build|target|\.env(?:\..*)?|\.npmrc|\.pypirc|\.netrc|\.ssh|\.aws|\.gnupg|\.codex|\.claude|.*\.(?:pfx|pem|key|p12)|AI-(?:Duo|Agents)-.*)$/i;
const goodName = name => !!name && !/[\\/:*?"<>|\x00-\x1f\u202a-\u202e\u2066-\u2069]|[. ]$/.test(name)
  && !/^(?:con|nul|prn|aux|com[0-9]|lpt[0-9])(?:\.|$)/i.test(name);
const goodPath = name => typeof name === 'string' && name.split('/').every(n => goodName(n) && !ignored.test(n));
const member = (data,id) => data.duos?.find(d => d.codex === id || d.claude === id);
const team = (data,id) => data.teams?.find(d=>d.owner===id);
const participants = d=>d.roles || ['codex','claude'];
const group = (data,id)=>data.duos?.find(d=>d.id===id) || data.teams?.find(d=>d.id===id);
const folder = (dir,id) => path.join(path.dirname(dir),'AI-Duo-'+id.slice(0,12));
const project = (data,id) => data.projects.find(x => x.id === id);
function paths(data,d) {
  const original = project(data,d.source).dir;
  if (d.roles) {
    const container = path.join(path.dirname(original),'AI-Agents-'+d.id.slice(0,12));
    const dirs = {original,container};
    for (const role of d.roles) dirs[role]=path.join(container,role);
    return dirs;
  }
  const container = folder(original,d.id);
  return {original,container,codex:path.join(container,'Codex'),claude:path.join(container,'Claude')};
}
function validDuos(data,uuid) {
  if (data.duos!==undefined && !Array.isArray(data.duos) || data.teams!==undefined && !Array.isArray(data.teams)) return false;
  for (const group of [...(data.duos || []),...(data.teams || [])]) if (group?.worktrees!==undefined && group.worktrees!==true) return false;
  const used = new Set();
  for (const d of data.duos || []) {
    if (d?.roles!==undefined) return false;
    if (d?.choices!==undefined && (!validChoice(d.choices?.codex) || !validChoice(d.choices?.claude))) return false;
    if (!d || !project(data,d.source) || !Array.isArray(d.base)) return false;
    for (const id of [d.id,d.source,d.codex,d.claude,d.left,d.right]) {
      if (!uuid(id) || used.has(id)) return false;
      used.add(id);
    }
    const dirs = paths(data,d);
    for (const tool of ['codex','claude']) {
      const p = data.profiles.find(x=>x.id===d[tool]);
      const copy = tool==='codex' ? d.left : d.right;
      if (!p || p.archived || p.tool!==tool || p.projectId!==copy || project(data,copy)?.dir!==dirs[tool]) return false;
    }
    if (!d.base.every(pair => Array.isArray(pair) && goodPath(pair[0]) && /^[0-9a-f]{64}$/.test(pair[1]))) return false;
  }
  for (const d of data.teams || []) {
    const accepts=d?.crew===true && d.autoTeam===true?require('./chat-crew').validSlots:validRoles;
    if (!d || !project(data,d.source) || !accepts(d.roles) || !d.roles.length || !uuid(d.turnId)) return false;
    if (d.channel!==undefined && !['subscription','api'].includes(d.channel)) return false;
    if (d.pending!==undefined && (!d.autoTeam || !Array.isArray(d.pending) || !d.pending.length || !d.pending.every(goodPath))) return false;
    if (d.completed!==undefined && (!accepts(d.completed) || d.completed.some(role=>!d.roles.includes(role)))) return false;
    for (const id of [d.id,d.owner,d.source]) {
      if (!uuid(id) || used.has(id)) return false;
      used.add(id);
    }
    if (!data.profiles.some(p=>p.id===d.owner && !p.archived && p.projectId===d.source)) return false;
    if (!Array.isArray(d.base) || d.base.length>8000 ||
      !d.base.every(pair=>Array.isArray(pair) && goodPath(pair[0]) && /^[0-9a-f]{64}$/.test(pair[1]))) return false;
  }
  return true;
}

async function stat(file) {
  return fs.lstat(file).catch(e => { if (e.code !== 'ENOENT') throw e; return null; });
}
async function directory(dir,create = false) {
  if (create && !await stat(dir)) await fs.mkdir(dir,{mode:0o700});
  const info = await stat(dir);
  if (!info?.isDirectory() || info.isSymbolicLink() || path.relative(dir,await fs.realpath(dir))) reject('duoLink');
}
async function digest(file) {
  const sum=createHash('sha256');
  for await (const chunk of require('node:fs').createReadStream(file)) sum.update(chunk);
  return sum.digest('hex');
}
async function materialize(dest,input) {
  if (!input.source) return fs.writeFile(dest,input.bytes,{flag:'wx',mode:input.mode});
  await fs.copyFile(input.source,dest,fs.constants.COPYFILE_EXCL);
  try {
    if (await digest(dest)!==input.hash) reject('duoStale');
  } catch (e) {await fs.unlink(dest).catch(()=>{});throw e;}
}
async function checked(root,name,create = false,large=false) {
  if (!goodPath(name)) reject('duoLink');
  await directory(root);
  let current = root;
  for (const part of name.split('/').slice(0,-1)) {
    current = path.join(current,part);
    if (!create && !await stat(current)) return null;
    await directory(current,create);
  }
  const file = path.join(root,name);
  const info = await stat(file);
  if (!info) return null;
  if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1 || path.relative(file,await fs.realpath(file))) reject('duoLink');
  if (info.size > 32*MB) {
    if (!large || info.size>maxFile(name)) reject('duoLimit');
    return {source:file,size:info.size,hash:await digest(file),mode:info.mode};
  }
  const bytes = await fs.readFile(file);
  return {bytes,hash:hash(bytes),mode:info.mode};
}

// Inspection et copie suivent exactement les mêmes exclusions. Une inspection
// ne lit pas le contenu des fichiers et ne crée aucun dossier.
async function scan(dir,copies = [],observer,report) {
  const found = new Map(), names = new Set();
  let total = 0, skipped = 0;
  async function visit(sub,depth) {
    if (depth>64) reject('duoLimit');
    const current = path.join(dir,sub);
    await directory(current);
    const entries = await fs.readdir(current,{withFileTypes:true});
    for (const entry of entries) {
      const name = sub ? sub+'/'+entry.name : entry.name;
      if (report) report.current=name;
      if (ignored.test(entry.name)) {
        skipped++;
        if (report && report.excluded.length<12) report.excluded.push(name);
        continue;
      }
      if (observer && !observer.include(name)) continue;
      if (!goodName(entry.name) || entry.isSymbolicLink() || names.has(name.toLowerCase())) reject('duoLink');
      names.add(name.toLowerCase());
      if (names.size>10000) reject('duoLimit');
      if (entry.isDirectory()) {
        for (const dest of copies) await fs.mkdir(path.join(dest,name),{mode:0o700});
        await visit(name,depth+1);
      } else {
        if (report) {
          const info=await fs.lstat(path.join(dir,name));
          if (!info.isFile() || info.isSymbolicLink() || info.nlink!==1) reject('duoLink');
          report.bytes+=info.size;
          report.files++;
          if (info.size>32*MB) report.large++;
          if (info.size>report.biggest) {report.biggest=info.size;report.largest=name;}
          if (/(^|\/)(?:id_rsa|id_ed25519|credentials|secrets?|tokens?|passwords?)(\.|$)/i.test(name)
              && report.sensitive.length<10) report.sensitive.push(name);
          if (info.size>maxFile(name) || report.bytes>maxProject || report.files>8000) reject('duoLimit');
          continue;
        }
        const input = await checked(dir,name,false,!observer);
        if (!input) reject('duoStale');
        total += input.size ?? input.bytes.length;
        if (total>(observer?256*MB:maxProject) || found.size>=8000) reject('duoLimit');
        found.set(name,input.hash);
        observer?.file(name,input);
        for (const dest of copies) await materialize(path.join(dest,name),input);
      }
    }
  }
  await visit('',0);
  return {found,skipped};
}
function compare(base,maps,keys) {
  const rows = [];
  const names = new Set(base.keys());
  for (const key of keys) for (const name of maps[key].keys()) names.add(name);
  const casing = new Map();
  for (const name of [...names,...maps.original.keys()]) {
    const key = name.toLowerCase();
    if (casing.has(key) && casing.get(key)!==name) reject('duoLink');
    casing.set(key,name);
  }
  for (const name of names) {
    const before = base.get(name);
    const changed = keys.filter(key=>maps[key].get(name)!==before);
    if (!changed.length) continue;
    const same = changed.every(key=>maps[key].get(name)===maps[changed[0]].get(name));
    const author = changed.length===1 ? changed[0] : same ? 'both' : 'conflict';
    const blocked = maps.original.get(name)!==before;
    const action = value => value===before ? null : value===undefined ? 'delete' : before===undefined ? 'add' : 'edit';
    const row = {name,author,blocked};
    for (const key of keys) row[key]=action(maps[key].get(name));
    rows.push(row);
  }
  return rows.sort((a,b)=>a.name.localeCompare(b.name,'fr'));
}

async function verify(dir,name,expected,create = false) {
  const current = await checked(dir,name,create,true);
  if (current?.hash !== expected) reject('duoStale');
  return current;
}

// Les fichiers existants sont sauvegardés avant le premier remplacement.
// Une nouvelle création est exclusive. Un fichier modifié depuis l'aperçu
// n'est jamais choisi pour une restauration automatique.
async function replace(dir,name,input,expected) {
  const target = path.join(dir,name);
  if (!input) {
    await verify(dir,name,expected);
    return fs.unlink(target);
  }
  await verify(dir,name,expected,true);
  const stage = path.join(path.dirname(target),'.duo-'+randomUUID()+'.tmp');
  await materialize(stage,input);
  try {
    await verify(dir,name,expected);
    if (expected===undefined) await fs.copyFile(stage,target,fs.constants.COPYFILE_EXCL);
    else await fs.rename(stage,target);
  } finally { await fs.unlink(stage).catch(()=>{}); }
}

function versionItem(name,tool,maps,keys) {
  return {name,tool,before:maps.original.get(name),after:maps[tool]?.get(name),
    versions:keys.map(key=>[key,maps[key].get(name)])};
}
async function blockPlan(row,dirs,maps,keys) {
  const {name}=row;
  const writers=keys.filter(k=>row[k]);
  if (row.blocked || row.external || !writers.length || writers.some(k=>row[k]!=='edit')) return;
  const base=await verify(dirs.original,name,maps.original.get(name));
  if (base?.source) return;
  const files=[];
  for (const key of writers) files.push([key,await verify(dirs[key],name,maps[key].get(name))]);
  if (files.some(([,file])=>file?.source)) return;
  return require('./duo-blocks').plan(base,files);
}
async function mergedItem(row,dirs,maps,keys,picks) {
  const plan=await blockPlan(row,dirs,maps,keys);
  if (!plan) reject('duoStale');
  const input=plan.compose(picks===undefined?plan.blocks.map(b=>b.suggest):picks);
  if (!input) reject('invalid');
  return {...versionItem(row.name,'merged',maps,keys),input,after:hash(input.bytes)};
}

async function integrate(dirs,items,save,check=()=>{}) {
  const backup = path.join(dirs.container,'Sauvegarde-'+randomUUID().slice(0,8));
  await directory(dirs.container);
  await fs.mkdir(backup,{mode:0o700});
  for (const {name,before,versions} of items) {
    check();
    for (const [key,expected] of versions) await verify(dirs[key],name,expected);
    const old = await verify(dirs.original,name,before);
    if (old) await replace(backup,name,old,undefined);
  }
  const done = [];
  try {
    for (const item of items) {
      check();
      const {name,tool,before,after} = item;
      for (const [key,expected] of item.versions) if (key!==tool) await verify(dirs[key],name,expected);
      const input = item.input || await verify(dirs[tool],name,after);
      await replace(dirs.original,name,input,before);
      done.push(item);
    }
    const result = await save();
    if (!result.ok) reject(result.error);
    return backup;
  } catch (e) {
    let partial = false;
    for (const {name,before,after} of done.reverse()) {
      try { await replace(dirs.original,name,await verify(backup,name,before),after); }
      catch { partial = true; }
    }
    if (partial) return {error:'duoPartial',backup};
    throw e;
  }
}

function createDuo({operation,projectReady,overlap,running,save,confirm,invalidate,generation,recordChanges,resolveModel}) {
  const previews = new Map();
  function task(fn) {
    return operation(async (data,...args) => {
      const current = generation();
      const live = () => { if (current!==generation()) reject('cancelled'); };
      try { return await fn(data,live,...args); }
      catch (e) { return fail(e.duoError || 'duoIo'); }
    });
  }
  function reserved(data,dir,id) {
    if (!dir) return false;
    if (data.teams?.some(d=>{
      const dirs=paths(data,d);
      return overlap(dir,dirs.original) || overlap(dir,dirs.container);
    })) return true;
    return !!data.duos?.some(d=>{
      const dirs = paths(data,d);
      if (overlap(dir,dirs.original)) return true;
      return overlap(dir,dirs.container) && !(id===d.codex && dir===dirs.codex || id===d.claude && dir===dirs.claude);
    });
  }
  function idle(d,dirs,ownTask) {
    if (running.get(d.owner)!==ownTask || running.has(d.codex) || running.has(d.claude) || [...running.values()].some(t=>t!==ownTask && t.dir
        && (overlap(t.dir,dirs.original) || overlap(t.dir,dirs.container)))) reject('duoBusy');
  }
  function clear(d) {
    previews.delete(d.id);
    if (d.roles) return invalidate(d.owner);
    invalidate(d.codex);
    invalidate(d.claude);
  }

  const create = task(async (data,live,id,other,source,worktrees=false,choices) => {
    if (typeof worktrees!=='boolean') return fail('invalid');
    const p = data.profiles.find(x=>x.id===id && !x.archived);
    const q = data.profiles.find(x=>x.id===other && !x.archived);
    const dir = project(data,source)?.dir;
    if (!p || !q || p.tool===q.tool || p.projectId!==source || !dir) return fail('invalid');
    if (member(data,id) || member(data,other) || team(data,id) || team(data,other) || reserved(data,dir)) return fail('duoLocked');
    if (data.projects.length>148) return fail('limit');
    const d = {id:randomUUID(),source,[p.tool]:id,[q.tool]:other,left:randomUUID(),right:randomUUID()};
    if (worktrees) d.worktrees=true;
    const dirs = paths(data,d);
    idle(d,dirs);
    if (choices!==undefined) {
      d.choices={};
      for (const owner of [p,q]) {
        const value=choices?.[owner.tool];
        if (!validChoice(value)) return fail('invalid');
        const choice=await resolveModel(owner,'subscription',value.model,value.effort);
        if (choice.error) return fail(choice.error);
        d.choices[owner.tool]={model:choice.id,effort:choice.effort};
      }
    }
    if (!await projectReady(dir) || await stat(dirs.container) || reserved(data,dirs.container)) return fail('folder');
    const diagnostic=await require('./project-health').inspect(dir,2);
    if (diagnostic.error) return {...fail(diagnostic.error),diagnostic};
    if (!await confirm({action:'duo',dir,worktrees,folder:dirs.container,codex:p.tool==='codex'?p.name:q.name,
      diagnostic:require('./project-health').describe(diagnostic),
      claude:p.tool==='claude'?p.name:q.name})) return fail('cancelled');
    live();
    return prepareCopies(d,dirs,async()=>{
      (data.duos ||= []).push(d);
      data.projects.push({id:d.left,dir:dirs.codex},{id:d.right,dir:dirs.claude});
      for (const owner of [p,q]) {
        owner.projectId = owner.tool==='codex' ? d.left : d.right;
        owner.lastRun = 0;
      }
      live();
      const saved = await save(data);
      if (!saved.ok) reject(saved.error);
      clear(d);
    });
  });

  // Appelé sous le verrou du chat, avant le démarrage du premier processus.
  // Le groupe est enregistré avant l'envoi pour survivre à une interruption.
  async function prepareTeam(data,d,owner,persistTurn,ownTask,signal) {
    try {
      if (member(data,d.owner) || team(data,d.owner)) return fail('duoLocked');
      const dirs=paths(data,d);
      idle(d,dirs,ownTask);
      if (reserved(data,dirs.original) || reserved(data,dirs.container)) return fail('duoLocked');
      if (!await projectReady(dirs.original) || await stat(dirs.container)) return fail('folder');
      const result=await prepareCopies(d,dirs,async()=>{
        if (owner!==generation() || signal?.aborted) reject('cancelled');
        (data.teams ||= []).push(d);
        const saved=await save(data);
        if (!saved.ok) reject(saved.error);
        if (!persistTurn) return;
        const turn=await persistTurn().catch(()=>fail('storage'));
        if (!turn.ok) {
          data.teams=data.teams.filter(x=>x!==d);
          const rollback=await save(data).catch(()=>fail('storage'));
          if (!rollback.ok) return fail('storage');
          reject(turn.error);
        }
      });
      return {...result,dirs};
    } catch (e) {return fail(e.duoError || 'duoIo');}
  }
  async function prepareCopies(d,dirs,publish) {
    const dir=dirs.original;
    await directory(dir);
    await fs.mkdir(dirs.container,{mode:0o700});
    let repo;
    try {
      await directory(dirs.container);
      const targets=participants(d).map(key=>dirs[key]);
      if (d.worktrees) {
        repo=require('./duo-worktrees').create(dirs,overlap);
        await repo.prepare(d.id,participants(d),ignored);
      } else for (const dest of targets) await fs.mkdir(dest,{mode:0o700});
      const {found,skipped} = await scan(dir,targets);
      d.base = [...found];
      const error=await publish();
      if (error) return error;
      return {ok:true,count:found.size,skipped};
    } catch (e) {
      // Uniquement le dossier neuf créé par cette opération avant publication.
      if (path.dirname(dirs.container)===path.dirname(dir) && dirs.container!==dir
          && await fs.realpath(dirs.container).catch(()=>null)===dirs.container) {
        if (repo && !await repo.cancel()) reject('duoWorktree');
        await fs.rm(dirs.container,{recursive:true,force:true}).catch(()=>{});
      }
      throw e;
    }
  }
  // Ces opérations restent internes au chat. Une requête de la fenêtre
  // ne peut pas déclencher une fusion ni fournir des chemins à intégrer.
  const startAuto = task(async (data,live,d,owner,ownTask,signal)=>{
    if (!d.autoTeam || running.get(d.owner)!==ownTask || ownTask.turnId!==d.turnId ||
        owner!==generation() || signal.aborted) return fail('cancelled');
    live();
    return prepareTeam(data,d,owner,null,ownTask,signal);
  });
  async function snapshot(d,dirs,check) {
    const keys=participants(d), maps={};
    for (const key of ['original',...keys]) {
      check();
      maps[key]=(await scan(dirs[key])).found;
    }
    check();
    let rows=compare(new Map(d.base),maps,keys);
    if (d.pending) {
      const pending=new Set(d.pending);
      rows=rows.filter(row=>pending.has(row.name));
      for (const row of rows) {
        row.external=row.blocked;
        // Une version extérieure ne peut être remplacée que sur choix
        // explicite après un nouvel aperçu, contrôlé à nouveau à l'écriture.
        row.blocked=false;
      }
    }
    for (const row of rows) {
      if (row.author!=='conflict' || row.blocked || row.external) continue;
      check();
      const plan=await blockPlan(row,dirs,maps,keys);
      if (!plan) continue;
      if (!plan.conflicts) row.author='merged';
      row.blocks=plan.blocks.length;
    }
    return {maps,rows};
  }
  const mergeAuto=task(async (data,live,id,ownTask,owner,reports,signal,remember)=>{
    const d=data.teams?.find(x=>x.id===id);
    if (!d?.autoTeam || d.pending || d.turnId!==ownTask.turnId) return fail('invalid');
    const check=()=>{
      live();
      if (running.get(d.owner)!==ownTask || owner!==generation() || signal.aborted) reject('cancelled');
    };
    check();
    const dirs=paths(data,d);
    idle(d,dirs,ownTask);
    const keys=participants(d);
    const completed=reports.filter(r=>r.state==='done').map(r=>r.role);
    const {maps,rows}=await snapshot(d,dirs,check);
    const pending=[],items=[],skipped=[];
    const contributions=Object.fromEntries(keys.map(role=>[role,0]));
    let unchanged=0;
    for (const row of rows) {
      const writers=keys.filter(key=>row[key]);
      for (const role of writers) contributions[role]++;
      const ownerRole=ownTask.locks?.get(row.name.toLowerCase());
      if (ownerRole && writers.some(role=>role!==ownerRole)) {
        pending.push(row.name);
        continue;
      }
      if (writers.some(role=>!completed.includes(role))) {
        skipped.push(row.name);
        continue;
      }
      const tool=writers[0];
      if (row.author==='merged') {
        items.push(await mergedItem(row,dirs,maps,keys));
      } else if (row.author!=='conflict' && maps[tool].get(row.name)===maps.original.get(row.name)) {
        unchanged++;
      } else if (row.author==='conflict' || row.blocked) {
        pending.push(row.name);
      } else items.push(versionItem(row.name,tool,maps,keys));
    }
    const commit=async()=>{
      check();
      if (pending.length) {
        const keep=new Set(pending);
        d.pending=pending;
        d.completed=completed;
        d.base=d.base.filter(([name])=>keep.has(name));
      } else data.teams=data.teams.filter(x=>x!==d);
      return save(data);
    };
    let backup;
    if (items.length) {
      backup=await integrate(dirs,items,commit,check);
      if (backup.error) return {ok:false,...backup};
      if (remember) await remember(dirs.original,backup,items);
    } else {
      const result=await commit();
      if (!result.ok) return result;
    }
    // Borner les listes destinées à l'historique et à la synthèse.
    const sample=names=>names.slice(0,40).map(name=>name.slice(0,160));
    return {ok:true,count:items.length,deleted:items.filter(i=>i.after===undefined).length,contributions,
      conflicts:pending.length,skipped:skipped.length,unchanged,backup,folder:dirs.container,
      files:sample(items.map(item=>item.name)),removed:sample(items.filter(i=>i.after===undefined).map(i=>i.name)),pending:sample(pending),excluded:sample(skipped)};
  });
  const review = task(async (data,live,id) => {
    const d = group(data,id);
    if (!d) return fail('invalid');
    const dirs = paths(data,d);
    idle(d,dirs);
    previews.delete(id);
    const {maps,rows}=await snapshot(d,dirs,live);
    const incomplete = d.roles?.filter(role=>!d.completed?.includes(role)) || [];
    live();
    const token = randomUUID();
    previews.set(id,{token,rows,maps});
    return {ok:true,token,rows,incomplete};
  });
  const readFile = task(async (data,live,id,token,index) => {
    const d = group(data,id);
    const preview = previews.get(id);
    if (!d || !preview || preview.token!==token || !Number.isInteger(index) || !preview.rows[index]) return fail('duoStale');
    const dirs = paths(data,d);
    idle(d,dirs);
    const {name} = preview.rows[index];
    const versions = {};
    for (const key of ['original',...participants(d)]) {
      const file = await verify(dirs[key],name,preview.maps[key].get(name));
      if (!file) versions[key] = null;
      else if (file.source) versions[key]={binary:true,text:'',truncated:true,size:file.size};
      else {
        const binary = file.bytes.subarray(0,8192).includes(0);
        const text = binary ? '' : file.bytes.subarray(0,65536).toString('utf8');
        versions[key] = {binary,text,truncated:file.bytes.length>65536,size:file.bytes.length};
      }
    }
    live();
    const plan=await blockPlan(preview.rows[index],dirs,preview.maps,participants(d));
    return {ok:true,versions,...(plan?{blocks:plan.blocks}:{})};
  });

  // Fin sans intégration possible même si l'une des copies a disparu.
  const finish = task(async (data,live,id,token,choices) => {
    const d = group(data,id);
    if (!d || !Array.isArray(choices) || choices.length>32000) return fail('invalid');
    const keys=participants(d);
    const dirs = paths(data,d);
    idle(d,dirs);
    const items = [], used = new Set();
    const preview = previews.get(id);
    if (choices.length && (!preview || preview.token!==token)) return fail('duoStale');
    for (const choice of choices) {
      const index = choice?.index, tool = choice?.tool;
      if (!Number.isInteger(index) || used.has(index)) return fail('invalid');
      const row = preview.rows[index];
      if (!row || row.blocked) return fail('invalid');
      used.add(index);
      if (tool==='merged' && row.author==='merged' || tool==='blocks' && Array.isArray(choice.picks)) {
        items.push(await mergedItem(row,dirs,preview.maps,keys,tool==='blocks'?choice.picks:undefined));
      } else if (keys.includes(tool) && row[tool]) items.push(versionItem(row.name,tool,preview.maps,keys));
      else return fail('invalid');
    }
    if ((!d.pending || items.length) && !await confirm({action:d.pending?'resolveTeam':d.roles?'finishTeam':'finishDuo',
      dir:dirs.original,folder:dirs.container,count:items.length,
      deletions:items.filter(i=>i.after===undefined).length})) return fail('cancelled');
    live();
    const close = async () => {
      live();
      if (d.roles) {
        data.teams=data.teams.filter(x=>x!==d);
        return save(data);
      }
      data.duos = data.duos.filter(x=>x!==d);
      data.projects = data.projects.filter(x=>x.id!==d.left && x.id!==d.right);
      for (const p of data.profiles.filter(x=>x.id===d.codex || x.id===d.claude)) {
        p.projectId = d.source;
        p.lastRun = 0;
      }
      return save(data);
    };
    let backup;
    if (items.length) {
      backup = await integrate(dirs,items,close);
      if (backup.error) return {ok:false,...backup};
      if (d.roles && d.channel && recordChanges) {
        const tool=data.profiles.find(p=>p.id===d.owner).tool;
        await recordChanges(d,dirs.original,backup,items,tool).catch(()=>{});
      }
    } else {
      const result = await close();
      if (!result.ok) return result;
    }
    clear(d);
    return {ok:true,count:items.length,backup,folder:dirs.container};
  });
  return {create,review,readFile,finish,reserved,prepareTeam,startAuto,mergeAuto,reset:()=>previews.clear()};
}

module.exports = {createDuo,validDuos,member,team,paths,scan,checked,verify,replace,goodPath};
