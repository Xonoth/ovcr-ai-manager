const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {execFileSync}=require('node:child_process');
const fake=require('../helpers/fake-electron');
const {createCodeSpace}=require('../../code-space');
async function fixture(t) {
  fake.reset();
  const base=fake.useTempUserData();
  t.after(()=>fake.cleanup());
  const root=path.join(base,'data'),dir=path.join(base,'essai');
  fs.mkdirSync(dir);
  fs.mkdirSync(root);
  const ctx={approved:true,folder:dir};
  const space=createCodeSpace({root,storage:fake.electron.safeStorage,keyReady:async()=>true,
    choose:async()=>ctx.folder,confirm:async opts=>{ctx.before?.(opts);return ctx.approved;},
    tools:{detect:async()=>({codex:process.execPath,claude:process.execPath}),status:async()=>'subscription'},
    chatLaunch(options){
      if (ctx.launch) return ctx.launch(options);
      let resolve;
      const done=new Promise(r=>{resolve=r;});
      ctx.finish=()=>resolve({answer:'OK'});
      return {done};
    }});
  const a=(await space.add('codex','A')).id,b=(await space.add('claude','B')).id;
  for (const id of [a,b]) await space.project(id,null);
  const project=(await space.list()).projects[0].id;
  const git=(...args)=>execFileSync('git',args,{cwd:dir,windowsHide:true,encoding:'utf8'}).trim();
  const call=(type,state,fields={},owner=a)=>space.git(owner,project,{type,token:state?.token,...fields});
  const write=(file,text)=>fs.writeFileSync(path.join(dir,file),text);
  const init=async()=>{
    assert.ok((await call('init',await call('status'))).ok);
    git('config','user.name','Local Test');
    git('config','user.email','fixture@example.invalid');
    git('config','commit.gpgsign','false');
    git('config','core.hooksPath',path.join(dir,'.git','test-hooks'));
  };
  return {space,a,b,ctx,project,dir,git,write,call,init};
}

test('Git · un Hook en échec bloque le commit et un succès le débloque',async t=>{
  const {space,a,b,project,call,write,init}=await fixture(t);
  await init();
  write('page.js','ok');
  write('controle.cjs','console.log("vérification");process.exitCode=42;');
  let state=await call('status');
  state=await call('stage',state,{index:state.files.findIndex(f=>f.name==='page.js')});
  const spec={kind:'hook',global:false,action:'save',value:{event:'commit',runner:'node',command:'controle.cjs',tool:'both',name:'Contrôle',enabled:true}};
  const hook=(await space.rules(a,project,spec)).hooks[0];
  const attempt=await call('commit',state,{message:'Test'},b);
  assert.equal(attempt.error,'hookFailed');
  assert.equal(attempt.hooks[0].code,42);
  assert.ok(!(await call('status')).head);
  write('controle.cjs','console.log("ok");');
  assert.equal((await call('commit',await call('status'),{message:'Test'},b)).error,'hookChanged');
  assert.ok((await space.rules(a,project,{...spec,id:hook.id,version:hook.version})).ok);
  const success=await call('commit',await call('status'),{message:'Test'},b);
  assert.equal(success.hooks[0].status,'ok');
  assert.equal(success.recent[0].subject,'Test');
});

