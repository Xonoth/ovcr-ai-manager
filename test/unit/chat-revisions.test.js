const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const zlib=require('node:zlib');
const crypto=require('node:crypto');
const {diffLines}=require('../../line-diff');
const revisions=require('../../chat-revisions');
const points=require('../../chat-points');

test('diff · insertions, suppressions, fichier vide et fins de ligne',()=>{
  const delta=diffLines('a\nb\nc\n','a\nbêta\nc\n');
  assert.deepEqual(delta.rows.map(r=>[r.kind,r.left,r.right,r.text]),[
    [' ',1,1,'a'],['-',2,null,'b'],['+',null,2,'bêta'],[' ',3,3,'c']]);
  assert.equal(diffLines(undefined,'\n').added,1);
  assert.equal(diffLines('a\nb',undefined).removed,2);
  assert.equal(diffLines('a\r\n','a\n').removed,1);
  assert.equal(diffLines('a\n','a').added,1);
  assert.equal(diffLines(null,'').before,'Absent');
  assert.equal(diffLines(null,'').after,'Vide');
  assert.equal(diffLines('','').rows.length,0);
});

test('diff · grands fichiers et numéros de ligne après réduction du contexte',()=>{
  const before=Array.from({length:6000},(_,i)=>'ligne '+i);
  const after=[...before];
  after[1]='un';after[5998]='deux';
  const diff=diffLines(before.join('\n'),after.join('\n'));
  assert.equal(diff.added,2);
  assert.equal(diff.removed,2);
  assert.deepEqual(diff.rows.filter(r=>r.kind==='+').map(r=>r.right),[2,5999]);
  assert.equal(diff.rows.filter(r=>r.kind==='gap').length,1);
  assert.equal(diff.rows.reduce((n,r)=>n+(r.count||1),0),6002);
  const repeated=diffLines('a\n'.repeat(2400),'b\n'.repeat(2000));
  assert.equal(repeated.removed,2400);
  assert.equal(repeated.added,2000);
});

async function folder(t) {
  const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'ovcr-points-')));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const project=path.join(dir,'projet');
  fs.mkdirSync(project);
  return {dir,project,write(name,body) {
    const file=path.join(project,name);
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,body);
  },remove:name=>fs.unlinkSync(path.join(project,name))};
}
const names=batch=>batch.entries.map(e=>e.name).sort();
const missed=batch=>Object.fromEntries(batch.missed.map(m=>[m.name,m.kind+' '+m.why]));

test('couverture · les fichiers autrefois ignorés sont restaurables ou signalés par leur nom',async t=>{
  const {project,write,remove}=await folder(t);
  const text=['src/auth.js','src/auth/login.ts','src/tokens.css','.gitignore','.github/w.yml'];
  const other=['logo.png','base.db','build/x.js','build/y.js','.env','secrets.yml','.claude/settings.json'];
  for (const name of [...text,...other]) write(name,'avant');
  write('node_modules/a/index.js','x');
  const finish=await revisions.observe(project);
  assert.deepEqual((await finish()).entries,[]);
  assert.deepEqual((await finish()).missed,[]);
  for (const name of [...text,...other]) remove(name);
  write('node_modules/a/index.js','autre');
  const batch=await finish();
  assert.deepEqual(names(batch),[...text].sort());
  assert.equal(batch.partial,false,'une image ou une clé ne rend pas le texte partiel');
  assert.deepEqual(missed(batch),{'logo.png':'delete binary','base.db':'delete binary','build/':'edit generated','.env':'delete protected',
    'secrets.yml':'delete protected','.claude/settings.json':'delete protected'});
  assert.equal(batch.missed.find(m=>m.name==='build/').count,2);
  assert.ok(!JSON.stringify(finish.pack()).includes('node_modules/a'));
});

