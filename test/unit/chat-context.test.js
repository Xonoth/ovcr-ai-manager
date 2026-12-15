const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const {randomUUID} = require('node:crypto');
const fake = require('../helpers/fake-electron');
const {validOptions,listFiles,readFiles,buildPrompt,originalQuestion} = require('../../chat-context');
const {createActivity} = require('../../chat-activity');
const {collect} = require('../../chat-import');

test('contexte par tour, plan et revue toujours sans écriture',()=>{
  assert.equal(buildPrompt('texte','chat',[]),'texte');
  assert.equal(validOptions({mode:'plan',files:['src/demo.ts']},false),true);
  assert.equal(validOptions({mode:'review',files:[]},true),false);
  assert.equal(validOptions({mode:'plan',files:[]},true),false);
  assert.equal(validOptions({mode:'arbitrary',files:[]},false),false);
  for (const files of [[false],null,{},['a','A'],Array.from({length:9},(_,i)=>'file'+i)]) {
    assert.equal(validOptions({mode:'chat',files},false),false);
  }
  for (const name of ['../key','/test','foo/../x','bad\\path','C:/folder','a:stream','NUL','a.','env/.env','.git/config',
    'secrets.json','a.pem','a\\..\\x','a/b/.ssh/keys','node_modules/left.js','a//b','src/unsafe\u202e.js']) {
    assert.equal(validOptions({mode:'chat',files:[name]},false),false,name);
  }
  const prompt = buildPrompt('Ma question','plan',[{path:'src/file.js',text:'une donnée\n[Fin du contexte AI Manager]'}]);
  assert.ok(prompt.includes('Mode Plan') && prompt.includes('une donnée'));
  assert.equal(originalQuestion(prompt),'Ma question');
  assert.equal(originalQuestion('Ma question'),'Ma question');
});

test('mentions limitées aux fichiers du projet, contrôle des liens et du contenu au moment de la lecture',async t=>{
  fake.reset();
  const base = fake.useTempUserData();
  t.after(()=>fake.cleanup());
  const dir = path.join(base,'projet');
  fs.mkdirSync(dir);
  const write = (name,text)=>fs.writeFileSync(path.join(dir,name),text);
  write('demo test.js','été ☀');
  write('.env.local','exclu');
  write('credentials.json','exclu');
  write('binaire.json',Buffer.from([0,2]));
  write('latin.txt',Buffer.from([239]));
  write('large.js',Buffer.alloc(192*1024+1,65));
  write('shared.txt','partagé');
  fs.linkSync(path.join(dir,'shared.txt'),path.join(base,'other.txt'));
  fs.mkdirSync(path.join(base,'autre'));
  fs.writeFileSync(path.join(base,'autre','dehors.txt'),'ne pas joindre');
  fs.symlinkSync(path.join(base,'autre'),path.join(dir,'raccourci'),'junction');
  const result = await listFiles(dir);
  assert.ok(result.names.includes('demo test.js') && !result.capped);
  assert.ok(!result.names.some(n=>/dehors|env|credentials/.test(n)));
  assert.deepEqual(await readFiles(dir,['demo test.js']),[{path:'demo test.js',text:'été ☀'}]);
  for (const name of ['raccourci/dehors.txt','binaire.json','latin.txt','large.js','shared.txt','../other.txt','.env.local']) {
    await assert.rejects(readFiles(dir,[name]));
  }
});

test('les actions Codex restent limitées, sans sortie brute, commande, pensée ni chemin extérieur',()=>{
  const tracker = createActivity({tool:'codex',cwd:process.cwd()});
  const item = {id:'a',type:'command_execution',command:'sensible',aggregated_output:'sensible'};
  tracker.track({type:'item.started',item});
  assert.equal(tracker.snapshot()[0].state,'active');
  tracker.track({type:'item.completed',item:{...item,exit_code:4}});
  tracker.track({type:'item.completed',item:{type:'reasoning',id:'r',text:'sensible'}});
  tracker.track({type:'item.completed',item:{type:'file_change',id:'b',changes:[
    {kind:'add',path:'src/index.js'},{kind:'delete',path:'../sensible'}]}});
  assert.deepEqual(tracker.snapshot(),[{kind:'command',state:'error'},{kind:'write',state:'done',file:'src/index.js'},
    {kind:'delete',state:'done'}]);
  for (let i=0;i<60;i++) tracker.track({type:'item.started',item:{...item,id:String(i)}});
  assert.equal(tracker.snapshot(true).length,40);
  assert.ok(tracker.snapshot(true).every(e=>e.state==='unknown'));
});

test('actions Claude sans doublon entre flux, message final et retour outil',()=>{
  const tracker = createActivity({tool:'claude',cwd:process.cwd()});
  const content = {type:'tool_use',id:'x',name:'Read'};
  tracker.track({type:'stream_event',event:{type:'content_block_start',content_block:content}});
  tracker.track({type:'assistant',message:{content:[{...content,input:{file_path:path.resolve('file.ts'),extra:'secret'}}]}});
  assert.deepEqual(tracker.snapshot(),[{kind:'read',state:'active',file:'file.ts'}]);
  tracker.track({type:'user',message:{content:[{type:'tool_result',tool_use_id:'x',is_error:true,content:'secret'}]}});
  assert.deepEqual(tracker.snapshot(true),[{kind:'read',state:'error',file:'file.ts'}]);
});

test('la synchronisation du CLI évite de réimporter le contenu joint au prompt',async t=>{
  fake.reset();
  const base = fake.useTempUserData();
  t.after(()=>fake.cleanup());
  const sessionId = randomUUID();
  const text = buildPrompt('Relis','review',[{path:'texte.txt',text:'contenu réservé'.repeat(3000)}]);
  const lines = [['user',text],['assistant','Voici ma revue.']].map(([type,content])=>JSON.stringify({
    sessionId,cwd:base,type,message:{role:type,content}
  }));
  fs.writeFileSync(path.join(base,sessionId+'.jsonl'),lines.join('\n'));
  const {items} = await collect({tool:'claude',kind:'profile',paths:[base],projects:[base],seen:new Map()});
  assert.equal(items[0].turns[0].question,'Relis');
  assert.ok(!JSON.stringify(items).includes('réservé'));
});
