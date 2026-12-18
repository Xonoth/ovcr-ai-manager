// Passerelle par session privée sur le disque local. Aucun port ni évaluation
// de texte fourni par un modèle. Les versions sont hors des copies de travail.
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {randomUUID,createHash}=require('node:crypto');
const {spawn}=require('node:child_process');
const {fingerprint,describe}=require('./local-software');
const teamEdits=require('./team-edits');
const {environment}=require('./code-tools');
const {checked}=require('./code-duo');
const {writeAtomicText}=require('./atomic-file');
const fail=error=>({ok:false,error});
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const output=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.(blend|glb|png)$/;
const actions=['inspect','create','update','save','render','export'];
const vector={type:'array',items:{type:'number'},minItems:3,maxItems:3};
const schema={action:{type:'string',enum:actions},name:{type:'string'},shape:{type:'string',enum:['cube','sphere','cylinder','plane']},
  position:vector,scale:vector,rotation:{...vector,description:'Angles XYZ en degrés'},color:{type:'string',description:'Couleur #RRGGBB'}};
function valid(q) {
  if (!q || typeof q!=='object' || Array.isArray(q) || !actions.includes(q.action)) return false;
  if (!['create','update'].includes(q.action)) return Object.keys(q).length===1;
  if (typeof q.name!=='string' || !q.name.trim() || Buffer.byteLength(q.name)>63 || /[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(q.name)) return false;
  if (q.action==='create'?!schema.shape.enum.includes(q.shape):q.shape!==undefined || Object.keys(q).length<3) return false;
  return Object.keys(q).every(k=>Object.hasOwn(schema,k) &&
    (!['position','scale','rotation'].includes(k) || Array.isArray(q[k]) && q[k].length===3 &&
      q[k].every(v=>Number.isFinite(v) && Math.abs(v)<=100000 && (k!=='scale' || v>0))) &&
    (k!=='color' || typeof q.color==='string' && /^#[\da-f]{6}$/i.test(q.color)));
}
async function directory(dir) {
  await fs.mkdir(dir,{recursive:true,mode:0o700});
  if (path.relative(dir,await fs.realpath(dir))) throw Error('folder');
}
async function versions(dir) {
  const files=(await fs.readdir(dir,{withFileTypes:true})).filter(f=>f.isFile() && output.test(f.name));
  const rows=await Promise.all(files.map(async f=>{
    const stat=await fs.lstat(path.join(dir,f.name));
    return {name:f.name,size:stat.size,at:stat.mtimeMs};
  }));
  return rows.sort((a,b)=>b.at-a.at).slice(0,100);
}
async function readResult(s) {
  try {
    const file=path.join(s.mail,'result.json');
    const st=await fs.lstat(file);
    if (!st.isFile() || st.isSymbolicLink() || st.size>512000) return;
    return JSON.parse(await fs.readFile(file,'utf8'));
  } catch {return null;}
}
function create({root,operation,decision=fn=>fn,confirm,projectReady,generation,running,thumbnail,openFolder,launch=spawn,save,cliPaths}) {
  const sessions=new Map();
  const key=(id,project)=>id+'/'+project;
  function detach(s) {
    if (!s || sessions.get(s.key)!==s) return;
    sessions.delete(s.key);
    clearInterval(s.timer);
    fs.unlink(path.join(s.mail,'alive')).catch(()=>{});
    fs.unlink(path.join(s.mail,'request.json')).catch(()=>{});
    // L’instance graphique reste ouverte, y compris les scènes non enregistrées.
    const expiry=setTimeout(()=>fs.rm(s.mail,{recursive:true,force:true}).catch(()=>{}),60000);
    expiry.unref?.();
  }
  async function connect(p,project,entry,input) {
    const owner=generation(),id=key(p.id,project.id);
    if (!entry || entry.kind!=='blender' || input.shared && !entry.shared) return fail('softwareMissing');
    if (sessions.has(id) || running.has(p.id)) return fail('busy');
    if (await fingerprint(entry.file)!==entry.hash) return fail('softwareFile');
    const dir=path.join(root,'blender-studio',project.id,p.id);
    let scene;
    if (input.scene) {
      if (typeof input.scene!=='string' || input.scene.length>240 || !/\.blend$/i.test(input.scene) ||
          !await checked(project.dir,input.scene,false,true)) return fail('folder');
      scene=path.join(project.dir,input.scene);
    }
    const attach=input.action==='attach';
    const share=input.shared===true;
    if (!await confirm({action:'studioLink',name:p.name,dir:project.dir,exe:entry.file,detail:
      (attach?'Création du script de connexion à charger dans Blender.':'Lancement de Blender Studio · '+(scene || 'scène de départ'))+
      '\nVersions locales\n'+dir+'\n\n'+(share?'Accès des participants de vos équipes via ce profil.':'Profil actif uniquement.')}) || owner!==generation()) return fail('cancelled');
    if (await fingerprint(entry.file)!==entry.hash) return fail('softwareFile');
    await directory(dir);
    const mail=await fs.mkdtemp(path.join(os.tmpdir(),'aim-blender-'));
    const script=path.join(mail,'AI-Manager-Studio.py');
    const body=await fs.readFile(path.join(__dirname,'blender-studio.py'),'utf8');
    await fs.writeFile(script,'AI_MANAGER_MAIL = '+JSON.stringify(mail)+'\nAI_MANAGER_VERSIONS = '+JSON.stringify(dir)+'\n'+body,{flag:'wx',mode:0o600});
    const lease=path.join(mail,'alive');
    await fs.writeFile(lease,'1',{flag:'wx',mode:0o600});
    if (owner!==generation()) return fail('cancelled');
    const s={key:id,entry,dir,mail,script:attach?script:undefined,shared:share,project:project.dir,
      temporary:createHash('sha256').update(randomUUID()).digest('hex'),tail:Promise.resolve()};
    sessions.set(id,s);
    s.timer=setInterval(()=>fs.utimes(lease,new Date(),new Date()).catch(()=>detach(s)),10000);
    s.timer.unref?.();
    if (!attach) {
      try {
        const child=launch(entry.file,['--factory-startup','--disable-autoexec',...(scene?[scene]:[]),'--python',script],
          {cwd:mail,windowsHide:true,stdio:'ignore',env:environment(process.env)});
        child.on('error',()=>detach(s));
        child.on('exit',()=>detach(s));
        child.unref?.();
      } catch {detach(s);return fail('launch');}
    }
    return {ok:true,waiting:true,script:attach?script:null,shared:share};
  }
  async function command(s,q,allowed=()=>true) {
    if (!valid(q)) return fail('invalid');
    if (s.busy || s.uncertain) return fail(s.uncertain?'studioUncertain':'busy');
    s.busy=true;
    try {
      if (!await readResult(s)) return fail('studioWaiting');
      if (!allowed() || sessions.get(s.key)!==s) return fail('cancelled');
      const id=randomUUID(),file=path.join(s.mail,'request.json');
      await writeAtomicText(file,JSON.stringify({...q,id}));
      const until=Date.now()+(q.action==='inspect'?7000:180000);
      while (Date.now()<until && sessions.get(s.key)===s && allowed()) {
        await delay(160);
        const result=await readResult(s);
        if (result?.id!==id) continue;
        if (!result.ok) return {ok:false,error:'studioAction',detail:String(result.error).slice(0,500)};
        return result;
      }
      s.uncertain=true;
      await fs.unlink(file).catch(()=>{});
      return fail('studioUncertain');
    } finally {s.busy=false;}
  }
  const prepare=operation(async(data,id,projectId,q)=>{
    const p=data.profiles.find(v=>v.id===id && v.projectId===projectId && !v.archived);
    const project=p && data.projects.find(v=>v.id===projectId);
    if (!project || !q) return fail('folder');
    const s=sessions.get(key(id,projectId)),dir=path.join(root,'blender-studio',project.id,p.id);
    if (q.action==='detach') {detach(s);return {ok:true};}
    if (q.action==='access') {
      const link=await sharedScene(project,id);
      return {ok:true,linked:!!s,scene:link && {token:link.s.temporary,label:link.identity.label,temporary:link.identity.temporary}};
    }
    if (q.action==='latest') {
      if (!s || s.uncertain || s.busy) return fail('studioWaiting');
      const current=await readResult(s);
      if (!current?.ok || q.last===current.id) return {ok:true};
      return {ok:true,current,versions:await versions(dir)};
    }
    if (!await projectReady(project.dir)) return fail('folder');
    const programs=project.software || [];
    if (['start','attach'].includes(q.action)) return connect(p,project,programs.find(e=>e.kind==='blender'),q);
    await directory(dir);
    if (q.action==='status') {
      const current=s && await readResult(s);
      return {ok:true,linked:!!s,connected:!!current,uncertain:!!s?.uncertain,shared:s?.shared,
        script:s?.script,dir,versions:await versions(dir),registered:programs.some(e=>e.kind==='blender')};
    }
    if (q.action==='folder') return {ok:!!await openFolder?.(dir)};
    if (q.action==='preview' && typeof q.name==='string' && output.test(q.name) && q.name.endsWith('.png')) {
      const img=await checked(dir,q.name);
      const thumb=img && await thumbnail?.(img.bytes);
      return thumb?{ok:true,thumb}:fail('image');
    }
    if (!s || !programs.some(e=>e.kind==='blender' && e.hash===s.entry.hash && e.file===s.entry.file)) return fail('studioWaiting');
    return {job:command(s,q)};
  });
  async function handle(...args) {
    const value=await prepare(...args);
    return value.job || value;
  }
  // Le lien local fournit l'identité de la scène. Ni le modèle ni le renderer
  // ne peuvent désigner le fil, les membres ou la scène d'une commande MCP.
  async function sharedScene(project,id) {
    const s=sessions.get(key(id,project.id));
    if (!s?.shared || s.uncertain || s.project!==project.dir) return;
    const entry=project.software?.find(e=>e.shared && e.kind==='blender' && e.hash===s.entry.hash && e.file===s.entry.file);
    if (!entry || !await readResult(s)) return;
    if (!s.identity) {
      try {
        const file=path.join(s.mail,'connected');
        const st=await fs.lstat(file);
        if (!st.isFile() || st.isSymbolicLink() || st.size>8192) return;
        const {scene,label}=JSON.parse(await fs.readFile(file,'utf8'));
        if (typeof label!=='string' || scene!==null && (typeof scene!=='string' || !/^[a-f0-9]{64}$/.test(scene))) return;
        s.identity={scene:scene || s.temporary,temporary:!scene,label:label.replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,' ').slice(0,360)};
      } catch {return;}
    }
    if (sessions.get(s.key)!==s) return;
    const installation=describe(project,[entry])[0].key;
    return {s,installation,identity:s.identity};
  }
  async function binding(project,thread) {
    if (!thread?.squad || thread.projectId!==project?.id) return;
    const link=await sharedScene(project,thread.squad.leader.id);
    if (!link) return;
    const {s,installation}=link;
    const scope=await teamEdits.scope(project,thread,await cliPaths());
    if (!scope || sessions.get(s.key)!==s) return;
    const stored=project.studioEdits?.find(e=>e.thread===thread.id);
    const active=stored?.scope===scope && stored.installation===installation && stored.scene===s.identity.scene;
    return {s,scope,installation,active,identity:s.identity};
  }
  function grant(project,thread,link) {
    if (!link || sessions.get(link.s.key)!==link.s || link.s.uncertain) return false;
    const {leader,members}=thread.squad;
    teamEdits.removeStudio(project,thread.id);
    (project.studioEdits ||= []).push({thread:thread.id,profiles:[leader,...members].map(m=>m.id),
      scope:link.scope,installation:link.installation,...link.identity});
    return true;
  }
  async function status(project,thread) {
    const saved=project?.studioEdits?.find(e=>e.thread===thread.id);
    const link=await binding(project,thread);
    return {active:!!link?.active,available:!!link,label:link?.identity.label,temporary:link?.identity.temporary,token:link?.s.temporary,
      saved:saved && (!saved.temporary || link?.active)?saved.label:undefined};
  }
  const usable=(link,request)=>link && sessions.get(link.s.key)===link.s && !link.s.uncertain &&
    (!request || request.allowed() && request.s===link.s);
  function ask(project,thread,{s,identity},request) {
    const {leader}=thread.squad;
    return confirm({action:request?'studioEdit':'studioGrant',name:request?.actor || leader.name,
      dir:project.dir,detail:request?JSON.stringify(request.input,null,2):'',exe:s.entry.file,
      crew:{title:thread.title,roster:teamEdits.describe(thread.squad),label:identity.label,temporary:identity.temporary}});
  }
  // Accord demandé depuis le panneau de l'équipe, pendant une opération.
  async function permit(data,project,thread) {
    const owner=generation();
    const link=await binding(project,thread);
    const current=()=>owner===generation() && usable(link);
    if (!current()) return fail('studioWaiting');
    if (link.active) return {ok:true};
    const {scope}=link;
    const response=await ask(project,thread,link);
    if (!current() || response?.approveStudioThread!==true) return fail('cancelled');
    if (!await projectReady(project.dir) || scope!==await teamEdits.scope(project,thread,await cliPaths()) ||
        !current()) return fail('studioWaiting');
    if (!grant(project,thread,link)) return fail('studioWaiting');
    return save(data);
  }
  async function examine(data,thread,request) {
    const id=thread.squad.leader.id;
    const project=data.projects.find(v=>v.id===thread.projectId);
    if (!project || running.get(id)?.threadId!==thread.id || !request.allowed() ||
        !data.profiles.some(p=>p.id===id && !p.archived && p.projectId===project.id)) return fail('cancelled');
    const link=await binding(project,thread);
    if (!usable(link,request)) return fail('studioWaiting');
    return link.active?{ok:true}:{ok:true,ask:true,project,link};
  }
  const check=operation(examine,{background:true});
  const record=operation(async(data,thread,request,asked)=>{
    const now=await examine(data,thread,request);
    if (!now.ok || !now.ask) return now;
    if (!await projectReady(now.project.dir) || !usable(now.link,request) || now.link.scope!==asked.scope ||
        now.link.identity.scene!==asked.identity.scene || !grant(now.project,thread,now.link)) return fail('studioWaiting');
    return save(data);
  },{background:true});
  // Demande d'un agent : la question est posée hors du verrou, puis la scène,
  // le fil et le projet sont contrôlés à nouveau avant d'enregistrer l'accord.
  const checkTeam=decision(async(thread,request)=>{
    const owner=generation();
    const asked=await check(thread,request);
    if (!asked.ok || !asked.ask) return asked;
    const response=await ask(asked.project,thread,asked.link,request);
    if (owner!==generation() || !usable(asked.link,request)) return fail('cancelled');
    if (response===true) return {ok:true};
    if (response?.approveStudioThread!==true) return fail('cancelled');
    return record(thread,request,asked.link);
  });
  function access(p,project,team,programs,getThread) {
    const s=sessions.get(key(p.id,project.id));
    if (!s || s.project!==project.dir || !programs.some(e=>e.kind==='blender' && e.file===s.entry.file && e.hash===s.entry.hash) ||
        team && !s.shared) return;
    async function execute(input,actor,allowed) {
      if (!valid(input)) return fail('invalid');
      if (!allowed() || sessions.get(s.key)!==s) return fail('cancelled');
      if (input.action!=='inspect') {
        const thread=team && getThread?.();
        if (thread?.squad && thread.squad.leader.id===p.id && thread.projectId===project.id) {
          const decision=await checkTeam(thread,{s,input,actor,allowed});
          if (!decision.ok) return decision;
        } else if (await confirm({action:'studioEdit',name:actor,dir:project.dir,detail:JSON.stringify(input,null,2)})!==true) return fail('cancelled');
      }
      const result=await command(s,input,allowed);
      if (result.ok && input.action==='render' && thumbnail && output.test(result.image)) {
        const img=await checked(s.dir,result.image);
        if (img) result.thumb=await thumbnail(img.bytes);
      }
      return result;
    }
    return {schema,call(input,actor,allowed=()=>true) {
      // Une seule commande à la fois sur la scène. L'accord est relu à la
      // sortie de la file, y compris si un autre participant vient de l'obtenir.
      const job=s.tail.then(()=>execute(input,actor,allowed));
      s.tail=job.catch(()=>{});
      return job;
    }};
  }
  return {handle,access,status,permit,binding,grant,reset(){for (const s of sessions.values()) detach(s);},
    disconnect:id=>{for (const s of sessions.values()) if (s.key.startsWith(id+'/')) detach(s);}};
}
module.exports={create,valid};
