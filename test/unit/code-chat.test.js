const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const { PassThrough } = require('node:stream');
const { EventEmitter } = require('node:events');
const { createCodeSpace } = require('../../code-space');
const { command, runChat, validKey } = require('../../chat-runner');
const fake = require('../helpers/fake-electron');
const fakeKey = 'sk-ant-api03-' + 'a'.repeat(45);
async function fixture(t) {
  fake.reset();
  const base = fake.useTempUserData();
  t.after(() => fake.cleanup());
  const root = path.join(base,'data');
  fs.mkdirSync(root);
  const ctx = { launches: [], events: [], status:'subscription', accept:true, calls:0, root };
  const make = () => createCodeSpace({
    now:()=>ctx.time ?? Date.now(),
    root, storage:fake.electron.safeStorage, keyReady:async () => true,
    choose: async () => ctx.folder, chooseImport:async () => ctx.paths, chooseSoftware:async()=>process.execPath,
    confirm:async request => { ctx.calls++; ctx.lastConfirmation=request; return ctx.accept; },
    tools: { detect:async () => ({codex:process.execPath,claude:process.execPath}), status:async () => ctx.status,
      models:async ({tool,source,home}) => {
        ctx.probes = (ctx.probes || 0) + 1;
        if (ctx.noModels) return {options:[],autoEfforts:[]};
        if (tool === 'codex') return {autoEfforts:['high'],options:[{id:'gpt-test',label:'GPT Test',efforts:['high','xhigh']}]};
        if (source === 'api') return {autoEfforts:[],options:[{id:'haiku',label:'Haiku',efforts:[]}]};
        return {autoEfforts:['low'],options:home.includes(ctx.limited) ? [{id:'opus',label:'Opus',efforts:['low']}] :
          [{id:'opus',label:'Opus',efforts:['low','max']},{id:'sonnet',label:'Sonnet',efforts:['low','high']}]};
      },
      claudeSession: async ({home}) => ({auth:ctx.status, account:ctx.account || home}),
      usage: async ({home}) => { ctx.calls++; return {rows:[{name:'5 h',percent:home.includes(ctx.exhausted)?100:home.includes(ctx.first) ? 76 : 4}]}; } },
    chatEvent:(...args) => {
      ctx.events.push(args);
      return ctx.display?.(...args);
    },
    chatLaunch(options,update) {
      let resolve;
      const done = new Promise(r => { resolve = r; });
      const job = { done, update, resolve, options, cancel: () => resolve({error:'cancelled'}) };
      ctx.launches.push(job);
      return job;
    }
  });
  const space = make();
  for (const [tool,name] of [['codex','A'],['codex','B'],['claude','C'],['claude','D']]) {
    const { id } = await space.add(tool,name);
    ctx.folder = path.join(base,name);
    fs.mkdirSync(ctx.folder);
    await space.project(id,null);
  }
  const [a,b,c,d] = (await space.list()).profiles;
  return {space,ctx,make,a,b,c,d};
}

test('Chat · un affichage en échec ne transforme pas une réponse enregistrée en échec de stockage',async t=>{
  const {space,ctx,a,make}=await fixture(t);
  ctx.display=(_id,_thread,_turn,event)=>{
    if (event.type==='done' && !event.error) throw new Error('fenêtre fermée');
  };
  const sent=await space.chat.send(a.id,a.projectId,null,'Vider le godet');
  ctx.launches[0].resolve({answer:'Plancher à 90°',remote:randomUUID()});
  await space.whenIdle();
  const history=await make().chat.history(a.id,sent.id);
  assert.equal(history.turns[0].answer,'Plancher à 90°');
  assert.deepEqual(ctx.events.filter(e=>e[3].type==='done').map(e=>e[3].error),[null]);
});

test('Chat · quatre réponses hors ordre, affichage interrompu et collecte après réouverture',async t=>{
  const {space,ctx,make,a,b,c,d}=await fixture(t);
  const profiles=[a,b,c,d];
  ctx.display=(_id,_thread,_turn,event)=>{
    if (event.type==='progress') return Promise.reject(new Error('affichage'));
    if (event.type==='start' || event.type==='done') throw new Error('affichage');
  };
  const requests=await Promise.all(profiles.map(async p=>{
    const sent=await space.chat.send(p.id,p.projectId,null,'Réponds '+p.name);
    assert.ok(sent.ok);
    return {profileId:p.id,threadId:sent.id,turnId:sent.turnId};
  }));
  for (const job of ctx.launches) job.update({answer:'brouillon'});
  const pending=await space.chat.collect(requests);
  assert.ok(pending.results.every(r=>r.pending && r.answer===undefined));
  const answers=profiles.map(p=>'Godet '+p.name+' · 45° → 90°\n'+('🚜 é '.repeat(400))+'fin '+p.name);
  for (const i of [2,0,3,1]) ctx.launches[i].resolve({answer:answers[i],remote:randomUUID()});
  await space.whenIdle();
  const read=await space.chat.collect(requests);
  assert.deepEqual(read.results.map(r=>r.answer),answers);
  const reopened=make();
  assert.deepEqual(await reopened.chat.collect(requests),read);
  const mixed=await reopened.chat.collect([
    {...requests[0],turnId:requests[1].turnId},requests[1],
    {...requests[0],profileId:b.id},null,{...requests[2],source:'api'}
  ]);
  assert.deepEqual(mixed.results.map(r=>r.error || r.answer),['missingThread',answers[1],'missingThread','invalid','missingThread']);
  ctx.account='autre compte';
  const changed=await make().chat.collect([requests[2],requests[0]]);
  assert.deepEqual(changed.results[0],{ok:false,error:'accountChanged'});
  assert.equal(changed.results[1].answer,answers[0]);
  assert.equal(ctx.launches.length,4);
});

test('Chat · la collecte isole les erreurs et retrouve le tour demandé même après une relance',async t=>{
  const {space,ctx,a,b}=await fixture(t);
  const first=await space.chat.send(a.id,a.projectId,null,'Premier');
  const second=await space.chat.send(b.id,b.projectId,null,'Autre');
  const remote=randomUUID();
  ctx.launches[0].resolve({answer:'premier',remote});
  ctx.launches[1].resolve({answer:'incomplet',error:'provider'});
  await space.whenIdle();
  const next=await space.chat.send(a.id,a.projectId,first.id,'Suivant');
  ctx.launches[2].resolve({answer:'suivant',remote});
  await space.whenIdle();
  const entries=[first,second,next].map(({id,turnId},i)=>({profileId:i===1?b.id:a.id,threadId:id,turnId}));
  const result=await space.chat.collect(entries);
  assert.deepEqual(result.results.map(r=>r.error || r.answer),['premier','provider','suivant']);
  assert.equal(result.results[1].answer,undefined);
  assert.equal((await space.chat.collect([])).error,'invalid');
  assert.equal((await space.chat.collect([...entries,...entries])).error,'invalid');
});

test('Éditeur · autorisation par projet, chemins, création et écriture conditionnelle en UTF-8',async t=>{
  const {space,ctx,a,c}=await fixture(t);
  const dir=path.join(path.dirname(ctx.root),a.name);
  const call=(action,name,options)=>space.workbench(a.id,a.projectId,{action,name,...options});
  const name='src/page.js';
  const file=path.join(dir,name);
  assert.equal((await call('list')).error,'access');
  ctx.accept=false;
  assert.equal((await call('open')).error,'cancelled');
  ctx.accept=true;
  assert.ok((await call('open')).ok);
  assert.equal((await space.workbench(c.id,a.projectId,{action:'list'})).ok,false);
  assert.equal((await space.workbench(c.id,c.projectId,{action:'list'})).error,'access');
  for (const bad of ['../page.js','src/../file','C:/other.js','.env','src/auth.json','node_modules/a.js','src\\test.js']) {
    assert.equal((await call('save',bad,{expected:null,text:'no'})).error,'invalid');
  }
  assert.ok((await call('save',name,{expected:null,text:''})).ok);
  assert.equal((await call('save',name,{expected:null,text:'no'})).error,'changed');
  fs.writeFileSync(path.join(dir,'.env'),'privé');
  assert.deepEqual((await call('list')).items,[{dir:true,name:'src'}]);
  assert.deepEqual((await call('list','src')).items,[{dir:false,name:'page.js'}]);
  fs.writeFileSync(file,'\ufeffun\r\ndeux');
  const opened=await call('read',name);
  assert.equal(opened.text,'un\r\ndeux');
  assert.equal(opened.bom,true);
  const write=()=>call('save',name,{expected:opened.hash,text:'été\r\n☀'});
  assert.ok((await write()).ok);
  assert.equal(fs.readFileSync(file,'utf8'),'\ufeffété\r\n☀');
  fs.writeFileSync(file,'retouche');
  assert.equal((await write()).error,'changed');
  assert.equal(fs.readFileSync(file,'utf8'),'retouche');
  fs.writeFileSync(file,'1\r\n2\n');
  const mixed=await call('read',name);
  assert.equal(mixed.mixed,true);
  assert.equal((await call('save',name,{expected:mixed.hash,text:''})).ok,false);
  fs.writeFileSync(file,Buffer.from([0xff,0xff]));
  assert.equal((await call('read',name)).error,'binary');
  fs.writeFileSync(file,Buffer.alloc(2*1024*1024+1));
  assert.equal((await call('read',name)).error,'large');
  space.reset();
  assert.equal((await call('list')).error,'access');
});

for (const tool of ['codex','claude']) test('Éditeur · '+tool+' restaure les blocs depuis le checkpoint et protège les retouches externes',async t=>{
  const {space,ctx,a,c,make}=await fixture(t);
  const p=tool==='codex'?a:c;
  const file=path.join(path.dirname(ctx.root),p.name,'page.js');
  const before='ancien\r\nmilieu\r\nfin',after='nouveau\r\nmilieu\r\naprès\r\n';
  const call=options=>space.workbench(p.id,p.projectId,options);
  fs.writeFileSync(file,before);
  assert.ok((await call({action:'open'})).ok);
  const sent=await space.chat.send(p.id,p.projectId,null,'Modifie la page',true,'subscription');
  assert.ok(sent.ok);
  assert.equal((await call({action:'save',name:'test.js',expected:null,text:'test'})).error,'busy');
  fs.writeFileSync(file,after);
  ctx.launches[0].resolve({answer:'Terminé',remote:randomUUID()});
  await space.whenIdle();
  const args=[p.id,'subscription',sent.id,sent.turnId,0];
  const view=await space.chat.revision(...args);
  assert.deepEqual(view.blocks.picks,[true,true]);
  const restore=picks=>space.chat.restore(...args,view.token,{type:'blocks',hash:view.blocks.hash,picks});
  assert.equal((await restore([false,1])).error,'invalid');
  ctx.accept=false;
  assert.equal((await restore([false,true])).error,'cancelled');
  assert.equal(fs.readFileSync(file,'utf8'),after);
  ctx.accept=true;
  assert.ok((await restore([false,true])).ok);
  assert.equal(fs.readFileSync(file,'utf8'),'ancien\r\nmilieu\r\naprès\r\n');
  assert.equal((await restore([true,false])).error,'revisionChanged');
  const chat=make().chat;
  const mixed=await chat.revision(...args);
  assert.equal(mixed.state,'mixed');
  assert.deepEqual(mixed.blocks.picks,[false,true]);
  assert.ok((await chat.restore(...args,mixed.token,{type:'blocks',hash:mixed.blocks.hash,picks:[false,false]})).ok);
  assert.equal(fs.readFileSync(file,'utf8'),before);
  fs.writeFileSync(file,'changement manuel');
  assert.equal((await chat.revision(...args)).blocks,undefined);
  assert.equal((await restore([false,true])).error,'revisionChanged');
  assert.equal(fs.readFileSync(file,'utf8'),'changement manuel');
});

const skillPatch=(name,text,global=false,tool='both')=>({kind:'skill',action:'save',global,
  value:{name,text,tool,description:'Exemple',enabled:true}});
const hookPatch=(name,event,command,tool='both',runner='node')=>({kind:'hook',action:'save',global:false,
  value:{name,event,command,runner,tool,enabled:true}});
test('Skills · portée, priorité, filtres, persistance, version périmée et suppression',async t=>{
  const {space,ctx,a,c,make}=await fixture(t);
  const call=change=>space.rules(a.id,a.projectId,change);
  const cmd=skillPatch('style-ui','Global · $ARGUMENTS',true);
  assert.equal((await call(skillPatch('hooks','Réservé'))).error,'ruleInvalid');
  assert.equal((await call(skillPatch('absent',''))).error,'ruleInvalid');
  assert.equal((await call(skillPatch('invalide/ici','x'))).error,'ruleInvalid');
  const global=(await call(cmd)).skills[0];
  assert.equal((await call(cmd)).error,'ruleDuplicate');
  const result=await call(skillPatch('style-ui','Local · $ARGUMENTS',false,'codex'));
  const local=result.skills[0];
  assert.equal(result.catalog[0].version,local.version);
  assert.equal((await make().chat.history(c.id)).skills[0].version,global.version);
  assert.equal((await make().chat.history(a.id)).skills[0].version,local.version);
  assert.equal((await space.rules(c.id,a.projectId,cmd)).ok,false);
  const send=version=>space.chat.send(a.id,a.projectId,null,'/style-ui a$&b',false,'subscription','','',{mode:'chat',files:[],skill:version});
  assert.equal((await send(global.version)).error,'skillChanged');
  ctx.accept=false;
  assert.equal((await send(local.version)).error,'cancelled');
  assert.equal(ctx.launches.length,0);
  ctx.accept=true;
  const sent=await send(local.version);
  assert.ok(sent.ok);
  assert.ok(ctx.launches[0].options.text.includes('Local · a$&b'));
  ctx.launches[0].resolve({answer:'fait',remote:randomUUID()});
  await space.whenIdle();
  const toggle={kind:'skill',global:false,id:local.id,version:local.version,action:'toggle'};
  const paused=await call(toggle);
  assert.equal(paused.catalog[0].version,global.version);
  assert.equal((await call(toggle)).error,'ruleChanged');
  assert.equal((await send(local.version)).error,'skillChanged');
  assert.ok((await call({...toggle,action:'remove',version:paused.skills[0].version})).ok);
  assert.equal((await call()).skills.length,1);
  const turn=(await make().chat.history(a.id,sent.id)).turns[0];
  assert.equal(turn.skill.prompt,'Local · a$&b');
  assert.equal(turn.question,'/style-ui a$&b');
  assert.ok(!fs.readFileSync(path.join(ctx.root,'code-space.dat'),'utf8').includes('style-ui'));
});

for (const tool of ['codex','claude']) test('Hooks · '+tool+' exécute les étapes une fois et conserve les changements dans le checkpoint',async t=>{
  const {space,ctx,a,c,make}=await fixture(t);
  const p=tool==='codex'?a:c,dir=path.join(path.dirname(ctx.root),p.name);
  const file=path.join(dir,'controle.cjs');
  fs.writeFileSync(file,[
    'const {AI_MANAGER_EVENT:event,AI_MANAGER_PROVIDER:tool}=process.env;',
    'console.log("token=secret");',
    'require("node:fs").appendFileSync("journal.txt",tool+" "+event+"\\n");'
  ].join('\n'));
  for (const event of ['before','changed','success','failure']) {
    assert.ok((await space.rules(p.id,p.projectId,hookPatch(event,event,'controle.cjs'))).ok);
  }
  const send=edit=>space.chat.send(p.id,p.projectId,null,'Applique',edit);
  const first=await send(false);
  ctx.launches[0].resolve({answer:'OK',remote:randomUUID()});
  await space.whenIdle();
  assert.equal((await space.chat.history(p.id,first.id)).turns[0].hooks,undefined);
  assert.ok(!fs.existsSync(path.join(dir,'journal.txt')));
  const sent=await send(true);
  const job=await nextCheck(ctx,2);
  assert.equal(fs.readFileSync(path.join(dir,'journal.txt'),'utf8'),tool+' before\n');
  fs.writeFileSync(path.join(dir,'result.js'),'ok');
  job.resolve({answer:'Fait',remote:randomUUID()});
  await space.whenIdle();
  const turn=(await make().chat.history(p.id,sent.id)).turns[0];
  assert.deepEqual(turn.hooks.map(h=>h.event),['before','changed','success']);
  assert.ok(turn.hooks.every(h=>h.status==='ok' && !h.log.includes('secret')));
  assert.equal(turn.revision.count,2);
  assert.equal(fs.readFileSync(path.join(dir,'journal.txt'),'utf8'),['before','changed','success'].map(s=>tool+' '+s+'\n').join(''));
  const failed=await send(true);
  (await nextCheck(ctx,3)).resolve({error:'provider'});
  await space.whenIdle();
  const fault=(await space.chat.history(p.id,failed.id)).turns[0];
  assert.deepEqual(fault.hooks.map(h=>h.event),['before','failure']);
  assert.equal(fault.error,'provider');
  const noChange=await send(true);
  (await nextCheck(ctx,4)).resolve({answer:'Aucun changement',remote:randomUUID()});
  await space.whenIdle();
  const last=(await space.chat.history(p.id,noChange.id)).turns[0];
  assert.deepEqual(last.hooks.map(h=>h.event),['before','success']);
  assert.equal(last.revision.count,1);
  const cancelled=await send(true);
  (await nextCheck(ctx,5)).resolve({error:'cancelled'});
  await space.whenIdle();
  assert.deepEqual((await space.chat.history(p.id,cancelled.id)).turns[0].hooks.map(h=>h.event),['before']);
});

test('Hooks · refus des chemins, filtre, échec bloquant, modification après consentement et arrêt',async t=>{
  const {space,ctx,a}=await fixture(t);
  const dir=path.join(path.dirname(ctx.root),a.name);
  const script=path.join(dir,'test.cjs');
  const rule=change=>space.rules(a.id,a.projectId,change);
  for(const name of ['../test.js','.env','bad.cmd','src\\test.js','src/.git/a.js']) {
    assert.equal((await rule(hookPatch('x','before',name))).error,'ruleInvalid');
  }
  assert.equal((await rule(hookPatch('x','before','test && autre','both','npm'))).error,'ruleInvalid');
  assert.equal((await rule(hookPatch('x','before','missing.js'))).error,'hookMissing');
  fs.writeFileSync(script,'process.exitCode=2;');
  const spec=hookPatch('Préparation','before','test.cjs');
  const entry=(await rule(spec)).hooks[0];
  const send=()=>space.chat.send(a.id,a.projectId,null,'Action',true);
  ctx.accept=false;
  assert.equal((await send()).error,'cancelled');
  ctx.accept=true;
  const sent=await send();
  await space.whenIdle();
  const history=await space.chat.history(a.id,sent.id);
  assert.equal(history.turns[0].hooks[0].code,2);
  assert.equal(history.turns[0].error,'hookFailed');
  assert.equal(ctx.launches.length,0);
  fs.writeFileSync(script,'setTimeout(()=>{},25000);');
  assert.equal((await send()).error,'hookChanged');
  const fresh=await rule({...spec,id:entry.id,version:entry.version});
  const pending=await send();
  assert.ok(space.chat.cancel(a.id,pending.id,pending.turnId));
  await space.whenIdle();
  assert.equal(ctx.launches.length,0);
  assert.equal((await space.chat.history(a.id,pending.id)).turns[0].error,'cancelled');
  const latest=fresh.hooks[0];
  await rule({...spec,value:{...spec.value,tool:'claude'},id:latest.id,version:latest.version});
  assert.ok((await send()).ok);
  assert.equal(ctx.launches.length,1);
  ctx.launches[0].resolve({answer:'OK',remote:randomUUID()});
  await space.whenIdle();
});

test('Hooks · un script modifié par l’agent ne s’exécute pas',async t=>{
  const {space,ctx,a}=await fixture(t);
  const dir=path.join(path.dirname(ctx.root),a.name);
  const pkg=cmd=>fs.writeFileSync(path.join(dir,'package.json'),JSON.stringify({scripts:{lint:cmd}}));
  pkg('echo test');
  assert.ok((await space.rules(a.id,a.projectId,hookPatch('Style','changed','lint','both','npm'))).ok);
  const sent=await space.chat.send(a.id,a.projectId,null,'Action',true);
  pkg('echo autre');
  ctx.launches[0].resolve({answer:'OK',remote:randomUUID()});
  await space.whenIdle();
  const turn=(await space.chat.history(a.id,sent.id)).turns[0];
  assert.equal(turn.hooks[0].status,'hookChanged');
  assert.equal(turn.error,'hookChanged');
  assert.equal(turn.revision.count,1);
});

