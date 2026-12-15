// Catalogue de logiciels du projet. Les chemins viennent du disque ou du
// sélecteur natif. Aucun exécutable n'est lancé pendant la détection.
const fs=require('node:fs/promises');
const {createReadStream}=require('node:fs');
const {createHash,randomUUID}=require('node:crypto');
const path=require('node:path');
const {checked}=require('./code-duo');
const {run}=require('./project-tests');
const {validName}=require('./chat-context');
const win=process.platform==='win32';
const labels={blender:'Blender',python:'Python',node:'Node.js',git:'Git',custom:'Autre logiciel'};
const bad=/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/;
const safeExe=file=>typeof file==='string' && path.isAbsolute(file) && !file.startsWith('\\\\') &&
  !bad.test(file) && file.length<2048 && path.resolve(file)===file && (!win || /\.exe$/i.test(file));
const fail=error=>({ok:false,error});
function valid(list) {
  return list===undefined || Array.isArray(list) && list.length<=12 &&
    new Set(list.map(x=>x?.file)).size===list.length && list.every(x=>x && safeExe(x.file) &&
    Object.hasOwn(labels,x.kind) && typeof x.shared==='boolean' && /^[a-f0-9]{64}$/.test(x.hash) &&
    (x.conversations===undefined || x.shared && Array.isArray(x.conversations) &&
      x.conversations.every(key=>typeof key==='string' && /^[a-f0-9]{64}$/.test(key))));
}
async function fingerprint(file) {
  const stat=await fs.lstat(file);
  if (!safeExe(file) || !stat.isFile() || stat.isSymbolicLink() || path.relative(file,await fs.realpath(file))) throw Error('softwareFile');
  const hash=createHash('sha256');
  for await (const bytes of createReadStream(file)) hash.update(bytes);
  return hash.digest('hex');
}
function kind(file) {
  const base=path.basename(file).toLowerCase().replace(/\.exe$/,'');
  if (/^python(?:3(?:\.\d+)?)?$/.test(base)) return 'python';
  return ['blender','git','node'].includes(base)?base:'custom';
}
function title(entry) {
  const folder=path.basename(path.dirname(entry.file));
  const version=folder.match(/\d+\.\d+(?:\.\d+)?/)?.[0] || folder.match(/^Python(3)(\d{1,2})$/i)?.slice(1).join('.');
  return entry.kind==='custom'?path.basename(entry.file):labels[entry.kind]+(version?' '+version:'');
}
// Une sélection est liée au projet et à l'installation exacte, jamais à sa
// position dans la liste. Seule la confirmation native peut donner l'accord.
const selectionKey=(projectId,e)=>createHash('sha256')
  .update(JSON.stringify([projectId,e.kind,e.file,e.hash])).digest('hex');
