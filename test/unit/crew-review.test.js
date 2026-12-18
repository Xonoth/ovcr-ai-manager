const test=require('node:test');
const assert=require('node:assert/strict');
const review=require('../../crew-review');
const {command}=require('../../chat-runner');
const mechanics=require('../../crew-mechanics');

const roles=['agent1','agent2'];
const passed={runs:[{code:0,error:null}]};
const merged={ok:true,count:2,files:['controle.js','src/pilote.js'],skipped:0,conflicts:0};
const proof={bilan:'Correction contrôlée',propositions:{agent1:'Commande mise à jour',agent2:'Régression ajoutée'},
  criteres:[{critere:'Position nominale',etat:'verified',preuve:'src/pilote.js, test dans controle.js'}],
  fichiers:merged.files,reste:[]};
const decide=(diff={},changes={},checks=passed)=>review.evaluate(JSON.stringify({...proof,...diff}),roles,{...merged,...changes},checks);
const cleared={etat:'conforme',preuve:'Marge minimale mesurée 10 mm',source:'',responsable:'aucun',objectif:''};
const motion={course:cleared,transmission:cleared,interferences:cleared,degagement:cleared};
const defect={etat:'defaut',preuve:'Levier de -1 à 3 mm',source:'src/pilote.js',responsable:'agent2',objectif:'Déplacer les ancrages pour éviter le point mort.'};
function inspect(changes={},files=merged.files,feedback={},checks=passed) {
  const merge={...merged,count:files.length,files};
  return review.evaluate(JSON.stringify({...proof,mecanique:{...motion,...changes}}),roles,merged,checks,
    {merge,rounds:[{feedback}]});
}
test('Mécanique · grille réservée à la demande de mécanique, également au dernier bilan',()=>{
  for (const q of ['Vérins du godet','COHÉRENCE MÉCANIQUE','Check linkage motion','course du bras']) assert.ok(mechanics.relevant(q));
  for (const q of ['Faire un jeu de course','Créer un bucket S3','Parcourir les fichiers']) assert.ok(!mechanics.relevant(q));
  assert.ok(!review.schema(roles,true).properties.mecanique);
  for (const canReturn of [true,false]) assert.deepEqual(review.schema(roles,canReturn,true).properties.mecanique.required,Object.keys(motion));
  assert.equal(review.evaluate(JSON.stringify(proof),roles,merged,passed,{merge:merged,rounds:[]}).verdict.status,'unknown');
  assert.equal(inspect().verdict.status,'verified');
  for (const etat of ['externe','incertain']) {
    const r=inspect({course:{...cleared,etat}});
    assert.equal(r.verdict.status,'partial');
    assert.ok(!r.priority);
  }
});
test('Mécanique · après des tests verts un défaut reste ouvert tant que la source demandée reste inchangée',()=>{
  const first=inspect({transmission:defect});
  assert.equal(first.verdict.status,'failed');
  assert.deepEqual(Object.keys(first.priority),['agent2']);
  const second=inspect({},['controle.js'],first.priority);
  assert.equal(second.verdict.status,'failed');
  assert.match(second.answer,/Source inchangée/);
  assert.deepEqual(second.priority,first.priority);
  assert.equal(inspect({},['src/pilote.js'],second.priority).verdict.status,'verified');
  assert.equal(inspect({transmission:defect},['src/pilote.js'],first.priority).verdict.status,'failed');
  assert.ok(!inspect({transmission:defect},merged.files,{},{runs:[{code:1,error:'testsFailed'}]}).priority);
});
test('Mécanique · plusieurs causes pour un même auteur, périmètre et nettoyage des preuves',()=>{
  const first=inspect({transmission:defect,interferences:{...defect,preuve:'Tige en contact token=privé'}});
  assert.equal(first.priority.agent2.corrections.length,2);
  assert.ok(!JSON.stringify(first).includes('privé'));
  for(const item of [{source:'../src/pilote.js'},{source:'inconnu'},{source:'test_moteur.py'},{responsable:'lead'},{objectif:''},{preuve:''},{etat:'ok'}]) {
    const r=inspect({course:{...defect,...item}});
    assert.equal(r.verdict.status,'unknown');
    assert.ok(!r.priority);
  }
  assert.equal(inspect({transmission:defect,course:{...defect,responsable:'agent1'}}).verdict.status,'unknown');
});
test('Mécanique · reprendre ensemble une source et un test fondé sur un délai incompatible',()=>{
  const control={responsable:'agent1',source:'test_course.py',preuve:'Le délai ignore la seconde articulation.',objectif:'Calculer le délai et vérifier chaque pas.'};
  const ask=regression=>review.evaluate(JSON.stringify({...proof,fichiers:[...proof.fichiers,control.source],
    mecanique:{...motion,course:defect},regression}),roles,merged,passed,{merge:merged,rounds:[]});
  const {priority}=ask(control);
  assert.deepEqual(Object.keys(priority).sort(),roles);
  assert.equal(priority.agent2.corrections[0].source,defect.source);
  assert.equal(priority.agent1.controle.source,control.source);
  assert.match(priority.agent1.mission,/uniquement le contrôle/);
  assert.match(priority.agent1.mission,/vérifier chaque pas/);
  assert.deepEqual(Object.keys(ask({...control,responsable:'agent2'}).priority),['agent2']);
  for (const bad of [{source:defect.source},{source:'test_inconnu.py'},{responsable:'agent4'},{preuve:''}]) {
    assert.ok(!ask({...control,...bad}).priority);
  }
  assert.ok(review.schema(roles,true,true).properties.regression);
  assert.ok(!review.schema(roles,false,true).properties.regression);
  assert.ok(!review.schema(roles,true,false).properties.regression);
});