function coordinate(space,leader,peers,extra={},goal='Construis la galerie') {
  const crew=peers.map((p,i)=>({id:p.id,hint:'Secteur '+(i+1)}));
  return space.chat.send(leader.id,leader.projectId,null,goal,false,'subscription','','',
    {mode:'chat',files:[],copies:true,autoTeam:true,crew,...extra});
}
test('Mission vérifiée · trois propositions, intégration, correction et test avant le bilan',async t=>{
  const {space,ctx,a,b,c,d,make}=await fixture(t);
  const root=path.join(path.dirname(ctx.root),a.name);
  fs.writeFileSync(path.join(root,'calcul.test.js'),
    "const assert=require('node:assert/strict');require('node:test')('somme',()=>{console.log('journal-local');assert.equal(require('./a')+require('./b'),90)});");
  const checks={runner:'node',retries:1,reviewer:''};
  for (const bad of [{...checks,retries:3},{...checks,runner:'shell'},{...checks,reviewer:c.id}]) {
    assert.equal((await coordinate(space,a,[b,c,d],{checks:bad})).error,'invalid');
  }
  const sent=await coordinate(space,a,[b,c,d],{checks});
  assert.ok(sent.ok,sent.error);
  ctx.launches[0].resolve({answer:JSON.stringify({agent1:'a.js',agent2:'b.js',agent3:'notice.txt'})});
  await nextCheck(ctx,4);
  const notes={},reports={};
  for (const job of ctx.launches.slice(1)) {
    assert.ok(!job.options.edit && job.options.text.includes('Propose une correction'));
    const role=path.basename(job.options.cwd);
    notes[role]='Proposition '+role+' · '+('é'.repeat(3818))+'\nConclusion de '+role;
    job.resolve({answer:notes[role]+' token=confidentiel'});
  }
  await nextCheck(ctx,7);
  for (const job of ctx.launches.slice(4)) {
    assert.ok(job.options.edit && job.options.text.includes('Proposition agent3'));
    assert.ok(Object.values(notes).every(n=>job.options.text.includes(JSON.stringify(n+' token=[masqué]'))));
    assert.ok(!job.options.text.includes('confidentiel'));
    const [file,value]={agent1:['a.js','module.exports=45'],agent2:['b.js','module.exports=40'],agent3:['notice.txt','90°']}[path.basename(job.options.cwd)];
    fs.writeFileSync(path.join(job.options.cwd,file),value);
    const answer='Modification '+file+' '+'.'.repeat(2650)+' · résultat '+file;
    reports[path.basename(job.options.cwd)]=answer;
    job.resolve({answer});
  }
  const repair=await nextCheck(ctx,8);
  assert.equal(repair.options.cwd,root);
  assert.ok(repair.options.edit && repair.options.child && repair.options.text.includes('journal-local'));
  assert.equal(fs.readFileSync(path.join(root,'notice.txt'),'utf8'),'90°');
  fs.writeFileSync(path.join(root,'b.js'),'module.exports=45');
  repair.resolve({answer:'Correction du second terme'});
  const summary=await nextCheck(ctx,9);
  assert.ok(!summary.options.edit && summary.options.teamSummary);
  assert.match(summary.options.text,/"code":1.*"tentativeCorrection":true.*"code":0/);
  assert.ok(!summary.options.text.includes('journal-local'));
  assert.ok(summary.options.reviewSchema && !summary.options.child && !summary.options.remote);
  assert.ok(Object.values(notes).every(n=>summary.options.text.includes(JSON.stringify(n+' token=[masqué]'))));
  assert.ok(Object.values(reports).every(n=>summary.options.text.includes(n)));
  summary.resolve({answer:JSON.stringify({bilan:'Corrigé et vérifié',fichiers:['a.js','b.js','notice.txt'],
    propositions:{agent1:'Premier terme',agent2:'Second terme réparé',agent3:'Notice'},
    criteres:[{critere:'Somme',etat:'verified',preuve:'a.js + b.js donnent 90'}],reste:[]}),remote:randomUUID()});
  await space.whenIdle();
  const [turn]=(await make().chat.history(a.id,sent.id)).turns;
  assert.equal(turn.crew.stage,'done');
  assert.equal(turn.checks.verdict.status,'verified');
  assert.match(turn.answer,/Objectif validé/);
  for (const m of turn.crew.members.slice(1)) {
    assert.equal(m.note,notes[m.role]+' token=[masqué]');
    assert.equal(m.report,reports[m.role]);
  }
  assert.equal(turn.merge.count,3);
  assert.deepEqual(turn.merge.contributions,{agent1:1,agent2:1,agent3:1});
  assert.equal(turn.revision.count,3);
  assert.deepEqual(turn.checks.runs.map(r=>r.code),[1,0]);
  assert.equal(turn.checks.runs[0].fix,'Correction du second terme');
  assert.ok(!turn.checks.error);
  assert.equal(ctx.launches.length,9);
});
// Un profil, un agent. `agent` écrit dans sa copie, `repair` directement dans le projet.
async function verified(t,{files={},agent,repair,read,retries=repair?1:0,returns}) {
  const {space,ctx,a,b,make}=await fixture(t);
  const root=path.join(path.dirname(ctx.root),a.name);
  for (const [name,body] of Object.entries(files)) fs.writeFileSync(path.join(root,name),body);
  const sent=await coordinate(space,a,[b],{checks:{runner:'node',retries,reviewer:''},...(returns?{returns}:{})});
  assert.ok(sent.ok,sent.error);
  ctx.launches[0].resolve({answer:'{"agent1":"Corriger"}'});
  (await nextCheck(ctx,2)).resolve({answer:'Proposition'});
  const work=await nextCheck(ctx,3);
  agent(work.options.cwd);
  work.resolve({answer:'Rapport'});
  if (repair) {
    const fix=await nextCheck(ctx,4);
    repair(root);
    fix.resolve({answer:'Réparé'});
  }
  const summary=await nextCheck(ctx,repair?5:4);
  summary.resolve({answer:JSON.stringify({bilan:'Relu',propositions:{agent1:'Retenue'},fichiers:read,
    criteres:[{critere:'Somme',etat:'verified',preuve:'Essai réussi',...(returns?{action:'aucune'}:{})}],reste:[],
    ...(returns?{renvois:{agent1:{numero:0,mission:''}}}:{})}),remote:randomUUID()});
  await space.whenIdle();
  return {turn:(await make().chat.history(a.id,sent.id)).turns[0],ctx,summary};
}
const positive="require('node:test')('positif',()=>require('node:assert').ok(require('./a')>0))";
test('Mission vérifiée · un fichier modifié par une réparation doit aussi être relu',async t=>{
  const options={files:{'a.test.js':positive,'aide.js':'module.exports=1'},agent:dir=>fs.writeFileSync(path.join(dir,'a.js'),'module.exports=-1'),
    repair:dir=>{fs.writeFileSync(path.join(dir,'a.js'),'module.exports=2');fs.writeFileSync(path.join(dir,'aide.js'),'module.exports=0');}};
  const {turn,summary}=await verified(t,{...options,read:['a.js']});
  assert.equal(turn.checks.runs.at(-1).code,0);
  assert.equal(turn.checks.verdict.status,'partial');
  assert.match(turn.checks.verdict.reason,/aide\.js/);
  assert.deepEqual(turn.checks.runs[0].changed.files,['a.js','aide.js']);
  assert.match(summary.options.text,/aide\.js/);
  assert.equal((await verified(t,{...options,read:['a.js','aide.js']})).turn.checks.verdict.status,'verified');
});
test('Mission vérifiée · supprimer le test en échec ne valide pas l’objectif',async t=>{
  const {turn}=await verified(t,{files:{'a.test.js':positive,'autre.test.js':"require('node:test')('ok',()=>{})"},
    agent:dir=>fs.writeFileSync(path.join(dir,'a.js'),'module.exports=-1'),
    repair:dir=>fs.unlinkSync(path.join(dir,'a.test.js')),read:['a.js','a.test.js']});
  assert.equal(turn.checks.runs.at(-1).code,0);
  assert.equal(turn.checks.verdict.status,'partial');
  assert.match(turn.checks.verdict.reason,/test.*supprimé.*a\.test\.js/);
});
test('Mission vérifiée · un fichier supprimé n’a pas à être relu',async t=>{
  const {turn}=await verified(t,{files:{'a.test.js':positive,'ancien.js':'mort'},
    agent:dir=>{fs.writeFileSync(path.join(dir,'a.js'),'module.exports=1');fs.unlinkSync(path.join(dir,'ancien.js'));},read:['./a.js']});
  assert.equal(turn.merge.deleted,1);
  assert.equal(turn.checks.verdict.status,'verified',turn.checks.verdict.reason);
});
test('Mission vérifiée · l’espace disque annoncé compte les copies des renvois',async t=>{
  const {ctx}=await verified(t,{files:{'a.test.js':positive},agent:dir=>fs.writeFileSync(path.join(dir,'a.js'),'module.exports=1'),read:['a.js'],returns:2});
  assert.match(ctx.lastConfirmation.diagnostic,/3 copie\(s\)/);
});
test('Renvoi ciblé · un seul agent repart du projet intégré et un second bilan vérifie toutes les modifications',async t=>{
  const {space,ctx,a,b,c,make}=await fixture(t);
  const root=path.join(path.dirname(ctx.root),a.name);
  fs.writeFileSync(path.join(root,'calcul.test.js'),
    "require('node:test')('minimum',()=>require('node:assert').ok(require('./a')+require('./b')>=10))");
  const checks={runner:'node',retries:0,reviewer:''};
  for (const bad of [false,-1,3,'1']) assert.equal((await coordinate(space,a,[b,c],{checks,returns:bad})).error,'invalid');
  assert.equal((await coordinate(space,a,[b,c],{returns:1})).error,'invalid');
  const sent=await coordinate(space,a,[b,c],{checks,returns:2});
  assert.ok(sent.ok,sent.error);
  ctx.launches[0].resolve({answer:JSON.stringify({agent1:'a.js',agent2:'b.js'})});
  await nextCheck(ctx,3);
  for (const j of ctx.launches.slice(1)) j.resolve({answer:'Proposition '+path.basename(j.options.cwd)});
  await nextCheck(ctx,5);
  for (const j of ctx.launches.slice(3)) {
    const name=path.basename(j.options.cwd)==='agent1'?'a.js':'b.js';
    fs.writeFileSync(path.join(j.options.cwd,name),'module.exports=5');
    j.resolve({answer:'Premier rapport '+name});
  }
  const first=await nextCheck(ctx,6);
  assert.ok(first.options.reviewSchema.properties.renvois && first.options.text.includes('"code":0'));
  const proposal={bilan:'Insuffisant',propositions:{agent1:'a',agent2:'b'},fichiers:['a.js','b.js'],
    criteres:[{critere:'Cible de 15',etat:'failed',preuve:'Somme égale à 10',action:'projet'}],reste:[],
    renvois:{agent1:{numero:0,mission:''},agent2:{numero:1,mission:'Corriger uniquement b.js pour atteindre 15.'}}};
  first.resolve({answer:JSON.stringify(proposal),remote:randomUUID()});
  const fix=await nextCheck(ctx,7);
  assert.equal(path.basename(fix.options.cwd),'agent2');
  assert.ok(fix.options.edit && fix.options.child && !fix.options.remote && fix.options.text.includes('Somme égale à 10'));
  assert.ok(fix.options.text.includes('Corriger uniquement b.js') && fix.options.text.includes('Proposition agent1'));
  assert.ok(!ctx.launches.slice(3,5).some(j=>j.options.cwd===fix.options.cwd));
  assert.equal(fs.readFileSync(path.join(fix.options.cwd,'a.js'),'utf8'),'module.exports=5');
  fs.writeFileSync(path.join(fix.options.cwd,'b.js'),'module.exports=10');
  fix.resolve({answer:'Nouveau rapport pour b.js'});
  const second=await nextCheck(ctx,8);
  assert.ok(second.options.teamSummary && !second.options.edit && !second.options.remote);
  assert.match(second.options.text,/Nouveau rapport pour b.js/);
  assert.match(second.options.text,/Premier rapport a.js/);
  const remote=randomUUID();
  second.resolve({answer:JSON.stringify({...proposal,bilan:'Satisfait',criteres:[{critere:'Cible de 15',etat:'verified',preuve:'Somme 15',action:'aucune'}]}),remote});
  await space.whenIdle();
  const turn=(await make().chat.history(a.id,sent.id)).turns[0];
  assert.equal(ctx.launches.length,8);
  assert.equal(turn.crew.stage,'done');
  assert.equal(turn.crew.rounds.length,1);
  const old=turn.crew.rounds[0];
  assert.equal(old.checks.verdict.status,'failed');
  assert.equal(old.checks.runs[0].code,0);
  assert.equal(old.feedback.agent2.critere,'Cible de 15');
  assert.equal(turn.checks.runs[0].code,0);
  assert.equal(turn.checks.verdict.status,'verified');
  assert.equal(fs.readFileSync(path.join(turn.merge.backup,'b.js'),'utf8'),'module.exports=5');
  assert.equal(fs.readFileSync(path.join(root,'b.js'),'utf8'),'module.exports=10');
  assert.equal(turn.revision.count,2);
});
test('Mécanique · la reprise corrige la source malgré des tests verts et une première relance limitée aux tests',async t=>{
  const {space,ctx,a,b,make}=await fixture(t);
  const tests=require('../../project-tests'),run=tests.run;
  const observed=[];
  t.mock.method(tests,'run',(...args)=>{observed.push(args[3]);return run(...args);});
  const root=path.join(path.dirname(ctx.root),a.name);
  const testCode="require('node:test')('levier',()=>require('node:assert').ok(require('./levier.js')!==0))";
  fs.writeFileSync(path.join(root,'levier.test.js'),testCode);
  const sent=await coordinate(space,a,[b],{checks:{runner:'node',retries:0,reviewer:''},returns:2},'Corrige la mécanique des vérins.');
  assert.ok(sent.ok,sent.error);
  assert.match(ctx.lastConfirmation.checks,/cinq minutes par essai/);
  const plan=ctx.launches[0];
  assert.match(plan.options.text,/géométrie et les ancrages/);
  plan.resolve({answer:'{"agent1":"levier.js"}'});
  const note=await nextCheck(ctx,2);
  assert.match(note.options.text,/signe et la marge/);
  note.resolve({answer:'Calculer le levier.'});
  const first=await nextCheck(ctx,3);
  fs.writeFileSync(path.join(first.options.cwd,'levier.js'),'module.exports=-1');
  first.resolve({answer:'Le levier change de signe.'});
  const ok={etat:'conforme',preuve:'Marge de 4 mm',source:'',responsable:'aucun',objectif:''};
  const defect={etat:'defaut',preuve:'Inversion à -1 mm',source:'levier.js',responsable:'agent1',objectif:'Déplacer la chape.'};
  for (let step=0;step<3;step++) {
    const job=await nextCheck(ctx,4+step*2);
    assert.ok(!job.options.edit && job.options.reviewSchema.properties.mecanique);
    assert.equal(!!job.options.reviewSchema.properties.renvois,step!==2);
    job.resolve({answer:JSON.stringify({bilan:'Relu',propositions:{agent1:'Calcul'},fichiers:['levier.js','levier.test.js'],
      criteres:[{critere:'Garde',etat:'verified',preuve:'Garde de 10 cm'}],reste:[],
      mecanique:{course:ok,transmission:step?ok:defect,interferences:ok,degagement:ok},
      renvois:{agent1:{numero:0,mission:''}}}),remote:randomUUID()});
    if (step===2) break;
    const fix=await nextCheck(ctx,5+step*2);
    assert.match(fix.options.text,/Déplacer la chape/);
    assert.match(fix.options.text,/Inversion à -1 mm/);
    if (!step) fs.writeFileSync(path.join(fix.options.cwd,'levier.test.js'),testCode+'\n// contrôle supplémentaire');
    else fs.writeFileSync(path.join(fix.options.cwd,'levier.js'),'module.exports=4');
    fix.resolve({answer:step?'Source corrigée':'Test seul'});
  }
  await space.whenIdle();
  const turn=(await make().chat.history(a.id,sent.id)).turns[0];
  assert.equal(turn.crew.stage,'done');
  assert.equal(turn.crew.rounds.length,2);
  assert.match(turn.crew.rounds[1].answer,/Source inchangée/);
  assert.deepEqual(observed,[300000,300000,300000]);
  assert.ok(turn.crew.rounds.every(r=>r.checks.verdict.status==='failed' && r.checks.runs[0].code===0));
  assert.equal(turn.checks.verdict.status,'verified');
  assert.equal(fs.readFileSync(path.join(root,'levier.js'),'utf8'),'module.exports=4');
});
for (const mode of ['limite','manuel','inactif','annuler','budget','commande']) test('Reprise après succès · '+mode,async t=>{
  const {space,ctx,a,b,make}=await fixture(t);
  const root=path.join(path.dirname(ctx.root),a.name);
  const testFile=path.join(root,'controle.test.js');
  const npm=mode==='commande';
  if(npm) fs.writeFileSync(path.join(root,'package.json'),JSON.stringify({scripts:{test:'node --test'}}));
  fs.writeFileSync(testFile,"require('node:test')('ok',()=>require('node:assert').ok(require('./valeur.js')>0))");
  const checks={runner:npm?'npm':'node',retries:mode==='budget'?1:0,reviewer:''};
  const sent=await coordinate(space,a,[b],{checks,returns:2});
  assert.ok(sent.ok,sent.error);
  assert.match(ctx.lastConfirmation.checks,/deux minutes par essai/);
  ctx.launches[0].resolve({answer:JSON.stringify({agent1:'valeur.js'})});
  (await nextCheck(ctx,2)).resolve({answer:'Note initiale'});
  const write=await nextCheck(ctx,3);
  const set=(dir,n)=>fs.writeFileSync(path.join(dir,'valeur.js'),'module.exports='+n);
  set(write.options.cwd,mode==='budget'?0:1);
  write.resolve({answer:'Version 1'});
  let count=3;
  if(mode==='budget') {
    const repair=await nextCheck(ctx,++count);
    assert.ok(repair.options.edit && repair.options.cwd===root);
    set(root,1);
    repair.resolve({answer:'Réparation après échec'});
  }
  async function review(canReturn) {
    const job=await nextCheck(ctx,++count);
    assert.ok(job.options.teamSummary && !job.options.edit);
    assert.equal(!!job.options.reviewSchema.properties.renvois,canReturn);
    job.resolve({answer:JSON.stringify({bilan:'Insuffisant',propositions:{agent1:'Partiel'},fichiers:['valeur.js'],
      criteres:[{critere:'Cible',etat:'partial',preuve:'Valeur trop faible',action:mode==='manuel'?'externe':'projet'}],
      reste:['À vérifier'],renvois:{agent1:{numero:1,mission:'Atteindre la cible dans valeur.js'}}}),remote:randomUUID()});
  }
  await review(true);
  if(mode!=='manuel') {
    const retry=await nextCheck(ctx,++count);
    assert.match(retry.options.text,/Renvoi du coordinateur/);
    if(mode==='annuler') {
      assert.equal(space.chat.cancel(a.id,sent.id,sent.turnId),true);
    } else {
      if(mode==='commande') fs.writeFileSync(path.join(retry.options.cwd,'package.json'),JSON.stringify({scripts:{test:'node -v'}}));
      else if(mode!=='inactif') set(retry.options.cwd,mode==='budget'?0:2);
      retry.resolve({answer:'Après renvoi'});
      await review(mode==='limite');
      if(mode==='limite') {
        const last=await nextCheck(ctx,++count);
        assert.equal(fs.readFileSync(path.join(last.options.cwd,'valeur.js'),'utf8'),'module.exports=2');
        set(last.options.cwd,3);
        last.resolve({answer:'Version 3'});
        await review(false);
      }
    }
  }
  await space.whenIdle();
  assert.equal(ctx.launches.length,count);
  const turn=(await make().chat.history(a.id,sent.id)).turns[0];
  assert.equal(turn.crew.rounds?.length || 0,mode==='limite'?2:mode==='manuel'?0:1);
  if(mode==='annuler') {
    assert.equal(turn.crew.stage,'stopped');
    assert.equal(fs.readFileSync(path.join(root,'valeur.js'),'utf8'),'module.exports=1');
  } else if(mode==='budget' || mode==='commande') {
    assert.equal(turn.checks.error,mode==='budget'?'testsFailed':'testChanged');
    assert.equal(turn.crew.stage,'checksFailed');
  } else {
    assert.equal(turn.crew.stage,'reviewNeeded');
    if(mode==='limite') assert.match(turn.answer,/Limite de renvois/);
    if(mode==='inactif') assert.match(turn.answer,/Aucun nouveau fichier/);
  }
});
test('Concertation · une proposition trop longue bloque les écritures sans transmettre un extrait',async t=>{
  const {space,ctx,a,b}=await fixture(t);
  const sent=await coordinate(space,a,[b]);
  ctx.launches[0].resolve({answer:'{"agent1":"Contrôle"}'});
  (await nextCheck(ctx,2)).resolve({answer:'é'.repeat(17000)});
  await space.whenIdle();
  const [turn]=(await space.chat.history(a.id,sent.id)).turns;
  assert.equal(turn.error,'crewBrief');
  assert.equal(turn.crew.members[1].error,'crewNoteLimit');
  assert.equal(turn.crew.members[1].note,undefined);
  assert.equal(ctx.launches.length,2);
});
for (const mode of ['testsFailed','testChanged','cancelled']) test('Mission vérifiée · '+mode+' ne valide jamais le projet',async t=>{
  const {space,ctx,a,b}=await fixture(t);
  const dir=path.join(path.dirname(ctx.root),a.name);
  const npm=mode==='testChanged';
  if(npm) fs.writeFileSync(path.join(dir,'package.json'),JSON.stringify({scripts:{test:'node --test'}}));
  const sent=await coordinate(space,a,[b],{checks:{runner:npm?'npm':'node',retries:0,reviewer:''}});
  assert.ok(sent.ok,sent.error);
  ctx.launches[0].resolve({answer:'{"agent1":"Contrôle"}'});
  (await nextCheck(ctx,2)).resolve({answer:'Proposition'});
  const worker=await nextCheck(ctx,3);
  fs.writeFileSync(path.join(worker.options.cwd,npm?'package.json':'angle.test.js'),
    npm?JSON.stringify({scripts:{test:'node -v'}}):"require('node:test')('angle',()=>{throw Error('angle')})");
  if (mode==='cancelled') ctx.display=(id,thread,turn,ev)=>{
    if (ev.crew?.stage==='testing') space.chat.cancel(id,thread,turn);
  };
  worker.resolve({answer:'Fait'});
  if (mode!=='cancelled') {
    const summary=await nextCheck(ctx,4);
    assert.ok(summary.options.teamSummary && summary.options.text.includes(mode));
    summary.resolve({answer:'À contrôler',remote:randomUUID()});
  }
  await space.whenIdle();
  const [turn]=(await space.chat.history(a.id,sent.id)).turns;
  assert.equal(turn.crew.stage,mode==='cancelled'?'stopped':'checksFailed');
  assert.equal(turn.checks.error,mode);
  assert.equal(turn.checks.runs.length,mode==='testsFailed'?1:0);
});
for (const tool of ['codex','claude']) test('Multi-comptes · '+tool+' répartit la demande de mod dans un projet vide',async t=>{
  const {space,ctx,a,c}=await fixture(t);
  const [lead,peer]=tool==='codex'?[a,c]:[c,a];
  const question='Je veut crée un mod sur le jeu steam dirt town, je veut un gros véhicule de transport de terre ou gravier par exemple, avec une grosse capacité , dans un thème visuel cyberpunk type corporate.';
  const request=await space.chat.send(lead.id,lead.projectId,null,question,false,'subscription','','',
    {mode:'chat',files:[],copies:true,autoTeam:true,crew:[{id:peer.id,hint:''}],adaptive:true});
  assert.ok(request.ok,request.error);
  const planner=await nextCheck(ctx,1);
  const plan={agent1:'Faisabilité : vérifier les formats disponibles.\nPréparer la fiche du véhicule.'};
  const session=randomUUID();
  const events=tool==='codex'?[
    {type:'thread.started',thread_id:session},
    {type:'item.completed',item:{type:'agent_message',text:'Je vérifie les fichiers du projet.'}},
    {type:'item.completed',item:{type:'agent_message',text:JSON.stringify(plan)}},
    {type:'turn.completed'}
  ]:[{type:'result',session_id:session,subtype:'success',result:'Répartition prête',structured_output:plan}];
  let file,schema;
  const spawn=(_,args)=>{
    if (tool==='codex') {
      file=args[args.indexOf('--output-schema')+1];
      schema=JSON.parse(fs.readFileSync(file,'utf8'));
    } else schema=JSON.parse(args[args.indexOf('--json-schema')+1]);
    const child=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),stderr:new PassThrough()});
    child.stdin.once('data',()=>{
      child.stdout.write(events.map(e=>JSON.stringify(e)).join('\n'));
      child.emit('close',0);
    });
    return child;
  };
  assert.ok(planner.options.text.includes(question));
  const result=await runChat(planner.options,()=>{},spawn).done;
  assert.equal(result.error,null);
  assert.deepEqual(JSON.parse(result.answer),plan);
  assert.deepEqual(schema.required,['agent1']);
  assert.deepEqual(Object.keys(schema.properties),['agent1']);
  assert.equal(schema.additionalProperties,false);
  if (file) {
    assert.equal(path.dirname(file),planner.options.neutral);
    assert.equal(fs.existsSync(file),false);
  }
  planner.resolve(result);
  const note=await nextCheck(ctx,2);
  assert.ok(!note.options.edit && !note.options.planSchema);
  assert.ok(note.options.text.includes(plan.agent1.replace('\n',' ')));
  assert.ok(!note.options.text.includes('Je vérifie les fichiers du projet.'));
  note.resolve({answer:'Je prépare la fiche sans supposer de format de mod.'});
  const work=await nextCheck(ctx,3);
  assert.ok(work.options.edit && !work.options.planSchema && work.options.cwd!==planner.options.cwd);
  work.resolve({answer:'Faisabilité à confirmer.'});
  const review=await nextCheck(ctx,4);
  assert.ok(review.options.planner && !review.options.planSchema);
  review.resolve({answer:'{"reason":"Aucun blocage","tasks":{}}'});
  const summary=await nextCheck(ctx,5);
  assert.ok(!summary.options.edit && !summary.options.planSchema);
  summary.resolve({answer:'Fiche prête.',remote:randomUUID()});
  await space.whenIdle();
  const turn=(await space.chat.history(lead.id,request.id)).turns[0];
  assert.equal(turn.crew.stage,'done');
  assert.equal(turn.crew.members[1].mission,plan.agent1.replace('\n',' '));
});
test('Multi-comptes · aucun lancement sur une réponse ambiguë, dangereuse ou tronquée',async t=>{
  const {space,ctx,a,c}=await fixture(t);
  for (const [answer,error] of [
    ['Exemple {"agent1":"ne pas lancer"}','crewPlanFormat'],
    ['{"agent1":"A","agent1":"B"}','agentPlan'],
    ['{"agent1":"A","agent2":"B"}','agentPlan'],
    ['{"agent1":"\\n\\t"}','agentPlan'],
    ['{"agent1":"A\\u202eB"}','crewPlanFormat'],
    [JSON.stringify({agent1:'x'.repeat(701)}),'crewPlanLimit']
  ]) {
    const n=ctx.launches.length+1;
    const sent=await coordinate(space,a,[c]);
    const planner=await nextCheck(ctx,n);
    planner.resolve({answer});
    await space.whenIdle();
    const turn=(await space.chat.history(a.id,sent.id)).turns[0];
    assert.equal(turn.error,error);
    assert.equal(ctx.launches.length,n);
    assert.equal(turn.teamFolder,undefined);
    assert.ok(!turn.answer);
  }
});
test('Multi-comptes · cinq profils, échanges croisés, écritures parallèles et historique privé',async t=>{
  const {space,ctx,a,b,c,d,make}=await fixture(t);
  const e=await space.add('codex','E');
  const peers=[b,c,d,e];
  const sent=await coordinate(space,a,peers);
  assert.ok(sent.ok,sent.error);
  assert.equal((await space.list()).profiles.filter(p=>p.running==='crew').length,4);
  assert.equal((await space.project(d.id,null)).error,'busy');
  assert.equal((await space.chat.send(c.id,c.projectId,null,'Encore')).error,'busy');
  const planner=await nextCheck(ctx,1);
  assert.equal(planner.options.edit,false);
  assert.match(planner.options.text,/Secteur 4/);
  assert.deepEqual(planner.options.planSchema.required,['agent1','agent2','agent3','agent4']);
  planner.resolve({answer:'{"agent1":"Vue","agent2":"Tests","agent3":"API","agent4":"Styles"}',tokens:13});
  await nextCheck(ctx,5);
  const notes=ctx.launches.slice(1);
  for (const [i,p] of peers.entries()) {
    const note=notes.find(x=>x.options.home.includes(p.id));
    assert.ok(note.options.child && !note.options.edit && !note.options.remote);
    assert.equal(note.options.tool,i===1 || i===2?'claude':'codex');
    note.resolve({answer:'Interface '+i+' token=confidentiel',tokens:3});
  }
  await nextCheck(ctx,9);
  const writers=ctx.launches.slice(5);
  assert.equal(new Set(writers.map(w=>w.options.cwd)).size,4);
  for (const [i,w] of writers.entries()) {
    assert.ok(w.options.edit && w.options.child && !w.options.remote);
    for (let j=0;j<4;j++) assert.ok(w.options.text.includes('Interface '+j));
    assert.ok(!w.options.text.includes('confidentiel'));
    fs.writeFileSync(path.join(w.options.cwd,'vue'+i+'.js'),'ok');
    w.update({actions:[{kind:'command',file:'vue'+i+'.js'}]});
    w.resolve({answer:'Travail '+i,tokens:8});
  }
  const summary=await nextCheck(ctx,10);
  assert.ok(!summary.options.edit && summary.options.home===planner.options.home);
  assert.match(summary.options.text,/Travail 3/);
  summary.resolve({answer:'Livré',remote:randomUUID(),tokens:12});
  await space.whenIdle();
  const turn=(await make().chat.history(a.id,sent.id)).turns[0];
  assert.equal(turn.merge.count,4);
  assert.equal(turn.crew.stage,'done');
  assert.equal(turn.crew.members[0].tokens,25);
  assert.ok(turn.crew.members.slice(1).every(m=>m.tokens===11 && m.note && m.report));
  assert.ok(!JSON.stringify(turn.crew).includes(ctx.root));
  assert.ok((await space.list()).profiles.every(p=>!p.running));
  assert.equal((await space.chat.history(c.id)).threads.length,0);
  assert.equal(turn.revision.count,4);
});
test('Multi-comptes et Duo · refus des choix incompatibles avant toute exécution',async t=>{
  const {space,ctx,a,c,d}=await fixture(t);
  ctx.limited=d.id;
  for (const [model,effort,error] of [['gpt-test','high','model'],['opus','max','effort']]) {
    const failed=await coordinate(space,a,[c,d],{crew:[
      {id:c.id,hint:'',model:'opus',effort:'max'},{id:d.id,hint:'',model,effort}
    ]});
    assert.equal(failed.error,error);
    assert.equal(failed.peer,d.id);
    assert.equal((await space.duo.create(a.id,d.id,a.projectId,false,{
      codex:{model:'gpt-test',effort:'high'},claude:{model,effort}
    })).error,error);
  }
  assert.equal(ctx.launches.length,0);
  assert.ok((await space.list()).profiles.every(p=>!p.running && !p.duo));
});
test('Multi-comptes · sélection explicite, refus, plan incomplet et arrêt',async t=>{
  const {space,ctx,a,b,c}=await fixture(t);
  for (const participants of [[],[a],[b,b],[{id:randomUUID()}]]) assert.equal((await coordinate(space,a,participants)).ok,false);
  assert.equal((await coordinate(space,a,[b],{skill:randomUUID()})).ok,false);
  ctx.accept=false;
  assert.equal((await coordinate(space,c,[a,b])).error,'cancelled');
  assert.equal(ctx.launches.length,0);
  ctx.accept=true;
  const first=await coordinate(space,c,[a,b]);
  ctx.launches[0].resolve({answer:'{"agent1":"Oubli"}'});
  await space.whenIdle();
  assert.equal((await space.chat.history(c.id,first.id)).turns[0].error,'agentPlan');
  const second=await coordinate(space,c,[a,b]);
  ctx.launches[1].resolve({answer:'{"agent1":"A","agent2":"B"}'});
  await nextCheck(ctx,4);
  assert.equal(space.chat.cancel(c.id,second.id,second.turnId),true);
  await space.whenIdle();
  const stopped=(await space.chat.history(c.id,second.id)).turns[0];
  assert.equal(stopped.crew.stage,'stopped');
  assert.equal(stopped.crew.started,stopped.at);
  assert.ok(stopped.durationMs>=0);
  assert.ok((await space.list()).profiles.every(p=>!p.running && !p.team));
});
test('Multi-comptes · une concertation échouée bloque les écritures',async t=>{
  const {space,ctx,a,c,d}=await fixture(t);
  const sent=await coordinate(space,a,[c,d]);
  ctx.launches[0].resolve({answer:'{"agent1":"A","agent2":"B"}'});
  await nextCheck(ctx,3);
  ctx.launches[1].resolve({answer:'OK'});
  ctx.launches[2].resolve({error:'auth'});
  await space.whenIdle();
  assert.equal(ctx.launches.length,3);
  const turn=(await space.chat.history(a.id,sent.id)).turns[0];
  assert.equal(turn.error,'crewBrief');
  assert.ok(turn.crew.members.some(m=>m.error==='auth'));
  assert.ok((await space.list()).profiles.every(p=>!p.running && !p.team));
});

test('Multi-comptes · agent en échec écarté et conflit restant arbitrable après redémarrage',async t=>{
  const {space,ctx,a,b,c,d,make}=await fixture(t);
  const original=path.join(path.dirname(ctx.root),c.name);
  fs.writeFileSync(path.join(original,'style.css'),'avant');
  const sent=await coordinate(space,c,[a,b,d],{checks:{runner:'node',retries:1,reviewer:''}});
  ctx.launches[0].resolve({answer:'{"agent1":"A","agent2":"B","agent3":"C"}'});
  await nextCheck(ctx,4);
  for (const note of ctx.launches.slice(1)) note.resolve({answer:'Prêt'});
  await nextCheck(ctx,7);
  for (const writer of ctx.launches.slice(4)) {
    const dir=writer.options.cwd;
    const role=path.basename(dir);
    if (role==='agent3') {
      fs.writeFileSync(path.join(dir,'exclu.txt'),'incomplet');
      writer.resolve({error:'provider'});
    } else {
      fs.writeFileSync(path.join(dir,'style.css'),role);
      fs.writeFileSync(path.join(dir,role+'.txt'),'ok');
      writer.resolve({answer:'Fait'});
    }
  }
  (await nextCheck(ctx,8)).resolve({answer:'Relire',remote:randomUUID()});
  await space.whenIdle();
  const resumed=make();
  const turn=(await resumed.chat.history(c.id,sent.id)).turns[0];
  assert.equal(turn.error,'crewPartial');
  assert.equal(turn.checks.skipped,'team');
  assert.equal(turn.checks.verdict.status,'unknown');
  assert.equal(turn.merge.count,2);
  assert.equal(turn.merge.conflicts,1);
  assert.equal(turn.merge.skipped,1);
  assert.ok(!fs.existsSync(path.join(original,'exclu.txt')));
  assert.equal(fs.readFileSync(path.join(original,'style.css'),'utf8'),'avant');
  const team=(await resumed.list()).profiles.find(p=>p.id===c.id).team;
  const view=await resumed.duo.review(team.id);
  assert.equal(view.rows.length,1);
  const finish=await resumed.duo.finish(team.id,view.token,[{index:0,tool:'agent2'}]);
  assert.ok(finish.ok,finish.error);
  assert.equal(fs.readFileSync(path.join(original,'style.css'),'utf8'),'agent2');
});

