const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {review}=require('../../line-blocks');
const {localUrl,allowed,serve,resource}=require('../../project-preview');

test('Blocs · suppressions, insertions et absence de saut final se recomposent à l’identique',()=>{
  const before='ancien\r\nrepère\r\nlà\r\nfin';
  const after='repère\r\nnouveau\r\nlà\r\nfin\r\n';
  const parts=review(before,after);
  assert.deepEqual(parts.diff.rows.filter(r=>r.kind!==' ').map(r=>r.block),[0,1,2,2]);
  assert.equal(parts.compose([false,false,false]),before);
  assert.equal(parts.compose([true,true,true]),after);
  assert.equal(parts.compose([true,false,true]),'repère\r\nlà\r\nfin\r\n');
  for (let n=0;n<8;n++) {
    const choices=[1,2,4].map(bit=>!!(n&bit));
    assert.deepEqual(parts.match(parts.compose(choices)),choices);
  }
  assert.equal(parts.match(before+'!'),undefined);
  for (const invalid of [null,[],[true],[1,1,1],['x',true,false],Array(3)]) assert.equal(parts.compose(invalid),undefined);
  assert.equal(review('','abc').compose([false]),'');
  assert.equal(review('abc','').compose([true]),'');
});

test('Blocs · comparaison visible même au-delà de 250 groupes',()=>{
  const input=Array.from({length:251},(_,i)=>'ligne '+i+'\n');
  const before=input.join('');
  const parts=review(before,input.map(s=>'insérée\n'+s).join(''));
  assert.equal(parts.diff.added,251);
  assert.equal(parts.match(before),undefined);
  assert.equal(parts.compose(Array(251).fill(true)),undefined);
});

test('Aperçu · adresse locale explicite et requêtes limitées à la même origine',()=>{
  const origin='http://127.0.0.1:5173';
  assert.equal(localUrl(origin+'/app?vue=1').origin,origin);
  assert.equal(localUrl('http://localhost:3000').port,'3000');
  for (const raw of ['file:///C:/test','http://[::1]:8080','http://localhost','https://localhost:3000',
    'http://localhost:99999','http://localhost:0','http://localhost:8000@elsewhere.com','http://localhost.exemple.org:90/',
    'http://localhost:7000\\evil','http://127.1:3000','javascript:alert(1)',null]) assert.equal(localUrl(raw),undefined,raw);
  assert.ok(allowed(origin,origin+'/app.js'));
  assert.ok(allowed(origin,'ws://127.0.0.1:5173/hmr'));
  for (const raw of ['http://127.0.0.1:5174','ws://127.0.0.1:5000','http://user@127.0.0.1:5173',
    'http://localhost:5173','file:///test','blob:'+origin+'/x','https://example.org','about:blank']) assert.equal(allowed(origin,raw),false);
  assert.equal(allowed('https://preview.invalid','wss://preview.invalid/'),false);
});

test('Aperçu · fichiers Web du projet, types, isolation et filtrage des chemins',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ovcr-web-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const origin='https://preview.invalid';
  const request=(name,method)=>serve(dir,new Request(origin+'/'+name,{method}));
  await fs.writeFile(path.join(dir,'index.html'),'<h1>Test</h1>');
  await fs.writeFile(path.join(dir,'mon style.css'),'body{}');
  await fs.writeFile(path.join(dir,'photo.png'),Buffer.from([1,2,3]));
  const page=await request('');
  assert.equal(page.status,200);
  assert.equal(await page.text(),'<h1>Test</h1>');
  assert.ok(page.headers.get('content-security-policy').includes("connect-src 'self'"));
  assert.equal((await request('mon%20style.css?v=1')).headers.get('content-type'),'text/css; charset=utf-8');
  assert.equal((await request('photo.png')).headers.get('content-type'),'image/png');
  assert.equal(await (await request('index.html','HEAD')).text(),'');
  assert.equal((await request('index.html','POST')).status,404);
  assert.equal((await serve(dir,new Request('https://example.org/index.html'))).status,404);
  for (const name of ['.env','auth.json','credentials.png','hidden.txt']) {
    await fs.writeFile(path.join(dir,name),'privé');
    assert.equal((await request(name)).status,404);
  }
  await fs.link(path.join(dir,'index.html'),path.join(dir,'alias.html'));
  assert.equal((await request('alias.html')).status,404);
  for (const name of ['.git/config.json','node_modules/a.js','../image.png','secrets/f.png','file.js:foo.png','x.min.js']) {
    assert.equal(resource(name),undefined);
  }
});