test('Renvois · seule une insuffisance de projet reliée à un rôle de la mission peut repartir',()=>{
  const shape=review.schema(roles,true);
  assert.deepEqual(shape.properties.renvois.required,roles);
  assert.ok(!review.schema(roles).properties.renvois);
  const target={numero:1,mission:'Rectifier src/pilote.js. token=privé'};
  const skip={numero:0,mission:''};
  const item={critere:'Limite',etat:'partial',preuve:'Valeur trop faible',action:'projet'};
  const next=(c,renvois={agent1:target,agent2:skip},status='partial')=>
    review.assignments(JSON.stringify({...proof,criteres:[c],renvois}),roles,{status});
  const fix=next(item);
  assert.deepEqual(Object.keys(fix),['agent1']);
  assert.ok(!JSON.stringify(fix).includes('privé'));
  assert.equal(next(item,undefined,'verified'),null);
  assert.equal(next(item,undefined,'unknown'),null);
  assert.equal(next({...item,etat:'verified'}),null);
  assert.equal(next({...item,action:'externe'}),null);
  for(const tasks of [{agent1:target},{agent1:target,agent3:skip},{agent1:skip,agent2:skip},
    {agent1:target,agent2:{...target,numero:2}},{agent1:target,agent2:{...target,mission:'x'.repeat(1801)}}]) {
    assert.equal(next(item,tasks),null);
  }
  assert.equal(review.assignments('pas du JSON',roles,{status:'partial'}),null);
});
test('Renvois · impossible de valider en ne relisant que le dernier fichier',()=>{
  const patch={...merged,count:1,files:['controle.js']};
  const all=review.cumulative(patch,[{merge:merged}]);
  assert.equal(all.count,2);
  assert.equal(decide({fichiers:patch.files},all).verdict.status,'partial');
  assert.equal(decide({},all).verdict.status,'verified');
  assert.equal(decide({},review.cumulative(patch,[{merge:{...merged,count:42}}])).verdict.status,'partial');
});
test('Revue finale · les contrôles locaux priment sur une synthèse optimiste',()=>{
  assert.equal(decide().verdict.status,'verified');
  assert.equal(decide({}, {},{runs:[{code:1,error:'testsFailed'},{code:0}]}).verdict.status,'verified');
  for(const checks of [{},{runs:[]},{skipped:'team'},{runs:[{code:0,error:'noTests'}]},{runs:[{code:1}]},{...passed,error:'testChanged'}]) {
    assert.equal(decide({}, {},checks).verdict.status,'unknown');
  }
  for(const changes of [{ok:false},{skipped:1},{conflicts:1}]) assert.equal(decide({},changes).verdict.status,'unknown');
  assert.equal(decide({}, {},{runs:[{code:1,error:'testsFailed'}]}).verdict.status,'failed');
});
test('Revue finale · un test réussi ne suffit pas pour valider un objectif',()=>{
  for(const changes of [{count:0,files:[]},{count:45},{files:['controle.js','controle.js']}]) {
    assert.equal(decide({},changes).verdict.status,'partial');
  }
  assert.equal(decide({fichiers:['controle.js']}).verdict.status,'partial');
  assert.equal(decide({reste:['Essai sous charge']}).verdict.status,'partial');
  for(const etat of ['partial','unknown','failed']) {
    const {answer,verdict}=decide({criteres:[...proof.criteres,{critere:'Limite',etat,preuve:'Hors plage'}]});
    assert.equal(verdict.status,etat==='failed'?'failed':'partial');
    assert.match(answer,/Hors plage/);
    assert.ok(!answer.includes('Objectif validé'));
  }
});
test('Revue finale · réparations, suppressions et restaurations suivies sur plusieurs tours',()=>{
  const step=(files,removed=[],extra={})=>({ok:true,count:files.length,files,removed,skipped:0,conflicts:0,...extra});
  const runs=changed=>({runs:[{code:1,error:'testsFailed',changed},{code:0,error:null}]});
  const rounds=[{merge:step(['a.js','calcul.test.js'],['calcul.test.js']),checks:runs(step(['aide.js']))}];
  let all=review.cumulative(step(['calcul.test.js']),rounds,passed);
  assert.deepEqual([all.files.sort(),all.removed,all.count],[['a.js','aide.js','calcul.test.js'],[],3]);
  const check=(merge,fichiers,checks=passed)=>review.evaluate(JSON.stringify({...proof,fichiers}),roles,merge,checks);
  assert.equal(check(all,['a.js','aide.js','calcul.test.js']).verdict.status,'verified');
  assert.match(check(all,['a.js','calcul.test.js']).verdict.reason,/aide\.js/);
  all=review.cumulative(step(['b.js']),rounds,passed);
  assert.match(check(all,['a.js','aide.js','b.js','calcul.test.js']).verdict.reason,/test a été supprimé/);
  all=review.cumulative(step(['a.js']),[],runs({files:[],removed:[],count:0,unknown:true}));
  assert.equal(check(all,['a.js']).verdict.status,'partial');
  assert.match(check(step([]),['a.js']).verdict.reason,/Aucun changement/);
  assert.match(check(step(['a.js'],[],{count:60}),['a.js']).verdict.reason,/Trop de fichiers/);
  assert.equal(check(step(['src/a.js']),['.\\src\\a.js']).verdict.status,'verified');
  // Un test modifié peut être légitime : l'objectif reste validable, le fait est affiché.
  const altered=runs(step(['a.test.js']));
  const result=check(review.cumulative(step(['a.js']),[],altered),['a.js','a.test.js'],altered);
  assert.equal(result.verdict.status,'verified');
  assert.match(result.answer,/À contrôler.*a\.test\.js/);
});
test('Revue finale · JSON incomplet, rôle oublié ou preuve vide ne sont jamais validés',()=>{
  for(const changes of [{criteres:[]},{criteres:[null]},{criteres:[{critere:'Test',etat:'verified',preuve:' '}]},
    {propositions:{agent1:'seul'}},{bilan:''},{reste:'aucun'},{fichiers:null}]) {
    assert.equal(decide(changes).verdict.status,'unknown');
  }
  assert.equal(review.evaluate('OK',roles,merged,passed).verdict.status,'unknown');
  assert.ok(!decide({bilan:'token=confidentiel'}).answer.includes('confidentiel'));
});
for(const tool of ['codex','claude']) test('Revue finale · '+tool+' garde la session du coordinateur en lecture seule',async()=>{
  const ctx={tool,remote:null,source:'subscription',home:process.cwd(),teamSummary:true,reviewSchema:review.schema(roles)};
  const {args}=await command(ctx,[],'schema.json');
  assert.ok(args.includes(tool==='codex'?'--output-schema':'--json-schema'));
  assert.ok(args.includes(tool==='codex'?'read-only':'Read,Glob,Grep'));
  assert.ok(!args.includes('--ephemeral') && !args.includes('--no-session-persistence'));
  for(const invalid of [{edit:true},{teamSummary:false},{child:true},{remote:'non-nul'}]) {
    await assert.rejects(command({...ctx,...invalid},[],'schema.json'));
  }
});
