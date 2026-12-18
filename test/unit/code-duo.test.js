const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const {randomUUID} = require('node:crypto');
const fake = require('../helpers/fake-electron');
const {createCodeSpace} = require('../../code-space');

async function fixture(t) {
  fake.reset();
  const base = fake.useTempUserData();
  t.after(()=>fake.cleanup());
  const root = path.join(base,'data'), dir = path.join(base,'projet');
  fs.mkdirSync(root);
  fs.mkdirSync(dir);
  const write = (target,name,value) => {
    fs.mkdirSync(path.dirname(path.join(target,name)),{recursive:true});
    fs.writeFileSync(path.join(target,name),value);
  };
  const read = (target,name) => fs.readFileSync(path.join(target,name),'utf8');
  write(dir,'src/common.js','commun');
  write(dir,'src/change.js','original');
  write(dir,'src/removed.js','supprimer');
  write(dir,'src/external.js','avant');
  for (const name of ['.git/config','node_modules/fake/index.js','.env.local','auth.pem','build/a']) write(dir,name,'privé');
  const ctx = {allow:true,key:true,calls:[],folder:dir};
  const make = () => createCodeSpace({root,storage:fake.electron.safeStorage,keyReady:async()=>ctx.key,
    choose:async()=>ctx.folder,confirm:async opts=>{ctx.confirm=opts;ctx.during?.(opts);return ctx.allow;},
    tools:{detect:async()=>({codex:process.execPath,claude:process.execPath}),status:async()=>'subscription',
      claudeSession:async()=>({auth:'subscription',account:'demo'})},
    session:async (opts,_,done)=>{ ctx.calls.push({opts,done}); return {stop(){done(true);}}; },
    notify:()=>{},chatLaunch(opts) {
      let resolve;
      const done = new Promise(r=>{resolve=r;});
      ctx.calls.push({opts,resolve,done:()=>resolve({answer:'ok',remote:randomUUID()})});
      if (ctx.agent) ctx.agent(opts,resolve);
      return {done,cancel:()=>resolve({error:'cancelled'})};
    }});
  const space = make();
  const ids = [];
  for (const [tool,name] of [['codex','A'],['claude','B'],['codex','C']]) {
    const {id} = await space.add(tool,name);
    ids.push(id);
    assert.ok((await space.project(id,null)).ok);
  }
  const [a,b,c] = ids;
  const source = (await space.list()).projects[0].id;
  async function create(worktrees=false) {
    const result = await space.duo.create(a,b,source,worktrees);
    assert.ok(result.ok,JSON.stringify(result));
    const {profiles,projects} = await space.list();
    const [left,right] = profiles.map(p=>projects.find(x=>x.id===p.projectId));
    return {left,right,id:profiles[0].duo.id,folder:profiles[0].duo.folder};
  }
  return {a,b,c,dir,root,write,read,space,make,ctx,source,create};
}

test('Serveur · le projet, le profil, le consentement et le manifeste sont contrôlés',async t=>{
  const {a,b,dir,write,space,ctx,source}=await fixture(t);
  const pkg=cmd=>write(dir,'package.json',JSON.stringify({scripts:{predev:'echo avant',dev:cmd,postdev:'echo après',secret:'echo non'}}));
  pkg('echo test');
  const request=(action,script='dev',id=a)=>space.workbench(id,source,{action,script});
  assert.equal((await request('serverStart')).error,'access');
  await request('open');
  assert.deepEqual((await request('servers')).scripts,['dev']);
  assert.equal((await request('serverStart','dev',b)).error,'access');
  assert.equal((await request('serverStart','secret')).error,'serverScript');
  assert.equal((await request('serverStart','dev & autre')).error,'serverScript');
  ctx.allow=false;
  assert.equal((await request('serverStart')).error,'cancelled');
  assert.match(ctx.confirm.detail,/predev.*avant\ndev.*test\npostdev.*après/);
  ctx.allow=true;
  ctx.during=()=>pkg('echo changement');
  assert.equal((await request('serverStart')).error,'serverScript');
  assert.equal((await request('serverStatus')).running,false);
  assert.equal((await space.chat.send(a,source,null,'Visite',false,'subscription','','',{mode:'chat',files:[],browser:'autre'})).error,'pilot');
  assert.equal(ctx.calls.length,0);
});

test('Duo · worktrees Git et union de deux blocs distincts avec un changement local non commité',async t=>{
  const {dir,write,read,create,space}=await fixture(t);
  const git=(cwd,...args)=>require('node:child_process').execFileSync('git',args,{cwd,windowsHide:true,encoding:'utf8'}).trim();
  write(dir,'.git/config','');
  git(dir,'init','-q');
  write(dir,'.env.example','exemple');
  git(dir,'add','-f','src','.env.example');
  git(dir,'-c','user.name=Test','-c','user.email=test@example.org','commit','-qm','Initial');
  const head=git(dir,'rev-parse','HEAD');
  const name='src/common.js',from='a\r\nfixe\r\nb\r\nlocal';
  write(dir,name,from);
  write(dir,'.env','privé');
  const {id,left,right}=await create(true);
  for (const copy of [left,right]) {
    assert.match(git(copy.dir,'branch','--show-current'),/^codex\/ai-/);
    assert.equal(git(copy.dir,'rev-parse','HEAD'),head);
    assert.equal(read(copy.dir,name),from);
    assert.equal(fs.existsSync(path.join(copy.dir,'.env')),false);
    assert.equal(fs.existsSync(path.join(copy.dir,'.env.example')),false);
    assert.equal(git(copy.dir,'status','--porcelain','--','.env.example'),'');
  }
  write(left.dir,name,'A\r\nfixe\r\nb\r\nlocal');
  write(right.dir,name,'a\r\nfixe\r\nB\r\nlocal');
  const result=await space.duo.review(id);
  assert.equal(result.rows[0].author,'merged');
  assert.ok((await space.duo.finish(id,result.token,[{index:0,tool:'merged'}])).ok);
  assert.equal(read(dir,name),'A\r\nfixe\r\nB\r\nlocal');
  assert.equal(git(dir,'rev-parse','HEAD'),head);
  assert.equal(git(dir,'diff','--cached','--name-only'),'');
});

