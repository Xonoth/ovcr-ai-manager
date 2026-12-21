const test = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {web,local} = require('../../chat-import');
const {report,tokenCount} = require('../../chat-usage');

test('limites par durée réelle, absence, échéance et usage de cache',() => {
  const resetsAt = 1855659753;
  const codex = report('codex',{rateLimits:{primary:{usedPercent:0,windowDurationMins:300,resetsAt},
    secondary:{usedPercent:78,windowDurationMins:10080,resetsAt}}});
  const claude = report('claude',{rate_limits:{limits:[
    {kind:'session',percent:0,resets_at:new Date(resetsAt*1000).toISOString()},
    {kind:'weekly_all',percent:78,resets_at:new Date(resetsAt*1000).toISOString()},
    {kind:'weekly_scoped',percent:105,scope:{model:{display_name:'Test'}}}
  ]}});
  assert.deepEqual(codex.rows,[{name:'5 h',percent:0,reset:resetsAt*1000},{name:'7 jours',percent:78,reset:resetsAt*1000}]);
  assert.deepEqual(claude.rows,codex.rows);
  assert.deepEqual(report('claude',{rate_limits:null}).rows,[]);
  assert.equal(report('codex',{rateLimits:{primary:{usedPercent:20,windowDurationMins:60}}}).rows[0].name,'1 h');
  const usage = {input_tokens:10,output_tokens:9,cache_read_input_tokens:100,cached_input_tokens:8};
  assert.equal(tokenCount('claude',usage),119);
  assert.equal(tokenCount('codex',usage),19);
  assert.equal(tokenCount('codex',{}),null);
});

test('ChatGPT suit la branche active, écarte les outils, les cycles et les variantes',() => {
  const msg = (parent,role,s) => ({parent,message:{author:{role},content:{content_type:'text',parts:[s]}}});
  const item = {id:'web',mapping:{q:msg(null,'user','Ma question'),bad:msg('q','assistant','Variante'),
    tool:msg('q','tool','méta'),a:msg('tool','assistant','Réponse')},current_node:'a'};
  const result = web('codex',item);
  assert.equal(result.turns[0].answer,'Réponse');
  assert.equal(result.turns[0].question,'Ma question');
  item.mapping.q.parent='a';
  assert.equal(web('codex',item),null);
  assert.equal(web('claude',item),null);
});

test('Codex lit les messages du rollout sans contexte système ni outils',() => {
  const id = randomUUID();
  const msg = (role,text) => ({type:'response_item',payload:{role,type:'message',content:[{type:'input_text',text}]}});
  const raw = [{type:'session_meta',payload:{id,cwd:'project'}},msg('developer','secret'),msg('user','<environment_context>privé'),
    msg('user','question'),msg('assistant','texte')].map(r=>JSON.stringify(r)).join('\n');
  assert.equal(local('codex',raw,randomUUID(),true),null);
  const result = local('codex',raw,id,true);
  assert.equal(result.turns.length,1);
  assert.equal(result.turns[0].answer,'texte');
  assert.equal(result.turns[0].question,'question');
});

test('Claude ignore les fils API dans le profil et les appels d’outil',() => {
  const id = randomUUID();
  const record = (role,content) => ({type:role,sessionId:id,message:{role,content}});
  const raw = [{type:'api-request-route',credential:'key'},record('user','question'),
    record('assistant','Je cherche…'),record('assistant',[{type:'tool_use',text:'interne'}]),record('user',[{type:'tool_result',text:'résultat'}]),
    record('assistant','texte')].map(r=>JSON.stringify(r)).join('\n');
  assert.equal(local('claude',raw,id,true),null);
  const result = local('claude',raw,id,false);
  assert.equal(result.turns.length,1);
  assert.equal(result.turns[0].answer,'texte');
});

test('Codex · les formats de journal écartent la progression et les répétitions de la réponse finale',()=>{
  const id=randomUUID();
  for (const type of ['event_msg','response_item']) {
    const row=(role,content,phase)=>({type,payload:type==='event_msg'
      ? {type:role==='user'?'user_message':'agent_message',message:content,phase}
      : {type:'message',role,content,phase}});
    const final=row('assistant','Terminé','final_answer');
    const raw=[{type:'session_meta',payload:{id,cwd:'project'}},row('user','Question'),row('assistant','Lecture','commentary'),
      final,final,row('user','Suite'),row('assistant','Encore en cours','commentary')].map(r=>JSON.stringify(r)).join('\n');
    assert.deepEqual(local('codex',raw,id,true).turns.map(m=>m.answer),['Terminé','']);
  }
});
