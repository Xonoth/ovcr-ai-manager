const test=require('node:test');
const assert=require('node:assert/strict');
const {marker,instruction,split,fromHistory}=require('../../chat-followup');
const {originalQuestion,withSuggestion,buildPrompt}=require('../../chat-context');
const {terminalArguments}=require('../../code-tools');

test('Suite du chat · seule la dernière ligne est réservée, même en streaming',()=>{
  const text='Premier paragraphe\n\n**Résultat**';
  for(let i=1;i<=marker.length;i++) assert.equal(split(text+'\n'+marker.slice(0,i),true).answer,text);
  const prompt='Peux-tu tester les raccourcis clavier ?';
  assert.deepEqual(split(text+'\r\n  '+marker+' '+prompt+'\r\n\n'),{answer:text,followUp:prompt});
  for(const s of ['\n','\n[exemple]','\n'+marker+'\nExemple','\n'+marker.slice(0,4)]) assert.equal(split(text+s).answer,text+s);
  for(const s of ['/mode','@fichier','sk-abcdefghijklmno','a'.repeat(181),'Texte\u202e']) {
    assert.equal(split(text+'\n'+marker+' '+s).followUp,'');
  }
});
test('Suite du chat · question originale récupérable avec ou sans contexte',()=>{
  const question='Inspecte le formatage.';
  const plan=buildPrompt(question,'plan',[]);
  for (const msg of [question,plan,plan+'\nNotes de concertation']) {
    const expanded=withSuggestion(msg);
    assert.ok(expanded.includes(instruction));
    assert.equal(originalQuestion(expanded),question);
  }
});
test('Suite du chat · le dernier tour et son contexte déterminent la suggestion',()=>{
  const last={question:'Interface du chat',answer:'OK',followUp:'Vérifie le clavier.'};
  for (const field of ['pending','automation','error']) assert.equal(fromHistory([{...last,[field]:true}]),'');
  assert.equal(fromHistory([]),'');
  assert.equal(fromHistory([last]),last.followUp);
  assert.match(fromHistory([last,{answer:'OK',question:'Suite'}]),/petite fenêtre/);
  assert.match(fromHistory([{...last,checks:{error:true}}]),/échec/);
  assert.match(fromHistory([{answer:'OK',tasks:[{text:'Fini',state:'done'},{text:'Vérifier le zoom',state:'pending'}]}]),/zoom/);
  assert.match(fromHistory([{answer:'OK',files:['app.css']}]),/app\.css/);
});

test('Duo · arguments explicites limités aux nouveaux terminaux',async()=>{
  const codex={tool:'codex',action:'start',duoChoice:{model:'gpt-test',effort:'high'},home:'demo'};
  const probe=async()=>({stdout:'',stderr:''});
  assert.deepEqual(await terminalArguments(codex,probe),['--model','gpt-test','-c','model_reasoning_effort="high"']);
  assert.deepEqual(await terminalArguments({...codex,action:'resume'},probe),['resume']);
  assert.deepEqual(await terminalArguments({tool:'claude',action:'start',duoChoice:{model:'sonnet',effort:'low'}}),
    ['--model','sonnet','--effort','low']);
  await assert.rejects(terminalArguments({...codex,duoChoice:{model:'--invalid'}},probe),/model/);
});