test('Duo · résolution d’un chevauchement, choix bornés et contrôle des versions',async t=>{
  const {dir,write,read,create,space}=await fixture(t);
  const name='src/common.js';
  write(dir,name,'a\nb\nc\nd\ne\n');
  const {id,left,right}=await create();
  write(left.dir,name,'A\nb\nC\nd\ne\n');
  write(right.dir,name,'a\nb\nZ\nd\nE\n');
  const result=await space.duo.review(id);
  const {blocks}=await space.duo.readFile(id,result.token,0);
  assert.deepEqual(blocks.map(b=>b.suggest),['codex',null,'claude']);
  const finish=picks=>space.duo.finish(id,result.token,[{index:0,tool:'blocks',picks}]);
  assert.equal((await finish(['claude','codex','claude'])).error,'invalid');
  assert.ok((await finish(['codex','claude','claude'])).ok);
  assert.equal(read(dir,name),'A\nb\nZ\nd\nE\n');
});

for (const provider of ['codex','claude']) test('versions '+provider+' · trois types de changement, isolation du compte et reprise',async t=>{
  const {a,b,c,dir,space,source,ctx,write,read,make}=await fixture(t);
  const owner=provider==='codex'?a:b;
  const first=await space.chat.send(owner,source,null,'Optimiser',true);
  assert.ok(first.ok);
  write(dir,'src/common.js','modifié\r\n');
  write(dir,'src/new.js','');
  fs.unlinkSync(path.join(dir,'src/removed.js'));
  write(dir,'.env.local','exclu');
  write(dir,'auth.pem','exclu');
  write(dir,'data.txt',Buffer.from([1,0,3]));
  write(dir,'overflow.txt','a'.repeat(512*1024+1));
  write(dir,'overflow-lines.txt','\n'.repeat(20001));
  ctx.calls[0].done();
  await space.whenIdle();
  const chat=make().chat;
  const history=await chat.history(owner,first.id);
  assert.deepEqual(history.turns[0].revision,{count:3,partial:true,missed:5});
  assert.ok(!JSON.stringify(history).includes('modifié'));
  const args=[owner,'subscription',first.id,first.turnId];
  const initial=await chat.revision(...args,0);
  assert.equal(initial.state,'undo');
  assert.deepEqual(Object.fromEntries(initial.missed.map(m=>[m.name,m.why])),{'.env.local':'protected','auth.pem':'protected',
    'data.txt':'binary','overflow.txt':'size','overflow-lines.txt':'size'});
  assert.deepEqual(initial.entries.map(x=>x.name).sort(),['src/common.js','src/new.js','src/removed.js']);
  for (const other of [[c,'subscription',first.id,first.turnId],[owner,'api',first.id,first.turnId],
    [owner,'subscription',randomUUID(),first.turnId],[owner,'subscription',first.id,randomUUID()]]) {
    assert.equal((await chat.revision(...other,0)).ok,false);
    assert.equal((await chat.restore(...other,0,initial.token,'undo')).ok,false);
  }
  assert.equal((await chat.revision(...args,3)).ok,false);
  assert.equal((await chat.restore(...args,0,null,'undo')).ok,false);
  assert.equal((await chat.restore(...args,0,randomUUID(),'undo')).error,'revisionMissing');
  for (const [i,{kind,name}] of initial.entries.entries()) {
    const params=[...args,i,initial.token];
    const {diff}=await chat.revision(...params);
    if (kind==='edit') assert.deepEqual(diff.rows.map(r=>r.text),['commun','modifié']);
    assert.equal((await chat.restore(...params,'redo')).error,'revisionChanged');
    assert.ok((await chat.restore(...params,'undo')).ok);
    assert.equal(ctx.confirm.remove,kind==='add');
    if (kind==='add') assert.ok(!fs.existsSync(path.join(dir,name)));
    else assert.equal(read(dir,name),kind==='edit'?'commun':'supprimer');
    assert.equal((await chat.revision(...params)).state,'redo');
    assert.ok((await chat.restore(...params,'redo')).ok);
    if (kind==='delete') assert.ok(!fs.existsSync(path.join(dir,name)));
    else assert.equal(read(dir,name),kind==='edit'?'modifié\r\n':'');
  }
  assert.equal(ctx.calls.length,1);
});

test('versions · limites annoncées avant l’envoi, nouvel accord si un texte sort du point',async t=>{
  const {a,dir,space,source,ctx,write,read}=await fixture(t);
  write(dir,'logo.png','image');
  const asked=[];
  ctx.during=o=>{if (o.action==='chat') asked.push(o.diagnostic);};
  const send=async(thread,change)=>{
    const sent=await space.chat.send(a,source,thread,'Modifier',true);
    assert.ok(sent.ok,JSON.stringify(sent));
    change?.();
    ctx.calls.at(-1).done();
    await space.whenIdle();
    return sent;
  };
  const first=await send(null,()=>write(dir,'logo.png','retouche'));
  assert.equal(asked.length,1);
  assert.match(asked[0],/restaurables/);
  assert.match(asked[0],/logo\.png/);
  const args=[a,'subscription',first.id,first.turnId,0];
  assert.deepEqual((await space.chat.history(a,first.id)).turns[0].revision,{count:0,partial:false,missed:1});
  const view=await space.chat.revision(...args);
  assert.equal(view.state,'none');
  assert.deepEqual(view.missed,[{name:'logo.png',kind:'edit',why:'binary'}]);
  assert.equal((await space.chat.restore(...args,view.token,'undoAll')).ok,false);
  assert.equal(read(dir,'logo.png'),'retouche');
  await send(first.id);
  assert.equal(asked.length,1,'accord conservé tant que le texte reste couvert');
  write(dir,'export.json','a'.repeat(600*1024));
  ctx.allow=false;
  const calls=ctx.calls.length;
  assert.equal((await space.chat.send(a,source,first.id,'Modifier',true)).error,'cancelled');
  assert.equal(ctx.calls.length,calls,'rien n’est envoyé sans ce nouvel accord');
  assert.match(asked[1],/export\.json/);
  assert.equal((await space.chat.send(a,source,first.id,'Lire',false)).error,'cancelled');
  assert.equal(asked[2],undefined,'une lecture seule n’a pas besoin de checkpoint');
});

