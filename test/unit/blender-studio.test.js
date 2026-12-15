const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {spawn}=require('node:child_process');
const {randomUUID}=require('node:crypto');
const studio=require('../../blender-studio');
const local=require('../../local-software');
const file=process.env.OVCR_TEST_BLENDER;
const delay=ms=>new Promise(r=>setTimeout(r,ms));

test('Studio · opérations structurées uniquement',()=>{
  assert.ok(studio.valid({action:'create',name:'Camion',shape:'cube',position:[1,2,3],color:'#90baf0'}));
  assert.ok(studio.valid({action:'update',name:'Cube',rotation:[50,-25,0]}));
  for (const q of [null,{action:'python'},{action:'save',file:'../a.blend'},{action:'inspect',script:'x'},
    {action:'update',name:'X',color:'#01234!'},{action:'create',name:'Cube',shape:'plane',rotation:[0,0,Infinity]},
    {action:'update',name:'X',scale:[1,0,1]},{action:'update',name:'A',position:[0,1]},{action:'update',name:'\0',color:'#123455'}])
    assert.equal(studio.valid(q),false);
});
test('Studio · accord distinct par fil, installation, équipe et scène, retrait et reconnexion',async t=>{
  const rights=require('../../team-edits');
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'studio-fil-'));
  const exe=path.join(root,'blender.exe');
  await fs.writeFile(exe,'test sans lancement');
  const entry={kind:'blender',file:exe,hash:await local.fingerprint(exe),shared:true};
  const project={dir:root,id:randomUUID(),software:[entry]};
  const leader={id:randomUUID(),projectId:project.id,tool:'codex',name:'Pilote',alias:'Coordination'};
  const member={id:randomUUID(),tool:'claude',name:'Création',alias:'Claude1'};
  const thread={id:randomUUID(),projectId:project.id,title:'Atelier',squad:{leader,members:[member]}};
  const data={projects:[project],profiles:[leader,member]};
  let choice=false,saves=0;
  const running=new Map();
  const create=()=>studio.create({root,operation:fn=>(...args)=>fn(data,...args),projectReady:async()=>true,
    confirm:async q=>q.action==='studioLink' || choice,generation:()=>0,running,cliPaths:async()=>({codex:'a',claude:'b'}),
    save:async()=>{saves++;return {ok:true};}});
  let link=create();
  const connect=async(scene,shared=true)=>{
    link.reset();
    link=create();
    const result=await link.handle(leader.id,project.id,{action:'attach',shared});
    const folder=path.dirname(result.script);
    await fs.writeFile(path.join(folder,'connected'),JSON.stringify({scene,label:'Démonstration'}));
    await fs.writeFile(path.join(folder,'result.json'),'{"ok":true}');
  };
  t.after(async()=>{link.reset();await fs.rm(root,{recursive:true,force:true,maxRetries:4});});
  const active=async (target=thread)=>!!(await link.status(project,target)).active;
  const grant=()=>link.permit(data,project,thread);
  await connect(null);
  for (choice of [false,true,{approveForConversation:true},{approveProjectEdits:true}]) {
    assert.equal((await grant()).error,'cancelled');
  }
  assert.equal(saves,0);
  choice={approveStudioThread:true};
  assert.ok((await grant()).ok);
  assert.ok(await active());
  assert.equal(project.teamEdits,undefined);
  assert.deepEqual(local.conversation(project,thread),[]);
  assert.ok(!await active({...thread,id:randomUUID()}));
  assert.ok(!await active({...thread,squad:{leader,members:[{...member,id:randomUUID()}]}}));
  await connect(null);
  assert.ok(!await active());
  const scene='a'.repeat(64);
  await connect(scene);
  assert.ok((await grant()).ok);
  assert.ok(rights.validStudio(project.studioEdits,id=>typeof id==='string'));
  assert.equal(project.studioEdits.length,1);
  await connect(scene);
  assert.ok(await active());
  const hash=entry.hash;
  project.software=[{...entry,hash:'b'.repeat(64)}];
  assert.ok(!await active());
  project.software=[{...entry,hash}];
  await connect(scene,false);
  assert.ok(!await active());
  await connect('b'.repeat(64));
  assert.ok(!await active());
  assert.ok(rights.clearProfile(data,member.id));
  await connect(scene);
  assert.ok(!await active());
  assert.ok((await grant()).ok);
  assert.ok(rights.removeStudio(project,thread.id));
  assert.ok(!await active());
});
test('Studio · liaison, droits, modification, rendu, versions et export avec Blender réel',{skip:!file,timeout:140000},async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'studio-real-'));
  const entry={kind:'blender',file,hash:await local.fingerprint(file),shared:true};
  const project={dir:root,id:randomUUID(),software:[entry]};
  const p={id:randomUUID(),projectId:project.id,name:'Codex'};
  let child,allow=false,trace='',requests=0;
  const running=new Map();
  const link=studio.create({root,operation:fn=>(...args)=>fn({projects:[project],profiles:[p]},...args),
    projectReady:async()=>true,confirm:async()=>{requests++;return allow;},generation:()=>0,running,
    cliPaths:async()=>({codex:'a',claude:'b'}),save:async()=>({ok:true}),
    thumbnail:bytes=>bytes.readUInt32BE(0)===0x89504e47?'png':'',
    launch(exe,args,opts) {
      child=spawn(exe,['--background','--python-exit-code','1',...args],{...opts,stdio:['ignore','pipe','pipe']});
      child.stdout.on('data',d=>trace+=d);
      child.stderr.on('data',d=>trace+=d);
      return child;
    }});
  t.after(async()=>{
    link.reset();
    if (child?.exitCode===null) {child.ref();await delay(600);if (child.exitCode===null) child.kill();}
    await fs.rm(root,{recursive:true,force:true,maxRetries:4});
  });
  const call=(action,options={})=>link.handle(p.id,p.projectId,{action,...options});
  assert.equal((await call('start')).error,'cancelled');
  allow=true;
  assert.ok((await call('start',{shared:true})).ok);
  for (let i=0;i<180 && child.exitCode===null && !(await call('status')).connected;i++) await delay(150);
  const scene=await call('inspect');
  assert.ok(scene.ok,JSON.stringify(scene)+trace.slice(-1000));
  assert.ok(scene.objects.some(o=>o.name==='Cube'));
  assert.ok(!link.access({...p,id:randomUUID()},project,true,[entry]));
  const session=local.session([entry],{studio:link.access(p,project,true,[entry]),active:()=>true,record:()=>{}});
  const agent=session.channel(root,'Claude · agent1',new AbortController().signal);
  const command=args=>agent.call('blender_studio',args);
  assert.ok(agent.tools.has('blender_studio'));
  const create={action:'create',name:'Benne',shape:'cube',position:[1,0,1],color:'#2375dd'};
  allow=false;
  assert.ok((await command(create)).isError);
  allow=true;
  const made=await command(create);
  assert.ok(!made.isError,JSON.stringify(made));
  const result=await call('update',{name:'Benne',scale:[2,1,1]});
  assert.deepEqual(result.objects.find(o=>o.name==='Benne').scale,[2,1,1]);
  const image=await call('render');
  assert.ok(image.ok,JSON.stringify(image)+trace.slice(-500));
  assert.equal((await call('preview',{name:image.image})).thumb,'png');
  const save=await call('save');
  assert.ok(save.ok);
  const exported=await call('export');
  assert.ok(exported.ok && exported.bytes>100,JSON.stringify(exported)+trace.slice(-500));
  const {versions}=await call('status');
  assert.equal(versions.filter(v=>v.name.endsWith('.blend')).length,3);
  assert.equal(versions.length,5);
  const thread={id:randomUUID(),projectId:project.id,title:'Atelier',
    squad:{leader:{...p,tool:'codex',alias:'Coordination'},members:[
      {id:randomUUID(),name:'Équipe A',tool:'codex',alias:'Codex1'},
      {id:randomUUID(),name:'Équipe B',tool:'claude',alias:'Claude1'}]}};
  running.set(p.id,{threadId:thread.id});
  const shared=link.access(p,project,true,[entry],()=>thread);
  const count=requests;
  allow={approveStudioThread:true};
  const simultaneous=await Promise.all(['Codex1','Claude1'].map((actor,i)=>shared.call({
    action:'create',shape:'cube',name:'Pièce '+actor,position:[i,0,0]},actor)));
  assert.ok(simultaneous.every(r=>r.ok),JSON.stringify(simultaneous));
  assert.equal(requests,count+1);
  assert.ok((await link.status(project,thread)).active);
  allow=false;
  assert.ok((await command({action:'save'})).isError);
  assert.equal(requests,count+2);
  assert.ok((await shared.call({action:'save'},'Claude1')).ok);
  assert.equal(requests,count+2);
  require('../../team-edits').removeStudio(project,thread.id);
  assert.equal((await shared.call({action:'save'},'Codex1')).error,'cancelled');
  assert.equal(requests,count+3);
  assert.ok((await call('detach')).ok);
  assert.ok((await command({action:'inspect'})).isError);
  await agent.close();
});
