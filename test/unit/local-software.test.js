const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const software=require('../../local-software');
const {trimThumbnails}=require('../../chat-images');

async function sandbox(t) {
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'aim-tools-'));
  t.after(()=>fs.rm(temp,{recursive:true,force:true}));
  const root=await fs.realpath(temp);
  const dir=path.join(root,'Projet avec espaces');
  await fs.mkdir(dir);
  return {root,dir};
}
async function nodeProgram() {
  const file=await fs.realpath(process.execPath);
  return {file,kind:'node',hash:await software.fingerprint(file),shared:false};
}
function launch(t,dir,entry,confirm=async()=>true) {
  const control=new AbortController(),events=[];
  const job=software.session([entry],{confirm,active:()=>true,record:item=>events.push({...item})});
  const channel=job.channel(dir,'Agent test',control.signal);
  t.after(()=>channel.close());
  return {control,events,channel,call:(input)=>channel.call('local_run',{program:entry.kind,...input})};
}
test('Logiciels · Blender portable détecté dans build, sans exécuter les programmes',async t=>{
  const {dir}=await sandbox(t);
  const folder=path.join(dir,'build','atelier','outils','blender-5.1.2-windows-x64');
  await fs.mkdir(folder,{recursive:true});
  const file=path.join(folder,process.platform==='win32'?'blender.exe':'blender');
  await fs.writeFile(file,'fichier de détection');
  const found=await software.detect(dir);
  assert.deepEqual(found.find(e=>e.file===file),{file,kind:'blender'});
});
test('Logiciels · Blender dans un atelier voisin, jamais de partage implicite entre projets',async t=>{
  const {root,dir}=await sandbox(t);
  const atelier=path.join(root,'Atelier Mods');
  const folder=path.join(atelier,'build','vehicule','outils','blender-5.1.2');
  await fs.mkdir(folder,{recursive:true});
  const file=path.join(folder,process.platform==='win32'?'blender.exe':'blender');
  await fs.writeFile(file,'test');
  await fs.writeFile(path.join(folder,process.platform==='win32'?'python.exe':'python'),'test');
  const found=await software.detect(dir,root);
  assert.deepEqual(found.filter(e=>e.file.startsWith(atelier)),[{file,kind:'blender'}]);
  const entry={file,kind:'blender',shared:true,hash:await software.fingerprint(file)};
  const data={projects:[{id:'p',dir},{id:'q',dir:atelier,software:[entry]}],profiles:[{id:'a',projectId:'p'},{id:'b',projectId:'q'}]};
  const catalog=software.create({operation:fn=>(...args)=>fn(data,...args),projectReady:async()=>true,generation:()=>1});
  const other=(await catalog.settings('a','p',{action:'scan'})).items.find(e=>e.file===file);
  assert.ok(other && !other.enabled && !other.shared);
  assert.equal((await catalog.settings('a','p',{action:'testBlender',index:0})).error,'softwareMissing');
  const status=async()=>catalog.settings('b','q',{action:'status'});
  const first=await status();
  assert.ok(first.items[0].available && !JSON.stringify(first).includes(entry.hash));
  const keys=[first.items[0].key];
  assert.deepEqual((await software.selectMission('q',[entry],keys)).entries,[entry]);
  assert.equal((await software.selectMission('p',[entry],keys)).error,'softwareRefresh');
  assert.equal((await software.selectMission('q',[entry],[...keys,...keys])).error,'invalid');
  assert.equal((await software.selectMission('q',[entry],[file])).error,'invalid');
  entry.shared=false;
  assert.equal((await software.selectMission('q',[entry],keys)).error,'softwareRefresh');
  assert.ok(!(await status()).items[0].key);
  assert.equal((await catalog.settings('b','q',{action:'testBlender',index:0})).error,'softwareMissing');
  entry.shared=true;
  await fs.writeFile(file,'nouveau');
  assert.equal((await status()).items[0].available,false);
  assert.equal((await software.selectMission('q',[entry],keys)).error,'softwareFile');
});
test('Logiciels · accord lié au fil, aux profils, au dossier et à une seule installation',async t=>{
  const {dir}=await sandbox(t);
  const node={...await nodeProgram(),shared:true};
  const project={dir,id:'p',software:[node]};
  const squad={leader:{id:'a',tool:'codex'},members:[{id:'b',tool:'claude'}]};
  const one={id:'1',projectId:'p',squad},two={...one,id:'2'};
  const allowed=(thread=one,p=project)=>software.conversation(p,thread).length;
  assert.equal(allowed(),0);
  assert.equal(software.setConversation(project,one,[node]),true);
  assert.equal(software.setConversation(project,one,[node]),false);
  assert.ok(software.valid(project.software));
  assert.equal(allowed(one,structuredClone(project)),1);
  assert.equal(allowed(two),0);
  assert.equal(allowed({...one,squad:null}),0);
  assert.equal(allowed({...one,squad:{...squad,members:[{id:'c',tool:'claude'}]}}),0);
  assert.equal(allowed({...one,squad:{...squad,leader:{id:'d',tool:'codex'}}}),0);
  assert.equal(allowed(one,{...project,dir:dir+'2'}),0);
  assert.equal(allowed({...one,projectId:'q'},{...project,id:'q'}),0);
  for (const change of [{file:node.file+'2'},{hash:'f'.repeat(64)},{kind:'custom'},{shared:false}]) {
    assert.equal(allowed(one,{...project,software:[{...node,...change}]}),0);
  }
  assert.equal(software.valid([{...node,conversations:['untrusted']}]),false);
  assert.ok(software.setConversation(project,two,[node]));
  assert.ok(software.setConversation(project,one,[]));
  assert.equal(allowed(),0);
  assert.equal(allowed(two),1);
  assert.ok(software.setConversation(project,two,[]));
  assert.equal(node.conversations,undefined);
});
test('Logiciels · sélection du dossier, jetons opaques, refus, partage et révocation',async t=>{
  const {dir,root}=await sandbox(t);
  const file=(await nodeProgram()).file;
  let consent=false;
  const data={projects:[{id:'p',dir},{id:'q',dir:root}],profiles:[{id:'a',projectId:'p'},{id:'b',projectId:'q'}]};
  const running=new Map();
  const catalog=software.create({operation:fn=>(...args)=>fn(data,...args),projectReady:async()=>true,
    choose:async()=>file,confirm:async()=>consent,save:async()=>({ok:true}),running,overlap:(a,b)=>a===b,generation:()=>1});
  const call=(action,items)=>catalog.settings('a','p',{action,items});
  assert.equal((await catalog.settings('b','p',{action:'scan'})).error,'folder');
  await call('scan');
  const {items}=await call('browse');
  const token=items.find(e=>e.file===file).token;
  assert.equal((await call('save',[{token:file,shared:true}])).error,'invalid');
  assert.equal((await call('save',[{token,shared:true}])).error,'cancelled');
  assert.equal(data.projects[0].software,undefined);
  consent=true;
  assert.ok((await call('save',[{token,shared:true}])).ok);
  assert.ok(software.valid(data.projects[0].software));
  assert.equal(data.projects[1].software,undefined);
  assert.ok((await call('scan')).items.find(e=>e.file===file).shared);
  assert.equal((await call('save',[{token,shared:false}])).error,'invalid');
  const project=data.projects[0],thread={id:'fil',projectId:'p',squad:{leader:{id:'a',tool:'codex'},members:[]}};
  software.setConversation(project,thread,project.software);
  for (const shared of [true,false,true]) {
    const row=(await call('scan')).items.find(item=>item.file===file);
    assert.ok((await call('save',[{token:row.token,shared}])).ok);
    assert.equal(software.conversation(project,thread).length,Number(shared && !!row.shared));
  }
  running.set('b',{dir});
  assert.equal((await call('save',[])).error,'busy');
  running.clear();
  assert.ok((await call('save',[])).ok);
  assert.deepEqual(data.projects[0].software,[]);
});
test('Logiciels · entrées invalides, chemins voisins et liens refusés avant confirmation',async t=>{
  const {dir,root}=await sandbox(t);
  let prompts=0;
  const env=launch(t,dir,await nodeProgram(),async()=>{prompts++;return false;});
  await fs.writeFile(path.join(root,'outside.js'),'');
  await fs.link(path.join(root,'outside.js'),path.join(dir,'link.js'));
  for (const script of ['../outside.js',path.join(root,'outside.js'),'link.js','a.txt','.git/test.js','node_modules/a.js','a.js\n']) {
    assert.ok((await env.call({script})).isError);
  }
  assert.ok((await env.call({program:'absent',script:'demo.js'})).isError);
  assert.ok((await env.call({script:'demo.js',exe:process.execPath})).isError);
  assert.equal(prompts,0);
});
test('Logiciels · empreinte modifiée et changement de script pendant une demande bloqués',async t=>{
  const {dir}=await sandbox(t);
  const entry=await nodeProgram();
  const file=path.join(dir,'test.cjs');
  await fs.writeFile(file,'console.log("demo");');
  const first=launch(t,dir,{...entry,hash:'0'.repeat(64)});
  assert.match((await first.call({script:'test.cjs'})).content[0].text,/changé/);
  const next=launch(t,dir,entry,async()=>{
    await fs.writeFile(file,'console.log("autre");');
    return true;
  });
  assert.match((await next.call({script:'test.cjs'})).content[0].text,/changé/);
  assert.ok(next.events.every(e=>e.state==='error'));
});
test('Logiciels · arguments littéraux, exécution locale, environnement filtré et annulation',async t=>{
  const {dir}=await sandbox(t);
  const entry=await nodeProgram();
  const env=launch(t,dir,entry);
  await fs.writeFile(path.join(dir,'demo.cjs'),'console.log(process.argv[2],process.env.CODEX_HOME || "sans profil");');
  const args=['argument & espace'];
  const result=await env.call({script:'demo.cjs',args});
  assert.ok(!result.isError);
  assert.match(result.content[0].text,/argument & espace sans profil/);
  assert.deepEqual(env.events.map(e=>e.state),['running','done']);
  await fs.writeFile(path.join(dir,'wait.cjs'),'setTimeout(()=>{},30000);');
  const pending=env.call({script:'wait.cjs'});
  const end=Date.now()+5000;
  while (env.events.at(-1)?.state!=='running' && Date.now()<end) await new Promise(r=>setTimeout(r,25));
  env.control.abort();
  assert.ok((await pending).isError);
  assert.ok((await env.call({script:'demo.cjs'})).isError);
});
test('Logiciels · accord limité aux installations cochées, contrôles et arrêt toujours actifs',async t=>{
  const {dir}=await sandbox(t);
  const node={...await nodeProgram(),shared:true};
  const blender={...node,kind:'blender'};
  const prompts=[],activity=[];
  const job=software.session([node,blender,{...blender,shared:false},{...blender,hash:'0'.repeat(64)}],{
    confirm:async request=>{prompts.push(request);return false;},active:()=>true,record:()=>{}
  });
  const control=new AbortController();
  const channel=job.channel(dir,'Agent test',control.signal,event=>activity.push(event),new Set([blender]));
  t.after(()=>channel.close());
  await fs.writeFile(path.join(dir,'demo.cjs'),'');
  const call=(program,input={version:true})=>channel.call('local_run',{program,...input});
  assert.match((await call('node',{script:'demo.cjs'})).content[0].text,/refusé/);
  assert.match((await call('blender_2')).content[0].text,/refusé/);
  assert.equal(prompts.length,2);
  const other=job.channel(dir,'Seconde mission',control.signal,()=>{},new Set([node]));
  t.after(()=>other.close());
  const execution=await other.call('local_run',{program:'node',script:'demo.cjs'});
  assert.ok(!execution.isError && prompts.length===2);
  assert.deepEqual(job.approvedNames(new Set([node])),['node']);
  assert.deepEqual(job.approvedNames(new Set([{...node}])),[]);
  assert.match((await call('blender_3')).content[0].text,/changé/);
  assert.ok((await call('blender',{script:'../invalide.py'})).isError);
  assert.ok(!activity.some(e=>e.state==='running'));
  control.abort();
  assert.match((await call('blender')).content[0].text,/arrêtée/);
  assert.equal(prompts.length,2);
});
test('Logiciels · une sortie Blender existante reste intacte',async t=>{
  const {dir}=await sandbox(t);
  const env=launch(t,dir,{...await nodeProgram(),kind:'blender'},async()=>false);
  assert.match((await env.call({version:true})).content[0].text,/refusé/);
  assert.match((await env.call({version:true,args:['--python']})).content[0].text,/arguments/);
  await fs.writeFile(path.join(dir,'scene.py'),'');
  await fs.writeFile(path.join(dir,'rendu.png'),'original');
  assert.match((await env.call({script:'scene.py',render:'rendu.png'})).content[0].text,/déjà présente/);
  assert.equal(await fs.readFile(path.join(dir,'rendu.png'),'utf8'),'original');
});
test('Logiciels · plafond des aperçus indépendant des images jointes',()=>{
  const runs=[{thumb:'premier'},{thumb:'dernier'}];
  const turn={at:1,images:[{thumb:'jointe'}],localRuns:runs};
  trimThumbnails({threads:[{turns:[turn]}]},7);
  assert.equal(runs[0].thumb,undefined);
  assert.equal(runs[1].thumb,'dernier');
  assert.equal(turn.images[0].thumb,'jointe');
});