test('Git · initialisation et différences, index sélectif, historique et branches',async t=>{
  const {ctx,b,dir,git,call,write,init}=await fixture(t);
  const empty=await call('status');
  assert.equal(empty.initialized,false);
  ctx.approved=false;
  assert.equal((await call('init',empty)).error,'cancelled');
  assert.ok(!fs.existsSync(path.join(dir,'.git')));
  ctx.approved=true;
  await init();
  write('galerie été.js','const titre = "Photos";\n');
  write('notes.txt','personnel');
  let s=await call('status');
  assert.equal(s.branch,'main');
  assert.equal(s.files.length,2);
  assert.match((await call('diff',s,{side:'working',index:0})).diff,/Photos/);
  assert.equal((await call('diff',s,{side:'working',index:-1})).ok,false);
  s=await call('stage',s,{index:0});
  assert.equal(s.files[0].x,'A');
  s=await call('unstage',s,{index:0});
  assert.ok(fs.existsSync(path.join(dir,'galerie été.js')));
  assert.equal(s.files[0].x,'?');
  s=await call('stage',s,{index:0});
  assert.match((await call('diff',s,{side:'staged',index:0})).diff,/Photos/);
  s=await call('commit',s,{message:'Créer la galerie'},b);
  assert.ok(s.ok,JSON.stringify(s));
  assert.equal(s.recent[0].subject,'Créer la galerie');
  assert.equal(s.files[0].name,'notes.txt');
  assert.match((await call('diff',s,{side:'log',index:0})).diff,/Photos/);
  assert.equal((await call('create',s,{name:'--help'})).error,'gitName');
  s=await call('create',s,{name:'feature/galerie'});
  assert.equal(s.branch,'feature/galerie',JSON.stringify(s));
  assert.equal((await call('switch',s,{index:s.branches.indexOf('main')})).error,'gitDirty');
  fs.unlinkSync(path.join(dir,'notes.txt'));
  s=await call('status');
  s=await call('switch',s,{index:s.branches.indexOf('main')});
  assert.equal(s.branch,'main');
  write('galerie été.js','Nouvelle version');
  s=await call('status');
  assert.match((await call('diff',s,{side:'working',index:0})).diff,/Nouvelle version/);
  s=await call('stage',s,{index:0});
  s=await call('unstage',s,{index:0});
  assert.equal(s.files[0].y,'M');
  assert.equal(git('diff','--cached','--name-only'),'');
});

test('Git · pas de commit après changement de l’index, pas d’écriture pendant un tour',async t=>{
  const {a,space,project,ctx,git,call,write,init}=await fixture(t);
  await init();
  write('demo.js','avant');
  const first=await call('status');
  const staged=await call('stage',first,{index:0});
  assert.equal((await call('stage',first,{index:0})).error,'gitChanged');
  ctx.before=opts=>{if(opts.action==='localGit'){write('demo.js','changement tardif');git('add','--','demo.js');}};
  assert.equal((await call('commit',staged,{message:'test'})).error,'gitChanged');
  assert.equal((await call('status')).recent.length,0);
  assert.ok((await space.chat.send(a,project,null,'Test')).ok);
  const s=await call('status');
  assert.ok(s.busy);
  assert.equal((await call('unstage',s,{index:0})).error,'busy');
  ctx.finish();
  await space.whenIdle();
  assert.equal((await call('push',s)).error,'invalid');
  assert.equal((await space.git(a,'autre',{type:'status'})).ok,false);
});

test('Git distant · association locale, sans identifiant ni remplacement du dépôt',async t=>{
  const {call,ctx,git,init}=await fixture(t);
  await init();
  const s=await call('status');
  for (const address of ['https://token@exemple.invalid/a','https://site.test/a?token=abc','--help','file:///autre',
    'ssh://git:motdepasse@exemple.invalid/projet','git@serveur:projet.git\noption']) {
    assert.equal((await call('link',s,{address})).error,'gitAddress');
  }
  ctx.approved=false;
  assert.equal((await call('link',s,{address:'https://example.invalid/projet.git'})).error,'cancelled');
  assert.equal(git('remote'),'');
  ctx.approved=true;
  const address='git@serveur:mon-groupe/galerie.git';
  const result=await call('link',s,{address});
  assert.equal(result.remotes[0].name,'origin');
  assert.equal(git('remote','get-url','origin'),address);
  assert.equal(git('for-each-ref','refs/remotes/'),'');
  assert.equal((await call('link',result,{address:'ssh://git@serveur/autre.git'})).error,'gitRemote');
});

