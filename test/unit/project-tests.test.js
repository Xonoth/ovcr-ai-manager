const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const fake=require('../helpers/fake-electron');
const tests=require('../../project-tests');

function fixture(t) {
  fake.reset();
  const base=fake.useTempUserData();
  t.after(()=>fake.cleanup());
  const dir=path.join(base,'tests locaux');
  fs.mkdirSync(dir);
  return dir;
}

test('Commandes de test · npm du projet, sortie limitée et environnement filtré',async t=>{
  const dir=fixture(t);
  fs.writeFileSync(path.join(dir,'package.json'),JSON.stringify({
    name:'demo',version:'1.0.0',scripts:{test:'node test.cjs'}
  }));
  fs.writeFileSync(path.join(dir,'test.cjs'),[
    'console.log("x".repeat(9000));',
    'console.log("jeton de démonstration API_KEY=VALEUR_PRIVEE");',
    'console.log("fin du test");',
    'if (process.env.OVCR_TEST_PRIVATE) process.exitCode=2;'
  ].join('\n'));
  const commands=await tests.discover(dir);
  const npm=commands.find(c=>c.id==='npm');
  if (!npm) return t.skip('npm indisponible');
  process.env.OVCR_TEST_PRIVATE='EXEMPLE';
  t.after(()=>{delete process.env.OVCR_TEST_PRIVATE;});
  const result=await tests.run(dir,npm,new AbortController().signal,20000);
  assert.equal(result.code,0,result.log.slice(-500));
  assert.ok(result.log.length<=5000 && result.log.includes('fin du test'));
  assert.doesNotMatch(result.log,/VALEUR_PRIVEE/);
});

test('Commandes de test · une suite Node vide ne passe pas pour un succès',async t=>{
  const dir=fixture(t);
  const command={id:'node',exe:process.execPath,args:['--test']};
  const result=await tests.run(dir,command,new AbortController().signal);
  assert.equal(result.error,'noTests');
});

test('Commandes de test · limite de durée et annulation pendant les tests',async t=>{
  const dir=fixture(t);
  const command={exe:process.execPath,args:['-e','setTimeout(()=>{},30000)']};
  const controller=new AbortController();
  const timeout=await tests.run(dir,command,controller.signal,200);
  assert.equal(timeout.error,'testTimeout');
  const pending=tests.run(dir,command,controller.signal,10000);
  controller.abort();
  assert.equal((await pending).error,'cancelled');
  assert.equal((await tests.run(dir,command,controller.signal)).error,'cancelled');
});