test('Logiciels · Claude en direct, Codex en copie hors coordination en direct, permissions distinctes',async t=>{
  const {space,ctx,a,c}=await fixture(t);
  const send=(profile,edit,options={})=>space.chat.send(profile.id,profile.projectId,null,'Préparer le projet',edit,
    'subscription','','',{mode:'chat',files:[],...options});
  const configure=async shared=>{
    const change=(action,items)=>space.software(c.id,c.projectId,{action,items});
    await change('scan');
    const file=fs.realpathSync(process.execPath);
    const entry=(await change('browse')).items.find(x=>x.file===file);
    assert.ok((await change('save',[{token:entry.token,shared}])).ok);
  };
  await configure(false);
  assert.equal((await coordinate(space,c,[a],{blenderForMission:true})).error,'invalid');
  assert.equal((await coordinate(space,c,[a],{approvedPrograms:['node']})).error,'invalid');
  assert.equal((await coordinate(space,c,[a],{missionSoftware:['0'.repeat(64)]})).error,'softwareRefresh');
  assert.equal((await send(c,true,{software:true,missionSoftware:['0'.repeat(64)]})).error,'invalid');
  assert.equal((await send(a,true,{software:true})).error,'softwareMissing');
  assert.equal((await send(c,false,{software:true})).error,'softwareMode');
  assert.equal((await send(c,true,{software:true,interactive:true})).error,'softwareMode');
  const direct=await send(c,true,{software:true});
  assert.ok(direct.ok,direct.error);
  const job=await nextCheck(ctx,1);
  const options=await command(job.options);
  assert.ok(options.args.includes('--mcp-config') && options.args.includes('--restricted'));
  assert.ok(job.options.text.includes('local_run'));
  job.resolve({answer:'Terminé',remote:randomUUID()});
  await space.whenIdle();
  await assert.rejects(fetch(job.options.relay,{method:'POST'}));
  const regular=await send(c,true);
  assert.ok(regular.ok);
  const normal=await nextCheck(ctx,2);
  assert.ok(!normal.options.relay && normal.options.live);
  normal.resolve({answer:'OK',remote:randomUUID()});
  await space.whenIdle();
  assert.ok((await space.memory(c.id,c.projectId,{version:null,enabled:true,text:'Respecter les noms des fichiers.'})).ok);
  for (const [i,shared] of [false,true].entries()) {
    if (shared) await configure(true);
    const request=await coordinate(space,c,[a]);
    assert.ok(request.ok,request.error);
    const first=3+i*4;
    (await nextCheck(ctx,first)).resolve({answer:'{"agent1":"Tester le projet"}'});
    (await nextCheck(ctx,first+1)).resolve({answer:'Essai isolé'});
    const worker=await nextCheck(ctx,first+2);
    assert.equal(Boolean(worker.options.relay),shared);
    assert.ok(worker.options.text.includes('Respecter les noms des fichiers.'));
    assert.ok(!worker.options.text.includes('Fais une synthèse en lecture seule'));
    assert.doesNotThrow(()=>worker.update({activity:'writing',actions:[{kind:'edit',state:'done',file:'scene.py'}]}));
    if (shared) {
      const {args}=await command(worker.options);
      assert.ok(args.some(x=>x.startsWith('mcp_servers.aimanager.url=')));
      const res=await fetch(worker.options.relay,{method:'POST',body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'})});
      assert.deepEqual((await res.json()).result.tools.map(tool=>tool.name),['local_run','local_preview']);
    }
    worker.resolve({answer:'Prêt'});
    const summary=await nextCheck(ctx,first+3);
    assert.ok(!summary.options.relay && !summary.options.edit);
    assert.equal(summary.options.text.includes('"outilsDemandés":true'),shared);
    summary.resolve({answer:'OK',remote:randomUUID()});
    await space.whenIdle();
  }
});
async function teamCall(job,name,args) {
  const res=await fetch(job.options.relay,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({jsonrpc:'2.0',id:10,method:'tools/call',params:{name,arguments:args}})});
  const payload=await res.json();
  if (payload.error || payload.result.isError) return {refused:true};
  return JSON.parse(payload.result.content[0].text);
}
const followTeam=(space,a,thread,text)=>space.chat.send(a.id,a.projectId,thread,text,false,'subscription',undefined,undefined,
  {team:true,mode:'chat',files:[]});
test('Persistante · accord de modification par fil, reprise, file et révocation pendant le travail',async t=>{
  const {space,ctx,a,c,make}=await fixture(t);
  ctx.accept={approveProjectEdits:true,preferMxc:true};
  const first=await coordinate(space,c,[a],{persistent:true});
  assert.ok(first.ok,first.error);
  assert.ok(space.chat.cancel(c.id,first.id,first.turnId));
  await space.whenIdle();
  const app=make(),id=first.id;
  assert.equal((await app.chat.history(c.id,id)).squad.projectEdits,true);
  ctx.accept=false;
  assert.equal((await coordinate(app,c,[a],{persistent:true})).error,'cancelled');
  assert.equal((await coordinate(app,c,[a])).error,'cancelled');
  assert.equal((await app.chat.send(c.id,c.projectId,null,'Écriture',true)).error,'cancelled');
  const base=ctx.launches.length;
  const solo=await followTeam(app,c,id,'@Coordination Bilan');
  assert.ok(solo.ok,solo.error);
  const enqueue=turnId=>app.chat.queue(c.id,'subscription',id,{type:'add',turnId,
    text:'@Tous vérifier les couleurs',edit:false,options:{mode:'chat',team:true,files:[]}});
  assert.ok((await enqueue(solo.turnId)).ok);
  const lead=await nextCheck(ctx,base+1);
  assert.ok(!lead.options.edit && !lead.options.relay);
  lead.resolve({answer:'Prêt',remote:randomUUID()});
  (await nextCheck(ctx,base+2)).resolve({answer:'{"agent1":"Tester le violet"}'});
  (await nextCheck(ctx,base+3)).resolve({answer:'Je prépare les couleurs.'});
  const worker=await nextCheck(ctx,base+4);
  const current=(await app.chat.history(c.id,id)).turns.at(-1);
  t.after(()=>app.chat.cancel(c.id,id,current.id));
  assert.equal(worker.options.preferMxc,true);
  assert.equal(current.crew.projectEdits,true);
  assert.ok((await enqueue(current.id)).ok);
  const permission=value=>app.chat.team(c.id,id,{member:c.id,type:'edits',value});
  assert.equal((await permission(true)).error,'busy');
  assert.equal((await permission(false)).squad.projectEdits,false);
  fs.writeFileSync(path.join(worker.options.cwd,'violet.txt'),'ok');
  worker.resolve({answer:'Violet retenu.'});
  (await nextCheck(ctx,base+5)).resolve({answer:'{"reason":"RAS","tasks":{}}'});
  (await nextCheck(ctx,base+6)).resolve({answer:'Intégré',remote:randomUUID()});
  await app.whenIdle();
  assert.equal(fs.readFileSync(path.join(path.dirname(ctx.root),c.name,'violet.txt'),'utf8'),'ok');
  const state=await app.chat.history(c.id,id);
  assert.equal(state.queue?.reason,'cancelled');
  assert.equal(state.queue?.items.length,1);
  assert.equal(ctx.launches.length,base+6);
  assert.equal((await make().chat.history(c.id,id)).squad.projectEdits,false);
});
test('Persistante · seul un choix natif autorise le projet, les pièces jointes et hooks restent distincts',async t=>{
  const {space,ctx,a,c}=await fixture(t);
  const first=await coordinate(space,a,[c],{persistent:true});
  assert.ok(space.chat.cancel(a.id,first.id,first.turnId));
  await space.whenIdle();
  const id=first.id,dir=path.join(path.dirname(ctx.root),a.name);
  const change=(value,member=a.id)=>space.chat.team(a.id,id,{type:'edits',member,value});
  const granted=async()=>(await space.chat.history(a.id,id)).squad.projectEdits;
  assert.equal(await granted(),false);
  assert.equal((await change(true,c.id)).error,'invalid');
  assert.equal((await change('true')).error,'invalid');
  assert.equal((await change(true)).error,'cancelled');
  ctx.accept={approveForConversation:true};
  assert.equal((await change(true)).error,'cancelled');
  ctx.accept={approveProjectEdits:true};
  assert.ok((await change(true)).squad.projectEdits);
  ctx.accept=false;
  const send=extra=>space.chat.send(a.id,a.projectId,id,'@Tous Examiner le code',false,'subscription',undefined,undefined,
    {team:true,mode:'chat',files:[],...extra});
  assert.equal((await send({approveProjectEdits:true})).error,'teamMode');
  fs.writeFileSync(path.join(dir,'controle.cjs'),'console.log(42)');
  assert.equal((await send({files:['controle.cjs']})).error,'cancelled');
  assert.ok(await granted());
  ctx.accept=true;
  assert.ok((await space.rules(a.id,a.projectId,hookPatch('Style','before','controle.cjs'))).ok);
  ctx.accept=false;
  assert.equal((await send({})).error,'cancelled');
  assert.equal(await granted(),true);
  assert.ok((await space.memory(a.id,a.projectId,{version:null,enabled:true,text:'Nouvelle mémoire'})).ok);
  assert.equal(await granted(),false);
  assert.equal((await followTeam(space,a,id,'@Coordination suite')).error,'cancelled');
  ctx.accept={approveProjectEdits:true};
  assert.ok((await change(true)).ok);
  ctx.accept=false;
  assert.ok((await space.archive(c.id,true)).ok);
  assert.ok((await space.archive(c.id,false)).ok);
  assert.equal(await granted(),false);
});
test('Persistante · un nouveau dossier au même chemin ne récupère pas l’accord de l’équipe',async t=>{
  const {space,ctx,a,c,make}=await fixture(t);
  const dir=path.join(path.dirname(ctx.root),a.name);
  ctx.accept={approveProjectEdits:true};
  const first=await coordinate(space,a,[c],{persistent:true});
  assert.ok(space.chat.cancel(a.id,first.id,first.turnId));
  await space.whenIdle();
  assert.ok((await space.chat.history(a.id,first.id)).squad.projectEdits);
  assert.deepEqual(Object.keys((await space.list()).projects[0]).sort(),['dir','id']);
  fs.renameSync(dir,dir+'-ancien');
  fs.mkdirSync(dir);
  const app=make();
  ctx.accept=false;
  assert.equal((await app.chat.history(a.id,first.id)).squad.projectEdits,false);
  assert.equal((await followTeam(app,a,first.id,'@Tous Test de reprise')).error,'cancelled');
  fs.renameSync(dir,dir+'-nouveau');
  fs.renameSync(dir+'-ancien',dir);
  assert.equal((await app.chat.history(a.id,first.id)).squad.projectEdits,false);
});
test('Persistante · accord logiciel explicite, reprise, isolation et révocation',async t=>{
  const {space,ctx,a,c,make}=await fixture(t);
  const configure=(action,items)=>space.software(a.id,a.projectId,{action,items});
  await configure('scan');
  const entry=(await configure('browse')).items.find(x=>x.file===fs.realpathSync(process.execPath));
  assert.ok((await configure('save',[{token:entry.token,shared:true}])).ok);
  const keys=(await configure('status')).items.map(e=>e.key);
  async function create(accept) {
    ctx.accept=accept;
    const turn=await coordinate(space,a,[c],{persistent:true,missionSoftware:keys});
    assert.ok(turn.ok,turn.error);
    assert.ok(space.chat.cancel(a.id,turn.id,turn.turnId));
    await space.whenIdle();
    return turn.id;
  }
  const id=await create({approveForConversation:true});
  const other=await create({approveForMission:true});
  const app=make();
  const grants=async thread=>(await app.chat.history(a.id,thread)).squad.granted.map(e=>e.key);
  assert.deepEqual(await grants(id),keys);
  assert.deepEqual(await grants(other),[]);
  const manage=(thread,selection,member=a.id)=>app.chat.team(a.id,thread,{member,type:'software',keys:selection});
  ctx.accept=true;
  assert.equal((await manage(other,keys)).error,'cancelled');
  assert.equal((await manage(other,keys,c.id)).error,'invalid');
  assert.equal((await manage(other,[...keys,...keys])).error,'invalid');
  assert.equal((await manage(other,['f'.repeat(64)])).error,'softwareRefresh');
  assert.deepEqual(await grants(other),[]);
  ctx.accept={approveForConversation:true};
  assert.ok((await manage(other,keys)).ok);
  ctx.accept=false;
  assert.ok((await manage(id,[])).ok);
  assert.deepEqual(await grants(id),[]);
  assert.deepEqual(await grants(other),keys);
  const reopened=make();
  assert.deepEqual((await reopened.chat.history(a.id,id)).squad.granted,[]);
  assert.equal((await reopened.chat.history(a.id,other)).squad.granted.length,1);
  // La file doit récupérer l’accord du fil au démarrage du tour de travail,
  // y compris après un tour du coordinateur en lecture seule.
  ctx.accept=true;
  const base=ctx.launches.length;
  const solo=await followTeam(reopened,a,other,'@Coordination Bilan du projet');
  assert.ok(solo.ok,solo.error);
  const queued=await reopened.chat.queue(a.id,'subscription',other,{type:'add',turnId:solo.turnId,
    text:'@Tous Vérifier Node.js',edit:false,options:{mode:'chat',team:true,files:[]}});
  assert.ok(queued.ok,queued.error);
  const lead=await nextCheck(ctx,base+1);
  assert.ok(!lead.options.relay);
  lead.resolve({answer:'Bilan',remote:randomUUID()});
  (await nextCheck(ctx,base+2)).resolve({answer:'{"agent1":"Tester Node.js"}'});
  (await nextCheck(ctx,base+3)).resolve({answer:'Je prépare le test.'});
  const worker=await nextCheck(ctx,base+4);
  const last=(await reopened.chat.history(a.id,other)).turns.at(-1);
  t.after(()=>reopened.chat.cancel(a.id,other,last.id));
  assert.deepEqual(last.crew.conversationSoftware,['node']);
  fs.writeFileSync(path.join(worker.options.cwd,'controle.cjs'),'console.log("reprise-ok")');
  const count=ctx.calls;
  ctx.accept=false;
  const reply=await fetch(worker.options.relay,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({jsonrpc:'2.0',id:10,method:'tools/call',params:{name:'local_run',arguments:{program:'node',script:'controle.cjs'}}})});
  assert.match((await reply.json()).result.content[0].text,/reprise-ok/);
  assert.equal(ctx.calls,count);
  assert.ok(reopened.chat.cancel(a.id,other,last.id));
  await reopened.whenIdle();
  ctx.folder=path.join(path.dirname(ctx.root),'Un autre projet');
  fs.mkdirSync(ctx.folder);
  ctx.accept=true;
  assert.ok((await reopened.project(a.id,null)).ok);
  const change=selection=>reopened.chat.team(a.id,other,{member:a.id,type:'software',keys:selection});
  assert.ok((await change([])).ok);
  ctx.accept={approveForConversation:true};
  assert.equal((await change(keys)).error,'invalid');
});
for (const tool of ['codex','claude']) test('Accès groupés · '+tool+' valide le fil, conserve les droits choisis et peut tout retirer',async t=>{
  const {space,ctx,a,c,make}=await fixture(t);
  const [lead,agent]=tool==='codex'?[a,c]:[c,a];
  const configure=(action,items)=>space.software(lead.id,lead.projectId,{action,items});
  await configure('scan');
  const entry=(await configure('browse')).items.find(x=>x.file===fs.realpathSync(process.execPath));
  assert.ok((await configure('save',[{token:entry.token,shared:true}])).ok);
  const keys=(await configure('status')).items.map(e=>e.key);
  const defaults={project:false,studio:null,programs:[],scripts:[],keep:[],once:[]};
  const access={...defaults,project:true,scripts:keys};
  const create=(teamAccess,extra={})=>coordinate(space,lead,[agent],{persistent:true,teamAccess,...extra});
  for (const bad of [{project:'oui'},{programs:keys},{keep:keys},{once:keys},{scripts:['../test']},
    {studio:'keep'},{approveTeamAccess:true}]) assert.ok(!(await create({...access,...bad})).ok);
  assert.equal((await create({...access,studio:'a'.repeat(64)})).error,'studioWaiting');
  assert.equal((await create(access,{missionSoftware:keys})).error,'invalid');
  assert.equal((await create(access,{persistent:false})).error,'invalid');
  for (ctx.accept of [false,true,{approveProjectEdits:true,approveForConversation:true}]) {
    assert.equal((await create(access)).error,'cancelled');
  }
  assert.equal(ctx.launches.length,0);
  assert.equal((await space.chat.history(lead.id)).threads.length,0);
  ctx.accept={approveTeamAccess:true,preferMxc:true};
  const first=await create(access);
  assert.ok(first.ok,first.error);
  ctx.launches[0].resolve({answer:'{"agent1":"-"}'});
  (await nextCheck(ctx,2)).resolve({answer:'Prêt',remote:randomUUID()});
  await space.whenIdle();
  const app=make();
  const state=async()=> (await app.chat.history(lead.id,first.id)).squad;
  const initial=await state();
  assert.ok(initial.projectEdits && initial.scripts[0].grants[0].active);
  assert.equal(initial.granted.length,0);
  assert.equal(initial.studio.active,false);
  const update=(value,member=lead.id)=>app.chat.team(lead.id,first.id,{type:'access',member,value});
  assert.equal((await update(defaults,agent.id)).error,'invalid');
  assert.equal((await update({...defaults,once:keys})).error,'invalid');
  ctx.accept=false;
  assert.equal((await update(defaults)).error,'cancelled');
  assert.deepEqual((await state()).scripts,initial.scripts);
  ctx.accept={approveTeamAccess:true};
  const full=await update({...defaults,project:true,programs:keys});
  assert.ok(full.ok && full.squad.projectEdits && full.squad.granted.length===1 && !full.squad.scripts[0].grants.length);
  ctx.accept=false;
  const turn=await followTeam(app,lead,first.id,'@Tous Exécuter le script.');
  assert.ok(turn.ok,turn.error);
  t.after(()=>app.chat.cancel(lead.id,first.id,turn.turnId));
  (await nextCheck(ctx,3)).resolve({answer:'{"agent1":"Vérifier le script"}'});
  (await nextCheck(ctx,4)).resolve({answer:'Prêt'});
  const worker=await nextCheck(ctx,5);
  fs.writeFileSync(path.join(worker.options.cwd,'controle.cjs'),'console.log("autorisé")');
  const run=async()=> (await (await fetch(worker.options.relay,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({jsonrpc:'2.0',id:10,method:'tools/call',params:{name:'local_run',arguments:{program:'node',script:'controle.cjs'}}})})).json()).result;
  assert.ok(!(await run()).isError);
  assert.equal((await update(access)).error,'busy');
  const revoked=await update(false);
  assert.ok(revoked.ok && !revoked.squad.projectEdits && !revoked.squad.granted.length);
  assert.ok((await run()).isError);
  app.chat.cancel(lead.id,first.id,turn.turnId);
  await app.whenIdle();
});
const baseAccess={project:true,studio:null,programs:[],scripts:[],keep:[],once:[]};
for (const tool of ['codex','claude']) test('Accès du chat · '+tool+' conserve les pièces jointes, le hook et les tests exacts dans un seul fil',async t=>{
  const {space,ctx,a,c,make}=await fixture(t);
  const [lead,agent]=tool==='codex'?[a,c]:[c,a];
  const dir=path.join(path.dirname(ctx.root),lead.name);
  fs.writeFileSync(path.join(dir,'controle.cjs'),'console.log("Hook actif")');
  fs.writeFileSync(path.join(dir,'exemple.test.cjs'),'require("node:test")("test local",()=>{});');
  assert.ok((await space.rules(lead.id,lead.projectId,hookPatch('Style','success','controle.cjs'))).ok);
  const catalog=await space.chat.checks(lead.id,lead.projectId,true);
  const checks={runner:'node',retries:0,reviewer:''};
  const options={...baseAccess,attachments:true,hooks:catalog.hooks.key,
    checks:{...checks,key:catalog.commands.find(c=>c.id==='node').key}};
  const create=value=>coordinate(space,lead,[agent],{persistent:true,teamAccess:value});
  ctx.accept={approveTeamAccess:true};
  for (const bad of [{attachments:1},{hooks:true},{checks:{...options.checks,signature:'invalide'}},
    {checks:{...options.checks,retries:3}},{hooks:'a'.repeat(64)},{checks:{...options.checks,key:'b'.repeat(64)}}]) {
    assert.ok(!(await create({...options,...bad})).ok);
  }
  assert.equal(ctx.launches.length,0);
  ctx.accept=false;
  assert.equal((await create(options)).error,'cancelled');
  ctx.accept={approveTeamAccess:true};
  const first=await create(options);
  assert.ok(first.ok,first.error);
  const finish=async(app,offset)=>{
    (await nextCheck(ctx,offset+1)).resolve({answer:'{"agent1":"Tester le mobile"}'});
    (await nextCheck(ctx,offset+2)).resolve({answer:'Je prépare les tests.'});
    const worker=await nextCheck(ctx,offset+3);
    fs.writeFileSync(path.join(worker.options.cwd,'mobile'+offset+'.txt'),'ok');
    worker.resolve({answer:'Mobile prêt.'});
    (await nextCheck(ctx,offset+4)).resolve({answer:'{"reason":"RAS","tasks":{}}'});
    (await nextCheck(ctx,offset+5)).resolve({answer:'Fini',remote:randomUUID()});
    await app.whenIdle();
    const history=await app.chat.history(lead.id,first.id);
    const last=history.turns.at(-1);
    assert.equal(last.hooks?.[0]?.status,'ok',JSON.stringify(last.hooks));
    assert.equal(last.checks?.runs?.[0]?.code,0,JSON.stringify(last.checks));
    return last;
  };
  await finish(space,0);
  const app=make();
  const squad=(await app.chat.history(lead.id,first.id)).squad;
  assert.ok(squad.projectEdits && squad.attachments && squad.hooks===options.hooks);
  assert.deepEqual(squad.checks,options.checks);
  const send=extra=>app.chat.send(lead.id,lead.projectId,first.id,'@Tous Test du mobile',false,'subscription',undefined,undefined,
    {mode:'chat',team:true,files:[],...extra});
  ctx.accept=false;
  assert.equal((await send({checks:{...checks,retries:1}})).error,'cancelled');
  assert.equal((await send({checks:{...checks,reviewer:agent.id}})).error,'cancelled');
  assert.equal((await send({files:['../secret.txt']})).ok,false);
  assert.equal((await send({images:[{name:'photo.png',data:'invalide'}]})).error,'image');
  const data='data:image/jpeg;base64,'+Buffer.from('ffd8ff'+'00'.repeat(24)+'ffd9','hex').toString('base64');
  const turn=await send({files:['controle.cjs'],images:[{name:'photo.jpg',data,thumb:data}],checks});
  assert.ok(turn.ok,turn.error);
  const last=await finish(app,5);
  assert.deepEqual(last.files,['controle.cjs']);
  assert.equal(last.images[0].name,'photo.jpg');
  assert.equal((await coordinate(app,lead,[agent],{persistent:true})).error,'cancelled');
  assert.ok((await app.rules(lead.id,lead.projectId,hookPatch('Second','before','controle.cjs'))).ok);
  assert.equal((await send({checks})).error,'cancelled');
  fs.writeFileSync(path.join(dir,'controle.cjs'),'console.log("changement")');
  assert.equal((await send({})).error,'hookChanged');
  const revoke=await app.chat.team(lead.id,first.id,{type:'access',member:lead.id,value:false});
  assert.ok(revoke.ok && !revoke.squad.hooks && !revoke.squad.attachments && !revoke.squad.checks);
});
test('Accès du chat · une commande npm modifiée ou un autre profil de revue réclament une nouvelle validation',async t=>{
  const {space,ctx,a,c}=await fixture(t);
  const dir=path.join(path.dirname(ctx.root),a.name);
  const write=test=>fs.writeFileSync(path.join(dir,'package.json'),JSON.stringify({scripts:{test}}));
  write('node --version');
  const key=(await space.chat.checks(a.id,a.projectId,true)).commands.find(c=>c.id==='npm')?.key;
  if (!key) return t.skip('npm indisponible');
  ctx.accept={approveTeamAccess:true};
  const checks={runner:'npm',retries:0,reviewer:c.id};
  const rights={...baseAccess,checks:{...checks,key}};
  const first=await coordinate(space,a,[c],{persistent:true,teamAccess:rights});
  assert.ok(first.ok,first.error);
  space.chat.cancel(a.id,first.id,first.turnId);
  await space.whenIdle();
  const send=extra=>space.chat.send(a.id,a.projectId,first.id,'@Tous Vérifier',false,'subscription',undefined,undefined,
    {mode:'chat',team:true,files:[],checks,...extra});
  ctx.accept=false;
  assert.equal((await send({files:['package.json']})).error,'cancelled');
  assert.equal((await send({checks:{...checks,reviewer:''}})).error,'cancelled');
  write('node --help');
  assert.equal((await send()).error,'cancelled');
  ctx.accept={approveTeamAccess:true};
  assert.equal((await space.chat.team(a.id,first.id,{type:'access',member:a.id,value:rights})).error,'teamAccessChanged');
});
test('Accès du chat · envoi en file puis révocation avant les tests et le hook de fin',async t=>{
  const {space,ctx,a,c}=await fixture(t);
  const dir=path.join(path.dirname(ctx.root),a.name);
  fs.writeFileSync(path.join(dir,'controle.cjs'),'require("fs").writeFileSync("hook.txt","appel");');
  fs.writeFileSync(path.join(dir,'exemple.test.cjs'),'require("fs").writeFileSync("test.txt","appel");');
  assert.ok((await space.rules(a.id,a.projectId,hookPatch('Fin','failure','controle.cjs'))).ok);
  const catalog=await space.chat.checks(a.id,a.projectId,true);
  const checks={runner:'node',retries:0,reviewer:''};
  ctx.accept={approveTeamAccess:true};
  const initial=await coordinate(space,a,[c],{persistent:true});
  assert.ok(space.chat.cancel(a.id,initial.id,initial.turnId));
  await space.whenIdle();
  const change=value=>space.chat.team(a.id,initial.id,{member:a.id,type:'access',value});
  const grant=await change({...baseAccess,attachments:true,hooks:catalog.hooks.key,
    checks:{...checks,key:catalog.commands.find(c=>c.id==='node').key}});
  assert.ok(grant.ok,grant.error);
  ctx.accept=false;
  const start=ctx.launches.length;
  const turn=await followTeam(space,a,initial.id,'@Coordination Bilan');
  assert.ok(turn.ok,turn.error);
  const queued=await space.chat.queue(a.id,'subscription',initial.id,{type:'add',turnId:turn.turnId,
    text:'@Tous vérifier les couleurs',edit:false,options:{mode:'chat',team:true,files:['controle.cjs'],checks}});
  assert.ok(queued.ok,queued.error);
  (await nextCheck(ctx,start+1)).resolve({answer:'Prêt',remote:randomUUID()});
  (await nextCheck(ctx,start+2)).resolve({answer:'{"agent1":"Tester le violet"}'});
  (await nextCheck(ctx,start+3)).resolve({answer:'Préparation du test.'});
  const worker=await nextCheck(ctx,start+4);
  assert.ok((await change(false)).ok);
  fs.writeFileSync(path.join(worker.options.cwd,'violet.txt'),'ok');
  worker.resolve({answer:'Violet retenu.'});
  (await nextCheck(ctx,start+5)).resolve({answer:'{"reason":"RAS","tasks":{}}'});
  (await nextCheck(ctx,start+6)).resolve({answer:'Intégré',remote:randomUUID()});
  await space.whenIdle();
  const history=await space.chat.history(a.id,initial.id);
  const last=history.turns.at(-1);
  assert.equal(last.checks?.error,'teamAccessRevoked');
  assert.equal(last.hooks?.[0]?.status,'teamAccessRevoked');
  assert.ok(!fs.existsSync(path.join(dir,'test.txt')) && !fs.existsSync(path.join(dir,'hook.txt')));
  assert.ok(!history.squad.projectEdits && !history.squad.hooks && !history.squad.attachments && !history.squad.checks);
});
test('Accès groupés · un logiciel pour le premier tour ne devient pas un droit du fil',async t=>{
  const {space,ctx,a,c,make}=await fixture(t);
  const configure=(action,items)=>space.software(a.id,a.projectId,{action,items});
  await configure('scan');
  const entry=(await configure('browse')).items.find(x=>x.file===fs.realpathSync(process.execPath));
  assert.ok((await configure('save',[{token:entry.token,shared:true}])).ok);
  const once=(await configure('status')).items.map(e=>e.key);
  ctx.accept={approveTeamAccess:true};
  const sent=await coordinate(space,a,[c],{persistent:true,teamAccess:{project:false,studio:null,programs:[],scripts:[],keep:[],once}});
  assert.ok(sent.ok,sent.error);
  ctx.launches[0].resolve({answer:'{"agent1":"-"}'});
  (await nextCheck(ctx,2)).resolve({answer:'Bilan',remote:randomUUID()});
  await space.whenIdle();
  const {squad,turns}=await make().chat.history(a.id,sent.id);
  assert.deepEqual(turns[0].crew.approvedSoftware,['node']);
  assert.deepEqual(turns[0].crew.conversationSoftware,[]);
  assert.ok(!squad.projectEdits && !squad.granted.length && !squad.scripts[0].grants.length);
});
test('Scripts du fil · un accord pour deux agents, isolation, redémarrage, changements et révocation',async t=>{
  const {space,ctx,a,c,b,d,make}=await fixture(t);
  const configure=(action,items)=>space.software(a.id,a.projectId,{action,items});
  await configure('scan');
  const entry=(await configure('browse')).items.find(x=>x.file===fs.realpathSync(process.execPath));
  assert.ok((await configure('save',[{token:entry.token,shared:true}])).ok);
  const keys=(await configure('status')).items.map(e=>e.key);
  const first=await coordinate(space,a,[b,c],{persistent:true});
  assert.ok(first.ok,first.error);
  t.after(()=>space.chat.cancel(a.id,first.id,first.turnId));
  ctx.launches[0].resolve({answer:'{"agent1":"Contrôler le projet","agent2":"Contrôler les sorties"}'});
  await nextCheck(ctx,3);
  for (const note of ctx.launches.slice(1)) note.resolve({answer:'Prêt'});
  await nextCheck(ctx,5);
  const workers=ctx.launches.slice(3);
  const write=(job,body)=>fs.writeFileSync(path.join(job.options.cwd,'controle.cjs'),body);
  const body='console.log("essai")';
  for (const job of workers) write(job,body);
  const run=async(job,args=[])=>{
    const res=await fetch(job.options.relay,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({jsonrpc:'2.0',id:10,method:'tools/call',params:{name:'local_run',arguments:{program:'node',script:'controle.cjs',args}}})});
    return (await res.json()).result;
  };
  const count=ctx.calls;
  ctx.accept={approveScripts:'script'};
  const results=await Promise.all(workers.map(job=>run(job)));
  assert.ok(results.every(x=>!x.isError),JSON.stringify(results));
  assert.equal(ctx.calls,count+1);
  ctx.accept=false;
  assert.ok((await run(workers[0],['nouvelle-valeur'])).isError);
  write(workers[0],body+';');
  assert.ok((await run(workers[0])).isError);
  write(workers[0],body);
  assert.ok(!(await run(workers[0])).isError);
  assert.equal(ctx.calls,count+3);
  for (const job of workers) job.resolve({answer:'Contrôlé'});
  (await nextCheck(ctx,6)).resolve({answer:'{"reason":"RAS","tasks":{}}'});
  (await nextCheck(ctx,7)).resolve({answer:'Bilan',remote:randomUUID()});
  await space.whenIdle();
  const app=make();
  const read=async id=>(await app.chat.history(a.id,id)).squad;
  const state=await read(first.id);
  const grant=state.scripts[0].grants[0];
  assert.ok(grant.active && grant.path==='controle.cjs');
  assert.equal(state.granted.length,0);
  assert.ok(!state.projectEdits && !state.studio.active);
  ctx.accept=true;
  const resumed=await followTeam(app,a,first.id,'@Claude1 Vérifier le fichier après réouverture');
  assert.ok(resumed.ok,resumed.error);
  t.after(()=>app.chat.cancel(a.id,first.id,resumed.turnId));
  (await nextCheck(ctx,8)).resolve({answer:'{"agent2":"Contrôler le fichier"}'});
  (await nextCheck(ctx,9)).resolve({answer:'Prêt'});
  const peer=await nextCheck(ctx,10);
  const before=ctx.calls;
  ctx.accept=false;
  assert.ok(!(await run(peer)).isError);
  assert.equal(ctx.calls,before);
  ctx.accept={approveScripts:'program'};
  write(peer,body+';');
  assert.ok(!(await run(peer)).isError);
  ctx.accept=false;
  write(peer,body);
  assert.ok(!(await run(peer,['nouveau'])).isError);
  assert.equal(ctx.calls,before+1);
  peer.resolve({answer:'Contrôle terminé'});
  (await nextCheck(ctx,11)).resolve({answer:'{"reason":"RAS","tasks":{}}'});
  (await nextCheck(ctx,12)).resolve({answer:'Bilan',remote:randomUUID()});
  await app.whenIdle();
  const expanded=(await read(first.id)).scripts[0].grants[0];
  assert.ok(expanded.active && expanded.path===null);
  ctx.accept=true;
  const second=await coordinate(app,a,[b,c],{persistent:true});
  assert.ok(app.chat.cancel(a.id,second.id,second.turnId));
  await app.whenIdle();
  assert.equal((await read(second.id)).scripts[0].grants.length,0);
  const manage=(params,member=a.id,id=first.id)=>app.chat.team(a.id,id,{member,type:'scripts',...params});
  assert.ok(!(await manage({revoke:expanded.id},a.id,second.id)).ok);
  assert.ok(!(await manage({keys},c.id)).ok);
  ctx.accept={approveForConversation:true};
  assert.equal((await manage({keys})).error,'cancelled');
  assert.ok((await manage({revoke:expanded.id})).ok);
  assert.deepEqual((await read(first.id)).scripts[0].grants,[]);
  ctx.accept={approveScripts:'program'};
  assert.ok((await manage({keys})).ok);
  assert.equal((await read(first.id)).scripts[0].grants[0].path,null);
  assert.ok((await app.chat.team(a.id,first.id,{type:'addMember',member:a.id,id:d.id,hint:'Tests'})).ok);
  assert.deepEqual((await read(first.id)).scripts[0].grants,[]);
  assert.ok((await manage({keys})).ok);
  ctx.accept={approveForConversation:true};
  assert.ok((await app.chat.team(a.id,first.id,{type:'software',member:a.id,keys})).ok);
  const full=(await read(first.id)).scripts[0];
  assert.ok(full.included && !full.grants.length);
  assert.ok((await app.chat.team(a.id,first.id,{type:'software',member:a.id,keys:[]})).ok);
  assert.deepEqual((await read(first.id)).scripts[0].grants,[]);
});
test('Scripts du fil · une demande d’accord sans réponse ne bloque pas les autres conversations',async t=>{
  const {space,ctx,a,c,d}=await fixture(t);
  const configure=(action,items)=>space.software(a.id,a.projectId,{action,items});
  await configure('scan');
  const entry=(await configure('browse')).items.find(x=>x.file===fs.realpathSync(process.execPath));
  assert.ok((await configure('save',[{token:entry.token,shared:true}])).ok);
  const team=await coordinate(space,a,[c],{persistent:true});
  assert.ok(team.ok,team.error);
  t.after(()=>space.chat.cancel(a.id,team.id,team.turnId));
  ctx.launches[0].resolve({answer:'{"agent1":"Contrôler le projet"}'});
  (await nextCheck(ctx,2)).resolve({answer:'Prêt'});
  const worker=await nextCheck(ctx,3);
  fs.writeFileSync(path.join(worker.options.cwd,'controle.cjs'),'console.log("essai")');
  const other=await space.chat.send(d.id,d.projectId,null,'Première demande');
  const alone=await nextCheck(ctx,4);
  assert.ok((await space.chat.queue(d.id,'subscription',other.id,{type:'add',turnId:other.turnId,text:'Suite',edit:false,
    options:{mode:'chat',files:[]}})).ok);
  const run=args=>fetch(worker.options.relay,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({jsonrpc:'2.0',id:10,method:'tools/call',params:{name:'local_run',arguments:{program:'node',script:'controle.cjs',args}}})})
    .then(async res=>(await res.json()).result);
  // La fenêtre reste ouverte : l'utilisateur est parti.
  let answer;
  const asked=ctx.calls;
  ctx.accept=new Promise(resolve=>{answer=resolve;});
  const first=run([]);
  while (ctx.calls===asked) await new Promise(r=>setTimeout(r,10));
  // Une deuxième demande attend son tour sans ouvrir une autre fenêtre.
  const second=run(['bis']);
  ctx.accept=true;
  alone.resolve({answer:'Fait',remote:randomUUID()});
  const next=await nextCheck(ctx,5);
  assert.ok(next.options.text.includes('Suite'));
  const list=await space.list();
  assert.ok(list.ok && list.profiles.find(p=>p.id===d.id).running==='chat');
  const note=await space.note(d.id,d.projectId,'Enregistré pendant la demande');
  assert.ok(note.ok,note.error);
  answer({approveScripts:'script'});
  assert.ok(!(await first).isError);
  await second;
  next.resolve({answer:'Fin',remote:randomUUID()});
  // L'accord s'ajoute aux données enregistrées entre-temps, sans les écraser.
  const squad=(await space.chat.history(a.id,team.id)).squad;
  assert.equal(squad.scripts[0].grants[0].path,'controle.cjs');
  assert.equal((await space.list()).profiles.find(p=>p.id===d.id).notes[0].text,'Enregistré pendant la demande');
});
test('File · la suite n’est pas refusée quand l’interface multiplie les appels pendant une fenêtre ouverte',async t=>{
  const {space,ctx,a,b}=await fixture(t);
  const first=await space.chat.send(a.id,a.projectId,null,'Première demande');
  assert.ok((await space.chat.queue(a.id,'subscription',first.id,{type:'add',turnId:first.turnId,text:'Suite',edit:false,
    options:{mode:'chat',files:[]}})).ok);
  let answer;
  const asked=ctx.calls;
  ctx.accept=new Promise(resolve=>{answer=resolve;});
  const editor=space.editor(b.id,b.projectId);
  while (ctx.calls===asked) await new Promise(r=>setTimeout(r,10));
  const calls=Array.from({length:12},()=>space.list());
  ctx.launches[0].resolve({answer:'Fait',remote:randomUUID()});
  await new Promise(r=>setTimeout(r,150));
  ctx.accept=true;
  answer(false);
  assert.equal((await editor).error,'cancelled');
  assert.ok((await Promise.all(calls)).some(r=>r.error==='busy'));
  assert.ok((await nextCheck(ctx,2)).options.text.includes('Suite'));
  ctx.launches[1].resolve({answer:'Fin',remote:randomUUID()});
  await space.whenIdle();
  assert.equal((await space.chat.history(a.id,first.id)).turns.length,2);
});
test('Persistante · mémoire, mentions ciblées, direct, reprise et coordinateur seul',async t=>{
  const {space,ctx,a,c,b,make}=await fixture(t);
  const start=await coordinate(space,a,[b,c],{persistent:true});
  assert.ok(start.ok,start.error);
  const id=start.id;
  t.after(()=>space.chat.cancel(a.id,id,start.turnId));
  ctx.launches[0].resolve({answer:'{"agent1":"-","agent2":"Vue de la galerie"}'});
  const note=await nextCheck(ctx,2);
  assert.equal(note.options.tool,'claude');
  note.resolve({answer:'Interface proposée'});
  const worker=await nextCheck(ctx,3);
  const steer=text=>space.chat.steer(a.id,'subscription',id,start.turnId,text);
  assert.equal(steer('@Codex1 ne pas traiter').error,'teamTarget');
  assert.equal(steer('@Claude1 ajouter le zoom').ok,true);
  assert.equal((await teamCall(worker,'team_sync',{})).messages[0].text,'@Claude1 ajouter le zoom');
  fs.writeFileSync(path.join(worker.options.cwd,'galerie.txt'),'première version');
  worker.resolve({answer:'Détail individuel Claude'});
  (await nextCheck(ctx,4)).resolve({answer:'{"reason":"Conserver le plan","tasks":{}}'});
  const remote=randomUUID();
  (await nextCheck(ctx,5)).resolve({answer:'Décision collective sur les couleurs',remote});
  await space.whenIdle();
  const next=make(),state=await next.chat.history(a.id,id);
  assert.equal(state.turns[0].error,null);
  assert.equal(state.turns[0].crew.members[1].state,'idle');
  assert.equal(state.turns[0].merge.count,1);
  assert.equal(state.squad.members[0].memory,'');
  assert.match(state.squad.members[1].memory,/individuel Claude/);
  assert.match(state.squad.shared,/collective/);
  assert.equal((await next.chat.history(c.id)).threads.length,0);
  assert.equal((await followTeam(next,a,id,'@Claude9 non')).error,'teamMention');
  assert.equal((await followTeam(next,b,id,'@Tous non')).error,'invalid');
  assert.equal((await next.chat.team(a.id,id,{member:c.id,type:'model',model:'opus',effort:'max'})).ok,true);
  const again=await followTeam(next,a,id,'@Claude1 continue');
  assert.ok(again.ok,again.error);
  assert.equal(again.id,id);
  t.after(()=>next.chat.cancel(a.id,id,again.turnId));
  const planning=await nextCheck(ctx,6);
  assert.match(planning.options.text,/Décision collective/);
  assert.deepEqual(planning.options.planSchema.required,['agent2']);
  planning.resolve({answer:'{"agent2":"Tester le zoom"}'});
  const follow=await nextCheck(ctx,7);
  assert.match(follow.options.text,/individuel Claude/);
  assert.equal(follow.options.effort,'max');
  assert.equal(follow.options.model,'opus');
  assert.notEqual(follow.options.cwd,worker.options.cwd);
  assert.equal(fs.readFileSync(path.join(follow.options.cwd,'galerie.txt'),'utf8'),'première version');
  assert.equal(next.chat.cancel(a.id,id,again.turnId),true);
  await next.whenIdle();
  assert.ok((await followTeam(next,a,id,'@Coordination fais le point')).ok);
  const solo=await nextCheck(ctx,8);
  assert.equal(solo.options.edit,false);
  assert.equal(solo.options.remote,remote);
  solo.resolve({answer:'Le bilan',remote});
  await next.whenIdle();
  const final=await make().chat.history(a.id,id);
  assert.equal(final.turns.length,3);
  assert.equal(final.turns[2].crew.members.length,1);
  assert.equal(final.squad.members.length,2);
});
test('Persistante · quota, pause volontaire, contrôle des options et reprise après actualisation',async t=>{
  const {space,ctx,a,b,c,make}=await fixture(t);
  ctx.exhausted=c.id;
  const sent=await coordinate(space,a,[c,b],{persistent:true});
  assert.ok(sent.ok,sent.error);
  assert.deepEqual(ctx.launches[0].options.planSchema.required,['agent2']);
  ctx.launches[0].resolve({answer:'{"agent2":"-"}'});
  (await nextCheck(ctx,2)).resolve({answer:'Question simple'});
  await space.whenIdle();
  const {id}=sent;
  const next=make();
  assert.ok((await next.chat.history(a.id,id)).squad.members[0].until>Date.now());
  assert.equal((await followTeam(next,a,id,'@Claude1 reprends')).error,'teamPaused');
  assert.equal((await next.chat.send(a.id,a.projectId,id,'contourner',false,'subscription','','',{team:true,crew:[],mode:'chat',files:[]})).error,'teamMode');
  assert.equal((await next.chat.team(a.id,id,{member:randomUUID(),type:'pause',value:true})).error,'invalid');
  assert.ok((await next.chat.team(a.id,id,{member:b.id,type:'pause',value:true})).ok);
  assert.equal((await followTeam(next,a,id,'@Codex1 reprends')).error,'teamPaused');
  ctx.exhausted=null;
  const update=await next.chat.team(a.id,id,{member:c.id,type:'quota'});
  assert.equal(update.squad.members[0].until,null);
  assert.ok((await followTeam(next,a,id,'choisis')).ok);
  assert.deepEqual(ctx.launches[2].options.planSchema.required,['agent1']);
  ctx.launches[2].resolve({answer:'{"agent1":"-"}'});
  (await nextCheck(ctx,4)).resolve({error:'quota'});
  await next.whenIdle();
  assert.equal((await followTeam(next,a,id,'Question')).error,'quota');
});
test('Persistante · file, résumé automatique, reprise sans session distante et 30 tours sur le même fil',async t=>{
  const {space,ctx,c,a,make}=await fixture(t);
  const first=await space.chat.send(c.id,c.projectId,null,'@Coordination Objectif initial du projet',false,'subscription','sonnet','high',
    {persistent:true,mode:'chat',files:[],copies:true,autoTeam:true,crew:[{id:a.id,hint:'Rendu'}]});
  assert.ok(first.ok,first.error);
  const remote=randomUUID();
  (await nextCheck(ctx,1)).resolve({answer:'Prêt',remote});
  await space.whenIdle();
  const settings={type:'settings',last:first.turnId,auto:true,threshold:4000};
  assert.ok((await space.chat.context(c.id,'subscription',first.id,settings)).ok);
  const second=await followTeam(space,c,first.id,'@Coordination Détailler la scène');
  assert.ok(second.ok,second.error);
  assert.equal((await nextCheck(ctx,2)).options.remote,remote);
  const queued=await space.chat.queue(c.id,'subscription',first.id,{type:'add',turnId:second.turnId,
    text:'@Coordination La suite',edit:false,options:{mode:'chat',team:true,files:[]}});
  assert.ok(queued.ok,queued.error);
  ctx.launches[1].resolve({answer:'Décision importante sur le rendu.\n'+'x'.repeat(17000),remote});
  const job=await nextCheck(ctx,3);
  assert.equal(job.options.remote,null);
  assert.match(job.options.text,/Décision importante sur le rendu/);
  const newRemote=randomUUID();
  job.resolve({answer:'Résumé pris en compte.',remote:newRemote});
  await space.whenIdle();
  const third=(await space.chat.history(c.id,first.id)).turns[2];
  assert.ok(third.summarized && third.crew.persistent);
  let app=make();
  for (let n=4;n<=30;n++) {
    if (n===16) app=make();
    const sent=await followTeam(app,c,first.id,'@Coordination Étape '+n);
    assert.ok(sent.ok,sent.error);
    const j=await nextCheck(ctx,n);
    assert.equal(j.options.model,'sonnet');
    assert.equal(j.options.effort,'high');
    if (n===5) assert.equal(j.options.remote,null);
    assert.match(j.options.text,/Objectif initial/);
    j.resolve(n===4?{error:'missingThread',remote:newRemote}:
      {answer:'Décision '+n+' sur la suite du projet. '+'x'.repeat(1300),remote:j.options.remote || randomUUID()});
    await app.whenIdle();
  }
  const state=await make().chat.history(c.id,first.id);
  assert.equal(state.turns.length,30);
  assert.equal(state.threads.length,1);
  assert.equal(state.squad.members[0].alias,'Codex1');
  assert.ok(state.squad.shared.length<=6000);
  assert.equal(state.queue,null);
});
test('Persistante · trois participants, deux mentions, pause, quota en cours de tour et reprise des messages tardifs',async t=>{
  const {space,ctx,a,b,c,d,make}=await fixture(t);
  const first=await space.chat.send(a.id,a.projectId,null,'@Codex1 @Claude2 Navigation',false,'subscription','','',
    {persistent:true,mode:'chat',files:[],copies:true,autoTeam:true,crew:[b,c,d].map(p=>({id:p.id,hint:''}))});
  assert.ok(first.ok,first.error);
  t.after(()=>space.chat.cancel(a.id,first.id,first.turnId));
  assert.deepEqual(ctx.launches[0].options.planSchema.required,['agent1','agent3']);
  ctx.launches[0].resolve({answer:'{"agent1":"Contrat","agent3":"Vue"}'});
  await nextCheck(ctx,3);
  for (const note of ctx.launches.slice(1)) note.resolve(note.options.tool==='codex'?{error:'quota'}:{answer:'Menu'});
  const worker=await nextCheck(ctx,4);
  assert.equal(worker.options.tool,'claude');
  const steer=(id,text)=>space.chat.steer(id,'subscription',first.id,first.turnId,text);
  assert.equal(steer(c.id,'@Tous Message refusé').error,'liveUnavailable');
  assert.equal(steer(a.id,'@Claude1 absent').error,'teamTarget');
  assert.ok(steer(a.id,'@Tous Pense au clavier.').ok);
  worker.resolve({answer:'Vue'});
  (await nextCheck(ctx,5)).resolve({answer:'{"reason":"OK","tasks":{}}'});
  const last=await nextCheck(ctx,6);
  assert.equal(last.options.cwd,worker.options.cwd);
  assert.match(last.options.text,/Pense au clavier/);
  last.resolve({answer:'Clavier ajouté'});
  (await nextCheck(ctx,7)).resolve({answer:'Partiel',remote:randomUUID()});
  await space.whenIdle();
  const app=make(),id=first.id;
  const history=await app.chat.history(a.id,id);
  assert.equal(history.turns[0].error,'crewPartial');
  assert.ok(history.squad.members[0].until>Date.now());
  assert.equal(history.squad.members[1].memory,'');
  assert.match(history.squad.members[2].memory,/Clavier ajouté/);
  assert.ok((await app.chat.team(a.id,id,{member:c.id,type:'pause',value:true})).ok);
  const next=await followTeam(app,a,id,'@Tous continuez');
  assert.ok(next.ok,next.error);
  assert.deepEqual(ctx.launches[7].options.planSchema.required,['agent3']);
  assert.ok(app.chat.cancel(a.id,id,next.turnId));
  await app.whenIdle();
  const current=(await make().chat.history(a.id,id)).turns.at(-1);
  assert.equal(current.crew.excluded.length,2);
});
async function liveTeam(t) {
  const {space,ctx,a,c,d,make}=await fixture(t);
  const sent=await coordinate(space,c,[a,d],{adaptive:true});
  assert.ok(sent.ok,sent.error);
  t.after(()=>space.chat.cancel(c.id,sent.id,sent.turnId));
  ctx.launches[0].resolve({answer:'{"agent1":"Contrat","agent2":"Vue"}'});
  await nextCheck(ctx,3);
  for (const note of ctx.launches.slice(1)) note.resolve({answer:'Prêt'});
  await nextCheck(ctx,5);
  const jobs=ctx.launches.slice(3).sort((a,b)=>a.options.cwd.localeCompare(b.options.cwd));
  assert.notEqual(jobs[0].options.relay,jobs[1].options.relay);
  return {space,ctx,a,c,d,make,sent,jobs};
}
test('Direct équipe · dialogue MCP pendant les écritures, décision et reprise ciblée',async t=>{
  const {space,ctx,c,make,sent,jobs:[api,ui]}=await liveTeam(t);
  assert.equal(api.options.tool,'codex');
  assert.equal(ui.options.tool,'claude');
  const sync=(j,wait=false)=>teamCall(j,'team_sync',{wait});
  const post=(j,to,kind,text)=>teamCall(j,'team_send',{to,kind,text});
  assert.ok((await post(api,'agent4','answer','invalide')).refused);
  assert.ok((await teamCall(api,'team_send',{from:'lead',to:'agent2',kind:'question',text:'Faux'})).refused);
  const pending=sync(ui,true);
  await post(api,'agent2','question','Quel champ utiliser ? token=confidentiel');
  const received=await pending;
  assert.equal(received.messages[0].from,'agent1');
  assert.ok(!received.messages[0].text.includes('confidentiel'));
  await post(ui,'agent1','answer','Utilise userId');
  assert.equal((await sync(api)).messages[0].text,'Utilise userId');
  await post(ui,'lead','blocked','Type de userId incertain');
  const arbiter=await nextCheck(ctx,6);
  assert.ok(arbiter.options.child && !arbiter.options.edit && !arbiter.options.relay);
  assert.equal(arbiter.options.tool,'claude');
  assert.match(arbiter.options.text,/Type de userId incertain/);
  const revised=sync(ui,true);
  arbiter.resolve({answer:JSON.stringify({reason:'Fixer le contrat',tasks:{agent2:'Lire userId comme chaîne'}})});
  const change=await revised;
  assert.equal(change.mission,'Lire userId comme chaîne');
  assert.equal(change.revision,1);
  assert.ok(change.messages.some(x=>x.kind==='revision'));
  const peer=await sync(api);
  assert.equal(peer.mission,'Contrat');
  assert.equal(peer.messages[0].kind,'decision');
  assert.equal(peer.plan.agent2,'Lire userId comme chaîne');
  const current=(await space.chat.history(c.id,sent.id)).turns[0];
  assert.equal(current.crew.live.reviews,1);
  assert.equal(current.crew.members[2].original,'Vue');
  fs.writeFileSync(path.join(api.options.cwd,'api.txt'),'première version');
  api.resolve({answer:'API créée'});
  await post(ui,'lead','blocked','Il manque le type de réponse');
  const second=await nextCheck(ctx,7);
  second.resolve({answer:'{"reason":"Précision","tasks":{"agent1":"Documenter les types"}}'});
  ui.resolve({answer:'Fait'});
  const resumed=await nextCheck(ctx,8);
  assert.equal(resumed.options.cwd,api.options.cwd);
  assert.ok(resumed.options.edit && !resumed.options.relay);
  assert.match(resumed.options.text,/Documenter les types/);
  assert.equal(fs.readFileSync(path.join(resumed.options.cwd,'api.txt'),'utf8'),'première version');
  fs.writeFileSync(path.join(resumed.options.cwd,'api.txt'),'version finale');
  resumed.resolve({answer:'Documentation terminée'});
  const summary=await nextCheck(ctx,9);
  assert.match(summary.options.text,/Documentation terminée/);
  summary.resolve({answer:'Bilan',remote:randomUUID()});
  await space.whenIdle();
  await assert.rejects(sync(ui));
  const turn=(await make().chat.history(c.id,sent.id)).turns[0];
  assert.equal(turn.crew.live.reviews,2);
  assert.equal(turn.crew.live.events.at(-1).delivered.agent1,'resume');
  assert.equal(turn.crew.live.events.find(e=>e.kind==='question').delivered.agent2,'sync');
  assert.ok(!JSON.stringify(turn).includes('/mcp/'));
  assert.equal(fs.readFileSync(path.join(path.dirname(ctx.root),c.name,'api.txt'),'utf8'),'version finale');
});
test('Direct équipe · une décision non valide ne remplace pas le plan, arrêt pendant une révision',async t=>{
  const {space,ctx,c,sent,jobs:[api,ui]}=await liveTeam(t);
  await teamCall(api,'team_send',{to:'lead',kind:'blocked',text:'Je rencontre un souci'});
  const review=await nextCheck(ctx,6);
  await teamCall(ui,'team_send',{to:'lead',kind:'blocked',text:'Autre souci'});
  assert.equal(ctx.launches.length,6);
  review.resolve({answer:'{"reason":"Invalide","tasks":{"agent1":"Autre","agent5":"Inconnu"}}'});
  await nextCheck(ctx,7);
  assert.equal((await teamCall(api,'team_sync',{})).mission,'Contrat');
  assert.ok(space.chat.cancel(c.id,sent.id,sent.turnId));
  await space.whenIdle();
  assert.equal(ctx.launches.length,7);
  await assert.rejects(teamCall(ui,'team_sync',{}));
  const turn=(await space.chat.history(c.id,sent.id)).turns[0];
  assert.equal(turn.crew.stage,'stopped');
  assert.ok(turn.crew.live.events.some(e=>e.kind==='warning'));
  assert.ok((await space.list()).profiles.every(p=>!p.running && !p.team));
});