async function connected(t) {
  const f=await fixture(t);
  const {dir,git,write,init,call,ctx}=f;
  await init();
  const bare=path.join(path.dirname(dir),'Dépôt distant.git');
  const clone=path.join(path.dirname(dir),'copie');
  const ref=(...args)=>git('--git-dir='+bare,...args);
  const other=(...args)=>git('-C',clone,...args);
  const add= (run,folder,label)=>{
    fs.writeFileSync(path.join(folder,'galerie.js'),label);
    run('add','--','galerie.js');
    run('commit','-m',label);
    return run('rev-parse','HEAD');
  };
  const publish=label=>{const head=add(other,clone,label);other('push','--quiet','origin','main');return head;};
  git('init','--bare','--initial-branch=main',bare);
  git('remote','add','origin',bare);
  const first=add(git,dir,'Départ');
  const start=async()=>{
    const result=await call('push',await call('status'),{index:0});
    assert.ok(result.ok,JSON.stringify(result));
    assert.equal(ref('rev-parse','main'),first);
    git('clone','--quiet',bare,clone);
    other('config','user.name','Collaborateur');
    other('config','user.email','peer@example.invalid');
    other('config','commit.gpgsign','false');
    other('config','core.hooksPath',path.join(clone,'.git','test-hooks'));
    return result;
  };
  const prompts=[];
  ctx.before=options=>prompts.push(options);
  return {...f,write,first,bare,ref,add,publish,prompts,start};
}

test('Git distant · Push et Pull sur deux copies et deux profils, suivi et annulation',async t=>{
  const {call,ctx,first,b,prompts,git,start,publish,bare,ref}=await connected(t);
  const s=await call('status');
  assert.equal(s.remotes[0].name,'origin');
  assert.equal(s.remotes[0].target,'main');
  assert.equal(s.remotes[0].setup,true);
  assert.ok(!JSON.stringify(s).includes('Dépôt distant'));
  ctx.approved=false;
  assert.equal((await call('push',s,{index:0})).error,'cancelled');
  assert.equal(ref('branch','--list'),'');
  assert.ok(prompts[0].detail.includes(bare) && prompts[0].detail.includes(first.slice(0,12)));
  ctx.approved=true;
  const pushed=await start();
  assert.ok(pushed.remotes[0].tracked);
  assert.equal(pushed.remotes[0].ahead,0);
  assert.equal(pushed.remotes[0].behind,0);
  assert.equal(git('rev-parse','--abbrev-ref','@{u}'),'origin/main');
  const head=publish('Depuis une autre copie');
  ctx.approved=false;
  assert.equal((await call('pull',pushed,{index:0},b)).error,'cancelled');
  assert.equal(git('rev-parse','origin/main'),first);
  ctx.approved=true;
  const pulled=await call('pull',pushed,{index:0},b);
  assert.ok(pulled.ok,JSON.stringify(pulled));
  assert.equal(pulled.head,head);
  assert.equal(pulled.upToDate,false);
  assert.equal(prompts.at(-1).method,'pull');
  assert.equal(prompts.at(-1).tool,'claude');
  assert.ok((await call('pull',pulled,{index:0})).upToDate);
  assert.ok((await call('push',pulled,{index:0})).upToDate);
});

test('Git distant · modifications, divergence et travail en cours protégés',async t=>{
  const {call,dir,git,ref,write,start,publish,add,space,a,b,ctx,project}=await connected(t);
  await start();
  const remote=publish('Travail distant');
  write('galerie.js','Modifications non validées');
  assert.equal((await call('pull',await call('status'),{index:0})).error,'gitPullDirty');
  const local=add(git,dir,'Travail local');
  const state=await call('status');
  assert.equal(state.remotes[0].ahead,1);
  assert.equal((await call('push',state,{index:0})).error,'gitDiverged');
  assert.equal((await call('pull',state,{index:0})).error,'gitDiverged');
  assert.equal(ref('rev-parse','main'),remote);
  assert.equal(git('rev-parse','HEAD'),local);
  assert.equal(git('status','--porcelain'),'');
  const now=await call('status');
  assert.equal(now.remotes[0].behind,1);
  assert.equal(now.remotes[0].ahead,1);
  assert.ok((await space.chat.send(a,project,null,'Test')).ok);
  for (const type of ['push','pull']) assert.equal((await call(type,now,{index:0},b)).error,'busy');
  ctx.finish();
  await space.whenIdle();
});

