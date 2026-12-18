// État privé du lanceur. Aucun chemin d'accès ni aucune commande ne
// proviennent du renderer. Les dossiers des CLI restent sous leur contrôle.
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { writeAtomicText, copyAtomic } = require('./atomic-file');
const {createDuo,validDuos,member,team,paths} = require('./code-duo');
const {validStudio,pause} = require('./code-studio');
const projectMemory=require('./project-memory');
const software=require('./local-software');
const teamEdits=require('./team-edits');
const scriptGrants=require('./script-grants');

const uuid = v => typeof v === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const validTool = v => v === 'codex' || v === 'claude';
const validName = v => typeof v === 'string' && v.length > 0 && v.length <= 60 && v === v.trim()
  && !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(v);
const validDir = v => typeof v === 'string' && v.length <= 4096 && path.isAbsolute(v)
  && !v.startsWith('\\\\') && !/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(v)
  && v === path.resolve(v) && v !== path.parse(v).root;
const unique = items => new Set(items).size === items.length;
const fail = error => ({ ok: false, error });
function contains(dir, file) {
  const rel = path.relative(dir, file);
  return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
}
const overlap = (a, b) => contains(a, b) || contains(b, a);

function valid(data) {
  if (!data || data.version !== 1 || !Array.isArray(data.profiles) || !Array.isArray(data.projects)
      || data.profiles.length > 100 || data.projects.length > 150) return false;
  const { profiles, projects } = data;
  return projects.every(p => p && uuid(p.id) && validDir(p.dir) && projectMemory.valid(p.memory) && software.valid(p.software)
      && teamEdits.valid(p.teamEdits,uuid) && teamEdits.validStudio(p.studioEdits,uuid) && scriptGrants.valid(p.scriptGrants,uuid))
    && profiles.every(p => p && uuid(p.id) && validName(p.name) && validTool(p.tool)
      && (p.watchDir === undefined || validDir(p.watchDir))
      && typeof p.archived === 'boolean' && (p.projectId === null || projects.some(x => x.id === p.projectId))
      && Number.isSafeInteger(p.lastRun) && p.lastRun >= 0
      && Array.isArray(p.notes) && p.notes.length <= projects.length
      && p.notes.every(n => n && projects.some(x => x.id === n.projectId) && typeof n.text === 'string' && n.text.length <= 4000)
      && unique(p.notes.map(n => n.projectId)))
    && unique([...profiles, ...projects].map(p => p.id))
    && unique(profiles.map(p => p.tool + '/' + p.name.toLowerCase()))
    && unique(projects.map(p => p.dir.toLowerCase())) && validDuos(data,uuid) && validStudio(data,uuid)
    && require('./studio-rules').valid(data,uuid);
}

// Une copie de secours peut précéder une révocation. Ne jamais faire revivre
// un accord ni une tâche planifiée : l'utilisateur les redonne s'il le souhaite.
function withoutGrants(data) {
  for (const p of data.projects) {
    for (const key of ['teamEdits','studioEdits','scriptGrants']) delete p[key];
    for (const entry of p.software || []) delete entry.conversations;
  }
  for (const task of data.tasks || []) task.enabled=false;
  return data;
}