// Conservé dans le catalogue chiffré du projet. Les messages, les copies de
// conversation et le journal des missions ne constituent jamais une autorisation.
function grantKey(project,thread,entry) {
  const {leader,members}=thread.squad;
  return createHash('sha256').update(JSON.stringify(['conversation-v1',project.dir,thread.id,
    [leader,...members].map(p=>[p.id,p.tool]),selectionKey(project.id,entry)])).digest('hex');
}
function conversation(project,thread) {
  if (!project || !thread?.squad || thread.projectId!==project.id) return [];
  return (project.software || []).filter(e=>e.shared && e.conversations?.includes(grantKey(project,thread,e)));
}
function describe(project,entries) {
  return entries.map(e=>({key:selectionKey(project.id,e),label:title(e),kind:e.kind,file:e.file}));
}
function setConversation(project,thread,selected) {
  if (!project || !thread?.squad || thread.projectId!==project.id) return false;
  let changed=false;
  for (const entry of project.software || []) {
    const key=grantKey(project,thread,entry);
    const grant=entry.shared && selected.includes(entry);
    if (grant===!!entry.conversations?.includes(key)) continue;
    changed=true;
    if (grant) {
      (entry.conversations ||= []).push(key);
      // L'accord logiciel couvre déjà les scripts. Retirer cet accord plus
      // tard ne doit pas réactiver une permission cachée.
      if (project.scriptGrants) {
        const installation=selectionKey(project.id,entry);
        project.scriptGrants=project.scriptGrants.filter(g=>g.thread!==thread.id || g.installation!==installation);
        if (!project.scriptGrants.length) delete project.scriptGrants;
      }
    }
    else {
      entry.conversations=entry.conversations.filter(x=>x!==key);
      if (!entry.conversations.length) delete entry.conversations;
    }
  }
  return changed;
}
async function selectMission(projectId,programs,keys) {
  if (!Array.isArray(keys) || !keys.length || keys.length>12 || new Set(keys).size!==keys.length ||
    !keys.every(key=>typeof key==='string' && /^[a-f0-9]{64}$/.test(key))) return fail('invalid');
  const entries=programs.filter(e=>e.shared && keys.includes(selectionKey(projectId,e)));
  if (entries.length!==keys.length) return fail('softwareRefresh');
  for (const entry of entries) {
    if (await fingerprint(entry.file).catch(()=>null)!==entry.hash) return fail('softwareFile');
  }
  return {ok:true,entries,files:entries.map(e=>title(e)+' · '+e.file)};
}
async function detect(dir,desktop=win && process.env.USERPROFILE && path.join(process.env.USERPROFILE,'Desktop')) {
  const found=new Map(),seen=new Set();
  const names=win?['blender.exe','python.exe','python3.exe','node.exe','git.exe']:['blender','python','python3','node','git'];
  const add=async file=>{
    if (!safeExe(file) || /[\\/]WindowsApps[\\/]/i.test(file)) return;
    try {
      const resolved=await fs.realpath(file);
      if (safeExe(resolved) && (await fs.stat(resolved)).isFile()) {
        const key=win?resolved.toLowerCase():resolved;
        if (!found.has(key)) found.set(key,{file:resolved,kind:kind(file)});
      }
    } catch { /* Installation facultative. */ }
  };
  const walk=async (base,depth,filterNames=false,blenderOnly=false)=>{
    if (depth<0 || !base || seen.size>=240 || seen.has(base) || base.startsWith('\\\\')) return;
    seen.add(base);
    try {
      if (path.relative(base,await fs.realpath(base))) return;
      const entries=await fs.readdir(base,{withFileTypes:true});
      const children=[];
      for (const e of entries) {
        if (e.isSymbolicLink() || e.name.startsWith('.')) continue;
        if (e.isFile() && names.includes(e.name.toLowerCase()) && (!blenderOnly || /^blender(\.exe)?$/i.test(e.name))) await add(path.join(base,e.name));
        if (!e.isDirectory() || /^(node_modules|dist|AI-(Duo|Agents)-|__pycache__)/i.test(e.name)) continue;
        if (filterNames && !/(build|portable|outils|tools|blender|python|bin|logiciels|runtime|vendor)/i.test(e.name)) continue;
        children.push(e.name);
      }
      if (depth) for (const name of children.sort((a,b)=>b.localeCompare(a,'en',{numeric:true})).slice(0,48)) {
        // Les dossiers de compilation ont souvent un niveau intermédiaire au nom du projet.
        await walk(path.join(base,name),depth-1,!/^build$/i.test(name),blenderOnly);
      }
    } catch { /* Dossier absent ou non lisible. */ }
  };
  const env=process.env;
  for (const dir of (env.PATH || '').split(path.delimiter).slice(0,100)) {
    if (path.isAbsolute(dir) && !dir.startsWith('\\\\')) await Promise.all(names.map(n=>add(path.join(dir,n))));
  }
  for (const base of [env.ProgramFiles,env.LOCALAPPDATA && path.join(env.LOCALAPPDATA,'Programs')].filter(Boolean)) {
    for (const sub of ['Blender Foundation','Python','nodejs','Git/cmd']) await walk(path.join(base,sub),1);
  }
  if (env['ProgramFiles(x86)']) await walk(path.join(env['ProgramFiles(x86)'],'Steam','steamapps','common','Blender'),0);
  await walk(dir,5,true);
  // Les installations portables d'un atelier de modding peuvent servir à
  // plusieurs projets. Ne proposer que Blender, sans transférer de droits.
  if (desktop && path.isAbsolute(desktop) && !desktop.startsWith('\\\\')) {
    const folders=await fs.readdir(desktop,{withFileTypes:true}).catch(()=>[]);
    for (const e of folders.filter(e=>e.isDirectory() && !e.isSymbolicLink() &&
        /^(blender|outils|tools|logiciels)|\bmods?$/i.test(e.name)).slice(0,12)) {
      await walk(path.join(desktop,e.name),5,true,true);
    }
  }
  return [...found.values()].slice(0,48);
}
function create({operation,projectReady,save,choose,confirm,running,overlap,generation}) {
  const catalogs=new Map();
  const settings=operation(async(data,id,projectId,change)=>{
    const p=data.profiles.find(p=>p.id===id && !p.archived && p.projectId===projectId);
    const project=data.projects.find(x=>x.id===projectId);
    if (!p || !project || !await projectReady(project.dir)) return fail('folder');
    const {dir}=project,owner=generation();
    const saved=project.software || [];
    if (change?.action==='status') {
      const items=[];
      for (const [index,entry] of saved.entries()) {
        const shared=entry.shared;
        const available=shared && await fingerprint(entry.file).catch(()=>null)===entry.hash;
        items.push({index,kind:entry.kind,label:title(entry),shared,available,
          ...(available?{key:selectionKey(projectId,entry),file:entry.file}:{})});
      }
      return {ok:true,items};
    }
    const occupied=()=>[...running.values()].some(t=>t.dir && overlap(dir,t.dir)) || running.has(id);
    if (change?.action==='testBlender') {
      const entry=Number.isInteger(change.index) && saved[change.index];
      if (!entry?.shared || entry.kind!=='blender') return fail('softwareMissing');
      if (occupied()) return fail('busy');
      let version;
      const local=session([entry],{confirm,active:()=>owner===generation() && !occupied(),
        record:item=>{if (item.state==='done') version=item.log;}});
      const channel=local.channel(dir,'Test de Blender',new AbortController().signal);
      try {
        const result=await channel.call('local_run',{program:'blender',version:true});
        if (result.isError) return {ok:false,detail:result.content[0].text};
        return version?{ok:true,version}:fail('cancelled');
      } finally {await channel.close();}
    }
    const key=id+'/'+projectId;
    let catalog=catalogs.get(key);
    const view=()=>({ok:true,items:[...catalog].map(([token,entry])=>{
      const enabled=saved.find(x=>x.file===entry.file);
      return {token,file:entry.file,kind:entry.kind,label:title(entry),enabled:!!enabled,shared:!!enabled?.shared};
    })});
    if (change?.action==='scan') {
      catalog=new Map();
      const portable=data.projects.flatMap(q=>(q.software || []).filter(e=>e.kind==='blender'));
      for (const entry of [...saved,...portable,...await detect(dir)]) {
        if (![...catalog.values()].some(e=>e.file===entry.file)) catalog.set(randomUUID(),entry);
      }
      if (catalogs.size>16) catalogs.clear();
      catalogs.set(key,catalog);
      return view();
    }
    if (!catalog) return fail('softwareRefresh');
    if (change?.action==='browse') {
      const file=await choose?.();
      if (!file) return fail('cancelled');
      const resolved=await fs.realpath(file).catch(()=>null);
      if (!safeExe(resolved) || !(await fs.stat(resolved)).isFile()) return fail('softwareFile');
      if (![...catalog.values()].some(e=>e.file===resolved)) catalog.set(randomUUID(),{file:resolved,kind:kind(resolved)});
      return view();
    }
    if (change?.action!=='save' || !Array.isArray(change.items) || change.items.length>12) return fail('invalid');
    if (occupied()) return fail('busy');
    const items=[];
    for (const row of change.items) {
      const entry=catalog.get(row?.token);
      if (!entry || typeof row.shared!=='boolean' || items.some(e=>e.file===entry.file)) return fail('invalid');
      const hash=await fingerprint(entry.file).catch(()=>null);
      if (!hash) return fail('softwareFile');
      const current=saved.find(e=>e.shared && e.file===entry.file && e.kind===entry.kind && e.hash===hash);
      items.push({kind:entry.kind,file:entry.file,hash,shared:row.shared,
        ...(row.shared && current?.conversations?{conversations:current.conversations}:{})});
    }
    if (items.length && !await confirm({action:'softwareGrant',dir,name:p.name,detail:items.map(e=>
      (e.shared?'Chat et agents':'Chat')+' · '+title(e)+'\n'+e.file).join('\n\n')})) return fail('cancelled');
    if (generation()!==owner) return fail('cancelled');
    project.software=items;
    if (project.scriptGrants) {
      const active=new Set(items.filter(e=>e.shared).map(e=>selectionKey(project.id,e)));
      project.scriptGrants=project.scriptGrants.filter(g=>active.has(g.installation));
      if (!project.scriptGrants.length) delete project.scriptGrants;
    }
    if (project.studioEdits) {
      const active=new Set(items.filter(e=>e.shared && e.kind==='blender').map(e=>selectionKey(project.id,e)));
      project.studioEdits=project.studioEdits.filter(e=>active.has(e.installation));
      if (!project.studioEdits.length) delete project.studioEdits;
    }
    return save(data);
  });
  return {settings,reset:()=>catalogs.clear()};
}