test('Git distant · branche suivie de nom différent, plusieurs dépôts et envoi limité',async t=>{
  const {call,git,dir,ref,start,add}=await connected(t);
  await start();
  git('branch','-m','travail');
  const other=path.join(path.dirname(dir),'autre.git');
  git('init','--bare',other);
  git('remote','add','autre',other);
  const local=add(git,dir,'Amélioration');
  git('tag','-a','jalon','-m','Jalon');
  git('config','push.followTags','true');
  git('config','remote.origin.push','refs/heads/travail:refs/heads/interdit');
  const s=await call('status');
  assert.equal(s.remotes[1].target,'main');
  assert.equal(s.remotes[0].target,'travail');
  assert.equal((await call('push',s,{index:3})).error,'invalid');
  const pushed=await call('push',s,{index:1});
  assert.ok(pushed.ok,JSON.stringify(pushed));
  assert.equal(ref('rev-parse','main'),local);
  assert.equal(ref('tag','--list'),'');
  assert.equal(ref('for-each-ref','--format=%(refname)','refs/heads/'),'refs/heads/main');
  assert.equal(git('--git-dir='+other,'branch','--list'),'');
});

test('Git distant · pas de publication si la destination change ou contient plusieurs adresses',async t=>{
  const {git,call,ctx,ref,prompts,bare}=await connected(t);
  const s=await call('status');
  ctx.before=()=>git('remote','set-url','--push','origin',bare+'-modifié');
  assert.equal((await call('push',s,{index:0})).error,'gitChanged');
  assert.equal(ref('branch','--list'),'');
  ctx.before=opts=>prompts.push(opts);
  ctx.approved=false;
  git('remote','set-url','--push','origin','https://user:prive@example.invalid/equipe/projet.git?token=prive');
  const now=await call('status');
  assert.ok(!JSON.stringify(now).includes('prive'));
  assert.equal((await call('push',now,{index:0})).error,'cancelled');
  assert.ok(prompts.at(-1).detail.includes('https://example.invalid/equipe/projet.git'));
  assert.ok(!JSON.stringify(prompts).includes('prive'));
  git('remote','set-url','--add','--push','origin',bare);
  assert.equal((await call('push',await call('status'),{index:0})).error,'gitRemote');
  git('config','--unset-all','remote.origin.pushurl');
  git('config','remote.origin.mirror','true');
  assert.equal((await call('push',await call('status'),{index:0})).error,'gitRemote');
  git('switch','--quiet','--detach');
  assert.equal((await call('pull',await call('status'),{index:0})).error,'gitBranch');
  assert.equal(prompts.length,1);
});