function createCodeSpace({ root, storage, keyReady, choose, chooseImport, chooseSoftware, thumbnail, confirm, notify, tools, openEditor, session, output, chatEvent, chatLaunch, now, preview,openFolder,studioLaunch }) {
  const file = path.join(root, 'code-space.dat');
  const backup = file + '.bak';
  let restored = false;
  const running = new Map();
  const states = new Map();
  let detected;
  let tail = Promise.resolve();
  let pending = 0;
  let generation = 0;

  // « damaged » : contenu indéchiffrable ou tronqué. Un fichier lisible mais
  // refusé par valid() peut venir d'une version plus récente, et un accès
  // refusé peut être passager : dans ces deux cas, ne rien restaurer.
  async function decode(target) {
    let raw;
    try {
      if ((await fs.stat(target)).size > 4 * 1024 * 1024) return {};
      raw = await fs.readFile(target, 'utf8');
    } catch (e) {
      return e.code === 'ENOENT' ? {missing:true} : {};
    }
    let data;
    try {
      const { result } = await storage.decryptStringAsync(Buffer.from(raw, 'base64'));
      data = JSON.parse(result);
    } catch { return {damaged:true}; }
    return valid(data) ? {data} : {};
  }
  async function read() {
    const main = await decode(file);
    if (main.data) return main.data;
    if (!main.missing && !main.damaged) return null;
    const copy = await decode(backup);
    if (main.missing && copy.missing) return { version: 1, profiles: [], projects: [] };
    if (!copy.data || !(await keyReady())) return null;
    const data = withoutGrants(copy.data);
    try {
      if (main.damaged) await fs.copyFile(file,file+'.'+randomUUID()+'.damaged',fs.constants.COPYFILE_EXCL);
      const sealed = await storage.encryptStringAsync(JSON.stringify(data));
      await writeAtomicText(file, sealed.toString('base64'));
    } catch { return null; }
    restored = true;
    console.warn('[code] état illisible ou absent : copie de secours restaurée');
    return data;
  }

  async function save(data) {
    if (!valid(data)) return fail('invalid');
    const text = JSON.stringify(data);
    if (Buffer.byteLength(text) > 2500000) return fail('limit');
    if (!(await keyReady())) return fail('key');
    const sealed = await storage.encryptStringAsync(text);
    // Chaque opération a relu et validé le fichier courant avant d'arriver ici.
    // Une copie impossible ne doit pas empêcher l'enregistrement lui-même.
    await copyAtomic(file, backup).catch(e => {
      if (e.code !== 'ENOENT') console.warn('[code] copie de secours impossible :', e.code || e.message);
    });
    await writeAtomicText(file, sealed.toString('base64'));
    return { ok: true };
  }

  // Sérialiser aussi la vérification d'identité et la réservation du projet.
  // Un double clic ne doit jamais démarrer deux agents dans le même dossier.
  // « background » : suite d'un travail déjà lancé (file, bilan d'équipe, tâche
  // planifiée, demande d'un agent). Elle attend son tour mais n'est jamais
  // refusée parce que l'interface a déjà beaucoup d'appels en attente.
  // La limite arrête un emballement de l'interface, pas son usage normal : ouvrir
  // l'équipe puis ses accès place déjà 10 appels en file sur un PC lent.
  function operation(fn, { background = false } = {}) {
    return (...args) => {
      if (!background && pending >= 40) return Promise.resolve(fail('busy'));
      pending++;
      const owner = generation;
      tail = tail.then(async () => {
        const data = await read();
        if (generation !== owner) return fail('cancelled');
        if (!data) return fail('unreadable');
        await chat.loadQueue(data);
        return generation===owner?fn(data,...args):fail('cancelled');
      }).catch(() => fail('storage')).finally(() => { pending--; });
      return tail;
    };
  }

  // Accords demandés par un agent pendant son travail. Une seule fenêtre à la
  // fois, hors du verrou : l'utilisateur peut être absent et les autres
  // conversations doivent pouvoir continuer et s'enregistrer.
  let asking = Promise.resolve();
  function decision(fn) {
    return (...args) => {
      const job = asking.then(() => fn(...args));
      asking = job.catch(() => {});
      return job;
    };
  }

  const list = operation(async (data, refresh) => {
    if (!detected || refresh === true) detected = await tools.detect();
    if (refresh === true) for (const p of data.profiles) chat.invalidate(p.id);
    return {
      ok: true, ...(restored ? {restored:true} : {}), projects: data.projects.map(({id,dir})=>({id,dir})), tools: { codex: !!detected.codex, claude: !!detected.claude },
      profiles: data.profiles.map(p => {
        const d = member(data,p.id);
        const pair = d && {id:d.id,source:d.source,folder:paths(data,d).container,peer:p.tool==='codex'?d.claude:d.codex};
        const group=team(data,p.id);
        if (pair && d.worktrees) pair.worktrees=true;
        if (pair && d.choices) pair.choice=d.choices[p.tool];
        const copies=group && {id:group.id,source:group.source,roles:group.roles,turnId:group.turnId,
          conflicts:group.pending?.length,folder:paths(data,group).container};
        if (copies && group.worktrees) copies.worktrees=true;
        const task=running.get(p.id);
        return {...p,duo:pair,team:copies,queued:chat.queued(p.id),auth:states.get(p.id) || 'unchecked',running:task?.action || null,
          ...(task?.crew?{crewThread:task.threadId}:task?.coordinator?{coordinator:task.coordinator}:{}),
          sessionId:running.get(p.id)?.sessionId || null};
      })
    };
  });

  const add = operation(async (data, tool, name) => {
    if (!validTool(tool) || !validName(name)) return fail('invalid');
    if (data.profiles.length >= 100) return fail('limit');
    if (data.profiles.some(p => p.tool === tool && p.name.toLowerCase() === name.toLowerCase())) return fail('duplicate');
    const id = randomUUID();
    data.profiles.push({ id, tool, name, projectId: null, archived: false, lastRun: 0, notes: [] });
    return { ...await save(data), id };
  });

  const rename = operation(async (data, id, name) => {
    const p = data.profiles.find(x => x.id === id);
    if (!p || !validName(name)) return fail('invalid');
    if (running.has(id)) return fail('busy');
    if (data.profiles.some(x => x !== p && x.tool === p.tool && x.name.toLowerCase() === name.toLowerCase())) return fail('duplicate');
    p.name = name;
    return save(data);
  });

  const archive = operation(async (data, id, archived) => {
    const p = data.profiles.find(x => x.id === id);
    if (!p || typeof archived !== 'boolean') return fail('invalid');
    if (running.has(id)) return fail('busy');
    if (member(data,id) || team(data,id)) return fail('duoLocked');
    await chat.clear(id);
    if (archived) {
      pause(data,id);
      teamEdits.clearProfile(data,id);
    }
    p.archived = archived;
    return save(data);
  });

  // null ouvre la boîte native. Sinon, seule la référence d'un dossier
  // précédemment choisi sur ce poste est acceptée.
  const project = operation(async (data, id, projectId) => {
    const p = data.profiles.find(x => x.id === id && !x.archived);
    if (!p) return fail('invalid');
    if (running.has(id)) return fail('busy');
    if (member(data,id) || team(data,id)) return fail('duoLocked');
    let entry = data.projects.find(x => x.id === projectId);
    if (projectId === null) {
      const picked = await choose();
      if (!picked) return fail('cancelled');
      const dir = await fs.realpath(picked).catch(() => null);
      if (!validDir(dir) || overlap(dir, root) || !(await fs.stat(dir)).isDirectory()) return fail('folder');
      entry = data.projects.find(x => path.relative(x.dir, dir) === '');
      if (!entry) {
        if (data.projects.length >= 150) return fail('limit');
        entry = { id: randomUUID(), dir };
        data.projects.push(entry);
      }
    }
    if (!entry) return fail('invalid');
    if (duo.reserved(data,entry.dir,id)) return fail('duoLocked');
    if (p.projectId !== entry.id) {p.lastRun = 0;blender.disconnect(id);}
    chat.invalidate(id);
    p.projectId = entry.id;
    return save(data);
  });

  const forget = operation(async (data, projectId) => {
    const project = data.projects.find(x => x.id === projectId);
    if (!project) return fail('invalid');
    if (duo.reserved(data,project.dir)) return fail('duoLocked');
    if ([...running.values()].some(x => x.dir === project.dir)) return fail('busy');
    data.projects = data.projects.filter(x => x !== project);
    if (data.tasks) data.tasks = data.tasks.filter(t=>t.projectId!==projectId);
    for (const p of data.profiles) {
      if (p.projectId === projectId) { blender.disconnect(p.id); p.projectId = null; p.lastRun = 0; }
      p.notes = p.notes.filter(n => n.projectId !== projectId);
    }
    return save(data);
  });

  const note = operation(async (data, id, projectId, text) => {
    if (member(data,id)) return fail('duoLocked');
    const p = data.profiles.find(x => x.id === id && !x.archived);
    if (!p || !projectId || p.projectId !== projectId || typeof text !== 'string' || text.length > 4000) return fail('invalid');
    p.notes = p.notes.filter(n => n.projectId !== projectId);
    if (text) p.notes.push({ projectId, text });
    return save(data);
  });

  const cleaned=new Map();
  async function context(p) {
    if (!detected) detected = await tools.detect();
    const present = async () => !!detected[p.tool] && !!(await fs.stat(detected[p.tool]).catch(() => null))?.isFile();
    // Une mise à jour de l'outil peut déplacer son programme pendant la session.
    if (detected[p.tool] && !await present()) detected = await tools.detect();
    if (!await present()) return null;
    const exe = detected[p.tool];
    const parent = path.join(root, 'code-profiles', p.id);
    const home = path.join(parent, 'config');
    const neutral = path.join(parent, 'connexion');
    for (const folder of [path.dirname(parent), parent, home, neutral]) {
      await fs.mkdir(folder, { recursive: true, mode: 0o700 });
      // Ne pas suivre une jonction qui redirigerait vers un autre profil.
      if (path.relative(folder, await fs.realpath(folder))) throw new Error('profile');
    }
    if (p.tool==='codex') {
      if (!cleaned.has(neutral)) cleaned.set(neutral,require('./chat-images').cleanLeftovers(neutral).catch(()=>{}));
      await cleaned.get(neutral);
    }
    return { tool: p.tool, exe, home, neutral };
  }

  const check = operation(async (data, id) => {
    const p = data.profiles.find(x => x.id === id && !x.archived);
    if (!p) return fail('invalid');
    if (running.has(id)) return fail('busy');
    const ctx = await context(p);
    if (!ctx) return fail('missing');
    chat.invalidate(id);
    states.set(id, await tools.status(ctx));
    return { ok: true };
  });

  async function projectReady(dir, exe) {
    if (!validDir(dir) || overlap(dir, root) || (exe && contains(dir, exe))) return false;
    try {
      return !path.relative(dir, await fs.realpath(dir)) && (await fs.stat(dir)).isDirectory();
    } catch { return false; }
  }

  const editor = operation(async (data, id, projectId) => {
    const p = data.profiles.find(x => x.id === id && !x.archived && x.projectId === projectId);
    const dir = data.projects.find(x => x.id === projectId)?.dir;
    if (!p || !(await projectReady(dir))) return fail('folder');
    if (duo.reserved(data,dir,id)) return fail('duoLocked');
    if (!(await confirm({ tool: p.tool, name: p.name, action: 'editor', dir }))) return fail('cancelled');
    if (!(await openEditor(dir))) return fail('folder');
    return { ok: true, dir };
  });

  const run = operation(async (data, id, projectId, action) => {
    const owner = generation;
    const p = data.profiles.find(x => x.id === id && !x.archived);
    if (!p || !['login', 'logout', 'start', 'resume'].includes(action)) return fail('invalid');
    const work = action === 'start' || action === 'resume';
    const dir = work ? data.projects.find(x => x.id === p.projectId)?.dir : null;
    if (work && (!dir || p.projectId !== projectId)) return fail('folder');
    if (work && duo.reserved(data,dir,id)) return fail('duoLocked');
    if (running.has(id)) return fail('busy');
    for (const active of running.values()) {
      if ((!work && !active.dir && active.tool === p.tool) || (dir && active.dir && overlap(dir, active.dir))) return fail('busy');
    }
    const ctx = await context(p);
    if (!ctx) return fail('missing');
    if (work && !(await projectReady(dir, ctx.exe))) return fail('folder');
    if (work || action === 'login') {
      const auth = await tools.status(ctx);
      states.set(id, auth);
      if (action === 'login' && auth === 'subscription') return fail('connected');
      if (work && auth !== 'subscription') return fail(auth);
    }
    const duoChoice=action==='start' && member(data,id)?.choices?.[p.tool];
    if (duoChoice) {
      const choice=await chat.resolveModel(p,'subscription',duoChoice.model,duoChoice.effort,ctx);
      if (choice.error) return choice;
    }
    const permission = await confirm({ tool: p.tool, name: p.name, action, dir, exe: ctx.exe });
    if (!permission) return fail('cancelled');
    if (work && !(await projectReady(dir, ctx.exe))) return fail('folder');
    if (owner !== generation) return fail('cancelled');
    if (!work && (teamEdits.clearProfile(data,id) || data.tasks?.some(t=>t.owner===id && t.enabled))) {
      pause(data,id);
      const saved = await save(data);
      if (!saved.ok) return saved;
    }
    const sessionId = work ? randomUUID() : null;
    const current = { id, tool: p.tool, dir, action, sessionId, buffer: [] };
    running.set(id, current);
    const done = (success, failure) => {
      if (running.get(id) !== current) return;
      running.delete(id);
      states.delete(id);
      chat.invalidate(id);
      current.failed = !success;
      notify(id, success, sessionId, success ? null : { ...failure, action, projectId: work ? projectId : null });
    };
    try {
      if (work) {
        const preferMxc = p.tool === 'codex' && permission.preferMxc === true;
        current.terminal = await session({ ...ctx, action, cwd: dir, preferMxc, duoChoice }, text => {
          if (running.get(id) !== current) return;
          if (current.buffer) current.buffer.push(text);
          else output(id, sessionId, text);
        }, done);
        if (owner !== generation) {
          current.terminal.stop();
          return fail('cancelled');
        }
      } else {
        await chat.clear(id);
        await tools.launch({ ...ctx, action, cwd: ctx.neutral }, done);
      }
    } catch {
      running.delete(id);
      return fail('launch');
    }
    if (work) {
      if (current.failed) return fail('ended');
      p.lastRun = Date.now();
      const saved = await save(data).catch(() => null);
      if (current.failed) return fail('ended');
      if (!saved?.ok) return fail('date');
    }
    return { ok: true };
  });

  // Le jeton change à chaque démarrage, même sur le même projet. Les frappes,
  // redimensionnements et sorties tardives ne passent jamais à la session suivante.
  function withSession(fn) {
    return (id, token, ...args) => {
      const active = running.get(id);
      if (!active?.terminal || !token || active.sessionId !== token || active.stopping) return false;
      try { return fn(active, ...args); } catch { return false; }
    };
  }
  const input = withSession(({ terminal }, text) => {
    if (typeof text !== 'string' || !text.length || text.length > 65536) return false;
    terminal.write(text);
    return true;
  });
  const resize = withSession(({ terminal }, cols, rows) => {
    if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 2 || rows < 1 || cols > 1000 || rows > 500) return false;
    terminal.resize(cols, rows);
    return true;
  });
  const ack = withSession((active, size) => {
    if (!Number.isInteger(size) || size < 0 || size > 1024 * 1024) return false;
    if (size === 0 && active.buffer) {
      const queued = active.buffer;
      active.buffer = null;
      for (const text of queued) output(active.id, active.sessionId, text);
    } else if (size) active.terminal.ack(size);
    return true;
  });
  const stop = withSession(active => {
    active.terminal.stop();
    active.stopping = true;
    return true;
  });
  const watchFolder = operation(async (data,id,enable) => {
    const owner = generation;
    const p = data.profiles.find(x => x.id === id && !x.archived);
    if (!p || typeof enable !== 'boolean') return fail('invalid');
    if (running.has(id)) return fail('busy');
    if (enable) {
      const [picked] = await chooseImport('pc',p.tool,p.name);
      if (!picked) return fail('cancelled');
      if (!validDir(picked) || !await projectReady(picked)) return fail('folder');
      if (data.profiles.some(x => x.id !== id && x.watchDir && overlap(x.watchDir,picked))) return fail('linked');
      if (!await confirm({tool:p.tool,name:p.name,action:'watch',dir:picked})) return fail('cancelled');
      p.watchDir = picked;
    } else delete p.watchDir;
    if (owner !== generation) return fail('cancelled');
    chat.invalidate(id);
    return save(data);
  });
  const duo = createDuo({operation,projectReady,overlap,running,save,confirm,
    resolveModel:(...args)=>chat.resolveModel(...args),
    recordChanges:(...args)=>chat.recordChanges(...args),
    invalidate:id => chat.invalidate(id),generation:() => generation});
  const workbench=require('./project-workbench').create({operation,projectReady,reserved:duo.reserved,running,overlap,generation:()=>generation,confirm,preview});
  const catalog=software.create({operation,projectReady,save,choose:chooseSoftware,confirm,running,overlap,generation:()=>generation});
  const cliPaths=async()=>detected ||= await tools.detect();
  const blender=require('./blender-studio').create({root,operation,decision,confirm,projectReady,generation:()=>generation,running,thumbnail,openFolder,launch:studioLaunch,save,cliPaths});
  const chat = require('./code-chat').createChat({
    root, storage, keyReady, operation, decision, running, states, context, tools, projectReady, overlap, confirm, chooseImport,
    generation: () => generation, emit: chatEvent, launch: chatLaunch, reserved:duo.reserved, prepareTeam:duo.prepareTeam,
    startAuto:duo.startAuto,mergeAuto:duo.mergeAuto,saveSpace:save,now,preview,thumbnail,blender,
    cliPaths
  });
  function reset() {
    generation++;
    duo.reset();
    workbench.reset();
    catalog.reset();
    blender.reset();
    chat.reset();
    for (const [id, active] of running) {
      if (!active.sessionId) continue;
      stop(id, active.sessionId);
      running.delete(id);
      states.delete(id);
    }
  }

  return {
    list, add, rename, archive, project, forget, note, check, run, editor, watchFolder,
    memory:projectMemory.create({operation,save}),
    rules:require('./studio-rules').create({operation,save,projectReady}),
    workbench:workbench.project,
    software:catalog.settings,
    blender:blender.handle,
    care:require('./project-health').create({operation,projectReady,tools,states,backup:chat.backup,context,info:chat.info,running}),
    git:require('./project-git').createGit({operation,projectReady,running,overlap,reserved:duo.reserved,generation:()=>generation,confirm,suggest:chat.suggest}),
    input, resize, ack, stop, reset, chat, duo,
    hasSessions: () => !!chat.queued() || [...running.values()].some(active => active.sessionId || ['chat','suggest'].includes(active.action)),
    isIdle: () => !pending && chat.isIdle(), whenIdle: () => tail.then(() => chat.whenIdle())
  };
}

module.exports = { createCodeSpace };
