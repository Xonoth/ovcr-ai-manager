const test=require('node:test');
const assert=require('node:assert/strict');
const {diffLines}=require('../../line-diff');
const revisions=require('../../chat-revisions');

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

test('versions · expiration par ancienneté, suppression du chat et priorité au texte des messages',()=>{
  const turns=Array.from({length:22},(_,id)=>({id,question:'Question'}));
  const archive={threads:[{turns}]};
  for (const {id} of turns) revisions.attach(archive,id,{entries:[{name:'a.txt'}]});
  const save=()=>JSON.parse(revisions.serialize(archive,20000));
  assert.equal(save().revisions.length,20);
  assert.ok(!revisions.list(archive,1));
  assert.equal(revisions.list(archive,21).count,1);
  turns.pop();
  assert.equal(save().revisions.length,19);
  assert.ok(!revisions.list(archive,21));
  const small=JSON.parse(revisions.serialize(archive,JSON.stringify({threads:archive.threads}).length+1));
  assert.deepEqual(small,{threads:archive.threads});
});