test('Direct équipe · collision observée, décision commune et canaux des deux outils isolés',async t=>{
  const {space,ctx,c,sent,jobs:[api,ui]}=await liveTeam(t);
  for (const job of [api,ui]) {
    const {args}=await command(job.options);
    assert.ok(args.some(a=>a.includes(job.options.relay)));
    if (job===api) assert.ok(args.includes('--ephemeral') && args.includes('--ignore-user-config'));
    else assert.ok(args.includes('--no-session-persistence') && args.includes('--restricted') && !args.includes('--safe-mode'));
    job.update({activity:'command',actions:[{kind:'edit',file:'types.js',state:'done',output:'ne pas diffuser'}]});
  }
  const arbiter=await nextCheck(ctx,6);
  assert.match(arbiter.options.text,/Plusieurs agents ont touché types.js/);
  assert.ok(!arbiter.options.text.includes('ne pas diffuser'));
  arbiter.resolve({answer:'{"reason":"Changements indépendants","tasks":{}}'});
  const answer=await teamCall(api,'team_sync',{wait:true});
  assert.equal(answer.messages[0].kind,'decision');
  for (const j of [api,ui]) j.resolve({answer:'Vérifié'});
  const summary=await nextCheck(ctx,7);
  assert.ok(summary.options.teamSummary);
  summary.resolve({answer:'Tout est fait',remote:randomUUID()});
  await space.whenIdle();
  const turn=(await space.chat.history(c.id,sent.id)).turns[0];
  assert.equal(turn.crew.live.reviews,1);
  assert.equal(turn.crew.stage,'done');
  assert.ok(!turn.crew.members.some(m=>m.resumed));
});