test('versions · refus, opération en cours et retouche après confirmation',async t=>{
  const {a,c,dir,space,source,ctx,write,read}=await fixture(t);
  const first=await space.chat.send(a,source,null,'Améliorer',true);
  write(dir,'src/common.js','après');
  ctx.calls[0].done();
  await space.whenIdle();
  const args=[a,'subscription',first.id,first.turnId,0];
  const {token}=await space.chat.revision(...args);
  assert.ok((await space.chat.send(c,source,null,'Vérifier',false)).ok);
  assert.equal((await space.chat.revision(...args)).state,'busy');
  assert.equal((await space.chat.restore(...args,token,'undo')).error,'revisionChanged');
  ctx.calls[1].done();
  await space.whenIdle();
  ctx.allow=false;
  assert.equal((await space.chat.restore(...args,token,'undo')).error,'cancelled');
  assert.equal(read(dir,'src/common.js'),'après');
  ctx.allow=true;
  ctx.during=opts=>{if (opts.action==='restoreFile') write(dir,'src/common.js','manuel');};
  assert.equal((await space.chat.restore(...args,token,'undo')).error,'revisionChanged');
  assert.equal(read(dir,'src/common.js'),'manuel');
  assert.equal((await space.chat.revision(...args)).state,'changed');
  fs.linkSync(path.join(dir,'src/change.js'),path.join(dir,'double.js'));
  // Un lien ne prive plus le reste du projet de point de restauration.
  const next=await space.chat.send(a,source,null,'Envoi avec un lien',true);
  assert.ok(next.ok);
  write(dir,'src/common.js','couvert');
  ctx.calls[2].done();
  await space.whenIdle();
  const turn=(await space.chat.history(a,next.id)).turns[0];
  assert.ok(!turn.revisionUnavailable);
  assert.deepEqual(turn.revision,{count:1,partial:false});
});