test('Conflits · reprise après Pull, fichier périmé, marqueurs et commit à deux parents',async t=>{
  const {call,ctx,git,dir,add,start,publish,ref,b,write,space,project,a}=await connected(t);
  await start();
  const incoming=publish('Titre de la galerie');
  const current=add(git,dir,'Photos récentes');
  assert.equal((await call('pull',await call('status'),{index:0})).error,'gitDiverged');
  const split=await call('status');
  assert.equal(split.remotes[0].tip,incoming);
  assert.equal((await call('mergeRemote',split,{index:0,tip:current})).error,'gitChanged');
  const s=await call('mergeRemote',split,{index:0,tip:incoming},b);
  assert.ok(s.merging && s.unresolved===1 && s.files[0].conflict,JSON.stringify(s));
  assert.equal((await call('finishMerge',s,{message:'Prématuré'})).error,'gitConflict');
  assert.equal((await call('stage',s,{index:0})).error,'gitConflict');
  const view=await call('conflict',s,{index:0});
  assert.equal(view.ours,'Photos récentes',JSON.stringify(view));
  assert.equal(view.theirs,'Titre de la galerie');
  assert.equal(view.base,'Départ');
  const choice={index:0,stamp:view.stamp,choice:'edit',value:'Galerie de photos récentes\n'};
  assert.equal((await call('resolve',s,{...choice,value:view.working})).error,'gitMarkers');
  assert.equal((await call('resolve',s,{...choice,choice:'delete'})).error,'invalid');
  assert.equal((await call('resolve',s,{...choice,index:-1})).error,'invalid');
  ctx.approved=false;
  assert.equal((await call('resolve',s,choice)).error,'cancelled');
  ctx.approved=true;
  const content=()=>fs.readFileSync(path.join(dir,'galerie.js'),'utf8');
  assert.equal(content(),view.working);
  ctx.before=opts=>{if(opts.method==='resolve') write('galerie.js','Édition externe');};
  assert.equal((await call('resolve',s,choice)).error,'gitChanged');
  assert.equal(content(),'Édition externe');
  ctx.before=null;
  const refreshed=await call('status');
  const other=await call('conflict',refreshed,{index:0});
  choice.stamp=other.stamp;
  assert.ok((await space.chat.send(a,project,null,'Test')).ok);
  assert.equal((await call('resolve',refreshed,choice,b)).error,'busy');
  ctx.finish();
  await space.whenIdle();
  const done=await call('resolve',refreshed,choice,b);
  assert.ok(done.merging && done.unresolved===0,JSON.stringify(done));
  assert.equal(git('ls-files','-u'),'');
  assert.equal(git('show',':galerie.js'),'Galerie de photos récentes');
  assert.equal((await call('push',done,{index:0})).error,'gitConflict');
  const final=await call('finishMerge',done,{message:'Réunir les deux titres'});
  assert.ok(final.ok && !final.locked,JSON.stringify(final));
  assert.equal(git('rev-parse','HEAD^1'),current);
  assert.equal(git('rev-parse','HEAD^2'),incoming);
  assert.equal(ref('rev-parse','main'),incoming);
});

test('Conflits · fusion locale, abandon et suppression confirmée',async t=>{
  const {call,ctx,git,dir,add,first}=await connected(t);
  git('switch','--quiet','-c','suppression');
  git('rm','galerie.js');
  git('commit','-m','Supprimer la galerie');
  git('switch','--quiet','main');
  const local=add(git,dir,'Garder les photos');
  const merge=async()=>{
    const s=await call('status');
    return call('mergeLocal',s,{index:s.branches.indexOf('suppression')});
  };
  const s=await merge();
  assert.ok(s.merging && s.unresolved===1,JSON.stringify(s));
  ctx.approved=false;
  assert.equal((await call('abortMerge',s)).error,'cancelled');
  ctx.approved=true;
  const aborted=await call('abortMerge',s);
  assert.equal(aborted.locked,false);
  assert.equal(aborted.head,local);
  assert.equal(git('rev-parse','HEAD^'),first);
  const conflict=await merge();
  const view=await call('conflict',conflict,{index:0});
  assert.ok(view.theirsMissing && !view.oursMissing);
  const result=await call('resolve',conflict,{index:0,stamp:view.stamp,choice:'delete'});
  assert.ok(result.ok && !result.unresolved,JSON.stringify(result));
  assert.ok(!fs.existsSync(path.join(dir,'galerie.js')));
  assert.equal(git('ls-files','-u'),'');
  assert.ok((await call('finishMerge',result,{message:'Retirer la galerie'})).ok);
});