async function nextCheck(ctx,n) {
  const end=Date.now()+10000;
  while (ctx.launches.length<n && Date.now()<end) await new Promise(resolve=>setTimeout(resolve,15));
  assert.equal(ctx.launches.length,n);
  return ctx.launches[n-1];
}
const missionOptions={mode:'chat',files:[],mission:{steps:4,minutes:10}};
for (const tool of ['codex','claude']) test('Autonome · '+tool+' conserve la session et restaure les étapes ensemble',async t=>{
  const {space,ctx,a,c,make}=await fixture(t);
  const p=tool==='codex'?a:c;
  const dir=path.join(path.dirname(ctx.root),p.name);
  const write=(name,body)=>fs.writeFileSync(path.join(dir,name),body);
  const read=name=>fs.readFileSync(path.join(dir,name),'utf8');
  write('math.js','0');
  write('previous.md','important');
  const model=tool==='codex'?'gpt-test':'sonnet';
  const main=await space.chat.send(p.id,p.projectId,null,'Objectif',true,'subscription',model,'high',missionOptions);
  assert.ok(main.ok,JSON.stringify(main));
  assert.match(ctx.launches[0].options.text,/Étape 1 sur 4/);
  write('math.js','1');
  write('test.js','test');
  const remote=randomUUID();
  ctx.launches[0].resolve({answer:'Ajout\n[[AI-MANAGER:CONTINUE]]',remote});
  const next=await nextCheck(ctx,2);
  assert.equal(next.options.model,model);
  assert.equal(next.options.effort,'high');
  assert.equal(next.options.edit,true);
  assert.equal(next.options.home,ctx.launches[0].options.home);
  assert.match(next.options.text,/Étape 2 sur 4/);
  assert.equal(next.options.remote,remote);
  const ongoing=await space.chat.history(p.id,main.id);
  assert.equal(ongoing.turns[1].pending,true);
  assert.equal(ongoing.turns[0].answer,'Ajout');
  write('math.js','2');
  fs.unlinkSync(path.join(dir,'previous.md'));
  next.resolve({answer:'Terminé\n[[AI-MANAGER:DONE]]',remote});
  await space.whenIdle();
  const chat=make().chat;
  const state=await chat.history(p.id,main.id);
  assert.deepEqual(state.turns.map(t=>t.mission.status),['continued','done']);
  assert.deepEqual(state.turns.map(t=>t.revision.count),[2,2]);
  assert.equal(state.turns[1].answer,'Terminé');
  assert.ok(!fs.readdirSync(ctx.root).some(name=>name.endsWith('.checkpoint')));
  const args=[p.id,'subscription',main.id,main.turnId,0];
  const view=await chat.revision(...args,null,'mission');
  assert.deepEqual(view.batch,{undo:3,redo:0});
  assert.equal((await chat.revision(tool==='codex'?c.id:a.id,...args.slice(1),null,'mission')).ok,false);
  const restore=action=>chat.restore(...args,view.token,action,'mission');
  write('test.js','manuel');
  assert.equal((await restore('undoAll')).error,'revisionChanged');
  assert.equal(read('math.js'),'2');
  write('test.js','test');
  ctx.accept=false;
  assert.equal((await restore('undoAll')).error,'cancelled');
  ctx.accept=true;
  assert.deepEqual(await restore('undoAll'),{ok:true,count:3});
  assert.equal(read('math.js'),'0');
  assert.equal(read('previous.md'),'important');
  assert.ok(!fs.existsSync(path.join(dir,'test.js')));
  assert.equal((await restore('redoAll')).count,3);
  assert.equal(read('test.js'),'test');
  assert.equal(read('math.js'),'2');
  assert.ok(!fs.existsSync(path.join(dir,'previous.md')));
});
test('Autonome · pause, arrêt, plafonds, refus de poursuite implicite et contrôle du compte',async t=>{
  const {space,ctx,c:p}=await fixture(t);
  const start=(edit=true,options=missionOptions)=>space.chat.send(p.id,p.projectId,null,'Objectif',edit,'subscription','','',options);
  assert.equal((await start(false)).error,'invalid');
  assert.equal((await start(true,{...missionOptions,mission:{steps:50,minutes:10}})).error,'invalid');
  assert.equal((await start(true,{...missionOptions,mode:'plan'})).error,'invalid');
  ctx.accept=false;
  assert.equal((await start()).error,'cancelled');
  ctx.accept=true;
  for (const reason of ['paused','stopped','blocked','unclear','limit','stalled','account']) {
    const main=await start(true,{...missionOptions,mission:{steps:reason==='limit'?2:4,minutes:5}});
    assert.ok(main.ok,JSON.stringify(main));
    const first=ctx.launches.length,remote=randomUUID();
    if (reason==='paused') {
      assert.equal(space.chat.pauseMission(p.id,main.id,randomUUID()),false);
      assert.equal(space.chat.pauseMission(p.id,main.id,main.turnId),true);
    }
    if (reason==='stopped') assert.ok(space.chat.cancel(p.id,main.id,main.turnId));
    if (reason==='account') ctx.account='autre compte';
    const answer='En cours\n[[AI-MANAGER:CONTINUE]]';
    ctx.launches.at(-1).resolve({answer:reason==='blocked'?'Question\n[[AI-MANAGER:BLOCKED]]':reason==='unclear'?'Résultat sans signal':answer,remote});
    if (reason==='limit' || reason==='stalled') (await nextCheck(ctx,first+1)).resolve({answer,remote});
    await space.whenIdle();
    if (reason==='account') assert.equal((await space.chat.history(p.id,main.id)).blocked,'accountChanged');
    delete ctx.account;
    if (reason==='account') await space.check(p.id);
    const state=await space.chat.history(p.id,main.id);
    assert.equal(state.turns.at(-1).mission.status,reason);
    assert.equal(ctx.launches.length,first+Number(['limit','stalled'].includes(reason)));
  }
});
test('Autonome · expiration en cours de réponse, conservation des fichiers et file suspendue',async t=>{
  const {space,ctx,a:p}=await fixture(t);
  const start=await space.chat.send(p.id,p.projectId,null,'Objectif',true,'subscription','','',missionOptions);
  assert.ok(start.ok);
  const next={type:'add',turnId:start.turnId,text:'Autre tâche',edit:true,options:missionOptions};
  assert.equal((await space.chat.queue(p.id,'subscription',start.id,next)).error,'invalid');
  next.options={mode:'chat',files:[]};
  assert.ok((await space.chat.queue(p.id,'subscription',start.id,next)).ok);
  fs.writeFileSync(path.join(path.dirname(ctx.root),p.name,'app.js'),'modifié');
  const now=Date.now();
  t.mock.method(Date,'now',()=>now+11*60000);
  ctx.launches[0].resolve({remote:randomUUID(),answer:'Fait\n[[AI-MANAGER:CONTINUE]]'});
  await space.whenIdle();
  const state=await space.chat.history(p.id,start.id);
  assert.equal(ctx.launches.length,1);
  assert.equal(state.turns[0].mission.status,'timeout');
  assert.equal(state.turns[0].revision.count,1);
  assert.equal(state.queue.paused,true);
});
test('Autonome · la revue finale couvre aussi les fichiers de la première étape et reste en lecture seule',async t=>{
  const {space,ctx,a,c}=await fixture(t);
  const options={...missionOptions,checks:{runner:'',retries:0,reviewer:c.id}};
  const start=await space.chat.send(a.id,a.projectId,null,'Objectif confidentiel',true,'subscription','','',options);
  assert.ok(start.ok);
  const root=path.join(path.dirname(ctx.root),a.name),remote=randomUUID();
  assert.ok((await command(ctx.launches[0].options)).args.includes('--ignore-user-config'));
  fs.writeFileSync(path.join(root,'first.js'),'1');
  ctx.launches[0].resolve({remote,answer:'Premier fichier\n[[AI-MANAGER:CONTINUE]]'});
  const step=await nextCheck(ctx,2);
  assert.ok((await command(step.options)).args.includes('--ignore-user-config'));
  fs.writeFileSync(path.join(root,'second.js'),'2');
  step.resolve({remote,answer:'Terminé\n[[AI-MANAGER:DONE]]'});
  const review=await nextCheck(ctx,3);
  assert.equal(review.options.edit,false);
  assert.equal(review.options.tool,'claude');
  assert.match(review.options.text,/first\.js/);
  assert.match(review.options.text,/second\.js/);
  assert.doesNotMatch(review.options.text,/confidentiel/);
  review.resolve({answer:'Aucun problème'});
  await space.whenIdle();
  const {turns}=await space.chat.history(a.id,start.id);
  assert.equal(turns[1].checks.review,'Aucun problème');
  assert.equal(turns[1].canRestoreMission,true);
});
test('Autonome · un point incomplet ou des signaux ambigus interrompent les relances',async t=>{
  const {space,ctx,a:p}=await fixture(t);
  for (const reason of ['unclear','checkpoint']) {
    const start=await space.chat.send(p.id,p.projectId,null,'Objectif',true,'subscription','','',missionOptions);
    const job=ctx.launches.at(-1);
    if (reason==='checkpoint') fs.writeFileSync(path.join(path.dirname(ctx.root),p.name,'large.txt'),'X'.repeat(530000));
    job.resolve({remote:randomUUID(),answer:'En cours\n'+(reason==='unclear'?'[[AI-MANAGER:BLOCKED]]\n':'')+'[[AI-MANAGER:CONTINUE]]'});
    await space.whenIdle();
    assert.equal((await space.chat.history(p.id,start.id)).turns[0].mission.status,reason);
  }
});
test('Checkpoint chiffré récupéré après arrêt brutal, sans supprimer les nouveaux fichiers',async t=>{
  const {space,ctx,make,a:p}=await fixture(t);
  const dir=path.join(path.dirname(ctx.root),p.name);
  const file=path.join(dir,'app.js');
  fs.writeFileSync(file,'avant');
  const main=await space.chat.send(p.id,p.projectId,null,'Objectif',true,'subscription','','',missionOptions);
  assert.ok(main.ok);
  fs.writeFileSync(file,'après');
  fs.writeFileSync(path.join(dir,'other.txt'),'manuel');
  const restarted=make();
  const state=await restarted.chat.history(p.id,main.id);
  assert.equal(state.turns[0].recovered,true);
  assert.equal(state.turns[0].mission.status,'interrupted');
  assert.deepEqual(state.turns[0].revision,{count:1,partial:true});
  const args=[p.id,'subscription',main.id,main.turnId,0];
  const view=await restarted.chat.revision(...args);
  assert.ok((await restarted.chat.restore(...args,view.token,'undoAll')).ok);
  assert.equal(fs.readFileSync(file,'utf8'),'avant');
  assert.equal(fs.readFileSync(path.join(dir,'other.txt'),'utf8'),'manuel');
  assert.ok(space.chat.cancel(p.id,main.id,main.turnId));
  await space.whenIdle();
});
for (const tool of ['codex','claude']) test('Vérifications · '+tool+' corrige, relance puis transmet le diff sans historique',async t=>{
  const {space,ctx,a,c,make}=await fixture(t);
  const [p,other]=tool==='codex'?[a,c]:[c,a];
  const dir=path.join(path.dirname(ctx.root),p.name);
  const write=(name,body)=>fs.writeFileSync(path.join(dir,name),body);
  write('math.js','module.exports = 0;\n');
  write('sum.test.js','require("node:assert/strict").equal(require("./math"),42,"résultat attendu 42");\n');
  write('.env','SECRET=interdit');
  const catalog=await space.chat.checks(p.id,p.projectId);
  assert.ok(catalog.commands.some(x=>x.id==='node') && catalog.profiles.some(x=>x.id===other.id));
  const options={mode:'chat',files:[],checks:{runner:'node',retries:1,reviewer:other.id}};
  const main=await space.chat.send(p.id,p.projectId,null,'Consigne privée',true,'subscription','','',options);
  assert.ok(main.ok,JSON.stringify(main));
  assert.equal((await space.chat.send(other.id,other.projectId,null,'Autre demande')).error,'busy');
  const remote=randomUUID();
  write('math.js','module.exports = 1;\n');
  ctx.launches[0].resolve({answer:'Version initiale',remote});
  const fix=await nextCheck(ctx,2);
  assert.equal(fix.options.tool,tool);
  assert.ok(fix.options.edit && fix.options.child && !fix.options.remote && fix.options.text.includes('résultat attendu'));
  write('math.js','module.exports = 42;\n');
  fix.resolve({answer:'Calcul corrigé',remote:randomUUID()});
  const review=await nextCheck(ctx,3);
  assert.equal(review.options.tool,other.tool);
  assert.ok(review.options.home.includes(other.id) && !review.options.edit && review.options.child && !review.options.remote);
  assert.equal(review.options.cwd,review.options.neutral);
  assert.ok(review.options.text.includes('module.exports = 42') && review.options.text.includes('module.exports = 0'));
  assert.doesNotMatch(review.options.text,/interdit|Consigne privée|résultat attendu/);
  review.resolve({answer:'Revue indépendante',remote:randomUUID()});
  await space.whenIdle();
  const result=await make().chat.history(p.id,main.id);
  const turn=result.turns[0];
  assert.equal(turn.answer,'Version initiale');
  assert.equal(turn.revision.count,1);
  assert.equal(turn.checks.review,'Revue indépendante');
  assert.equal(turn.checks.error,undefined);
  assert.deepEqual(turn.checks.runs.map(r=>r.code),[1,0]);
  assert.equal((await space.chat.history(other.id)).threads.length,0);
  assert.equal((await space.list()).profiles.find(q=>q.id===other.id).running,null);
  assert.ok((await space.chat.send(p.id,p.projectId,main.id,'Suite')).ok);
  assert.equal(ctx.launches[3].options.remote,remote);
  ctx.launches[3].resolve({remote,answer:'OK'});
  await space.whenIdle();
});

test('Vérifications · refus hors écriture, limite de corrections et pause de la file',async t=>{
  const {space,ctx,a,b}=await fixture(t);
  const dir=path.join(path.dirname(ctx.root),a.name);
  fs.writeFileSync(path.join(dir,'fail.test.js'),'console.log("api_key=SECRET_VALUE");process.exit(1);');
  const checks={runner:'node',retries:1,reviewer:''};
  const send=(change,edit=true)=>space.chat.send(a.id,a.projectId,null,'Test',edit,'subscription','','',
    {mode:'chat',files:[],checks:{...checks,...change}});
  for (const change of [{retries:3},{runner:'node --eval'},{reviewer:b.id}]) assert.ok(!(await send(change)).ok);
  assert.equal((await send({},false)).error,'invalid');
  ctx.accept=false;
  assert.equal((await send({})).error,'cancelled');
  assert.equal(ctx.launches.length,0);
  ctx.accept=true;
  const first=await send({});
  await space.chat.queue(a.id,'subscription',first.id,{type:'add',turnId:first.turnId,text:'Suite',edit:false,options:{mode:'chat',files:[]}});
  ctx.launches[0].resolve({answer:'OK',remote:randomUUID()});
  const fix=await nextCheck(ctx,2);
  assert.doesNotMatch(fix.options.text,/SECRET_VALUE/);
  fix.resolve({answer:'Tentative'});
  await space.whenIdle();
  const state=await space.chat.history(a.id,first.id);
  assert.equal(state.turns[0].checks.runs.length,2);
  assert.equal(state.turns[0].checks.error,'testsFailed');
  assert.equal(state.queue.reason,'testsFailed');
  assert.equal(ctx.launches.length,2);
});

test('Vérifications · script npm modifié après accord jamais lancé',async t=>{
  const {space,ctx,a}=await fixture(t);
  const dir=path.join(path.dirname(ctx.root),a.name);
  const script=value=>fs.writeFileSync(path.join(dir,'package.json'),JSON.stringify({scripts:{test:value}}));
  script('node --version');
  const catalog=await space.chat.checks(a.id,a.projectId);
  if (!catalog.commands.some(c=>c.id==='npm')) return t.skip('npm indisponible');
  const first=await space.chat.send(a.id,a.projectId,null,'Test',true,'subscription','','',
    {mode:'chat',files:[],checks:{runner:'npm',retries:1,reviewer:''}});
  assert.ok(first.ok);
  script('node -v');
  ctx.launches[0].resolve({answer:'OK',remote:randomUUID()});
  await space.whenIdle();
  assert.equal((await space.chat.history(a.id,first.id)).turns[0].checks.error,'testChanged');
  assert.equal(ctx.launches.length,1);
});

test('Vérifications · arrêt pendant une revue indépendante',async t=>{
  const {space,ctx,a,c}=await fixture(t);
  const first=await space.chat.send(a.id,a.projectId,null,'Modifier',true,'subscription','','',
    {mode:'chat',files:[],checks:{runner:'',retries:0,reviewer:c.id}});
  fs.writeFileSync(path.join(path.dirname(ctx.root),a.name,'nouveau.js'),'const test=true;');
  ctx.launches[0].resolve({answer:'OK',remote:randomUUID()});
  await nextCheck(ctx,2);
  assert.equal(space.chat.cancel(a.id,first.id,first.turnId),true);
  await space.whenIdle();
  assert.equal((await space.chat.history(a.id,first.id)).turns[0].checks.error,'cancelled');
  assert.ok(!(await space.list()).profiles.some(p=>p.running));
});

test('mémoire · activation, isolation par projet, consentement par profil et notes privées',async t=>{
  const {space,ctx,a,c,d,make}=await fixture(t);
  const text='Toujours vérifier la navigation au clavier.';
  const edit=(version,enabled,value=text)=>space.memory(a.id,a.projectId,{version,enabled,text:value});
  const send=(p,projectId=a.projectId)=>space.chat.send(p.id,projectId,null,'Bonjour');
  const finish=async()=>{
    ctx.launches.at(-1).resolve({answer:'OK',remote:randomUUID()});
    await space.whenIdle();
  };
  assert.ok((await space.note(a.id,a.projectId,'Note jamais transmise')).ok);
  assert.equal((await space.memory(c.id,a.projectId)).ok,false);
  assert.equal((await edit(null,true,'x'.repeat(8001))).ok,false);
  const inactive=await edit(null,false);
  assert.ok((await send(a)).ok);
  assert.equal(ctx.launches[0].options.text,'Bonjour');
  await finish();
  const active=await edit(inactive.version,true);
  assert.ok(active.ok);
  assert.equal((await edit(inactive.version,false)).error,'memoryChanged');
  assert.equal((await make().memory(a.id,a.projectId)).text,text);
  assert.ok(!JSON.stringify(await space.list()).includes(text));
  ctx.accept=false;
  assert.equal((await send(a)).error,'cancelled');
  ctx.accept=true;
  const first=await send(a);
  const prompt=ctx.launches[1].options.text;
  assert.ok(prompt.includes(text) && !prompt.includes('Note jamais'));
  assert.equal(require('../../chat-context').originalQuestion(prompt),'Bonjour');
  await finish();
  assert.ok((await space.chat.history(a.id,first.id)).turns[0].memory);
  assert.ok((await space.project(c.id,a.projectId)).ok);
  assert.ok((await send(c)).ok);
  assert.ok(ctx.launches[2].options.text.includes(text));
  await finish();
  assert.ok((await send(d,d.projectId)).ok);
  assert.equal(ctx.launches[3].options.text,'Bonjour');
  await finish();
  assert.ok((await edit(active.version,false,'')).ok);
  assert.equal((await make().memory(c.id,a.projectId)).text,'');
});

for (const tool of ['codex','claude']) test('contexte '+tool+' · résumé automatique, continuité et reprise après déconnexion',async t=>{
  const {space,ctx,a,c,make}=await fixture(t);
  const p=tool==='claude'?c:a;
  const first=await space.chat.send(p.id,p.projectId,null,'Créer une galerie');
  const old=randomUUID(),next=randomUUID();
  const answer='Galerie prête.\n'+'Détail. '.repeat(4000)+'\nIl reste à écrire les tests de galerie.js.';
  ctx.launches[0].resolve({answer,remote:old});
  await space.whenIdle();
  const action={type:'settings',auto:true,threshold:4000,last:first.turnId};
  const configure=patch=>space.chat.context(p.id,'subscription',first.id,{...action,...patch});
  assert.equal((await configure({threshold:13})).ok,false);
  assert.equal((await configure({last:randomUUID()})).error,'contextChanged');
  assert.ok((await configure({})).ok);
  const history=()=>space.chat.history(p.id,first.id);
  const prepared=(await history()).context;
  assert.ok(prepared.pending && prepared.summary.includes('galerie.js') && prepared.summary.length<=6000);
  assert.equal(ctx.launches.length,1);
  assert.ok((await configure({type:'dismiss'})).ok);
  assert.equal((await history()).context.auto,false);
  assert.equal((await history()).context.summary,'');
  assert.ok((await configure({})).ok);
  const restarted=make();
  const send=()=>restarted.chat.send(p.id,p.projectId,first.id,'Continue');
  assert.ok((await send()).ok);
  const retry=ctx.launches[1];
  assert.ok(!retry.options.remote && retry.options.text.includes('galerie.js'));
  assert.ok(retry.options.text.length<6500);
  retry.resolve({error:'quota'});
  await restarted.whenIdle();
  assert.ok((await history()).context.pending);
  assert.ok((await send()).ok);
  assert.equal(ctx.launches[2].options.remote,null);
  ctx.launches[2].resolve({answer:'Tests ajoutés',remote:next});
  await restarted.whenIdle();
  assert.equal((await history()).context.pending,false);
  assert.equal((await history()).turns[0].answer,answer);
  assert.ok((await send()).ok);
  assert.equal(ctx.launches[3].options.remote,next);
  assert.equal(ctx.launches[3].options.text,'Continue');
  ctx.launches[3].resolve({answer:'Fini',remote:next});
  await restarted.whenIdle();
  assert.equal((await history()).turns.length,4);
});

test('contexte · résumés successifs, conservation des décisions et annulation',async t=>{
  const {space,ctx,a}=await fixture(t);
  const first=await space.chat.send(a.id,a.projectId,null,'Créer une galerie');
  ctx.launches[0].resolve({answer:'Choix de la pagination.\n'+'a'.repeat(17000),remote:randomUUID()});
  await space.whenIdle();
  const history=()=>space.chat.history(a.id,first.id);
  const configure=(type,last)=>space.chat.context(a.id,'subscription',first.id,{type,auto:true,threshold:4000,last});
  assert.ok((await configure('settings',first.turnId)).ok);
  const previous=(await history()).context.summary;
  assert.ok(previous.includes('pagination'));
  const second=await space.chat.send(a.id,a.projectId,first.id,'Créer les vignettes');
  const current=randomUUID();
  ctx.launches[1].resolve({answer:'Tests de galerie.js terminés.\n'+'b'.repeat(17000),remote:current});
  await space.whenIdle();
  const state=(await history()).context;
  assert.ok(state.pending && state.summary.includes('pagination') && state.summary.includes('galerie.js'));
  assert.equal(state.summary.split('Objectif initial').length,2);
  assert.ok((await configure('dismiss',second.turnId)).ok);
  const restored=(await history()).context;
  assert.equal(restored.summary,previous);
  assert.ok(!restored.auto && !restored.pending && restored.through===1);
  await space.chat.send(a.id,a.projectId,first.id,'Suite');
  assert.equal(ctx.launches[2].options.remote,current);
  ctx.launches[2].resolve({answer:'Terminé',remote:current});
  await space.whenIdle();
});

test('contexte · après le résumé, synchronisation limitée à la nouvelle session native',async t=>{
  const {space,ctx,a,make}=await fixture(t);
  const old=randomUUID(),current=randomUUID();
  const first=await space.chat.send(a.id,a.projectId,null,'Avant');
  ctx.launches[0].resolve({answer:'Réponse initiale',remote:old});
  await space.whenIdle();
  assert.ok((await space.chat.context(a.id,'subscription',first.id,
    {type:'compact',threshold:4000,auto:true,last:first.turnId,text:'Résumé de la première étape'})).ok);
  const second=await space.chat.send(a.id,a.projectId,first.id,'Après');
  assert.ok(second.ok);
  const prompt=ctx.launches[1].options.text;
  ctx.launches[1].resolve({answer:'Suite',remote:current});
  await space.whenIdle();
  const dir=path.join(ctx.root,'code-profiles',a.id,'config','sessions','2026','12','14');
  fs.mkdirSync(dir,{recursive:true});
  for (const id of [old,current]) {
    const rows=[{type:'session_meta',payload:{id,cwd:path.join(path.dirname(ctx.root),'A')}}];
    const messages=id===old?['Avant','Réponse initiale']:[prompt,'Suite','Question du terminal','Autre réponse'];
    for (const [i,content] of messages.entries()) {
      rows.push({type:'response_item',payload:{type:'message',role:i%2?'assistant':'user',content}});
    }
    fs.writeFileSync(path.join(dir,'rollout-test-'+id+'.jsonl'),rows.map(r=>JSON.stringify(r)).join('\n'));
  }
  const state=await make().chat.history(a.id,first.id);
  assert.equal(state.threads.length,1);
  assert.deepEqual(state.turns.map(m=>m.question),['Avant','Après','Question du terminal']);
  assert.ok(state.context.summary.includes('première étape'));
});