test('couverture · lien, jonction et gros fichier n’empêchent plus le point du projet',async t=>{
  const {dir,project,write}=await folder(t);
  write('app.js','avant');
  write('scene.blend',Buffer.alloc(33*1024*1024));
  write('export.json','a'.repeat(600*1024));
  const outside=path.join(dir,'ailleurs');
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside,'prive.js'),'secret');
  fs.symlinkSync(outside,path.join(project,'lien'),'junction');
  fs.linkSync(path.join(outside,'prive.js'),path.join(project,'double.js'));
  const cover=await revisions.coverage(project);
  assert.equal(cover.saved,1);
  assert.match(cover.text,/scene\.blend/);
  assert.match(cover.text,/export\.json/);
  assert.match(cover.text,/2 liens/);
  assert.equal(cover.risk,'export.json');
  const finish=await revisions.observe(project);
  assert.ok(!JSON.stringify(finish.pack()).includes('prive'),'rien n’est lu hors du projet');
  write('app.js','après');
  fs.writeFileSync(path.join(outside,'prive.js'),'secret modifié');
  let batch=await finish();
  assert.deepEqual(names(batch),['app.js']);
  assert.deepEqual(missed(batch),{'double.js':'edit link'});
  assert.equal(batch.partial,false);
  fs.writeFileSync(path.join(project,'scene.blend'),'court');
  write('export.json','b');
  batch=await finish();
  assert.equal(missed(batch)['scene.blend'],'edit binary');
  assert.equal(missed(batch)['export.json'],'edit size');
  assert.equal(batch.partial,true,'un texte non conservé rend le point partiel');
});

test('couverture · un changement de casse n’est ni un ajout ni une suppression',{skip:process.platform!=='win32'},async t=>{
  const {project,write}=await folder(t);
  write('bouton.js','avant');
  write('menu.js','menu');
  const finish=await revisions.observe(project);
  for (const name of ['bouton.js','menu.js']) fs.renameSync(path.join(project,name),path.join(project,name[0].toUpperCase()+name.slice(1)));
  fs.writeFileSync(path.join(project,'Bouton.js'),'après');
  const batch=await finish();
  // Annuler un faux « ajout » supprimerait le fichier.
  assert.deepEqual(batch.entries.map(e=>[e.name,!!e.before,!!e.after]),[['Bouton.js',true,true]]);
  assert.deepEqual(batch.missed,[]);
  assert.equal(batch.partial,false);
});

test('couverture · budget réservé aux petits fichiers et dossier de compilation plafonné',async t=>{
  const {project,write}=await folder(t);
  write('zz.js','code');
  for (let i=0;i<70;i++) write('a/donnees'+String(i).padStart(2,'0')+'.json','x'.repeat(500*1024));
  for (let i=0;i<2005;i++) write('dist/'+i+'.js','');
  const finish=await revisions.observe(project);
  const cover=await revisions.coverage(project);
  assert.match(cover.text,/32 Mio/);
  assert.match(cover.text,/Non suivis · dist/);
  write('zz.js','retouché');
  write('dist/0.js','autre');
  write('a/donnees69.json','x');
  const batch=await finish();
  assert.ok(names(batch).includes('zz.js'));
  assert.deepEqual(missed(batch),{'a/donnees69.json':'edit budget'});
});

test('couverture · une reprise après arrêt garde les fichiers signalés et accepte l’ancien format',async t=>{
  const {project,write,remove}=await folder(t);
  write('app.js','avant');
  write('logo.png','image');
  const items=JSON.parse(JSON.stringify((await revisions.observe(project)).pack()));
  write('app.js','après');
  write('neuf.js','manuel');
  remove('logo.png');
  const batch=await revisions.recover(project,items);
  assert.deepEqual(names(batch),['app.js']);
  assert.deepEqual(missed(batch),{'logo.png':'delete binary'});
  assert.equal(batch.partial,true);
  const old=items.files.filter(f=>f[3]).map(([name,,,file])=>[name,file.hash,file]);
  assert.deepEqual(names(await revisions.recover(project,old)),['app.js']);
  await assert.rejects(revisions.recover(project,{version:2,ignored:[],files:[['../x.js','1:1',null,items.files[0][3]]]}));
});

test('revue · les fichiers couverts localement mais privés ne partent pas chez le fournisseur',async t=>{
  const {project,write}=await folder(t);
  for (const name of ['app.js','auth.js','.npmignore']) write(name,'avant');
  const finish=await revisions.observe(project);
  for (const name of ['app.js','auth.js','.npmignore']) write(name,'après');
  const batch=await finish();
  assert.equal(batch.entries.length,3);
  const sent=revisions.review(batch);
  assert.deepEqual(sent.files.map(f=>f.name),['app.js']);
  assert.equal(sent.partial,true);
});