const editors={mode:'chat',agents:['explore','review','tests'],files:[],copies:true,missions:{review:'Vérifie la pagination'}};
const automatic={mode:'chat',files:[],agents:[],copies:true,autoTeam:true};
for (const provider of ['codex','claude']) test('Équipe automatique · '+provider+' fusionne deux régions isolées et conserve un checkpoint',async t=>{
  const {a,b,dir,space,ctx,source,read,write}=await fixture(t);
  const id=provider==='codex'?a:b;
  const name='src/common.js';
  const trees=provider==='claude';
  if (trees) {
    const git=(...args)=>require('node:child_process').execFileSync('git',args,{cwd:dir,windowsHide:true});
    write(dir,'.git/config','');
    git('init','-q');
    git('add','src');
    git('-c','user.name=Test','-c','user.email=test@example.org','commit','-qm','Initial');
  }
  write(dir,name,'a\nmilieu\nb\n');
  ctx.agent=(opts,resolve)=>{
    if (opts.planner) return resolve({answer:'{"explore":"Modifier le titre","tests":"Modifier la fin"}'});
    if (opts.child) {
      write(opts.cwd,name,path.basename(opts.cwd)==='explore'?'A\nmilieu\nb\n':'a\nmilieu\nB\n');
      return resolve({answer:'Fait'});
    }
    resolve({answer:'Fusion terminée',remote:randomUUID()});
  };
  const sent=await space.chat.send(id,source,null,'Deux blocs',false,'subscription','','',trees?{...automatic,worktrees:true}:automatic);
  assert.ok(sent.ok);
  await space.whenIdle();
  const turn=(await space.chat.history(id,sent.id)).turns[0];
  assert.equal(turn.merge.conflicts,0);
  if (trees) {
    const agents=ctx.calls.filter(c=>c.opts.child && !c.opts.planner);
    assert.equal(agents.length,2);
    assert.ok(agents.every(c=>fs.statSync(path.join(c.opts.cwd,'.git')).isFile()));
  }
  assert.equal(turn.merge.count,1);
  assert.equal(read(dir,name),'A\nmilieu\nB\n');
  assert.equal(turn.revision.count,1);
  const view=await space.chat.revision(id,'subscription',sent.id,turn.id,0);
  assert.deepEqual(view.blocks.picks,[true,true]);
});
test('Duo · réexamen du fichier assemblé après confirmation',async t=>{
  const {dir,write,read,create,space,ctx}=await fixture(t);
  const name='src/common.js',from='a\nb\nc\n';
  write(dir,name,from);
  const {id,left,right}=await create();
  write(left.dir,name,'A\nb\nc\n');
  write(right.dir,name,'a\nb\nC\n');
  const view=await space.duo.review(id);
  ctx.during=()=>write(right.dir,name,'retouché');
  const result=await space.duo.finish(id,view.token,[{index:0,tool:'merged'}]);
  assert.equal(result.error,'duoStale');
  assert.equal(read(dir,name),from);
});
test('Duo · insertions concurrentes, suppression et troisième auteur',()=>{
  const input=text=>({bytes:Buffer.from(text)});
  const plan=require('../../duo-blocks').plan(input('a\nb\nc\nd\n'),[
    ['explore',input('a\nidée\nb\nc\nd\n')],['tests',input('a\nautre\nb\nc\nd\n')],['review',input('a\nb\nc\n')]]);
  assert.equal(plan.conflicts,1);
  assert.equal(plan.compose(['tests','review']).bytes.toString(),'a\nautre\nb\nc\n');
  assert.equal(plan.compose(['original','original']).bytes.toString(),'a\nb\nc\nd\n');
  assert.equal(plan.compose(['__proto__','review']),undefined);
  assert.equal(require('../../duo-blocks').plan(input('a'),[['tests',input('a\0b')]]),undefined);
});
test('Duo · des lignes voisines modifiées par deux auteurs demandent un choix, comme Git',()=>{
  const {plan}=require('../../duo-blocks');
  const input=text=>({bytes:Buffer.from(text)});
  const merge=(base,codex,claude)=>plan(input(base),[['codex',input(codex)],['claude',input(claude)]]);
  const limits='{\n  "min": 2,\n  "max": 8\n}\n';
  const near=merge(limits,limits.replace('2','6'),limits.replace('8','4'));
  assert.equal(near.conflicts,1);
  assert.equal(near.blocks.length,1);
  assert.equal(near.compose(near.blocks.map(b=>b.suggest)),undefined);
  assert.equal(near.compose(['codex']).bytes.toString(),limits.replace('2','6'));
  assert.equal(near.compose(['claude']).bytes.toString(),limits.replace('8','4'));
  const code='const taux = 0.2;\nreturn ht * taux;\n';
  assert.equal(merge(code,code.replace('const taux','const tva'),code.replace('ht * taux','Math.round(ht * taux)')).conflicts,1);
  // Une ligne inchangée suffit à garder deux blocs indépendants.
  const far=merge('a\nb\nc\n','A\nb\nc\n','a\nb\nC\n');
  assert.equal(far.conflicts,0);
  assert.equal(far.compose(far.blocks.map(b=>b.suggest)).bytes.toString(),'A\nb\nC\n');
  // Même résultat des deux côtés : rien à trancher.
  assert.equal(merge('a\nb\n','A\nB\n','A\nB\n').conflicts,0);
});
test('équipe auto · la revue croisée intervient après intégration des copies',async t=>{
  const {a,b,dir,space,ctx,source,read,write}=await fixture(t);
  ctx.agent=(opts,resolve)=>{
    if (opts.planner) return resolve({answer:'{"explore":"Ajouter un titre"}'});
    if (opts.tool==='claude') return resolve({answer:'Titre vérifié'});
    if (opts.child) {
      write(opts.cwd,'src/common.js','nouveau titre');
      return resolve({answer:'fait'});
    }
    resolve({answer:'Intégration terminée',remote:randomUUID()});
  };
  const result=await space.chat.send(a,source,null,'Titre',false,'subscription','','',
    {...automatic,checks:{runner:'',reviewer:b,retries:0}});
  assert.ok(result.ok,JSON.stringify(result));
  await space.whenIdle();
  const turn=(await space.chat.history(a,result.id)).turns[0];
  assert.ok(turn.merge?.ok,JSON.stringify(turn));
  assert.equal(read(dir,'src/common.js'),'nouveau titre');
  assert.equal(turn.checks.review,'Titre vérifié');
  assert.equal(turn.revision.count,1);
  assert.ok(ctx.calls.at(-1).opts.text.includes('nouveau titre'));
});
for (const tool of ['codex','claude']) test('équipe auto '+tool+' · plan, copies choisies, intégration et réutilisation de l’accord',async t=>{
  const {a,b,dir,space,ctx,source,read,write}=await fixture(t);
  const id=tool==='claude'?b:a;
  const ask=(thread=null)=>space.chat.send(id,source,thread,'Galerie',false,'subscription','','',automatic);
  const confirmations=[];
  ctx.during=opts=>confirmations.push(opts);
  const rid=randomUUID();
  ctx.agent=(opts,resolve)=>{
    if (opts.planner) return resolve({tokens:2,answer:'\x60\x60\x60json\n{"explore":"Ajouter la galerie","tests":"Couvrir ses états"}\n\x60\x60\x60'});
    if (opts.child) {
      if (path.basename(opts.cwd)==='explore') {
        write(opts.cwd,'src/common.js','modifié');
        fs.rmSync(path.join(opts.cwd,'src/removed.js'),{force:true});
      } else write(opts.cwd,'test/galerie.js','test');
      write(opts.cwd,'commun.md','identique');
      return resolve({answer:'fait',tokens:5});
    }
    resolve({answer:read(dir,'src/common.js'),tokens:9,remote:rid});
  };
  const first=await ask();
  assert.ok(first.ok);
  await space.whenIdle();
  assert.equal(ctx.calls.length,4);
  const [planner,one,two,main]=ctx.calls.map(job=>job.opts);
  assert.ok(planner.planner && !planner.edit && !planner.remote && planner.cwd===dir);
  assert.ok(one.text.includes('Ajouter la galerie') && !one.text.includes('Couvrir ses états'));
  assert.ok(two.text.includes('Couvrir ses états'));
  assert.ok(one.edit && two.edit && one.cwd!==two.cwd && one.cwd!==dir);
  assert.equal(main.edit,false);
  assert.equal(main.cwd,dir);
  assert.ok(main.text.includes('"count":4') && main.text.includes('"conflicts":0'));
  assert.equal(read(dir,'src/common.js'),'modifié');
  assert.equal(read(dir,'test/galerie.js'),'test');
  const [turn]=(await space.chat.history(id,first.id)).turns;
  assert.equal(turn.tokens,21);
  assert.equal(turn.reports[0].mission,'Ajouter la galerie');
  assert.equal(turn.answer,'modifié');
  assert.equal(turn.merge.count,4);
  assert.deepEqual(turn.revision,{count:4,partial:false});
  assert.equal(turn.merge.deleted,1);
  assert.equal(read(turn.merge.backup,'src/common.js'),'commun');
  assert.equal(read(turn.merge.backup,'src/removed.js'),'supprimer');
  assert.ok(!fs.existsSync(path.join(dir,'src/removed.js')));
  assert.ok(!(await space.list()).profiles.some(p=>p.team));
  assert.ok((await ask(first.id)).ok);
  await space.whenIdle();
  assert.equal(ctx.calls.at(-1).opts.remote,rid);
  assert.equal((await space.chat.history(id,first.id)).turns.at(-1).merge.count,0);
  assert.equal(confirmations.length,1);
  assert.ok(confirmations[0].autoTeam);
  ctx.allow=false;
  assert.equal((await space.chat.send(id,source,null,'Écrire',true)).error,'cancelled');
  assert.equal(confirmations.length,2);
});