test('contexte · seuil automatique atteint pendant le travail et suivi de la file',async t=>{
  const {space,ctx,a,b}=await fixture(t);
  const first=await space.chat.send(a.id,a.projectId,null,'Préparer les tests');
  const old=randomUUID();
  ctx.launches[0].resolve({answer:'Commencé',remote:old});
  await space.whenIdle();
  const settings={type:'settings',last:first.turnId,threshold:4000,auto:true};
  assert.ok(!(await space.chat.context(b.id,'subscription',first.id,settings)).ok);
  assert.ok((await space.chat.context(a.id,'subscription',first.id,settings)).ok);
  const second=await space.chat.send(a.id,a.projectId,first.id,'Vérifie le résultat');
  assert.equal((await space.chat.context(a.id,'subscription',first.id,settings)).error,'busy');
  assert.ok((await space.chat.queue(a.id,'subscription',first.id,instruction(second,'Applique les corrections'))).ok);
  ctx.launches[1].resolve({answer:'Un test échoue.\n'+'x'.repeat(18500),remote:old});
  await nextLaunch(ctx,3);
  assert.equal(ctx.launches[2].options.remote,null);
  assert.ok(ctx.launches[2].options.text.includes('Un test échoue.'));
  ctx.launches[2].resolve({answer:'Tout passe.',remote:randomUUID()});
  await space.whenIdle();
  const state=await space.chat.history(a.id,first.id);
  assert.ok(state.turns[2].summarized && state.context.estimated<4000);
  assert.equal(state.context.through,2);
  assert.equal(state.context.pending,false);
});

for (const tool of ['codex','claude']) test('branches '+tool+' · session native indépendante, réglages et contexte à un point précis',async t=>{
  const {space,ctx,a,c,d,make}=await fixture(t);
  const p=tool==='claude'?c:a;
  const chat=space.chat;
  const send=(thread,text)=>chat.send(p.id,p.projectId,thread,text,false,'subscription',thread?undefined:tool==='claude'?'sonnet':'gpt-test',thread?undefined:'high');
  const history=thread=>chat.history(p.id,thread);
  const first=await send(null,'Premier message');
  const remote=randomUUID();
  const finish=async (answer,id=remote)=>{
    ctx.launches.at(-1).resolve({answer,remote:id});
    await space.whenIdle();
  };
  const branch=(turn,kind='after',native=false,owner=p.id)=>chat.branch(owner,'subscription',first.id,turn,kind,'Variante',native);
  assert.equal((await branch(first.turnId)).error,'busy');
  await finish('Première réponse');
  const second=await send(first.id,'Deuxième message');
  await finish('Réponse à ne pas recopier');
  assert.equal((await branch(first.turnId,'after',true)).error,'branchChanged');
  assert.equal((await branch(first.turnId,'retry',true)).ok,false);
  assert.equal((await branch(first.turnId,'after',false,d.id)).ok,false);
  assert.equal((await branch(randomUUID())).ok,false);
  assert.equal((await chat.branch(p.id,'api',first.id,second.turnId,'after','Interdit',false)).ok,false);
  const native=await branch(second.turnId,'after',true);
  assert.ok(native.ok && native.id!==first.id);
  assert.equal(ctx.launches.length,2);
  const draft=await make().chat.history(p.id,native.id);
  assert.equal(draft.turns.length,0);
  assert.equal(draft.branch.parentTitle,'Premier message');
  assert.ok(draft.branch.native);
  assert.equal(draft.model,tool==='claude'?'sonnet':'gpt-test');
  assert.equal(draft.effort,'high');
  ctx.accept=false;
  assert.equal((await send(native.id,'Une variante')).error,'cancelled');
  assert.equal(ctx.launches.length,2);
  ctx.accept=true;
  const request=await send(native.id,'Une variante');
  assert.ok(request.ok);
  const fork=ctx.launches[2].options;
  assert.equal(fork.remote,null);
  assert.equal(fork.forkFrom,remote);
  assert.equal(fork.text,'Une variante');
  const {args}=await command({...fork,exe:'program'});
  if (tool==='codex') {
    assert.equal(args.at(-1),'app-server');
    const classic=await command({...fork,live:false,exe:'program'});
    assert.deepEqual(classic.args.slice(-3),['fork',remote,'-']);
  }
  else assert.deepEqual(args.slice(-3),['--resume',remote,'--fork-session']);
  await assert.rejects(command({...fork,remote:randomUUID()}));
  await assert.rejects(command({...fork,forkFrom:'--continue'}));
  const child=randomUUID();
  await finish('Variante A',child);
  assert.ok((await send(native.id,'Précise')).ok);
  assert.equal(ctx.launches[3].options.remote,child);
  assert.ok(!ctx.launches[3].options.forkFrom);
  await finish('Précisions',child);
  assert.equal((await history(first.id)).turns.length,2);
  const retry=await branch(second.turnId,'retry');
  const before=await history(retry.id);
  assert.equal(before.branch.seed,'Deuxième message');
  assert.match(before.branch.text,/Première réponse/);
  assert.doesNotMatch(before.branch.text,/Deuxième|ne pas recopier/);
  assert.ok((await send(retry.id,'Nouvelle formulation')).ok);
  const reworked=ctx.launches[4].options;
  assert.ok(!reworked.forkFrom && !reworked.remote);
  assert.match(reworked.text,/Première réponse/);
  assert.doesNotMatch(reworked.text,/Deuxième|ne pas recopier/);
  await finish('Autre réponse',randomUUID());
  assert.equal((await history(retry.id)).branch.seed,undefined);
  assert.equal((await history(retry.id)).turns[0].question,'Nouvelle formulation');
  assert.equal((await history(first.id)).turns[1].answer,'Réponse à ne pas recopier');
  const early=await branch(first.turnId,'retry');
  assert.equal((await history(early.id)).branch.text,'');
  assert.equal((await history(early.id)).branch.seed,'Premier message');
  assert.ok((await chat.change(p.id,first.id,null)).ok);
  assert.equal((await history(retry.id)).branch.parentTitle,null);
  assert.equal((await history(native.id)).turns[0].answer,'Variante A');
});

test('branches · un fil prolongé après la demande ne fournit jamais sa suite à la branche',async t=>{
  const {space,ctx,a}=await fixture(t);
  const chat=space.chat;
  const send=(id,text)=>chat.send(a.id,a.projectId,id,text);
  const first=await send(null,'Début');
  const remote=randomUUID();
  ctx.launches[0].resolve({answer:'a'.repeat(26000)+' fin',remote});
  await space.whenIdle();
  const fork=await chat.branch(a.id,'subscription',first.id,first.turnId,'after','Autre option',true);
  assert.ok(fork.ok);
  assert.ok((await send(first.id,'Nouvelle demande')).ok);
  ctx.launches[1].resolve({answer:'Ne pas reprendre',remote});
  await space.whenIdle();
  const copy=await chat.history(a.id,fork.id);
  assert.ok(!copy.branch.native && copy.branch.truncated && copy.branch.text.length===24000);
  assert.ok((await send(fork.id,'Change de piste')).ok);
  const opts=ctx.launches[2].options;
  assert.ok(!opts.remote && !opts.forkFrom);
  assert.match(opts.text,/ fin/);
  assert.doesNotMatch(opts.text,/Ne pas reprendre|Nouvelle demande/);
  ctx.launches[2].resolve({answer:'échec',remote});
  await space.whenIdle();
  assert.equal((await chat.history(a.id,fork.id)).turns[0].error,'missingThread');
  assert.equal((await chat.history(a.id,first.id)).turns.length,2);
});

test('Reprise · diagnostic sans exécution, exclusions et gros fichier Blender',async t=>{
  const {space,ctx,a,c}=await fixture(t);
  const dir=path.join(path.dirname(ctx.root),a.name);
  const write=(name,text)=>fs.writeFileSync(path.join(dir,name),text);
  write('.env','SECRET');
  write('credentials.json','NE PAS DIFFUSER');
  write('scene.blend','BLENDER');
  const size=33*1024*1024;
  fs.truncateSync(path.join(dir,'scene.blend'),size);
  const inspect=()=>space.care(a.id,a.projectId,{action:'inspect',copies:2});
  const first=await inspect();
  assert.ok(first.ok,first.error);
  assert.equal(first.report.error,undefined);
  assert.equal(first.report.needed,first.report.bytes*3);
  assert.equal(first.report.biggest,size);
  assert.deepEqual(first.report.sensitive,['credentials.json']);
  assert.deepEqual(first.report.excluded,['.env']);
  assert.ok(!JSON.stringify(first).includes('NE PAS DIFFUSER'));
  const duo=require('../../code-duo');
  const copy=path.join(path.dirname(ctx.root),'copie-blender');
  fs.mkdirSync(copy);
  const scan=await duo.scan(dir,[copy]);
  const blob=await duo.verify(copy,'scene.blend',scan.found.get('scene.blend'));
  assert.equal(blob.size,size);
  assert.equal(blob.bytes,undefined);
  assert.equal(fs.existsSync(path.join(copy,'.env')),false);
  await duo.replace(copy,'sauvegarde.blend',blob,undefined);
  assert.equal(fs.statSync(path.join(copy,'sauvegarde.blend')).size,size);
  fs.renameSync(path.join(dir,'scene.blend'),path.join(dir,'scene.txt'));
  const result=await coordinate(space,a,[c],{persistent:true});
  assert.equal(result.error,'duoLimit');
  assert.equal(result.diagnostic.current,'scene.txt');
  assert.equal(ctx.launches.length,0);
  assert.equal((await space.care(c.id,a.projectId,{action:'inspect',copies:2})).ok,false);
});
for (const tool of ['claude','codex']) test('Reprise · '+tool+' restaure la file en pause et ne rejoue jamais une demande déjà inscrite',async t=>{
  const {space,ctx,a,c,make}=await fixture(t);
  const p=tool==='claude'?c:a;
  const first=await space.chat.send(p.id,p.projectId,null,'Commencer');
  const ask=(app,action)=>app.chat.queue(p.id,'subscription',first.id,action);
  const history=app=>app.chat.history(p.id,first.id);
  assert.ok((await ask(space,instruction(first,'suite confidentielle'))).ok);
  const inbox=path.join(ctx.root,'code-inbox.dat');
  const previous=fs.readFileSync(inbox);
  assert.ok(!previous.includes('suite confidentielle'));
  ctx.launches[0].resolve({error:'cancelled'});
  await space.whenIdle();
  const next=make();
  const state=await history(next);
  assert.equal(state.queue.reason,'restored');
  assert.equal(state.queue.paused,true);
  assert.equal(state.queue.items[0].text,'suite confidentielle');
  assert.equal(ctx.launches.length,1);
  assert.ok((await ask(next,{type:'resume'})).started);
  ctx.launches[1].resolve({answer:'Terminé'});
  await next.whenIdle();
  fs.writeFileSync(inbox,previous);
  const loaded=await history(make());
  assert.equal(loaded.turns.length,2);
  assert.equal(loaded.queue,null);
  assert.equal(ctx.launches.length,2);
});
test('Reprise · journal intermédiaire dans une nouvelle instance puis réponse finale prioritaire',async t=>{
  const {space,ctx,a,make}=await fixture(t);
  const first=await space.chat.send(a.id,a.projectId,null,'Commencer');
  ctx.launches[0].update({answer:'Première étape'});
  const fresh=make();
  let turn;
  for (let i=0;i<60 && !turn?.answer;i++) {
    await new Promise(resolve=>setTimeout(resolve,20));
    turn=(await fresh.chat.history(a.id,first.id)).turns[0];
  }
  assert.equal(turn.error,'interrupted');
  assert.equal(turn.answer,'Première étape');
  ctx.launches[0].resolve({answer:'Bilan complet'});
  await space.whenIdle();
  assert.equal((await fresh.chat.history(a.id,first.id)).turns[0].answer,'Bilan complet');
});
test('Reprise · sauvegardes chiffrées, restauration additive de l’équipe, droits exclus',async t=>{
  const {space,ctx,a,c,make}=await fixture(t);
  ctx.accept={approveProjectEdits:true};
  const first=await coordinate(space,c,[a],{persistent:true});
  ctx.launches[0].resolve({answer:'{"agent1":"-"}'});
  (await nextCheck(ctx,2)).resolve({answer:'Décision de conception',remote:randomUUID()});
  await space.whenIdle();
  const change=(value,member=c.id)=>space.chat.team(c.id,first.id,{type:'workspace',member,value});
  const work={tasks:[{title:'Créer la scène',alias:'Codex1',state:'todo'}],decisions:'Architecture retenue',notes:{Codex1:'Enregistrer le rendu'}};
  assert.ok(!(await change(work,a.id)).ok);
  assert.ok(!(await change({...work,notes:{Codex9:'intrus'}})).ok);
  assert.ok(!(await change({...work,tasks:[{...work.tasks[0],state:'invalid'}]})).ok);
  assert.ok((await change(work)).ok);
  const app=make();
  const request=(action,extra={})=>app.care(c.id,c.projectId,{action,...extra});
  const before=await app.chat.history(c.id,first.id);
  assert.ok(before.squad.projectEdits);
  const auto=(await request('list')).backups[0];
  assert.equal(auto.threads[0].id,first.id);
  const manual=(await request('save')).backups.find(b=>b.slot==='manual');
  const keys={slot:manual.slot,id:manual.id,thread:first.id};
  assert.equal((await request('recover',{...keys,id:randomUUID()})).error,'backupChanged');
  assert.ok(!(await app.care(a.id,c.projectId,{action:'recover',...keys})).ok);
  const restored=await request('recover',keys);
  assert.ok(restored.ok,restored.error);
  assert.notEqual(restored.thread,first.id);
  const opened=await app.chat.history(c.id,restored.thread);
  assert.equal(opened.threads.length,2);
  assert.notEqual(opened.turns[0].id,before.turns[0].id);
  assert.ok(!opened.squad.projectEdits && opened.context.pending && !opened.canFork);
  assert.deepEqual(opened.squad.workspace,before.squad.workspace);
  assert.equal(ctx.launches.length,2);
  assert.ok((await app.chat.change(c.id,first.id,null)).ok);
  assert.equal((await request('list')).backups.find(b=>b.slot==='beforeDelete').threads.length,2);
  assert.ok((await request('remove',keys)).ok);
  ctx.account='nouvelle identité';
  assert.equal((await make().care(c.id,c.projectId,{action:'list'})).error,'accountChanged');
});
test('Reprise · plan réparé avant toute écriture et revue par le participant après fusion',async t=>{
  const {space,ctx,a,c}=await fixture(t);
  const first=await coordinate(space,a,[c],{persistent:true,checks:{runner:'',reviewer:c.id,retries:0}});
  assert.ok(first.ok,first.error);
  t.after(()=>space.chat.cancel(a.id,first.id,first.turnId));
  ctx.launches[0].resolve({answer:'Format illisible'});
  const retry=await nextCheck(ctx,2);
  assert.ok(retry.options.planner && !retry.options.edit);
  retry.resolve({answer:'{"agent1":"Page locale"}'});
  (await nextCheck(ctx,3)).resolve({answer:'Note'});
  const worker=await nextCheck(ctx,4);
  fs.writeFileSync(path.join(worker.options.cwd,'accueil.js'),'const test=true');
  worker.resolve({answer:'Page créée'});
  (await nextCheck(ctx,5)).resolve({answer:'{"reason":"RAS","tasks":{}}'});
  (await nextCheck(ctx,6)).resolve({answer:'Fusion terminée'});
  const review=await nextCheck(ctx,7);
  assert.ok(!review.options.edit && review.options.text.includes('accueil.js'));
  review.resolve({answer:'RAS'});
  await space.whenIdle();
  const state=await space.chat.history(a.id,first.id);
  assert.equal(state.turns[0].checks.review,'RAS');
  assert.equal(state.turns[0].crew.replanned,true);
  assert.equal(state.squad.workspace.tasks[0].state,'review');
  assert.equal((await space.list()).profiles.find(p=>p.id===c.id).running,null);
});
test('Reprise · un historique illisible est préservé avant reconstruction confirmée',async t=>{
  const {space,ctx,a,make}=await fixture(t);
  const sent=await space.chat.send(a.id,a.projectId,null,'Ébauche');
  ctx.launches[0].resolve({answer:'Résultat à conserver'});
  await space.whenIdle();
  const pathChat=path.join(ctx.root,'code-chat-'+a.id+'.dat');
  fs.writeFileSync(pathChat,'illisible');
  const app=make();
  const list=await app.care(a.id,a.projectId,{action:'list'});
  assert.ok(list.repair);
  const copy=list.backups[0];
  const run=()=>app.care(a.id,a.projectId,{action:'recover',slot:copy.slot,id:copy.id,thread:sent.id,repair:true});
  ctx.accept=false;
  assert.equal((await run()).error,'cancelled');
  assert.equal(fs.readFileSync(pathChat,'utf8'),'illisible');
  ctx.accept=true;
  const result=await run();
  assert.ok(result.ok);
  const backup=fs.readdirSync(ctx.root).find(n=>n.endsWith('.damaged'));
  assert.equal(fs.readFileSync(path.join(ctx.root,backup),'utf8'),'illisible');
  assert.equal((await app.chat.history(a.id,result.thread)).turns[0].answer,'Résultat à conserver');
});
test('Reprise · un deuxième plan invalide interrompt la mission avant les copies',async t=>{
  const {space,ctx,a,c}=await fixture(t);
  const first=await coordinate(space,c,[a],{persistent:true});
  ctx.launches[0].resolve({answer:'texte'});
  (await nextCheck(ctx,2)).resolve({answer:'texte'});
  await space.whenIdle();
  const state=await space.chat.history(c.id,first.id);
  assert.equal(ctx.launches.length,2);
  assert.equal(state.turns[0].error,'crewPlanFormat');
  assert.ok(!state.turns[0].teamFolder);
  assert.equal(state.squad.workspace.tasks.length,0);
});
test('Reprise · interruption pendant les écritures de l’équipe, copie et tâches signalées sans nouvelle exécution',async t=>{
  const {space,ctx,a,c,make}=await fixture(t);
  const first=await coordinate(space,a,[c],{persistent:true});
  t.after(()=>space.chat.cancel(a.id,first.id,first.turnId));
  ctx.launches[0].resolve({answer:'{"agent1":"Maquette du véhicule"}'});
  (await nextCheck(ctx,2)).resolve({answer:'Je prépare les volumes'});
  await nextCheck(ctx,3);
  const fresh=make();
  let state;
  for (let i=0;i<60;i++) {
    await new Promise(resolve=>setTimeout(resolve,30));
    state=await fresh.chat.history(a.id,first.id);
    if (state.turns[0].crew.interruptedStage==='agents') break;
  }
  assert.ok(state.threads[0].interrupted);
  assert.equal(state.turns[0].crew.interruptedStage,'agents');
  assert.equal(state.turns[0].crew.members[1].state,'stopped');
  assert.ok(state.turns[0].teamFolder);
  assert.equal(state.squad.workspace.tasks[0].state,'blocked');
  assert.equal(ctx.launches.length,3);
  space.chat.cancel(a.id,first.id,first.turnId);
  await space.whenIdle();
});
for (const tool of ['codex','claude']) test('Pilotage · '+tool+' garde un budget, une question indépendante et un objectif',async t=>{
  const {space,ctx,a,c}=await fixture(t);
  const p=tool==='claude'?c:a;
  const sent=await space.chat.send(p.id,p.projectId,null,'Créer une benne',true,'subscription','','',
    {mode:'chat',files:[],mission:{steps:40,minutes:240,budget:25000,criteria:'Vérifier les roues'}});
  assert.ok(sent.ok,sent.error);
  assert.match(ctx.launches[0].options.text,/Vérifier les roues/);
  const ask=space.chat.aside(p.id,sent.id,sent.turnId,'Où en es-tu ?');
  const side=await nextCheck(ctx,2);
  assert.ok(!side.options.edit && !side.options.remote && !side.options.relay);
  side.resolve({answer:'En cours'});
  assert.equal((await ask).answer,'En cours');
  const remote=randomUUID();
  ctx.launches[0].resolve({answer:'Première étape\n[[AI-MANAGER:CONTINUE]]',remote,tokens:21000});
  const next=await nextCheck(ctx,3);
  assert.match(next.options.text,/4000 jetons/);
  next.resolve({answer:'Deuxième étape\n[[AI-MANAGER:CONTINUE]]',remote,tokens:4200});
  await space.whenIdle();
  const {turns}=await space.chat.history(p.id,sent.id);
  assert.equal(turns.length,2);
  assert.equal(turns[1].mission.spent,25200);
  assert.equal(turns[1].mission.status,'budget');
  assert.equal(ctx.launches.length,3);
});
for (const tool of ['codex','claude']) test('Pilotage · '+tool+' renouvelle les outils locaux à chaque étape autonome',async t=>{
  const {space,ctx,a,c}=await fixture(t);
  const p=tool==='claude'?c:a;
  const change=(action,items)=>space.software(p.id,p.projectId,{action,items});
  await change('scan');
  const entry=(await change('browse')).items.find(x=>x.file===fs.realpathSync(process.execPath));
  assert.ok((await change('save',[{token:entry.token,shared:false}])).ok);
  const sent=await space.chat.send(p.id,p.projectId,null,'Vérifier le projet',true,'subscription','','',
    {mode:'chat',files:[],software:true,mission:{steps:2,minutes:5}});
  assert.ok(sent.ok,sent.error);
  const remote=randomUUID();
  const first=await nextCheck(ctx,1);
  assert.ok(first.options.relay);
  first.resolve({answer:'Analyse\n[[AI-MANAGER:CONTINUE]]',remote,tokens:50});
  const next=await nextCheck(ctx,2);
  assert.ok(next.options.relay && next.options.relay!==first.options.relay);
  assert.ok(next.options.text.includes('local_run'));
  assert.equal(next.options.remote,remote);
  assert.ok((await command(next.options)).args.some(arg=>arg.includes(next.options.relay)));
  next.resolve({answer:'Projet vérifié\n[[AI-MANAGER:DONE]]',remote,tokens:60});
  await space.whenIdle();
  assert.equal((await space.chat.history(p.id,sent.id)).turns[1].mission.status,'done');
  await assert.rejects(fetch(next.options.relay,{method:'POST'}));
});
test('Pilotage · interruption des boucles et absence de compteur',()=>{
  const m=require('../../chat-mission');
  const mission=m.start({steps:20,minutes:60,budget:25000});
  const turn={answer:'Étape 3 · Analyse\n[[AI-MANAGER:CONTINUE]]',mission};
  assert.equal(m.outcome(mission,turn,{}),'unmetered');
  turn.tokens=52;
  const history=[{mission,answer:'Étape 1 · Analyse\n[[AI-MANAGER:CONTINUE]]'},{mission,answer:'Autre étape'},turn];
  assert.equal(m.outcome(mission,turn,{},history[1],history),'stalled');
});
test('Pilotage · vérification intermédiaire en échec avant la deuxième étape',async t=>{
  const {space,ctx,a}=await fixture(t);
  const options={mode:'chat',files:[],mission:{steps:20,minutes:120,verify:true}};
  const send=()=>space.chat.send(a.id,a.projectId,null,'Contrôle',true,'subscription','','',options);
  assert.equal((await send()).error,'missionRunner');
  fs.writeFileSync(path.join(path.dirname(ctx.root),a.name,'check.test.js'),'throw Error("bloquer");');
  options.checks={runner:'node',reviewer:'',retries:0};
  const start=await send();
  assert.ok(start.ok,start.error);
  ctx.launches[0].resolve({answer:'Suite\n[[AI-MANAGER:CONTINUE]]',remote:randomUUID()});
  await space.whenIdle();
  const view=await space.chat.history(a.id,start.id);
  assert.equal(view.turns[0].mission.status,'checks');
  assert.equal(view.turns[0].checks.error,'testsFailed');
  assert.equal(ctx.launches.length,1);
});
test('Pilotage · dépendances sans cycle, compétences, quota et réservation',()=>{
  const graph=require('../../team-workflow');
  const task=(title,alias,files=[])=>({id:randomUUID(),title,alias,state:'todo',files});
  const model=task('Créer le modèle Blender','Auto',['vehicule.blend']);
  const variants=task('Variantes','Codex1',['VEHICULE.BLEND']);
  const render={...task('Rendu','Auto'),after:[model.id]};
  const members=[{role:'agent1',alias:'Codex1',name:'A',hint:'Tests',usage:[{percent:15}]},
    {role:'agent2',alias:'Claude1',name:'B',hint:'Blender',usage:[{percent:60}]}];
  const squad={workspace:{tasks:[model,render]}},policy={rounds:2,rebalance:false};
  assert.ok(graph.graph([model,render]));
  assert.ok(!graph.graph([{...model,after:[render.id]},render]));
  assert.ok(!graph.graph([{...model,files:['../x']}]));
  assert.deepEqual(graph.ready(squad.workspace.tasks),[model]);
  assert.equal(graph.assign(squad,members,policy).assignments.get('agent2'),model);
  squad.workspace.tasks.push(variants);
  assert.equal(graph.assign(squad,members,policy).assignments.size,1);
  squad.workspace.tasks=[variants];
  assert.equal(graph.assign(squad,members.slice(1),policy).error,'teamPaused');
  assert.equal(graph.assign(squad,members.slice(1),{...policy,rebalance:true}).assignments.get('agent2'),variants);
});
test('Pilotage · plan en lecture seule relu avant ajout au tableau',async t=>{
  const {space,ctx,a,c}=await fixture(t);
  const first=await coordinate(space,a,[c],{persistent:true});
  ctx.launches[0].resolve({answer:'{"agent1":"-"}'});
  (await nextCheck(ctx,2)).resolve({answer:'Prêt',remote:randomUUID()});
  await space.whenIdle();
  const sent=await space.chat.send(a.id,a.projectId,first.id,'Créer un véhicule',false,'subscription','','',
    {mode:'chat',files:[],team:true,design:true});
  assert.ok(sent.ok,sent.error);
  const plan=await nextCheck(ctx,3);
  assert.equal(plan.options.edit,false);
  assert.equal(plan.options.remote,null);
  assert.ok(plan.options.planSchema.properties.tasks);
  const tasks=[{alias:'Claude1',files:['camion.blend'],after:[],title:'Modèle'},
    {alias:'Auto',files:['rendu.png'],after:[1],title:'Rendu',state:'done'}];
  plan.resolve({answer:JSON.stringify({tasks}),remote:randomUUID()});
  await space.whenIdle();
  assert.equal(ctx.launches.length,3);
  const {squad}=await space.chat.history(a.id,first.id);
  assert.equal(squad.workspace.tasks.length,0);
  assert.equal(squad.proposal[1].state,'todo');
  assert.deepEqual(squad.proposal[1].after,[squad.proposal[0].id]);
  const propose=require('../../team-workflow').proposal;
  for (const invalid of [{alias:'Inconnu'},{after:[2]},{files:['.env']},{files:['../x']}]) {
    assert.ok(!propose(JSON.stringify({tasks:[tasks[0],{...tasks[1],...invalid}]}),squad));
  }
  const saved=await space.chat.team(a.id,first.id,{type:'workspace',member:a.id,value:{...squad.workspace,tasks:squad.proposal}});
  assert.ok(saved.ok && !saved.squad.proposal);
  assert.equal(saved.squad.workspace.tasks.length,2);
});
test('Pilotage · une écriture hors réservation bloque la fusion et les lots suivants',async t=>{
  const {space,ctx,a,c,d,make}=await fixture(t);
  const sent=await coordinate(space,a,[c,d],{persistent:true});
  ctx.launches[0].resolve({answer:'{"agent1":"-","agent2":"-"}'});
  (await nextCheck(ctx,2)).resolve({answer:'Prêt',remote:randomUUID()});
  await space.whenIdle();
  const origin=path.join(path.dirname(ctx.root),a.name,'modele.txt');
  fs.writeFileSync(origin,'source');
  const tasks=['Modèle','Vue','Vérifications'].map((title,i)=>({id:randomUUID(),title,state:'todo',
    alias:i<2?'Claude'+(i+1):'Auto',files:i===0?['MODELE.TXT']:[]}));
  const saved=await space.chat.team(a.id,sent.id,{member:a.id,type:'workspace',value:{tasks,notes:{},decisions:''}});
  assert.ok(saved.ok,saved.error);
  const run=await space.chat.send(a.id,a.projectId,sent.id,'Commencer',false,'subscription','','',
    {team:true,mode:'chat',files:[],workflow:{rounds:2,rebalance:false}});
  assert.ok(run.ok,run.error);
  (await nextCheck(ctx,3)).resolve({answer:'{"agent1":"Modèle","agent2":"Vue"}'});
  await nextCheck(ctx,5);
  for (const job of ctx.launches.slice(3)) job.resolve({answer:'Prêt'});
  await nextCheck(ctx,7);
  for (const job of ctx.launches.slice(5)) {
    if (path.basename(job.options.cwd)==='agent2') fs.writeFileSync(path.join(job.options.cwd,'modele.txt'),'hors périmètre');
    job.resolve({answer:'Fait'});
  }
  (await nextCheck(ctx,8)).resolve({answer:'{"reason":"RAS","tasks":{}}'});
  (await nextCheck(ctx,9)).resolve({answer:'Arbitrage requis'});
  await space.whenIdle();
  const resumed=make();
  const view=await resumed.chat.history(a.id,sent.id);
  assert.equal(view.turns[1].merge.conflicts,1);
  assert.equal(fs.readFileSync(origin,'utf8'),'source');
  assert.deepEqual(view.squad.workspace.tasks.map(t=>t.state),['blocked','blocked','todo']);
  const team=(await resumed.list()).profiles.find(p=>p.id===a.id).team;
  assert.equal((await resumed.duo.review(team.id)).rows.length,1);
  assert.equal(ctx.launches.length,9);
});
test('Pilotage · deux lots enchaînés, le second part du résultat fusionné du premier',async t=>{
  const {space,ctx,a,c,b}=await fixture(t);
  ctx.accept={approveProjectEdits:true};
  const first=await coordinate(space,a,[c],{persistent:true});
  ctx.launches[0].resolve({answer:'{"agent1":"-"}'});
  (await nextCheck(ctx,2)).resolve({answer:'Prêt',remote:randomUUID()});
  await space.whenIdle();
  const team=(type,data={},member=a.id)=>space.chat.team(a.id,first.id,{type,member,...data});
  const model={id:randomUUID(),alias:'Claude1',title:'Géométrie',files:['modele.txt'],state:'todo'};
  const render={id:randomUUID(),alias:'Claude1',title:'Rendu',after:[model.id],state:'todo'};
  const change=tasks=>team('workspace',{value:{decisions:'test',notes:{},tasks}});
  assert.ok(!(await change([{...model,after:[render.id]},render])).ok);
  assert.ok((await change([model,render])).ok);
  const sent=await space.chat.send(a.id,a.projectId,first.id,'Exécuter le tableau',false,'subscription','','',
    {mode:'chat',files:[],team:true,workflow:{rounds:2,rebalance:false}});
  assert.ok(sent.ok,sent.error);
  for (const [i,name] of ['Géométrie','Rendu'].entries()) {
    const n=3+i*5;
    const planner=await nextCheck(ctx,n);
    assert.ok(planner.options.text.includes(name));
    planner.resolve({answer:'{"agent1":"Travailler"}'});
    (await nextCheck(ctx,n+1)).resolve({answer:'Plan'});
    const worker=await nextCheck(ctx,n+2);
    const scene=path.join(worker.options.cwd,'modele.txt');
    if (i===0) fs.writeFileSync(scene,'version 1');
    else assert.equal(fs.readFileSync(scene,'utf8'),'version 1');
    worker.resolve({answer:'Réalisé'});
    (await nextCheck(ctx,n+3)).resolve({answer:'{"reason":"RAS","tasks":{}}'});
    (await nextCheck(ctx,n+4)).resolve({answer:'Terminé'});
  }
  await space.whenIdle();
  const view=await space.chat.history(a.id,first.id);
  assert.equal(view.turns.length,3);
  assert.equal(view.turns[2].crew.workflow.round,2);
  assert.deepEqual(view.squad.workspace.tasks.map(t=>t.state),['done','done']);
  assert.ok(view.squad.projectEdits);
  const add=await team('addMember',{id:b.id,hint:'Vérifications'});
  assert.ok(add.ok && !add.squad.projectEdits);
  assert.ok((await team('removeMember',{},c.id)).ok);
  const again=await team('addMember',{id:c.id,hint:'Test'});
  assert.equal(again.squad.members[1].alias,'Claude2');
  assert.equal(again.squad.members[1].memory,'');
});
function instruction(first,text,files=[]) {
  return {type:'add',turnId:first.turnId,text,edit:false,options:{mode:'chat',files}};
}
for (const tool of ['codex','claude']) test('file '+tool+' · ordre, édition, reprise du bon fil et profils isolés',async t=>{
  const {space,ctx,a,c,d}=await fixture(t);
  const p=tool==='claude'?c:a;
  const source='subscription';
  const ask=(action,id=p.id,s=source)=>space.chat.queue(id,s,first.id,action);
  const first=await space.chat.send(p.id,p.projectId,null,'Développe',false,source);
  const add=text=>instruction(first,text);
  for (const bad of [null,{type:'add'},{...add(''),turnId:first.turnId},{...add('X'),turnId:randomUUID()},
    {...add('X'),options:{mode:'chat',files:[],mcp:{}}},{...add('X'),options:{mode:'chat',files:['../clé']}}]) {
    assert.ok(!(await ask(bad)).ok);
  }
  assert.equal((await ask(add('X'),d.id)).ok,false);
  assert.equal((await ask(add('X'),p.id,'api')).ok,false);
  assert.ok((await ask(add('Tests'))).ok);
  const {queue}=await ask(add('Accessibilité'));
  const [one,two]=queue.items;
  assert.equal((await ask({type:'clear'},d.id)).ok,false);
  assert.equal(space.chat.queued(p.id),2);
  assert.equal(ctx.launches.length,1);
  assert.ok((await ask({type:'up',id:two.id})).ok);
  assert.ok((await ask({type:'edit',id:one.id,text:'Tests mobiles'})).ok);
  const extra=await ask(add('En trop'));
  assert.ok((await ask({type:'remove',id:extra.queue.items.at(-1).id})).ok);
  const waiting=await space.chat.history(p.id,first.id);
  assert.deepEqual(waiting.queue.items.map(x=>x.text),['Accessibilité','Tests mobiles']);
  assert.equal(waiting.turns.length,1);
  assert.equal(waiting.threads[0].queued,2);
  const remote=randomUUID();
  ctx.launches[0].resolve({answer:'Prêt',remote});
  await nextLaunch(ctx,2);
  assert.equal(ctx.launches[1].options.remote,remote);
  assert.equal(ctx.launches[1].options.text,'Accessibilité');
  ctx.launches[1].resolve({answer:'Vérifié',remote});
  await nextLaunch(ctx,3);
  assert.equal(ctx.launches[2].options.text,'Tests mobiles');
  assert.equal(ctx.launches[2].options.remote,remote);
  ctx.launches[2].resolve({answer:'OK',remote});
  await space.whenIdle();
  const after=await space.chat.history(p.id,first.id);
  assert.equal(after.queue,null);
  assert.equal(after.turns.length,3);
  assert.equal(space.chat.queued(),0);
  assert.equal((await ask(add('Trop tard'))).error,'queueChanged');
});

