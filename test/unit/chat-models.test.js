const test = require('node:test');
const assert = require('node:assert/strict');
const { PassThrough } = require('node:stream');
const { EventEmitter } = require('node:events');
const { readModels, catalog } = require('../../chat-probe');
const { readUsage } = require('../../chat-usage');

test('catalogue restreint aux modèles visibles, sans doublons ni option libre', () => {
  const values = catalog('codex',[
    {id:'custom',model:'gpt-test',displayName:'GPT \u202eTest'},
    {model:'gpt-test',displayName:'Doublon'}, {id:'gpt-other',hidden:true},
    {id:'--sandbox'}, {model:'id unsafe'}, {model:'../invalid'}, null, {}
  ]);
  assert.deepEqual(values,{options:[{id:'gpt-test',label:'GPT Test',efforts:[]}],autoEfforts:[]});
  assert.deepEqual(catalog('claude',[{value:'default'},{value:'sonnet[1m]'}]).options,[{id:'sonnet[1m]',label:'sonnet[1m]',efforts:[]}]);
});

test('niveaux par modèle et modèle par défaut, sans modes de délégation ni valeurs arbitraires', () => {
  const codex = catalog('codex',[
    {model:'one',isDefault:true,supportedReasoningEfforts:['xhigh','high','high','low','max','ultra','persistent','--key'].map(reasoningEffort=>({reasoningEffort}))},
    {model:'two',supportedReasoningEfforts:[null,{reasoningEffort:'medium'}]},
    {model:'hidden',isDefault:true,hidden:true}
  ]);
  assert.deepEqual(codex.autoEfforts,['low','high','xhigh','max']);
  assert.deepEqual(codex.options.map(m=>m.efforts),[codex.autoEfforts,['medium']]);
  const claude = catalog('claude',[
    {value:'default',supportedEffortLevels:['low','medium','high']},
    {value:'first',supportsEffort:false,supportedEffortLevels:['low']},
    {value:'second',supportsEffort:true,supportedEffortLevels:['xhigh','max','ultracode','none',null,'medium','bad']},
    {value:'third',supportedEffortLevels:'medium'}
  ]);
  assert.deepEqual(claude.autoEfforts,['low','medium','high']);
  assert.deepEqual(claude.options.map(m=>m.efforts),[[],['medium','xhigh','max'],[]]);
});

function responder(receive) {
  return (_exe,args,opts) => {
    assert.equal(opts.cwd,'neutral');
    assert.equal(opts.shell,false);
    assert.equal(opts.windowsHide,true);
    assert.ok(!opts.env.ANTHROPIC_API_KEY);
    assert.equal(opts.env.CLAUDE_CONFIG_DIR || opts.env.CODEX_HOME,'profile');
    const child = Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),exitCode:null});
    child.kill = () => {child.exitCode=0;};
    child.stdin.on('data',chunk=>{
      const text = chunk.toString().trim();
      const msg = text === '/usage' ? text : JSON.parse(text);
      const send = data => {
        for (const byte of Buffer.from(JSON.stringify(data)+'\n')) child.stdout.write(Buffer.from([byte]));
      };
      queueMicrotask(() => receive(msg,send,args));
    });
    return child;
  };
}
const ctx = {tool:'claude',source:'subscription',exe:'program',home:'profile',neutral:'neutral'};

test('Claude renvoie ses modèles sur initialisation seule, indépendamment du rapport',async () => {
  const found = await readModels(ctx,responder((msg,send,args) => {
    assert.equal(msg.type,'control_request');
    assert.deepEqual(msg.request,{subtype:'initialize'});
    assert.ok(args.includes('--no-session-persistence'));
    assert.ok(args.includes('--disable-slash-commands'));
    send({type:'control_response',response:{request_id:msg.request_id,response:{models:[{value:'sonnet',displayName:'Sonnet'}]}}});
  }));
  assert.deepEqual(found.options,[{id:'sonnet',label:'Sonnet',efforts:[]}]);
  const report = await readUsage(ctx,responder((msg,send) => {
    assert.equal(msg,'/usage');
    send({type:'assistant',usage_report:{rate_limits:{limits:[{kind:'session',percent:43}]}}});
  }));
  assert.equal(report.rows[0].percent,43);
});

test('liste Codex paginée et requête de quota séparée', async () => {
  const codex = {...ctx,tool:'codex'};
  const server = responder((msg,send) => {
    if (msg.method==='initialize') return send({id:1,result:{}});
    if (msg.method==='initialized') return;
    if (msg.method==='account/rateLimits/read') return send({id:msg.id,result:{rateLimits:{primary:{usedPercent:42,windowDurationMins:300}}}});
    assert.equal(msg.method,'model/list');
    assert.equal(msg.params.includeHidden,false);
    if (!msg.params.cursor) send({id:msg.id,result:{data:[{model:'first'}],nextCursor:'abc'}});
    else send({id:msg.id,result:{data:[{model:'second'}]}});
  });
  assert.deepEqual((await readModels(codex,server)).options.map(m=>m.id),['first','second']);
  assert.equal((await readUsage(codex,server)).rows[0].percent,42);
});
