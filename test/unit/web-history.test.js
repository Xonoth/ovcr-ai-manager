const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {EventEmitter} = require('node:events');
const {randomUUID} = require('node:crypto');
const {createWebHistory,conversation,titleOf} = require('../../web-history');
const fake = require('../helpers/fake-electron');

test('uniquement les chemins de discussion prévus, sans paramètres ni fragment',() => {
  const id = randomUUID();
  const link = 'https://chatgpt.com/g/g-test-exemple/c/'+id;
  assert.equal(conversation('chatgpt',link+'?src=ignore#ignore').url,link);
  for (const uri of ['https://claude.ai/chat/'+id,'https://chatgpt.com/share/'+id,'http://chatgpt.com/c/'+id,
    'https://chatgpt.com.evil.example/c/'+id,'https://user@chatgpt.com/c/'+id,link+'?temporary-chat=true',
    'https://chatgpt.com/auth/callback','https://chatgpt.com/c/notanid',link+'/export']) {
    assert.equal(conversation('chatgpt',uri),null);
  }
  assert.equal(titleOf('https://chatgpt.com/?token=privé'),'');
  assert.equal(titleOf('Dossier - Claude'),'Dossier');
});

test('liens chiffrés rattachés au couple compte et partition, favoris et associations persistants',async t => {
  fake.reset();
  const root = fake.useTempUserData();
  t.after(() => fake.cleanup());
  const a = {id:'a',profile:'a',name:'Premier'}, b = {id:'b',profile:'b',name:'Second'};
  const profile = {id:randomUUID(),tool:'claude'};
  const url = 'https://claude.ai/chat/'+randomUUID();
  let title = 'Essai de navigation';
  const page = Object.assign(new EventEmitter(),{getURL:()=>url+'?s=ignored',getTitle:()=>title,isDestroyed:()=>false});
  const make = () => createWebHistory({root, storage:fake.electron.safeStorage,keyReady:async()=>true,
    accounts:async()=>({ok:true,accounts:[a,b]}),profiles:async()=>({ok:true,profiles:[profile]}),
    guest:(id,p)=>id===3 && p==='a' ? page : null});
  const svc = make();
  assert.ok(!(await svc.attach('b','claude',3)).ok);
  assert.ok((await svc.attach('a','claude',3)).ok);
  await svc.whenIdle();
  const row = (await svc.history('a')).rows[0];
  assert.equal(row.title,title);
  assert.equal((await svc.action('b',row.id,'open')).ok,false);
  assert.ok((await svc.action('a',row.id,'favorite')).ok);
  title = 'Titre renommé';
  page.emit('page-title-updated');
  await svc.whenIdle();
  assert.ok((await svc.link('a',profile.id)).ok);
  assert.ok((await svc.link('b',profile.id)).ok);
  const reopened = make();
  const current = await reopened.history('a');
  assert.ok(current.rows[0].favorite);
  assert.equal(current.rows[0].title,title);
  assert.equal(current.rows.length,1);
  assert.deepEqual((await reopened.catalog()).accounts.map(x=>x.links),[[],[profile.id]]);
  a.profile='other';
  assert.equal((await reopened.history('a')).rows.length,0);
  assert.equal((await reopened.action('a',row.id,'open')).ok,false);
  a.profile='a';
  assert.ok((await reopened.action('a',row.id,'forget')).ok);
  assert.equal((await reopened.history('a')).rows.length,0);
  const file = path.join(root,'web-history.dat');
  fs.writeFileSync(file,'endommagé');
  assert.equal((await make().link('a',profile.id)).ok,false);
  assert.equal(fs.readFileSync(file,'utf8'),'endommagé');
});