async function nextLaunch(ctx,n) {
  for (let i=0;i<400 && ctx.launches.length<n;i++) await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(ctx.launches.length,n);
}

test('file · échec et arrêt suspendent la suite, reprise explicite sans double envoi',async t=>{
  const {space,ctx,a}=await fixture(t);
  const first=await space.chat.send(a.id,a.projectId,null,'Démarrage');
  const ask=action=>space.chat.queue(a.id,'subscription',first.id,action);
  for (const text of ['suite','fin']) assert.ok((await ask(instruction(first,text))).ok);
  ctx.launches[0].resolve({error:'quota'});
  await space.whenIdle();
  const history=()=>space.chat.history(a.id,first.id);
  assert.equal((await history()).queue.reason,'quota');
  assert.equal(ctx.launches.length,1);
  assert.ok(space.hasSessions());
  assert.equal((await space.chat.send(a.id,a.projectId,first.id,'dépasser')).error,'queueChanged');
  const second=await ask({type:'resume'});
  assert.ok(second.started);
  assert.equal(ctx.launches[1].options.text,'suite');
  assert.ok(!(await ask({type:'resume'})).ok);
  assert.ok(space.chat.cancel(a.id,first.id,second.turnId));
  await space.whenIdle();
  assert.equal((await history()).queue.reason,'cancelled');
  assert.equal(ctx.launches.length,2);
  assert.ok((await ask({type:'clear'})).ok);
  assert.equal((await history()).queue,null);
  assert.ok(!space.hasSessions());
});

test('Skills · la file bloque une version périmée et accepte la commande révisée',async t=>{
  const {space,ctx,a}=await fixture(t);
  const rules=change=>space.rules(a.id,a.projectId,change);
  const skill=(await rules(skillPatch('doc','Avant'))).skills[0];
  const first=await space.chat.send(a.id,a.projectId,null,'Démarrage');
  const ask=action=>space.chat.queue(a.id,'subscription',first.id,action);
  const add=instruction(first,'/doc page');
  add.options.skill=skill.version;
  assert.ok((await ask(add)).ok);
  const saved=await rules({...skillPatch('doc','Après $ARGUMENTS'),id:skill.id,version:skill.version});
  const remote=randomUUID();
  ctx.launches[0].resolve({answer:'ok',remote});
  await space.whenIdle();
  const queue=(await space.chat.history(a.id,first.id)).queue;
  assert.equal(queue.reason,'skillChanged');
  assert.equal(ctx.launches.length,1);
  const edit={type:'edit',id:queue.items[0].id,text:'/doc accueil'};
  assert.equal((await ask({...edit,skill:skill.version})).error,'skillChanged');
  assert.ok((await ask({...edit,skill:saved.skills[0].version})).ok);
  assert.ok((await ask({type:'resume'})).started);
  assert.match(ctx.launches[1].options.text,/Après accueil/);
  ctx.launches[1].resolve({answer:'ok',remote});
  await space.whenIdle();
});

test('file · pause, lecture du fichier au départ, refus de pièce jointe et reprise',async t=>{
  const {space,ctx,c}=await fixture(t);
  const first=await space.chat.send(c.id,c.projectId,null,'Texte');
  const ask=action=>space.chat.queue(c.id,'subscription',first.id,action);
  const src=ctx.launches[0].options.cwd;
  fs.writeFileSync(path.join(src,'demo.txt'),'avant');
  const add=instruction(first,'Relis',['demo.txt']);
  assert.ok((await ask(add)).ok);
  assert.ok((await ask({type:'pause'})).ok);
  const remote=randomUUID();
  ctx.launches[0].resolve({answer:'ok',remote});
  await space.whenIdle();
  assert.equal(ctx.launches.length,1);
  fs.writeFileSync(path.join(src,'demo.txt'),'après');
  ctx.accept=false;
  const denied=await ask({type:'resume'});
  assert.equal(denied.error,'cancelled');
  assert.equal(denied.queue.items.length,1);
  assert.equal(ctx.launches.length,1);
  ctx.accept=true;
  const resumed=await ask({type:'resume'});
  assert.ok(resumed.started);
  assert.match(ctx.launches[1].options.text,/après/);
  assert.ok(!ctx.launches[1].options.text.includes('avant'));
  ctx.launches[1].resolve({answer:'lu',remote});
  await space.whenIdle();
});

test('file · limite par discussion, suppression et réinitialisation',async t=>{
  const {space,ctx,a,b}=await fixture(t);
  const first=await space.chat.send(a.id,a.projectId,null,'Démarrage');
  const ask=action=>space.chat.queue(a.id,'subscription',first.id,action);
  for (let i=0;i<10;i++) assert.ok((await ask(instruction(first,String(i)))).ok);
  assert.equal((await ask(instruction(first,'limite'))).error,'queueFull');
  assert.ok((await ask({type:'pause'})).ok);
  ctx.launches[0].resolve({answer:'ok',remote:randomUUID()});
  await space.whenIdle();
  assert.ok((await space.chat.change(a.id,first.id,null)).ok);
  assert.equal(space.chat.queued(),0);
  const other=await space.chat.send(b.id,b.projectId,null,'Autre');
  assert.ok((await space.chat.queue(b.id,'subscription',other.id,instruction(other,'jamais'))).ok);
  space.reset();
  await space.whenIdle();
  assert.equal(space.chat.queued(),0);
  assert.equal(ctx.launches.length,2);
});

test('file · deux profils parallèles, contrôle du compte avant chaque tour et protection du projet',async t=>{
  const {space,ctx,a,c}=await fixture(t);
  const x=await space.chat.send(a.id,a.projectId,null,'Codex');
  const y=await space.chat.send(c.id,c.projectId,null,'Claude');
  assert.ok((await space.chat.queue(a.id,'subscription',x.id,instruction(x,'suite Codex'))).ok);
  assert.ok((await space.chat.queue(c.id,'subscription',y.id,instruction(y,'suite Claude'))).ok);
  const history=()=>space.chat.history(c.id,y.id);
  const resume=()=>space.chat.queue(c.id,'subscription',y.id,{type:'resume'});
  ctx.account='compte différent';
  const remote=randomUUID();
  ctx.launches[1].resolve({answer:'Claude',remote});
  ctx.launches[0].resolve({answer:'Codex',remote:randomUUID()});
  await nextLaunch(ctx,3);
  assert.equal(ctx.launches[2].options.text,'suite Codex');
  ctx.launches[2].resolve({answer:'fin'});
  await space.whenIdle();
  assert.equal((await history()).blocked,'accountChanged');
  assert.equal((await resume()).error,'accountChanged');
  assert.equal(ctx.launches.length,3);
  ctx.account=null;
  assert.ok((await space.project(c.id,a.projectId)).ok);
  assert.equal((await resume()).error,'folder');
  assert.equal(ctx.launches.length,3);
  assert.ok((await space.project(c.id,c.projectId)).ok);
  assert.ok((await resume()).started);
  assert.equal(ctx.launches[3].options.remote,remote);
  assert.equal(ctx.launches[3].options.text,'suite Claude');
  ctx.launches[3].resolve({answer:'fin',remote});
  await space.whenIdle();
  assert.equal(space.chat.queued(),0);
});

test('file · le mode API reste distinct de l’abonnement et ne suit pas une nouvelle clé',async t=>{
  const {space,ctx,c}=await fixture(t);
  await space.chat.setKey(c.id,fakeKey);
  const first=await space.chat.send(c.id,c.projectId,null,'API',false,'api');
  assert.ok(first.ok);
  const add=instruction(first,'privé');
  assert.ok((await space.chat.queue(c.id,'api',first.id,add)).ok);
  assert.ok(!(await space.chat.queue(c.id,'subscription',first.id,add)).ok);
  assert.equal((await space.chat.history(c.id)).queue,null);
  assert.equal((await space.chat.queue(c.id,'api',first.id,{type:'pause'})).ok,true);
  ctx.launches[0].resolve({answer:'ok'});
  await space.whenIdle();
  assert.ok((await space.chat.setKey(c.id,fakeKey+'b')).ok);
  assert.equal(space.chat.queued(),0);
  assert.equal(ctx.launches.length,1);
});

test('sous-agents en parallèle, synthèse unique et historique privé',async t=>{
  const {space,ctx,a,b,make}=await fixture(t);
  const opts={mode:'chat',agents:['explore','tests'],files:[]};
  const send=agents=>space.chat.send(a.id,a.projectId,null,'Comparer',true,'subscription','gpt-test','high',{...opts,agents});
  for (const roles of [['constructor'],['tests','tests'],['arbitraire']]) assert.equal((await send(roles)).error,'invalid');
  const result=await send(opts.agents);
  assert.ok(result.ok);
  assert.equal(ctx.launches.length,2);
  for (const [i,job] of ctx.launches.entries()) {
    assert.ok(job.options.child && !job.options.remote && !job.options.edit && !job.options.relay);
    assert.equal(job.options.model,'gpt-test');
    assert.equal(job.options.effort,'high');
    job.resolve({answer:'Rapport '+i,tokens:8});
  }
  await new Promise(resolve=>setImmediate(resolve));
  const main=ctx.launches[2];
  assert.ok(main.options.edit && !main.options.child);
  for (const i of [0,1]) assert.ok(main.options.text.includes('Rapport '+i));
  main.resolve({answer:'Synthèse',tokens:21});
  await space.whenIdle();
  const fresh=make().chat;
  const [turn]=(await fresh.history(a.id,result.id)).turns;
  assert.equal(turn.tokens,37);
  assert.equal(turn.reports[1].text,'Rapport 1');
  assert.equal((await fresh.history(b.id,result.id)).ok,false);
  const again=await send(opts.agents);
  assert.ok(await space.chat.cancel(a.id,again.id,again.turnId));
  await space.whenIdle();
  assert.equal(ctx.launches.length,5);
  assert.equal((await space.chat.history(a.id,again.id)).turns[0].error,'cancelled');
});

test('options CLI temporaires pour les lecteurs et le relais approuvé',async()=>{
  const relay='http://127.0.0.1:8081/mcp/'+randomUUID();
  for (const tool of ['codex','claude']) {
    const ctx={tool,home:process.cwd(),remote:null,edit:false,source:'subscription'};
    const child=(await command({...ctx,child:true})).args;
    const enabled=(await command({...ctx,relay})).args;
    const normal=(await command(ctx)).args;
    const auto=(await command({...ctx,scheduled:true})).args;
    assert.ok(enabled.some(arg=>arg.includes(relay)));
    assert.ok(child.includes(tool==='codex'?'--ephemeral':'--no-session-persistence'));
    await assert.rejects(command({...ctx,relay:'https://remote.invalid/mcp'}));
    if(tool==='claude') {
      for (const args of [child,normal,auto]) assert.ok(args.includes('--safe-mode') && !args.includes('--mcp-config'));
      assert.ok(!enabled.includes('--safe-mode') && enabled.includes('--restricted') && enabled.includes('--strict-mcp-config'));
    } else {
      for (const args of [child,auto,enabled]) assert.ok(args.includes('--ignore-user-config') && args.includes('read-only'));
      assert.ok(!normal.includes('--ignore-user-config'));
    }
  }
});

test('tâches simultanées dans deux dossiers et refus de déléguer les droits du minuteur depuis le chat',async t=>{
  const {space,ctx,c,a}=await fixture(t);
  const {studio}=space.chat;
  ctx.time=Date.now();
  for (const p of [c,a]) {
    const spec={projectId:p.projectId,model:'',effort:'',frequency:'once',name:'Bilan',prompt:'Fais le point',next:ctx.time+10000};
    assert.ok((await studio.task(p.id,'add',spec)).ok);
  }
  ctx.accept=false;
  const injected=await space.chat.send(a.id,a.projectId,null,'Test',true,'subscription','','',{mode:'chat',files:[]},
    {task:{exe:process.execPath}});
  assert.equal(injected.error,'cancelled');
  ctx.time+=10000;
  await studio.tick();
  assert.equal(ctx.launches.length,2);
  assert.notEqual(ctx.launches[0].options.cwd,ctx.launches[1].options.cwd);
  for (const job of ctx.launches) job.resolve({answer:'Bilan'});
  await space.whenIdle();
  for (const p of [c,a]) assert.equal((await studio.get(p.id)).tasks[0].runs[0].status,'done');
});

test('planification privée, échéance unique et absence de doublon après relance',async t=>{
  const {space,ctx,c,d,make}=await fixture(t);
  const {studio}=space.chat;
  ctx.time=Date.now();
  const spec={projectId:c.projectId,model:'sonnet',effort:'high',frequency:'once',name:'Relecture',prompt:'Relis les tests',next:ctx.time+60000};
  ctx.accept=false;
  assert.equal((await studio.task(c.id,'add',spec)).error,'cancelled');
  ctx.accept=true;
  assert.ok((await studio.task(c.id,'add',spec)).ok);
  assert.deepEqual((await studio.get(d.id)).tasks,[]);
  assert.deepEqual((await studio.get(c.id,'api')).tasks,[]);
  const [task]=(await studio.get(c.id)).tasks;
  assert.equal((await studio.task(d.id,'run',{id:task.id})).error,'invalid');
  await studio.tick();
  assert.equal(ctx.launches.length,0);
  ctx.time=spec.next;
  ctx.accept=false;
  await Promise.all([studio.tick(),studio.tick()]);
  assert.equal(ctx.launches.length,1);
  const job=ctx.launches[0];
  assert.ok(!job.options.edit && !job.options.relay && !job.options.child);
  assert.equal(job.options.model,'sonnet');
  assert.equal(job.options.source,'subscription');
  job.resolve({answer:'Rien à signaler'});
  await space.whenIdle();
  const fresh=make().chat;
  await fresh.studio.tick();
  const [after]=(await fresh.studio.get(c.id)).tasks;
  assert.equal(after.enabled,false);
  assert.equal(after.runs[0].status,'done');
  assert.equal((await fresh.history(c.id,after.runs[0].threadId)).turns[0].answer,'Rien à signaler');
  assert.equal(ctx.launches.length,1);
});

test('automatisations suspendues, en retard et lancées manuellement',async t=>{
  const {space,ctx,a}=await fixture(t);
  const {studio}=space.chat;
  ctx.time=Date.now();
  const spec={projectId:a.projectId,name:'Routine',frequency:'daily',next:ctx.time+10000,prompt:'Bilan',model:'',effort:''};
  const get=async()=>(await studio.get(a.id)).tasks[0];
  assert.equal((await studio.task(a.id,'add',{...spec,next:0})).error,'schedule');
  assert.ok((await studio.task(a.id,'add',spec)).ok);
  const id=(await get()).id;
  const act=method=>studio.task(a.id,method,{id});
  ctx.time+=120000;
  await studio.tick();
  const next=await get();
  assert.equal(next.runs[0].status,'missed');
  assert.ok(next.next>ctx.time);
  assert.ok((await act('pause')).ok);
  ctx.time=next.next;
  await studio.tick();
  assert.equal(ctx.launches.length,0);
  assert.ok((await act('run')).ok);
  assert.equal((await act('remove')).error,'busy');
  ctx.launches[0].resolve({answer:'Fait'});
  await space.whenIdle();
  assert.equal((await get()).enabled,false);
  assert.ok((await act('resume')).ok);
  assert.ok((await get()).next>ctx.time);
  assert.ok((await act('remove')).ok);
  assert.equal(await get(),undefined);
});

test('isolation des fils, requêtes concurrentes et reprise avec identifiant natif', async t => {
  const {space,ctx,make,a,b} = await fixture(t);
  const chat = space.chat;
  const x = await chat.send(a.id,a.projectId,null,'question privée');
  const y = await chat.send(b.id,b.projectId,null,'question B');
  assert.ok(x.ok && y.ok);
  assert.notEqual(ctx.launches[0].options.home,ctx.launches[1].options.home);
  assert.equal((await chat.send(a.id,a.projectId,null,'doublon')).error,'busy');
  assert.equal((await space.archive(a.id,true)).error,'busy');
  assert.equal((await space.run(a.id,a.projectId,'start')).error,'busy');
  assert.equal(await chat.cancel(a.id,x.id,y.turnId),false);
  assert.equal(await chat.cancel(b.id,x.id,x.turnId),false);
  assert.ok(await chat.cancel(b.id,y.id,y.turnId));
  ctx.launches[0].update({answer:'partiel'});
  assert.equal((await chat.history(a.id,x.id)).turns[0].answer,'partiel');
  const remote = randomUUID();
  ctx.launches[0].resolve({remote,answer:'texte réponse'});
  await space.whenIdle();
  assert.ok(space.isIdle());
  const second = make();
  const read = await second.chat.history(a.id,x.id);
  assert.equal(read.turns[0].answer,'texte réponse');
  assert.ok(!JSON.stringify(read).includes(remote));
  assert.equal((await second.chat.history(b.id,y.id)).turns[0].error,'cancelled');
  assert.equal((await second.chat.history(b.id,x.id)).ok,false);
  assert.equal((await second.chat.send(b.id,b.projectId,x.id,'attaque')).ok,false);
  assert.equal((await second.chat.change(b.id,x.id,null)).ok,false);
  assert.equal((await second.chat.send(a.id,b.projectId,x.id,'autre')).ok,false);
  assert.equal((await second.chat.send(a.id,a.projectId,remote,'autre')).ok,false);
  assert.equal((await second.chat.send(a.id,a.projectId,x.id,'suite')).ok,true);
  assert.equal(ctx.launches.at(-1).options.remote,remote);
  second.reset();
  await second.whenIdle();
  assert.equal((await second.chat.change(a.id,x.id,'Nouveau titre')).ok,true);
  assert.equal((await second.chat.history(a.id)).threads[0].title,'Nouveau titre');
  assert.equal((await second.chat.change(a.id,x.id,null)).ok,true);
  assert.equal((await second.chat.history(a.id)).threads.length,0);
});

test('refus des archives interverties et protection du fichier illisible', async t => {
  const {space,ctx,a,b} = await fixture(t);
  const x = await space.chat.send(a.id,a.projectId,null,'confidentiel');
  ctx.launches[0].resolve({remote:randomUUID(),answer:'réponse'});
  await space.whenIdle();
  const file = p => path.join(ctx.root,'code-chat-'+p.id+'.dat');
  const raw = fs.readFileSync(file(a),'utf8');
  assert.ok(!raw.includes('confidentiel'));
  fs.copyFileSync(file(a),file(b));
  assert.equal((await space.chat.history(b.id,x.id)).error,'unreadable');
  assert.equal((await space.chat.send(b.id,b.projectId,null,'test')).error,'unreadable');
  assert.equal(fs.readFileSync(file(b),'utf8'),raw);
});

test('consentement, mode de paiement, portée du dossier et plafond de saisie', async t => {
  const {space,ctx,a,b,c} = await fixture(t);
  const send = (p,edit=false) => space.chat.send(p.id,p.projectId,null,'Bonjour',edit,p.tool === 'claude' ? 'api' : 'subscription');
  for (const status of ['signedOut','other','unknown']) {
    ctx.status = status;
    assert.equal((await send(a)).error,status);
  }
  ctx.status = 'subscription';
  ctx.accept = false;
  assert.equal((await send(a)).error,'cancelled');
  assert.ok(!(await send(a,'edit')).ok);
  for (const invalid of ['',null,' ','x'.repeat(32001),'\0']) assert.ok(!(await space.chat.send(a.id,a.projectId,null,invalid)).ok);
  assert.equal((await send(c)).error,'apiKey');
  assert.ok(!(await space.chat.setKey(a.id,fakeKey)).ok);
  assert.ok(!(await space.chat.setKey(c.id,'sk-ant-oat01-' + 'a'.repeat(50))).ok);
  assert.ok((await space.chat.setKey(c.id,fakeKey)).ok);
  assert.ok(!JSON.stringify(await space.chat.history(c.id,null,'api')).includes(fakeKey));
  assert.equal(ctx.launches.length,0);
  ctx.accept = true;
  await space.project(b.id,a.projectId);
  b.projectId = a.projectId;
  assert.ok((await send(a)).ok);
  assert.equal((await send(b)).error,'busy');
  assert.equal(ctx.launches[0].options.apiKey,undefined);
  assert.ok((await send(c)).ok);
  assert.equal(ctx.launches[1].options.apiKey,fakeKey);
  space.reset();
  await space.whenIdle();
  assert.equal((await send(c)).error,'apiKey');
});