test('mémoire · les copies Duo et les sous-agents héritent des consignes du projet uniquement',async t=>{
  const {space,a,b,ctx,source,create}=await fixture(t);
  const text='Documents et commentaires en français.';
  assert.ok((await space.memory(a,source,{text,version:null,enabled:true})).ok);
  ctx.agent=(_,resolve)=>resolve({answer:'ok',remote:randomUUID()});
  const first=await space.chat.send(a,source,null,'Relis',false,'subscription','','',{mode:'chat',agents:['explore'],files:[]});
  assert.ok(first.ok);
  await space.whenIdle();
  assert.equal(ctx.calls.length,2);
  assert.ok(ctx.calls.every(c=>c.opts.text.includes(text)));
  const {left,right}=await create();
  assert.equal((await space.memory(a,left.id)).text,text);
  assert.equal((await space.memory(b,right.id)).text,text);
});

test('file · conflit de sous-agents, attente de l’arbitrage puis reprise explicite',async t=>{
  const {a,space,ctx,source,write}=await fixture(t);
  let release;
  const remote=randomUUID();
  ctx.agent=(opts,resolve)=>{
    if (opts.planner) {
      release=()=>resolve({answer:'{"explore":"Interface","review":"Relecture"}'});
      return;
    }
    if (opts.child) write(opts.cwd,'src/common.js',path.basename(opts.cwd));
    resolve({answer:'ok',remote});
  };
  const first=await space.chat.send(a,source,null,'Une page',false,'subscription','','',automatic);
  const ask=action=>space.chat.queue(a,'subscription',first.id,action);
  assert.ok((await ask({type:'add',turnId:first.turnId,text:'suite',edit:false,options:{mode:'chat',files:[]}})).ok);
  release();
  await space.whenIdle();
  const {queue}=await space.chat.history(a,first.id);
  assert.equal(queue.reason,'duoLocked');
  assert.equal(ctx.calls.length,4);
  assert.equal((await ask({type:'resume'})).error,'duoLocked');
  const {team}= (await space.list()).profiles[0];
  const {token}=await space.duo.review(team.id);
  assert.ok((await space.duo.finish(team.id,token,[{index:0,tool:'review'}])).ok);
  assert.ok((await ask({type:'resume'})).started);
  await space.whenIdle();
  assert.equal(ctx.calls.length,5);
  assert.equal(ctx.calls[4].opts.text,'suite');
  assert.equal(ctx.calls[4].opts.remote,remote);
});

test('équipe auto · seuls les conflits restent après intégration et redémarrage',async t=>{
  const {a,dir,space,ctx,source,read,write,make}=await fixture(t);
  ctx.agent=(opts,resolve)=>{
    if (opts.planner) return resolve({answer:'{"explore":"Interface","review":"Relecture","tests":"Tests"}'});
    if (opts.child) {
      const role=path.basename(opts.cwd);
      write(opts.cwd,'src/common.js',role);
      if (role==='explore') {
        write(opts.cwd,'src/external.js','agent');
        write(dir,'src/external.js','humain');
        write(opts.cwd,'src/change.js','accepté');
        write(opts.cwd,'src/egal.js','même');
        write(dir,'src/egal.js','même');
      }
    }
    resolve({answer:'ok'});
  };
  const request=await space.chat.send(a,source,null,'Une page',false,'subscription','','',automatic);
  await space.whenIdle();
  const again=make();
  const [turn]=(await again.chat.history(a,request.id)).turns;
  assert.equal(turn.merge.count,1);
  assert.equal(turn.merge.unchanged,1);
  assert.equal(turn.merge.conflicts,2);
  assert.equal(turn.revision.count,1);
  const args=[a,'subscription',request.id,request.turnId,0];
  const snapshot=await again.chat.revision(...args);
  assert.equal(snapshot.state,'busy');
  assert.equal(read(dir,'src/change.js'),'accepté');
  assert.equal(read(dir,'src/external.js'),'humain');
  assert.equal(read(dir,'src/common.js'),'commun');
  const {id,conflicts}=(await again.list()).profiles[0].team;
  assert.equal(conflicts,2);
  const {token,rows}=await again.duo.review(id);
  assert.deepEqual(rows.map(row=>row.name),['src/common.js','src/external.js']);
  assert.equal(rows[1].external,true);
  const before=await again.duo.readFile(id,token,1);
  assert.equal(before.versions.original.text,'humain');
  write(dir,'src/external.js','changement tardif');
  assert.equal((await again.duo.finish(id,token,[{index:1,tool:'explore'}])).error,'duoStale');
  const result=await again.duo.finish(id,(await again.duo.review(id)).token,[{index:0,tool:'review'}]);
  assert.ok(result.ok);
  assert.equal(read(dir,'src/common.js'),'review');
  assert.equal(read(dir,'src/external.js'),'changement tardif');
  assert.equal(read(dir,'src/change.js'),'accepté');
  assert.ok(!(await again.list()).profiles[0].team);
  assert.equal((await again.chat.history(a,request.id)).turns[0].revision.count,2);
  assert.equal((await again.chat.revision(...args,snapshot.token)).error,'revisionMissing');
  const combined=await again.chat.revision(...args);
  assert.deepEqual(combined.entries.map(e=>e.name).sort(),['src/change.js','src/common.js']);
  assert.equal(combined.state,'undo');
});