test('Conflits · cherry-pick résolu sans terminer l’opération externe',async t=>{
  const {call,git,dir,add}=await connected(t);
  git('switch','--quiet','-c','autre');
  const commit=add(git,dir,'Autre texte');
  git('switch','--quiet','main');
  const head=add(git,dir,'Texte actuel');
  assert.throws(()=>git('cherry-pick',commit));
  const s=await call('status');
  assert.equal(s.sequence,'cherry-pick');
  const view=await call('conflict',s,{index:0});
  const result=await call('resolve',s,{index:0,stamp:view.stamp,choice:'edit',value:view.theirs});
  assert.ok(result.ok && !result.unresolved && result.locked);
  assert.equal((await call('finishMerge',result,{message:'Test'})).error,'gitConflict');
  assert.equal(git('rev-parse','HEAD'),head);
  assert.equal(git('show',':galerie.js'),'Autre texte');
});

test('Conflits · suggestion Codex limitée au brouillon, refus et annulation',async t=>{
  const {call,ctx,git,dir,add,a,space}=await connected(t);
  git('switch','--quiet','-c','autre');
  add(git,dir,'Photos favorites');
  git('switch','--quiet','main');
  add(git,dir,'Galerie complète');
  assert.throws(()=>git('merge','--no-edit','autre'));
  const state=await call('status');
  const view=await call('conflict',state,{index:0});
  const fields={index:0,stamp:view.stamp,turnId:require('node:crypto').randomUUID(),source:'subscription'};
  const before=git('ls-files','-u');
  let requests=0;
  ctx.launch=options=>{
    requests++;
    assert.ok(options.child && !options.remote && !options.edit && options.cwd===options.neutral);
    assert.match(options.text,/Photos favorites/);
    return {done:Promise.resolve({answer:JSON.stringify({blocks:[requests===1?'Galerie et favoris\n':view.working]})})};
  };
  ctx.approved=false;
  assert.equal((await call('suggest',state,fields)).error,'cancelled');
  ctx.approved=true;
  assert.equal((await call('suggest',state,{...fields,stamp:'ancien'})).error,'gitChanged');
  const answer=await call('suggest',state,{...fields,draft:'En-tête\n'+view.working.trimEnd()+'\nFin\n'});
  assert.equal(answer.value,'En-tête\nGalerie et favoris\nFin\n');
  assert.equal((await call('suggest',state,fields)).error,'proposalInvalid');
  let started;
  const ready=new Promise(r=>{started=r;});
  ctx.launch=()=>{
    let finish;
    const done=new Promise(r=>{finish=r;});
    started();
    return {done,cancel:()=>finish({error:'cancelled'})};
  };
  const pending=call('suggest',state,fields);
  await ready;
  assert.ok((await call('status')).busy);
  assert.equal(space.chat.cancel(a,null,fields.turnId),true);
  assert.equal((await pending).error,'cancelled');
  assert.equal(git('ls-files','-u'),before);
  assert.equal(fs.readFileSync(path.join(dir,'galerie.js'),'utf8'),view.working);
  assert.equal(space.hasSessions(),false);
});

test('Conflits · fusion externe, binaire et commit sans différence locale',async t=>{
  const {call,git,write,dir}=await connected(t);
  const commit=n=>{
    write('galerie.js',Buffer.from([0,n]));
    git('add','--','galerie.js');
    git('commit','-m','Binaire '+n);
  };
  git('switch','--quiet','-c','variante');
  commit(1);
  git('switch','--quiet','main');
  commit(2);
  assert.throws(()=>git('merge','--no-edit','variante'));
  const s=await call('status');
  const view=await call('conflict',s,{index:0});
  assert.ok(view.binary && !view.working,JSON.stringify(view));
  const result=await call('resolve',s,{index:0,stamp:view.stamp,choice:'ours'});
  assert.ok(result.ok && !result.unresolved,JSON.stringify(result));
  assert.deepEqual(fs.readFileSync(path.join(dir,'galerie.js')),Buffer.from([0,2]));
  assert.equal(result.files.length,0);
  assert.ok((await call('finishMerge',result,{message:'Conserver le binaire'})).ok);
});
