const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {randomUUID}=require('node:crypto');
const {readImages,trimThumbnails,claudeInput,cleanLeftovers}=require('../../chat-images');
const {command,runChat}=require('../../chat-runner');

const data='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
// Enveloppe minimale pour le contrôle de signature. Le décodage de vraies
// miniatures JPEG et des captures est couvert par le scénario Electron.
const thumb='data:image/jpeg;base64,'+Buffer.from('ffd8ffe0'+'00'.repeat(26)+'ffd9','hex').toString('base64');
const item={name:'Photo été.png',data,thumb};

test('images · séparation du contenu et des miniatures, refus des entrées invalides',()=>{
  const {images,labels}=readImages([item]);
  assert.deepEqual(labels,[{name:item.name,thumb}]);
  assert.equal(images[0].bytes.toString('base64'),data.split(',')[1]);
  assert.equal(images[0].type,'image/png');
  for (const bad of [false,null,{},'image.png',[null],Array(5).fill(item),[{...item,name:'../secret.png'}],
    [{...item,name:'image\nimage'}],[{...item,data:'file:///image.png'}],[{...item,thumb:data}],
    [{...item,data:'data:image/svg+xml;base64,AAAA'}],[{...item,data:data.slice(0,-9)}],
    [{...item,data:'a'.repeat(4*1024*1024+64)}]]) assert.equal(readImages(bad),null);
  const large=data.slice(0,data.indexOf(',')+1)+Buffer.concat([images[0].bytes.subarray(0,-8),
    Buffer.alloc(2900000),images[0].bytes.subarray(-8)]).toString('base64');
  assert.equal(readImages(Array(3).fill({...item,data:large})),null);
});

test('images · conservation bornée et priorité aux miniatures récentes',()=>{
  const turns=Array.from({length:100},(_,at)=>({at,images:[{name:'capture.png',thumb:'x'.repeat(22000)}]}));
  trimThumbnails({threads:[{turns}]});
  assert.deepEqual(turns[0].images,[{name:'capture.png'}]);
  assert.ok(turns.at(-1).images[0].thumb);
});

test('images · commandes Codex et Claude avec et sans reprise, entrée JSONL et sans clé',async()=>{
  const {images}=readImages([item,item]);
  for (const remote of [null,randomUUID()]) {
    const ctx={home:'local',exe:'program',remote,source:'subscription',edit:false,images,text:'Question\nsur les images'};
    const files=['C:\\Test 1.png','C:\\Test 2.jpg'];
    const codex=await command({...ctx,tool:'codex'},files);
    assert.deepEqual(codex.args.slice(remote?-4:-3),[...files.map(p=>'--image='+p),...(remote?[remote]:[]),'-']);
    const {args,env}=await command({...ctx,tool:'claude'});
    assert.equal(args[args.indexOf('--input-format')+1],'stream-json');
    assert.ok(args.includes('--safe-mode') && !env.ANTHROPIC_API_KEY);
    assert.ok(!args.join(' ').includes(data.split(',')[1]));
    const lines=claudeInput(ctx).trim().split('\n');
    assert.equal(lines.length,1);
    const {message}=JSON.parse(lines[0]);
    assert.deepEqual(message.content.map(part=>part.type),['image','image','text']);
    assert.equal(message.content[0].source.data,data.split(',')[1]);
    assert.equal(message.content[2].text,ctx.text);
    assert.ok(!(await command({...ctx,images:[],tool:'claude'})).args.includes('--input-format'));
  }
});

test('images · nettoyage des pièces Codex même en cas d’échec au démarrage',async t=>{
  const neutral=await fs.mkdtemp(path.join(os.tmpdir(),'aim-image-'));
  t.after(async()=>{
    for (const name of await fs.readdir(neutral)) await fs.unlink(path.join(neutral,name));
    await fs.rmdir(neutral);
  });
  const ctx={tool:'codex',neutral,images:readImages([item]).images,remote:null,text:'question'};
  let written;
  const result=await runChat(ctx,()=>{},undefined,async (_,paths)=>{
    written=await fs.readFile(paths[0]);
    throw new Error('test');
  }).done;
  assert.deepEqual(written,ctx.images[0].bytes);
  assert.equal(result.error,'launch');
  assert.deepEqual(await fs.readdir(neutral),[]);
  for (const name of ['aim-chat-'+randomUUID()+'.png','auth.json','autre.jpg']) await fs.writeFile(path.join(neutral,name),'demo');
  await cleanLeftovers(neutral);
  assert.deepEqual((await fs.readdir(neutral)).sort(),['auth.json','autre.jpg']);
});