test('équipe auto · rejet des plans invalides, refus initial, annulation et copie en échec',async t=>{
  const {a,space,source,ctx,read,write,dir}=await fixture(t);
  const send=(changes={})=>space.chat.send(a,source,null,'Projet',false,'subscription','','',{...automatic,...changes});
  ctx.allow=false;
  assert.equal((await send()).error,'cancelled');
  assert.equal(ctx.calls.length,0);
  ctx.allow=true;
  for (const invalid of [{mode:'review'},{mode:'plan'},{mcp:{}},{agents:['explore']},{copies:false},{missions:{}},{autoTeam:1}]) {
    assert.equal((await send(invalid)).ok,false);
  }
  for (const answer of ['texte','{}','{"other":"test"}','{"review":"  "}',['hello'].toString(),JSON.stringify({tests:'x'.repeat(401)})]) {
    ctx.agent=(_,resolve)=>resolve({answer});
    const request=await send();
    await space.whenIdle();
    assert.equal((await space.chat.history(a,request.id)).turns[0].error,'agentPlan');
    assert.ok(!(await space.list()).profiles[0].team);
  }
  let ready;
  const waiting=new Promise(resolve=>{ready=resolve;});
  ctx.agent=(opts,resolve)=>{
    if (opts.planner) return resolve({answer:'{"tests":"Créer les tests"}'});
    write(opts.cwd,'src/change.js','non finalisé');
    ready();
  };
  const current=await send();
  await waiting;
  assert.ok(space.chat.cancel(a,current.id,current.turnId));
  await space.whenIdle();
  assert.equal(read(dir,'src/change.js'),'original');
  assert.ok(!(await space.list()).profiles[0].team);
  ctx.agent=(opts,resolve)=>{
    if (opts.planner) return resolve({answer:'{"tests":"Tests","review":"Revue"}'});
    if (opts.child && path.basename(opts.cwd)==='review') {
      write(opts.cwd,'src/change.js','incomplet');
      return resolve({error:'provider'});
    }
    if (opts.child) write(opts.cwd,'test.js','fini');
    resolve({answer:'ok'});
  };
  const last=await send();
  await space.whenIdle();
  assert.equal(read(dir,'src/change.js'),'original');
  assert.equal(read(dir,'test.js'),'fini');
  assert.equal((await space.chat.history(a,last.id)).turns[0].merge.skipped,1);
  assert.ok(!(await space.list()).profiles[0].team);
});
for (const provider of ['codex','claude']) test('sous-agents '+provider+' · trois copies, synthèse, reprise et choix par fichier',async t=>{
  const {a,b,c,dir,space,ctx,source,read,write,make}=await fixture(t);
  const id=provider==='codex'?a:b;
  const reply=await space.chat.send(id,source,null,'Nouvelle page',false,'subscription','','',editors);
  assert.ok(reply.ok,JSON.stringify(reply));
  assert.equal(ctx.calls.length,3);
  const jobs=ctx.calls.map(job=>job.opts);
  const [one,two,three]=jobs.map(job=>job.cwd);
  assert.equal(new Set([one,two,three,dir]).size,4);
  assert.ok(jobs.every(job=>job.child && job.tool===provider && job.edit && !job.remote && job.home===jobs[0].home));
  assert.ok(jobs[1].text.includes('Vérifie la pagination'));
  assert.ok(!jobs[2].text.includes('Vérifie la pagination'));
  const profile=(await space.list()).profiles.find(p=>p.id===id);
  const group=profile.team.id;
  assert.equal(profile.team.folder,ctx.confirm.folder);
  assert.equal(profile.team.turnId,reply.turnId);
  for (const copy of [one,two,three]) assert.deepEqual(fs.readdirSync(copy),['src']);
  assert.equal((await space.duo.review(group)).error,'duoBusy');
  assert.equal((await space.duo.finish(group,null,[])).error,'duoBusy');
  assert.equal((await space.run(c,source,'start')).error,'duoLocked');
  assert.equal((await space.chat.send(c,source,null,'autre profil',true)).error,'duoLocked');
  write(one,'src/common.js','1');
  assert.equal(read(three,'src/common.js'),'commun');
  write(two,'src/common.js','2');
  write(three,'src/common.js','3');
  for (const target of [two,three]) write(target,'src/item.js','partagé');
  write(three,'test/page.js','test');
  fs.unlinkSync(path.join(two,'src/removed.js'));
  write(one,'src/external.js','agent');
  write(dir,'src/external.js','humain');
  for (const job of ctx.calls) job.done();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(ctx.calls.length,4);
  const main=ctx.calls[3].opts;
  assert.equal(main.cwd,dir);
  assert.ok(!main.edit && main.teamSummary && main.text.includes('Comparer les copies'));
  ctx.calls[3].done();
  await space.whenIdle();
  assert.equal(read(dir,'src/common.js'),'commun');
  assert.equal((await space.archive(id,true)).error,'duoLocked');
  assert.equal((await space.project(id,null)).error,'duoLocked');
  assert.equal((await space.forget(source)).error,'duoLocked');
  assert.equal((await space.duo.create(a,b,source)).error,'duoLocked');
  const again=make();
  assert.equal((await again.list()).profiles.find(p=>p.id===id).team.id,group);
  const {token,rows}=await again.duo.review(group);
  assert.equal(rows.length,5);
  const index=name=>rows.findIndex(row=>row.name===name);
  assert.equal(rows[index('src/item.js')].author,'both');
  assert.equal(rows[index('src/item.js')].explore,null);
  const i=index('src/common.js');
  assert.equal(rows[i].author,'conflict');
  const result=await again.duo.readFile(group,token,i);
  assert.deepEqual(Object.values(result.versions).map(file=>file.text),['commun','1','2','3']);
  const apply=items=>again.duo.finish(group,token,items);
  for (const item of [{index:i,tool:'claude'},{index:index('src/external.js'),tool:'explore'},
    {index:index('src/item.js'),tool:'explore'},{index:i,tool:'../test'}]) assert.equal((await apply([item])).error,'invalid');
  const changes=[{index:i,tool:'review'},{index:index('test/page.js'),tool:'tests'},{index:index('src/item.js'),tool:'tests'}];
  ctx.during=()=>write(three,'src/common.js','nouvelle modification');
  assert.equal((await apply(changes)).error,'duoStale');
  assert.equal(read(dir,'src/common.js'),'commun');
  ctx.during=null;
  write(three,'src/common.js','3');
  const integrated=await apply(changes);
  assert.ok(integrated.ok,JSON.stringify(integrated));
  assert.equal(ctx.confirm.action,'finishTeam');
  assert.equal(read(integrated.backup,'src/common.js'),'commun');
  assert.equal(read(dir,'src/common.js'),'2');
  assert.equal(read(dir,'src/external.js'),'humain');
  assert.equal(read(dir,'src/removed.js'),'supprimer');
  assert.equal(read(dir,'test/page.js'),'test');
  assert.equal(read(dir,'src/item.js'),'partagé');
  assert.ok(!(await again.list()).profiles.some(p=>p.team));
  assert.ok((await again.project(id,source)).ok);
  assert.equal((await again.chat.history(id,reply.id)).turns[0].copies[1].mission,'Vérifie la pagination');
});