const storage={encryptStringAsync:async s=>Buffer.from('x'+s),decryptStringAsync:async b=>({result:b.toString().slice(1)})};
function archiveOf(...sizes) {
  let n=0;
  return {profileId:'p',threads:sizes.map((count,i)=>({projectId:'projet-'+i,turns:Array.from({length:count},()=>({id:'t'+n++}))}))};
}
const change=(name,before,after)=>{
  const side=text=>text===null?null:{hash:crypto.createHash('sha256').update(text).digest('hex'),mode:0o644,body:zlib.deflateRawSync(text).toString('base64')};
  return {entries:[{name,before:side(before),after:side(after)}],partial:false,missed:[]};
};

test('versions · un projet chargé ne retire plus les points des autres, plafond par projet',async t=>{
  const {dir}=await folder(t);
  const store=points.create({file:()=>path.join(dir,'chat.dat'),storage});
  const archive=archiveOf(1,105);
  await store.attach(archive,'t0',change('ancien.js','a','b'));
  for (const {id} of archive.threads[1].turns) await store.attach(archive,id,change('a.txt','x',id));
  const limit=12*1024*1024;
  const saved=await store.pack(archive,limit);
  await store.sweep(archive,saved.gone);
  const on=()=>fs.readdirSync(path.join(dir,'chat.dat.points')).length;
  assert.equal(archive.points.length,101);
  assert.equal(on(),101);
  assert.equal(revisions.list(archive,'t0').count,1,'le projet calme garde son point');
  assert.equal(revisions.list(archive,'t1'),undefined);
  assert.equal(revisions.list(archive,'t105').count,1);
  assert.ok(!saved.text.includes('"body"'),'le contenu reste hors de l’archive');
  const again=JSON.parse(saved.text);
  assert.equal((await store.load(again,again.points[0])).entries[0].name,'a.txt');
  archive.threads[1].turns.length=0;
  const after=await store.pack(archive,limit);
  await store.sweep(archive,after.gone);
  assert.equal(on(),1,'supprimer une discussion retire ses fichiers');
  // L'archive du chat reste prioritaire lorsqu'elle est presque pleine.
  const bare=Buffer.byteLength(JSON.stringify({...archive,points:undefined}));
  assert.equal(JSON.parse((await store.pack(archive,bare+10)).text).points,undefined);
});

test('versions · reprise des anciens points, arrêt avant l’index et fichier manquant',async t=>{
  const {dir}=await folder(t);
  const file=()=>path.join(dir,'chat.dat');
  const store=points.create({file,storage});
  const {entries}=change('a.js','un','deux');
  const archive=points.adopt({...archiveOf(2),revisions:[{turnId:'t0',token:crypto.randomUUID(),partial:false,entries}]});
  assert.equal(archive.revisions,undefined);
  assert.deepEqual(revisions.list(archive,'t0'),{count:1,partial:false});
  await store.pack(archive,1e7);
  const first=archive.points[0].token,at=token=>path.join(dir,'chat.dat.points',token+'.dat');
  assert.deepEqual((await store.load(archive,archive.points[0])).entries,entries);
  // Deuxième intégration du même tour : l'ancien fichier reste lisible tant
  // que l'archive qui y fait référence n'est pas remplacée.
  const before=structuredClone(archive);
  await store.attach(archive,'t0',change('b.js',null,'neuf'));
  const next=await store.pack(archive,1e7);
  assert.equal((await store.load(before,before.points[0])).entries.length,1);
  await store.sweep(archive,next.gone);
  assert.ok(!fs.existsSync(at(first)));
  assert.equal((await store.load(archive,archive.points[0])).entries.length,2);
  const orphan=crypto.randomUUID();
  fs.writeFileSync(at(orphan),'x');
  await store.sweep(archive,[]);
  assert.ok(fs.existsSync(at(orphan)),'une écriture en cours n’est pas retirée');
  fs.utimesSync(at(orphan),new Date(0),new Date(0));
  await store.sweep(archive,[]);
  assert.ok(!fs.existsSync(at(orphan)));
  fs.unlinkSync(at(archive.points[0].token));
  await assert.rejects(store.load(archive,archive.points[0]));
  await store.attach(archive,'t0',change('c.js','1','2'));
  assert.equal(archive.points[0].partial,true,'une perte est signalée');
});