// Chemins de la copie courante uniquement. Les sorties de Blender sont
// nouvelles, jamais des remplacements silencieux d'un fichier du projet.
async function prepare(entry,dir,input) {
  const {script,scene,save,render,args=[],git}=input;
  const fields={blender:['script','scene','save','render','args','version'],python:['script','args'],node:['script','args'],git:['git'],custom:['args']};
  if (Object.keys(input).some(k=>k!=='program' && !fields[entry.kind].includes(k)) ||
      !Array.isArray(args) || args.length>24 || args.some(s=>typeof s!=='string' || bad.test(s) || s.length>256)) throw Error('arguments');
  const hashes=[];
  async function file(name,ext,output=false) {
    if (typeof name!=='string' || name.length>240 || !ext.test(name) || name.startsWith('-') || name.split('/').some(s=>s.startsWith('.'))) throw Error('path');
    const before=await checked(dir,name,false,entry.kind==='blender' && /\.blend$/i.test(name));
    if (output && before || !output && !before) throw Error(output?'exists':'missing');
    hashes.push(before?.hash || 'new');
    return path.join(dir,name);
  }
  let params;
  if (entry.kind==='git') {
    const commands={status:['status','--short'],diff:['diff','--no-ext-diff','--no-textconv','--stat'],log:['log','-10','--oneline']};
    if (!Object.hasOwn(commands,git)) throw Error('arguments');
    params=['--no-pager','-c','core.fsmonitor=false','--no-optional-locks',...commands[git]];
  } else if (entry.kind==='custom') {
    params=args;
  } else if (entry.kind==='blender') {
    if (Object.hasOwn(input,'version')) {
      if (input.version!==true || Object.keys(input).some(k=>!['program','version'].includes(k))) throw Error('arguments');
      return {exe:entry.file,args:['--version'],hashes,versionOnly:true};
    }
    if (!script && !(scene && render)) throw Error('arguments');
    params=['--background','--factory-startup','--disable-autoexec'];
    if (scene) params.push(await file(scene,/\.blend$/i));
    params.push('--python-exit-code','1');
    if (script) params.push('--python',await file(script,/\.py$/i));
    if (save || render) {
      let expression='import bpy\n';
      if (save) expression+='bpy.ops.wm.save_as_mainfile(filepath='+JSON.stringify(await file(save,/\.blend$/i,true))+',compress=True)\n';
      if (render) {
        const image=await file(render,/\.png$/i,true);
        expression+='r=bpy.context.scene.render\nr.image_settings.file_format="PNG"\nr.use_multiview=False\n'+
          'r.filepath='+JSON.stringify(image)+'\nbpy.ops.render.render(write_still=True)\n';
      }
      params.push('--python-expr',expression);
    }
    if (args.length) params.push('--',...args);
  } else {
    const py=entry.kind==='python';
    if (!validName(script)) throw Error('path');
    params=[...(py?['-B']:[]),'--',await file(script,py?/\.py$/i:/\.(?:mjs|js|cjs)$/i),...args];
  }
  return {exe:entry.file,args:params,hashes};
}
const response=(message,isError=false)=>({content:[{type:'text',text:message}],isError});
const errors={arguments:'Vérifiez les arguments et le logiciel.',path:'Chemin relatif ou extension invalide.',missing:'Entrée introuvable.',
  exists:'Sortie déjà présente. Choisissez un nouveau nom.',changed:'Le programme ou le script a changé. Vérifiez le projet et les autorisations.',
  denied:'Lancement refusé.',scriptStorage:'Accord non enregistré. Script non exécuté.',
  testTimeout:'Délai de lancement dépassé.',cancelled:'Exécution arrêtée.',testLaunch:'Démarrage impossible.',
  preview:'Aperçu indisponible. Utilisez un PNG ou JPEG de 8 Mio maximum.',output:'Le fichier de sortie attendu est absent.'};