test('sous-agents · aucun droit implicite, annulation et sortie même sans copie',async t=>{
  const {a,b,dir,space,ctx,source,read,write}=await fixture(t);
  const send=(extra={},edit=false)=>space.chat.send(a,source,null,'Travail',edit,'subscription','','',{...editors,...extra});
  for (const options of [{mode:'plan'},{mode:'review'},{mcp:{}},{agents:[]},{missions:{codex:'test'}},{missions:{tests:'x'.repeat(401)}}]) {
    assert.equal((await send(options)).error,'agentCopies');
  }
  assert.equal((await send({},true)).error,'agentCopies');
  ctx.allow=false;
  assert.equal((await send()).error,'cancelled');
  assert.equal(ctx.calls.length,0);
  assert.ok(!fs.existsSync(ctx.confirm.folder));
  ctx.allow=true;
  const started=await send({agents:['review']});
  const [job]=ctx.calls;
  write(job.opts.cwd,'src/common.js','interruption');
  assert.ok(await space.chat.cancel(a,started.id,started.turnId));
  await space.whenIdle();
  const group=(await space.list()).profiles[0].team.id;
  const partial=await space.duo.review(group);
  assert.equal(partial.rows.length,1);
  assert.deepEqual(partial.incomplete,['review']);
  fs.renameSync(job.opts.cwd,job.opts.cwd+'-retirée');
  assert.equal((await space.duo.review(group)).ok,false);
  assert.ok((await space.duo.finish(group,null,[])).ok);
  assert.equal(read(dir,'src/common.js'),'commun');
  assert.ok((await space.duo.create(a,b,source)).ok);
  assert.equal((await send()).error,'agentCopies');
});

test('Duo avec deux chats simultanés, historiques et dossiers séparés, verrous conservés',async t=>{
  const {a,b,c,dir,space,ctx,source,create,read,write,make,root} = await fixture(t);
  const {left,right,id} = await create();
  assert.notEqual(left.dir,right.dir);
  assert.notEqual(left.dir,dir);
  for (const d of [left.dir,right.dir]) {
    assert.equal(read(d,'src/common.js'),'commun');
    assert.deepEqual(fs.readdirSync(d),['src']);
  }
  assert.ok(!fs.readFileSync(path.join(root,'code-space.dat'),'utf8').includes('common.js'));
  assert.equal((await space.project(c,left.id)).error,'duoLocked');
  assert.equal((await space.archive(b,true)).error,'duoLocked');
  assert.equal((await space.forget(source)).error,'duoLocked');
  assert.equal((await space.run(c,source,'start')).error,'duoLocked');
  assert.equal((await space.chat.send(c,source,null,'original',true)).error,'duoLocked');
  const [one,two] = await Promise.all([space.chat.send(a,left.id,null,'A',true),space.chat.send(b,right.id,null,'B',true)]);
  assert.ok(one.ok && two.ok);
  assert.deepEqual(ctx.calls.map(x=>x.opts.cwd),[left.dir,right.dir]);
  assert.equal((await space.chat.history(b,one.id)).error,'invalid');
  assert.equal((await space.duo.review(id)).error,'duoBusy');
  assert.equal((await space.duo.finish(id,null,[])).error,'duoBusy');
  write(left.dir,'src/common.js','codex');
  assert.equal(read(right.dir,'src/common.js'),'commun');
  assert.equal(read(dir,'src/common.js'),'commun');
  for (const call of ctx.calls) call.done();
  await space.whenIdle();
  const reopened = make();
  assert.equal((await reopened.list()).profiles[1].duo.id,id);
  const results = await reopened.duo.review(id);
  assert.equal(results.rows[0].author,'codex');
  assert.ok((await reopened.duo.finish(id,null,[])).ok);
  assert.equal((await reopened.list()).profiles[0].projectId,source);
  assert.equal(read(left.dir,'src/common.js'),'codex');
  assert.equal(read(dir,'src/common.js'),'commun');
  assert.equal((await reopened.chat.history(a,one.id)).turns[0].answer,'ok');
});