test('mode API Claude limité à une clé explicite, sans shell ni jeton de session', async () => {
  const ctx = { tool:'claude', source:'api', home:'x', text:'mon texte', edit:false, remote:randomUUID(), apiKey:fakeKey };
  const {args,env} = await command(ctx);
  assert.ok(args.includes('--bare'));
  assert.ok(args.includes('Read,Glob,Grep'));
  assert.ok(args.includes(ctx.remote));
  assert.ok(!args.join(' ').includes(fakeKey));
  assert.ok(!args.join(' ').includes(ctx.text));
  assert.equal(env.ANTHROPIC_API_KEY,fakeKey);
  assert.equal(env.CLAUDE_CONFIG_DIR,ctx.home);
  assert.equal(validKey('sk-ant-oat01-'+'a'.repeat(40)),false);
  await assert.rejects(command({...ctx,apiKey:undefined}));
  await assert.rejects(command({...ctx,source:'subscription'}));
  await assert.rejects(command({...ctx,source:'automatic'}));
  await assert.rejects(command({...ctx,remote:'--continue'}));
});

test('Claude Pro par défaut, deux abonnements, reprise et isolement du mode API', async t => {
  const {space,ctx,make,a,c,d} = await fixture(t);
  const {chat} = space;
  assert.ok((await chat.setKey(c.id,fakeKey)).ok);
  const x = await chat.send(c.id,c.projectId,null,'Bonjour C');
  const y = await chat.send(d.id,d.projectId,null,'Bonjour D');
  assert.ok(x.ok && y.ok);
  const [one,two] = ctx.launches;
  assert.notEqual(one.options.home,two.options.home);
  for (const {options} of [one,two]) {
    assert.equal(options.apiKey,undefined);
    assert.equal(options.source,'subscription');
    const {args,env} = await command(options);
    assert.equal(env.CLAUDE_CONFIG_DIR,options.home);
    assert.deepEqual(Object.fromEntries(Object.entries(env).filter(([k])=>/^ANTHROPIC_|^CLAUDE_CODE_/i.test(k))),
      {CLAUDE_CODE_ENABLE_TASKS:'0',CLAUDE_CODE_ENABLE_TODO_TOOLS:'1'});
    assert.ok(!args.includes('--bare') && !args.includes(options.text));
    for (const flag of ['--print','--safe-mode','--restricted','--strict-mcp-config','--disable-slash-commands','--include-partial-messages']) assert.ok(args.includes(flag));
  }
  assert.equal((await chat.history(c.id,null,'api')).active,null);
  assert.equal((await chat.history(c.id)).hasKey,false);
  const remote = randomUUID();
  one.resolve({remote,answer:'texte C'});
  two.resolve({remote:randomUUID(),answer:'texte D'});
  await space.whenIdle();
  for (const [profile,source] of [[d,'subscription'],[c,'api'],[c,'other'],[a,'api']]) {
    assert.equal((await chat.history(profile.id,x.id,source)).error,'invalid');
    assert.equal((await chat.change(profile.id,x.id,null,source)).error,'invalid');
    assert.equal((await chat.send(profile.id,profile.projectId,x.id,'attaque',false,source)).error,'invalid');
  }
  assert.ok((await chat.send(c.id,c.projectId,null,'API',false,'api')).ok);
  assert.equal(ctx.calls,3);
  assert.equal(ctx.launches.at(-1).options.apiKey,fakeKey);
  ctx.launches.at(-1).resolve({remote:randomUUID(),answer:'autre réponse'});
  await space.whenIdle();
  assert.equal((await chat.history(c.id,null,'api')).threads[0].title,'API');
  const restarted = make();
  assert.equal((await restarted.chat.history(c.id,x.id)).turns[0].answer,'texte C');
  assert.equal((await restarted.chat.history(d.id,y.id)).turns[0].answer,'texte D');
  assert.equal((await restarted.chat.history(c.id,null,'api')).hasKey,false);
  assert.ok((await restarted.chat.send(c.id,c.projectId,x.id,'suite')).ok);
  assert.equal(ctx.launches.at(-1).options.remote,remote);
  restarted.reset();
  await restarted.whenIdle();
});

test('Claude refuse une autre identité, une déconnexion et tout repli sur la clé déjà présente', async t => {
  const {space,ctx,c} = await fixture(t);
  const {chat} = space;
  const x = await chat.send(c.id,c.projectId,null,'Projet privé');
  ctx.launches[0].resolve({remote:randomUUID(),answer:'réponse privée'});
  await space.whenIdle();
  await chat.setKey(c.id,fakeKey);
  for (const reason of ['signedOut','other','unknown','accountChanged']) {
    ctx.status = reason === 'accountChanged' ? 'subscription' : reason;
    ctx.account = 'autre compte';
    assert.equal((await chat.send(c.id,c.projectId,x.id,'suite')).error,reason);
    const result = await chat.history(c.id,x.id);
    assert.equal(result.blocked,reason);
    assert.deepEqual(result.threads,[]);
    assert.deepEqual(result.turns,[]);
    assert.equal((await chat.change(c.id,x.id,null)).error,reason);
  }
  assert.equal(ctx.launches.length,1);
  ctx.account = null;
  await space.check(c.id);
  assert.equal((await chat.history(c.id,x.id)).turns[0].answer,'réponse privée');
  const file = path.join(ctx.root,'code-chat-'+c.id+'-claude.dat');
  assert.ok(!fs.readFileSync(file,'utf8').includes('Projet privé'));
  fs.copyFileSync(file,path.join(ctx.root,'code-chat-'+c.id+'.dat'));
  assert.equal((await chat.history(c.id,null,'api')).error,'unreadable');
});

test('Claude vérifie la connexion native du répertoire réservé et ne divulgue pas l’identité', async () => {
  const tools = require('../../code-tools');
  const home = path.resolve('profile');
  const ctx = {tool:'claude',exe:'claude.exe',home,neutral:path.resolve('neutral')};
  const check = changes => tools.claudeSession(ctx,async (exe,args,opts) => {
    assert.equal(exe,ctx.exe);
    assert.deepEqual(args,[...tools.claudeSubscriptionOptions(),'auth','status']);
    assert.equal(opts.cwd,ctx.neutral);
    assert.equal(opts.env.CLAUDE_CONFIG_DIR,home);
    assert.equal(opts.windowsHide,true);
    return {stdout:JSON.stringify({loggedIn:true,authMethod:'claude.ai',apiProvider:'firstParty',
      email:'alpha@example.org',configDirectory:home,projectsDirectory:path.join(home,'projects'),...changes})};
  });
  const result = await check({});
  assert.equal(result.auth,'subscription');
  assert.equal(result.hint,'alp…@example.org');
  assert.match(result.account,/^[a-f0-9]{64}$/);
  assert.ok(!JSON.stringify(result).includes('alpha'));
  assert.notEqual((await check({email:'beta@example.org'})).account,result.account);
  assert.equal((await check({authMethod:'api_key'})).auth,'other');
  assert.equal((await check({apiProvider:'bedrock'})).auth,'other');
  assert.equal((await check({configDirectory:path.resolve('other')})).auth,'unknown');
  assert.equal((await check({projectsDirectory:path.resolve('shared')})).auth,'unknown');
});

test('import Web lié au profil, sans reprise implicite et sans doublon au second import', async t => {
  const {space,ctx,c,d,make} = await fixture(t);
  const {chat} = space;
  const dir = path.join(path.dirname(ctx.root),'Export');
  fs.mkdirSync(dir);
  ctx.paths = [path.join(dir,'conversations.json')];
  const file = {uuid:randomUUID(),name:'Conversation Web',updated_at:'2026-01-03T02:03:00Z',
    chat_messages:[{sender:'human',text:'Question'},{sender:'assistant',content:[{type:'thinking',text:'privé'},{type:'text',text:'Bonjour !'}]}]};
  const write = () => fs.writeFileSync(ctx.paths[0],JSON.stringify([file]));
  write();
  const preview = await chat.preview(c.id,'web');
  assert.equal(preview.rows.length,1);
  assert.ok(!JSON.stringify(preview).includes(file.uuid));
  const selection = [preview.rows[0].token];
  assert.equal((await chat.applyImport(d.id,preview.ticket,selection)).error,'invalid');
  assert.equal((await chat.applyImport(c.id,preview.ticket,[randomUUID()])).error,'invalid');
  const {first} = await chat.applyImport(c.id,preview.ticket,selection);
  const history = await chat.history(c.id,first);
  assert.equal(history.turns[0].answer,'Bonjour !');
  assert.equal((await chat.history(d.id)).threads.length,0);
  assert.equal((await chat.history(c.id,null,'api')).threads.length,0);
  assert.equal((await chat.send(c.id,c.projectId,first,'Envoyer')).error,'invalid');
  assert.equal((await chat.preview(c.id,'web')).unchanged,1);
  file.chat_messages.push({sender:'human',text:'Suite'},{sender:'assistant',text:'Réponse'});
  write();
  const update = await chat.preview(c.id,'web');
  assert.equal(update.rows[0].change,true);
  assert.ok((await chat.applyImport(c.id,update.ticket,[update.rows[0].token])).ok);
  const second = await make().chat.history(c.id,first);
  assert.equal(second.threads.length,1);
  assert.equal(second.turns[1].answer,'Réponse');
  assert.equal(ctx.launches.length,0);
  const fork=native=>chat.branch(c.id,'subscription',first,second.turns[1].id,'after','Branche Web',native);
  assert.equal((await fork(true)).error,'branchChanged');
  const draft=await fork(false);
  assert.ok(draft.ok);
  assert.equal(ctx.launches.length,0);
  const sent=await chat.send(c.id,c.projectId,draft.id,'Continue');
  assert.ok(sent.ok);
  const {options,resolve}=ctx.launches[0];
  assert.ok(!options.remote && !options.forkFrom && !options.text.includes(file.uuid));
  assert.match(options.text,/Bonjour !/);
  assert.match(options.text,/Réponse/);
  resolve({answer:'Suite proposée',remote:randomUUID()});
  await space.whenIdle();
  const next = await chat.preview(c.id,'web');
  space.reset();
  assert.equal((await chat.applyImport(c.id,next.ticket,[])).error,'invalid');
});

test('reprise native limitée au projet et au profil, copie externe sans identifiant de session', async t => {
  const {space,ctx,c,d} = await fixture(t);
  const {chat} = space;
  const remote = randomUUID();
  const dir = path.join(ctx.root,'code-profiles',c.id,'config','projects','projet');
  fs.mkdirSync(dir,{recursive:true});
  const source = path.join(dir,remote+'.jsonl');
  function content(cwd) {
    return ['user','assistant'].map(role=>JSON.stringify({sessionId:remote,cwd,type:role,message:{role,content:role}})).join('\n');
  }
  fs.writeFileSync(source,content(ctx.folder));
  assert.equal((await chat.preview(c.id,'profile')).rows.length,0);
  fs.writeFileSync(source,content(path.join(path.dirname(ctx.root),'C')));
  const preview = await chat.preview(c.id,'profile');
  assert.equal(preview.rows.length,1);
  const { first } = await chat.applyImport(c.id,preview.ticket,[preview.rows[0].token]);
  assert.equal((await chat.preview(c.id,'profile')).unchanged,1);
  assert.equal((await chat.preview(d.id,'profile')).rows.length,0);
  const dir2 = path.join(path.dirname(ctx.root),'local');
  fs.mkdirSync(dir2);
  fs.copyFileSync(source,path.join(dir2,remote+'.jsonl'));
  ctx.paths = [dir2];
  const pc = await chat.preview(d.id,'pc');
  const copy = await chat.applyImport(d.id,pc.ticket,[pc.rows[0].token]);
  assert.equal((await chat.send(d.id,d.projectId,copy.first,'suite')).error,'invalid');
  assert.ok((await chat.send(c.id,c.projectId,first,'suite')).ok);
  assert.equal(ctx.launches[0].options.remote,remote);
  space.reset();
  await space.whenIdle();
});

test('compteurs privés par profil, cache invalidé à la déconnexion', async t => {
  const {space,ctx,c,d} = await fixture(t);
  ctx.first = c.id;
  const {chat} = space;
  assert.equal((await chat.usage(c.id)).rows[0].percent,76);
  assert.equal((await chat.usage(c.id)).rows[0].percent,76);
  assert.equal((await chat.usage(d.id)).rows[0].percent,4);
  assert.equal(ctx.calls,2);
  ctx.status = 'signedOut';
  chat.clear(c.id);
  assert.equal((await chat.usage(c.id)).error,'signedOut');
  assert.equal(ctx.calls,2);
});

test('dossier suivi par un seul compte, ajout, prolongement, suppression et arrêt du suivi', async t => {
  const {space,ctx,c,d,make} = await fixture(t);
  const dir = path.join(path.dirname(ctx.root),'sessions');
  fs.mkdirSync(dir);
  ctx.paths = [dir];
  const remote = randomUUID();
  const file = path.join(dir,remote+'.jsonl');
  const write = (type,content) => fs.appendFileSync(file,JSON.stringify({sessionId:remote,type,message:{role:type,content}})+'\n');
  write('user','Question');
  ctx.accept = false;
  assert.equal((await space.watchFolder(c.id,true)).error,'cancelled');
  assert.equal((await space.chat.history(c.id)).threads.length,0);
  ctx.accept = true;
  assert.ok((await space.watchFolder(c.id,true)).ok);
  assert.equal((await space.watchFolder(d.id,true)).error,'linked');
  assert.equal((await space.chat.history(d.id)).threads.length,0);
  const first = (await space.chat.history(c.id)).threads[0];
  assert.equal(first.title,'Question');
  assert.ok((await space.chat.favorite(c.id,first.id)).ok);
  write('assistant','Réponse');
  const second = make();
  const result = await second.chat.history(c.id,first.id);
  assert.equal(result.turns[0].answer,'Réponse');
  assert.ok(result.threads[0].favorite);
  write('user','Deuxième question');
  write('assistant','Suite');
  await second.list(true);
  assert.equal((await second.chat.history(c.id,first.id)).turns.length,2);
  assert.ok((await second.chat.change(c.id,first.id,null)).ok);
  assert.equal((await make().chat.history(c.id)).threads.length,0);
  assert.ok((await second.watchFolder(c.id,false)).ok);
  const other = randomUUID();
  fs.writeFileSync(path.join(dir,other+'.jsonl'),fs.readFileSync(file,'utf8').replaceAll(remote,other));
  assert.equal((await make().chat.history(c.id)).threads.length,0);
  assert.equal(ctx.launches.length,0);
});

test('Direct · isoler le compte, la source, le fil et le tour entre deux demandes de validation',async t=>{
  const {space,ctx,c,d}=await fixture(t);
  const {chat}=space;
  const start=await chat.send(c.id,c.projectId,null,'Objectif',true,'subscription','','',{mode:'chat',files:[],interactive:true});
  const job=ctx.launches[0],ticket=randomUUID(),calls=[];
  job.steer=text=>{calls.push(text);return {ok:true};};
  job.decide=(id,allow)=>{calls.push([id,allow]);return true;};
  job.update({live:true,permissions:[{id:ticket,detail:'Commande'}],actions:[],answer:''});
  const args=[c.id,'subscription',start.id,start.turnId];
  for (const [index,value] of [d.id,'api',randomUUID(),randomUUID()].entries()) {
    const invalid=[...args];
    invalid[index]=value;
    assert.equal(chat.decide(...invalid,ticket,true),false);
    assert.equal(chat.steer(...invalid,'Action').error,'liveUnavailable');
  }
  assert.equal(chat.decide(...args,randomUUID(),true),false);
  assert.deepEqual(calls,[]);
  assert.ok(chat.decide(...args,ticket,false));
  job.update({live:true,permissions:[],answer:''});
  assert.ok(chat.steer(...args,'Précision').ok);
  assert.deepEqual(calls,[[ticket,false],'Précision']);
  chat.cancel(c.id,start.id,start.turnId);
  assert.equal(chat.steer(...args,'Action').error,'liveUnavailable');
  await space.whenIdle();
});
test('Direct · synchronisation du journal après une précision sans doublon',async t=>{
  const {space,ctx,a,make}=await fixture(t);
  const main=await space.chat.send(a.id,a.projectId,null,'Question initiale');
  const remote=randomUUID();
  ctx.launches[0].resolve({remote,answer:'Réponse',directions:[{text:'Précision',state:'received'}]});
  await space.whenIdle();
  const dir=path.join(ctx.root,'code-profiles',a.id,'config','sessions','2026','12','13');
  fs.mkdirSync(dir,{recursive:true});
  const messages=[['user','Question initiale'],['user','Précision'],['assistant','Réponse'],['user','Suite depuis le terminal'],['assistant','Suite']];
  const lines=[{type:'session_meta',payload:{id:remote,cwd:path.join(path.dirname(ctx.root),'A')}},
    ...messages.map(([role,content])=>({type:'response_item',payload:{type:'message',role,content}}))];
  fs.writeFileSync(path.join(dir,'rollout-test-'+remote+'.jsonl'),lines.map(x=>JSON.stringify(x)).join('\n'));
  const state=await make().chat.history(a.id,main.id);
  assert.deepEqual(state.turns.map(m=>m.question),['Question initiale','Suite depuis le terminal']);
  assert.equal(state.turns[0].directions[0].text,'Précision');
});
test('synchronisation automatique native après suppression et réimport volontaire', async t => {
  const {space,ctx,a,b,make} = await fixture(t);
  const remote = randomUUID();
  const dir = path.join(ctx.root,'code-profiles',a.id,'config','sessions','2026','12','13');
  fs.mkdirSync(dir,{recursive:true});
  const source = path.join(dir,'rollout-test-'+remote+'.jsonl');
  const lines = [{type:'session_meta',payload:{id:remote,cwd:path.join(path.dirname(ctx.root),'A')}},
    {type:'response_item',payload:{type:'message',role:'user',content:'Question locale'}}];
  fs.writeFileSync(source,lines.map(x=>JSON.stringify(x)).join('\n'));
  const item = (await space.chat.history(a.id)).threads[0];
  assert.equal(item.title,'Question locale');
  assert.equal((await space.chat.history(b.id)).threads.length,0);
  assert.ok((await space.chat.change(a.id,item.id,null)).ok);
  const restarted = make();
  assert.equal((await restarted.chat.history(a.id)).threads.length,0);
  const preview = await restarted.chat.preview(a.id,'profile');
  assert.ok((await restarted.chat.applyImport(a.id,preview.ticket,[preview.rows[0].token])).ok);
  assert.equal((await make().chat.history(a.id)).threads.length,1);
});

test('choix validé par profil et mode, sauvegardé par discussion et rappelé à la reprise', async t => {
  const {space,ctx,c,d,a,make} = await fixture(t);
  const {chat} = space;
  ctx.limited = d.id;
  const send = (p,model,source='subscription') => chat.send(p.id,p.projectId,null,'Bonjour',false,source,model);
  assert.equal((await chat.models(a.id,'api')).error,'invalid');
  assert.deepEqual((await chat.models(c.id)).options.map(m=>m.id),['opus','sonnet']);
  await chat.models(c.id);
  assert.equal(ctx.probes,1);
  assert.equal((await send(d,'sonnet')).error,'model');
  assert.equal((await send(a,'opus')).error,'model');
  await chat.setKey(c.id,fakeKey);
  assert.equal((await send(c,'sonnet','api')).error,'model');
  for (const bad of [false,null,{},'--help','opus\n','unknown','haiku']) {
    assert.equal((await send(c,bad)).error,'model');
  }
  assert.equal(ctx.launches.length,0);
  assert.equal(ctx.calls,0);
  const first = await send(c,'sonnet');
  const remote = randomUUID();
  assert.equal(ctx.launches[0].options.model,'sonnet');
  assert.equal((await chat.setModel(c.id,first.id,'subscription','opus')).error,'busy');
  ctx.launches[0].resolve({remote,answer:'réponse',usedModel:'claude-sonnet-test'});
  await space.whenIdle();
  assert.equal((await chat.setModel(d.id,first.id,'subscription','opus')).error,'invalid');
  assert.equal((await chat.setModel(c.id,first.id,'subscription','haiku')).error,'model');
  assert.ok((await chat.setModel(c.id,first.id,'subscription','opus')).ok);
  const second = make();
  const previous = await second.chat.history(c.id,first.id);
  assert.equal(previous.model,'opus');
  assert.equal(previous.turns[0].model,'sonnet');
  assert.equal(previous.turns[0].modelLabel,'Sonnet');
  assert.equal(previous.turns[0].usedModel,'claude-sonnet-test');
  assert.ok((await second.chat.send(c.id,c.projectId,first.id,'suite')).ok);
  assert.equal(ctx.launches.at(-1).options.model,'opus');
  assert.equal(ctx.launches.at(-1).options.remote,remote);
  second.reset();
  await second.whenIdle();
  ctx.noModels = true;
  assert.equal((await second.chat.send(c.id,c.projectId,first.id,'suite')).error,'model');
  assert.ok((await second.chat.setModel(c.id,first.id,'subscription','')).ok);
  assert.ok((await second.chat.send(c.id,c.projectId,first.id,'suite')).ok);
  assert.equal(ctx.launches.at(-1).options.model,'');
  second.reset();
  await second.whenIdle();
});

test('raisonnement propre au profil, au fil et au mode, y compris à la reprise sans nouveau réglage', async t => {
  const {space,ctx,c,d,a,make} = await fixture(t);
  const {chat} = space;
  ctx.limited = d.id;
  const send = (p,model,effort,source='subscription') => chat.send(p.id,p.projectId,null,'Bonjour',false,source,model,effort);
  await chat.setKey(c.id,fakeKey);
  for (const invalid of [null,false,{},'--help','low\n','ultra','max']) {
    assert.equal((await send(c,'sonnet',invalid)).error,'effort');
  }
  assert.equal((await send(c,'haiku','high','api')).error,'effort');
  assert.equal((await send(d,'opus','max')).error,'effort');
  assert.equal((await send(a,'','xhigh')).error,'effort');
  assert.equal(ctx.launches.length,0);
  assert.equal(ctx.calls,0);
  const first = await send(c,'opus','max');
  assert.equal(ctx.launches[0].options.effort,'max');
  const remote = randomUUID();
  ctx.launches[0].resolve({remote,answer:'Une réponse'});
  await space.whenIdle();
  const other = await send(c,'','low');
  assert.equal(ctx.launches[1].options.effort,'low');
  ctx.launches[1].resolve({remote:randomUUID(),answer:'Autre réponse'});
  await space.whenIdle();
  assert.equal((await chat.setModel(c.id,first.id,'subscription','sonnet','max')).error,'effort');
  assert.equal((await chat.history(c.id,first.id)).model,'opus');
  assert.ok((await chat.setModel(c.id,first.id,'subscription','sonnet','high')).ok);
  const restarted = make();
  const saved = await restarted.chat.history(c.id,first.id);
  assert.equal(saved.effort,'high');
  assert.equal(saved.turns[0].effort,'max');
  assert.equal((await restarted.chat.history(c.id,other.id)).effort,'low');
  assert.ok((await restarted.chat.send(c.id,c.projectId,first.id,'suite')).ok);
  assert.equal(ctx.launches[2].options.effort,'high');
  assert.equal(ctx.launches[2].options.remote,remote);
  ctx.launches[2].resolve({remote,answer:'Encore'});
  await restarted.whenIdle();
  assert.ok((await restarted.chat.setModel(c.id,first.id,'subscription','sonnet','')).ok);
  assert.equal((await restarted.chat.history(c.id,first.id)).effort,'');
});

test('les deux CLI reçoivent uniquement le niveau choisi, en création et en reprise',async () => {
  for (const tool of ['codex','claude']) for (const remote of [null,randomUUID()]) {
    const ctx = {tool,home:'local',exe:'program',remote,source:'subscription',edit:false};
    const {args} = await command({...ctx,effort:'xhigh'});
    const flag = tool === 'codex' ? '-c' : '--effort';
    assert.equal(args.filter(x=>x===flag).length,1);
    assert.equal(args[args.indexOf(flag)+1],tool === 'codex' ? 'model_reasoning_effort="xhigh"' : 'xhigh');
    assert.ok(!(await command({...ctx,effort:''})).args.includes(flag));
    await assert.rejects(command({...ctx,effort:'high --help'}),/effort/);
  }
});

test('les pièces jointes restent dans leur profil et sont soumises à confirmation à chaque envoi',async t=>{
  const {space,ctx,a,b} = await fixture(t);
  const chat = space.chat;
  const dir = (await space.list()).projects.find(x=>x.id===a.projectId).dir;
  fs.writeFileSync(path.join(dir,'exemple.js'),'CONTENU_DU_FICHIER');
  assert.equal((await chat.files(b.id,a.projectId)).error,'invalid');
  assert.deepEqual((await chat.files(a.id,a.projectId)).names,['exemple.js']);
  const ask = (thread,options,edit=false)=>chat.send(a.id,a.projectId,thread,'Explique',edit,'subscription','','',options);
  const plan = {mode:'plan',files:['exemple.js']};
  assert.equal((await ask(null,plan,true)).error,'invalid');
  assert.equal((await ask(null,{...plan,files:['../exemple.js']})).error,'invalid');
  assert.equal((await ask(null,{...plan,files:['absent.js']})).error,'attachment');
  assert.equal(ctx.launches.length,0);
  const first = await ask(null,plan);
  assert.ok(first.ok);
  assert.ok(ctx.launches[0].options.text.includes('CONTENU_DU_FICHIER'));
  assert.equal(ctx.launches[0].options.edit,false);
  ctx.launches[0].resolve({answer:'Étapes',remote:randomUUID(),actions:[{kind:'read',state:'done',file:'exemple.js'}]});
  await space.whenIdle();
  const saved = await chat.history(a.id,first.id);
  assert.ok(!JSON.stringify(saved).includes('CONTENU_DU_FICHIER'));
  assert.deepEqual(saved.turns[0].files,['exemple.js']);
  assert.equal(saved.turns[0].mode,'plan');
  assert.equal(saved.turns[0].actions[0].state,'done');
  ctx.accept = false;
  assert.equal((await ask(first.id,plan)).error,'cancelled');
  assert.equal(ctx.calls,2);
  assert.equal(ctx.launches.length,1);
});

test('option --model explicite et unique avec ou sans reprise',async () => {
  const ctx = {tool:'claude',source:'subscription',home:'local',edit:false,remote:null};
  for (const remote of [null,randomUUID()]) {
    const {args} = await command({...ctx,remote,model:'sonnet'});
    assert.equal(args.filter(x=>x==='--model').length,1);
    assert.equal(args[args.indexOf('--model')+1],'sonnet');
    assert.equal(args.includes('--resume'),!!remote);
  }
  assert.equal((await command(ctx)).args.includes('--model'),false);
  await assert.rejects(command({...ctx,model:'--version'}));
  await assert.rejects(command({...ctx,model:'claude;cmd'}));
});

test('flux JSONL découpé, UTF-8, résultat final et refus de changement de fil', async () => {
  const remote = randomUUID();
  async function simulate(thread) {
    const ctx = {tool:'codex', exe:'test', cwd:'dir', text:'question', remote};
    const prepare = async () => ({args:['-'],env:{}});
    const spawn = (_exe,args,opts) => {
      assert.equal(opts.shell,false);
      const child = Object.assign(new EventEmitter(),{ exitCode:null,stdin:new PassThrough(),stdout:new PassThrough(),stderr:new PassThrough() });
      child.kill = () => { child.killed = true; };
      child.stdin.once('data',data => {
        assert.equal(data.toString(),'question');
        const stream = [{type:'thread.started',thread_id:thread},
          {type:'item.completed',item:{type:'command_execution',aggregated_output:'secret'}},
          {type:'item.completed',item:{type:'agent_message',text:'prêt 🐈'}},{type:'turn.completed'}].map(e=>JSON.stringify(e)).join('\n');
        for (const byte of Buffer.from(stream)) child.stdout.write(Buffer.from([byte]));
        child.emit('close',0);
      });
      return child;
    };
    return runChat(ctx,()=>{},spawn,prepare).done;
  }
  assert.deepEqual(await simulate(remote),{remote,error:null,answer:'prêt 🐈'});
  assert.equal((await simulate(randomUUID())).error,'missingThread');
});