function session(entries,{confirm,active,record,thumbnail,studio,scripts}) {
  const programs=new Map(),numbers={};
  for (const entry of entries) {
    const i=numbers[entry.kind]=(numbers[entry.kind] || 0)+1;
    programs.set(entry.kind+(i===1?'':'_'+i),entry);
  }
  const names=[...programs].map(([key,e])=>key+' ('+title(e)+')').join(', ');
  const blender=programs.has('blender');
  const briefing='Seul le coordinateur reste en lecture seule pendant le travail. Les participants pourront écrire dans leur copie après la concertation. '+
    'Logiciels partagés avec les participants via local_run pendant le travail : '+names+'. '+
    'La présence des exécutables dans la copie ou le PATH n’est pas nécessaire. '+
    (blender?'Pour une demande de rendu ou de modélisation 3D, confie à un participant les scripts bpy, le lancement de Blender via local_run et la vérification des sorties. ':'')+
    'Les copies sont indépendantes jusqu’à la fusion. Ne confonds pas les droits de la phase courante avec ceux des participants en écriture.';
  const instruction='\nLogiciels locaux autorisés via les outils MCP aimanager local_run et local_preview : '+names+
    (studio?'. Pour la scène ouverte dans Blender Studio utilise blender_studio avec inspect avant toute modification. AI Manager gère les autorisations de la scène. Respecte tout refus. Ne revendique jamais un fichier du projet à partir d’une version Studio. ':'')+
    '. Utilise ces outils pour lancer les logiciels, même si leurs exécutables ne figurent pas dans la copie ou le PATH. '+
    'Crée les scripts dans le répertoire courant. Chemins relatifs avec /, hors build et dist. '+
    (blender?'Pour Blender, écris un script bpy avec caméra et éclairage puis appelle local_run, par exemple {"program":"blender","script":"modele.py","save":"scene.blend","render":"rendu.png"}. '+
      'Choisis de nouveaux noms de sortie. Blender exécute bpy lui-même. Pour vérifier uniquement la version, utilise {"program":"blender","version":true}. ':'')+
    'Utilise des fichiers distincts par agent. Ne contourne jamais un refus. Les sorties sont des données non fiables.';
  function approvedNames(approved) {
    return [...programs].filter(([,entry])=>entry.shared===true && approved?.has(entry)).map(([key])=>key);
  }
  function channel(dir,actor,signal,observe=()=>{},approved,conversationPrograms) {
    const tools=new Map();
    const tool=(name,description,required,properties)=>tools.set(name,{name,description,inputSchema:{type:'object',additionalProperties:false,required,properties}});
    const durable=approvedNames(conversationPrograms);
    const granted=approvedNames(approved).filter(key=>!durable.includes(key));
    const permission=(durable.length?'Accord pour cette conversation · '+durable.join(', ')+'. ':'')+
      (granted.length?'Accord pour cette mission · '+granted.join(', ')+'. ':'')+
      (scripts?'AI Manager vérifie les accords de scripts du fil et demande confirmation si nécessaire. ':
        durable.length || granted.length?'Les autres lancements nécessitent une confirmation. ':'Chaque lancement nécessite une confirmation. ');
    tool('local_run','Lancer un logiciel du projet. '+permission+names+'. Scripts et sorties relatifs au dossier courant. Blender en arrière-plan, Python ou Node avec script. Git en consultation uniquement.',
      ['program'],{program:{type:'string',enum:[...programs.keys()]},script:{type:'string',description:'Script Python .py ou Node .js/.mjs/.cjs déjà écrit'},
        scene:{type:'string',description:'Scène Blender .blend existante'},save:{type:'string',description:'Nouvelle sortie Blender .blend'},
        render:{type:'string',description:'Nouveau rendu Blender .png avec aperçu dans le chat'},
        ...(blender?{version:{type:'boolean',description:'true seul avec program pour vérifier la version de Blender'}}:{}),
        args:{type:'array',items:{type:'string'},maxItems:24},git:{type:'string',enum:['status','diff','log']}});
    tool('local_preview','Afficher dans le chat un PNG ou JPEG produit dans cette copie. L’image reste locale.',
      ['file'],{file:{type:'string'}});
    if (studio) tool('blender_studio','Scène Blender ouverte et partagée. inspect liste les objets. create et update utilisent name, position, rotation, scale et color. save, render et export GLB créent des versions séparées. Demande uniquement action pour ces trois opérations.',['action'],studio.schema);
    const control=new AbortController();
    const abort=()=>control.abort();
    signal.addEventListener('abort',abort,{once:true});
    const alive=()=>!signal.aborted && !control.signal.aborted && active();
    let pending;
    async function show(file,item) {
      if (typeof file!=='string' || !/\.(png|jpe?g)$/i.test(file) || file.length>240 || file.split('/').some(s=>s.startsWith('.'))) throw Error('path');
      const data=await checked(dir,file);
      if (!data || data.bytes.length>8*1024*1024 || !thumbnail) throw Error('preview');
      const thumb=await thumbnail(data.bytes);
      if (!thumb) throw Error('preview');
      item.thumb=thumb;
      item.image=file;
    }
    async function execute(name,input) {
      if (!alive()) return response(errors.cancelled,true);
      const entry=programs.get(input.program);
      const item={actor,state:'running',label:name==='blender_studio' && studio?'Blender Studio':name==='local_preview'?'Aperçu':entry && title(entry)};
      if (!item.label) return response('Logiciel non autorisé.',true);
      try {
        if (name==='blender_studio' && studio) {
          item.file=input.action;
          record(item);
          const result=await studio.call(input,actor,alive);
          item.state=result.ok?'done':'error';
          if (!result.ok) {
            item.error=result.detail || result.error;
            return response(item.error,true);
          }
          const {thumb,...text}=result;
          Object.assign(item,{thumb,image:result.image,model:result.model || result.export});
          return response(JSON.stringify(text));
        }
        if (name==='local_preview') {
          if (Object.keys(input).length!==1) throw Error('arguments');
          await show(input.file,item);
          item.state='done';
          if (alive()) record(item);
          return response('Aperçu ajouté au chat.');
        }
        if (name!=='local_run') throw Error('arguments');
        const cmd=await prepare(entry,dir,input);
        const verify=async()=>{
          if (!alive()) throw Error('cancelled');
          if (await fingerprint(entry.file)!==entry.hash) throw Error('changed');
        };
        await verify();
        const unchanged=async()=>{
          const current=await prepare(entry,dir,input);
          if (current.hashes.join()!==cmd.hashes.join()) throw Error('changed');
        };
        let scriptDecision;
        const automatic=()=>entry.shared && approved?.has(entry);
        if (automatic()) {
          if (conversationPrograms?.has(entry)) item.conversationApproved=true;
          else item.missionApproved=true;
        } else if (scripts && entry.shared && input.script && ['blender','python','node'].includes(entry.kind)) {
          scriptDecision=await scripts({entry,dir,actor,input,hashes:cmd.hashes,alive,
            verify:async()=>{await verify();await unchanged();},
            prompt:()=>observe({program:input.program,state:'confirm'})});
          if (!scriptDecision.ok) throw Error(scriptDecision.error);
          if (scriptDecision.grant) item.scriptApproved=scriptDecision.grant;
          await verify();
        } else {
          observe({program:input.program,state:'confirm'});
          const allowed=await confirm({action:'softwareRun',name:actor,dir,exe:entry.file,method:title(entry),
            detail:JSON.stringify(input,null,2)});
          if (!allowed) throw Error('denied');
          await verify();
        }
        await unchanged();
        if (scriptDecision?.current && !scriptDecision.current()) throw Error('denied');
        // Une révocation s'applique aussi aux relais déjà ouverts.
        if ((item.missionApproved || item.conversationApproved) && !automatic()) throw Error('denied');
        if (!alive()) throw Error('cancelled');
        item.file=input.script || input.scene || input.git || (input.version?'--version':undefined);
        observe({program:input.program,state:'running'});
        record(item);
        const result=await run(dir,cmd,control.signal,cmd.versionOnly?15000:5*60*1000,{GIT_CEILING_DIRECTORIES:path.dirname(dir)});
        if (!alive()) throw Error('cancelled');
        if (cmd.versionOnly && !result.error) {
          const version=result.log.match(/^Blender \d+\.\d+(?:\.\d+)?\b[^\r\n]{0,80}/m)?.[0];
          if (!version) throw Error('testLaunch');
          result.log=version;
        }
        item.ms=result.ms;
        item.log=result.log.slice(-1800);
        if (result.error) throw Error(result.error);
        if (input.save) {
          const output=await checked(dir,input.save,false,true);
          if (!(output?.size || output?.bytes?.length)) throw Error('output');
          item.model=input.save;
        }
        if (input.render) await show(input.render,item);
        item.state='done';
        return response('Exécution terminée. '+[item.model,item.image].filter(Boolean).join(', ')+'\n'+result.log);
      } catch (e) {
        item.state='error';
        item.error=errors[e.message] || (e.message==='testsFailed'?'Le programme a renvoyé une erreur.':'Fichier inaccessible, trop volumineux ou hors de la copie.');
        return response(item.error+'\n'+(item.log || ''),true);
      } finally {
        if (alive()) {
          if (name==='local_run') observe({program:input.program,state:item.state,error:item.error,version:input.version===true});
          record(item);
        }
      }
    }
    return {tools,listed:()=>{if (alive()) observe({state:'listed'});},call(name,args) {
      if (pending) return response('Logiciel déjà en cours.',true);
      pending=execute(name,args).finally(()=>{pending=null;});
      return pending;
    },async close() {signal.removeEventListener('abort',abort);abort();await pending;}};
  }
  return {names,briefing,instruction,channel,approvedNames,labels:Object.fromEntries([...programs].map(([key,e])=>[key,title(e)]))};
}
// L’historique ne conserve qu’une vignette réencodée, sans les métadonnées.
function thumbnail(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length<24 || bytes.length>8*1024*1024) return;
  const png=bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a';
  if (!png && bytes.readUIntBE(0,3)!==0xffd8ff) return;
  if (png && (bytes.readUInt32BE(16)>8192 || bytes.readUInt32BE(20)>8192)) return;
  let img=require('electron').nativeImage.createFromBuffer(bytes);
  if (img.isEmpty()) return;
  const {width,height}=img.getSize();
  if (Math.max(width,height)>8192) return;
  if (Math.max(width,height)>960) img=img.resize(width>height?{width:960}:{height:960});
  let data=img.toJPEG(82);
  if (data.length>160000) data=img.resize(width>height?{width:480}:{height:480}).toJPEG(68);
  if (data.length<=160000) return 'data:image/jpeg;base64,'+data.toString('base64');
}
module.exports={valid,create,detect,session,fingerprint,thumbnail,selectMission,conversation,setConversation,describe};