test('Duo terminal et chat, conflits, ajouts, suppressions, doublons et sauvegarde des versions originales',async t=>{
  const {a,b,dir,space,ctx,create,read,write} = await fixture(t);
  const {left,right,id} = await create();
  assert.ok((await space.run(a,left.id,'start')).ok);
  assert.ok((await space.chat.send(b,right.id,null,'B',true)).ok);
  for (const call of ctx.calls) call.done(true);
  await space.whenIdle();
  write(left.dir,'src/common.js','gauche');
  write(right.dir,'src/common.js','droite');
  write(left.dir,'src/change.js','modifié');
  write(right.dir,'docs/new.md','ajout');
  write(right.dir,'src/external.js','agent');
  write(dir,'src/external.js','humain');
  fs.unlinkSync(path.join(left.dir,'src/removed.js'));
  for (const d of [left.dir,right.dir]) write(d,'identique.bin',Buffer.from([0,5,255]));
  const {token,rows} = await space.duo.review(id);
  assert.equal(rows.length,6);
  const index = name=>rows.findIndex(x=>x.name===name);
  assert.equal(rows[index('src/common.js')].author,'conflict');
  assert.equal(rows[index('identique.bin')].author,'both');
  assert.equal(rows[index('src/removed.js')].codex,'delete');
  const {versions} = await space.duo.readFile(id,token,index('src/common.js'));
  assert.deepEqual(Object.values(versions).map(v=>v.text),['commun','gauche','droite']);
  const apply = list=>space.duo.finish(id,token,list);
  assert.equal((await apply([{index:index('src/external.js'),tool:'claude'}])).error,'invalid');
  assert.equal((await apply([{index:'../../main',tool:'codex'}])).error,'invalid');
  const choices = rows.flatMap((r,i)=>r.blocked ? [] : [{index:i,tool:r.claude?'claude':'codex'}]);
  assert.equal((await apply([choices[0],choices[0]])).error,'invalid');
  ctx.allow = false;
  assert.equal((await apply(choices)).error,'cancelled');
  assert.equal(read(dir,'src/common.js'),'commun');
  ctx.allow = true;
  const result = await apply(choices);
  assert.ok(result.ok,JSON.stringify(result));
  assert.equal(result.count,5);
  assert.equal(ctx.confirm.deletions,1);
  assert.equal(read(dir,'src/common.js'),'droite');
  assert.equal(read(dir,'src/change.js'),'modifié');
  assert.equal(read(dir,'docs/new.md'),'ajout');
  assert.equal(read(dir,'src/external.js'),'humain');
  assert.deepEqual(fs.readFileSync(path.join(dir,'identique.bin')),Buffer.from([0,5,255]));
  assert.ok(!fs.existsSync(path.join(dir,'src/removed.js')));
  assert.equal(read(result.backup,'src/removed.js'),'supprimer');
  assert.equal(read(result.backup,'src/change.js'),'original');
  assert.equal(read(result.backup,'src/common.js'),'commun');
});

test('Duo refuse les aperçus périmés et les modifications tardives et restaure en cas de panne',async t=>{
  const {space,dir,ctx,create,read,write} = await fixture(t);
  const {left,right,id} = await create();
  write(left.dir,'src/common.js','nouveau');
  write(left.dir,'fichier.md','ajout');
  const stale = await space.duo.review(id);
  const {token} = await space.duo.review(id);
  const apply = () => space.duo.finish(id,token,[{index:0,tool:'codex'},{index:1,tool:'codex'}]);
  assert.equal((await space.duo.readFile(id,stale.token,0)).error,'duoStale');
  ctx.during = () => write(right.dir,'src/common.js','nouveau conflit');
  assert.equal((await apply()).error,'duoStale');
  write(right.dir,'src/common.js','commun');
  ctx.during = () => write(left.dir,'src/common.js','changement tardif');
  assert.equal((await apply()).error,'duoStale');
  assert.ok(!fs.existsSync(path.join(dir,'fichier.md')));
  write(left.dir,'src/common.js','nouveau');
  ctx.during = () => write(dir,'src/common.js','utilisateur');
  assert.equal((await apply()).error,'duoStale');
  assert.equal(read(dir,'src/common.js'),'utilisateur');
  write(dir,'src/common.js','commun');
  ctx.during = null;
  ctx.key = false;
  assert.equal((await apply()).error,'key');
  assert.equal(read(dir,'src/common.js'),'commun');
  assert.ok(!fs.existsSync(path.join(dir,'fichier.md')));
  assert.equal((await space.list()).profiles[0].duo.id,id);
});

test('Duo refuse les jonctions, les projets occupés, les profils non valides et les chemins redirigés',async t=>{
  const {a,b,c,dir,space,ctx,source,create,write,read} = await fixture(t);
  const start = () => space.duo.create(a,b,source);
  assert.equal((await space.duo.create(a,c,source)).error,'invalid');
  ctx.allow = false;
  assert.equal((await start()).error,'cancelled');
  ctx.allow = true;
  assert.ok((await space.run(c,source,'start')).ok);
  assert.equal((await start()).error,'duoBusy');
  ctx.calls[0].done(true);
  const dst = path.join(path.dirname(dir),'hors projet');
  fs.mkdirSync(dst);
  const link = path.join(dir,'junction');
  fs.symlinkSync(dst,link,'junction');
  assert.equal((await start()).error,'duoLink');
  fs.unlinkSync(link);
  const {left,id} = await create();
  write(left.dir,'junction/new.js','test');
  const review = await space.duo.review(id);
  fs.symlinkSync(dst,link,'junction');
  assert.equal((await space.duo.finish(id,review.token,[{index:0,tool:'codex'}])).error,'duoLink');
  assert.ok(!fs.existsSync(path.join(dst,'new.js')));
  assert.equal(read(dir,'src/common.js'),'commun');
});
