const test = require('node:test');
const assert = require('node:assert/strict');
const {endpoint,bridge,discover}=require('../../studio-mcp');
const {selectedServer,nextTime}=require('../../code-studio');
const {serverFixture}=require('../helpers/studio-server');

test('adresses MCP et périmètre de la sélection',()=>{
  for (const url of ['file:///test','http://remote.invalid','https://user:pw@sample.org','https://test.com/a?key=abc','http://localhost:9000/#hash'])
    assert.equal(endpoint(url),null);
  const url=endpoint('https://example.com/mcp');
  assert.equal(url,'https://example.com/mcp');
  const data={servers:[{id:'one',owner:'p',source:'subscription',name:'Doc',url,tools:[{name:'read'}]}]};
  const selection=(p='p',source='subscription',tools=['read'],mode='chat')=>selectedServer(data,p,source,{id:'one',tools},mode,()=>true);
  assert.ok(selection());
  assert.equal(selection('x'),null);
  assert.equal(selection('p','api'),null);
  assert.equal(selection('p','subscription',['write']),null);
  assert.equal(selection('p','subscription',['read'],'plan'),null);
  assert.equal(selection('p','subscription',['read'],'review'),null);
});

test('passerelle temporaire MCP, liste filtrée et accord sur les paramètres avant transmission',async t=>{
  const server=await serverFixture();
  t.after(server.close);
  const tools=await discover(server.url);
  assert.equal(tools.length,2);
  assert.equal(tools[0].inputSchema,undefined);
  const control=new AbortController(),prompts=[];
  let accept=false;
  const relay=await bridge({url:server.url,tools:['rechercher'],approve:(name,detail)=>{
    prompts.push({name,detail});
    return accept;
  }},control.signal);
  t.after(()=>relay.close());
  const rpc=async(method,params)=> (await fetch(relay.url,{method:'POST',
    body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})})).json();
  assert.equal((await fetch(relay.url+'x')).status,403);
  assert.equal((await fetch(relay.url,{headers:{Origin:'https://example.com'}})).status,403);
  assert.deepEqual((await rpc('tools/list')).result.tools.map(tool=>tool.name),['rechercher']);
  assert.ok((await rpc('tools/call',{name:'lire_page'})).error);
  assert.equal(prompts.length,0);
  const params={name:'rechercher',arguments:{query:'test'}};
  assert.ok((await rpc('tools/call',params)).error);
  assert.equal(server.calls.length,0);
  assert.deepEqual(JSON.parse(prompts[0].detail),params.arguments);
  accept=true;
  assert.equal((await rpc('tools/call',params)).result.content[0].text,'Documentation du projet');
  assert.deepEqual(server.calls,[params]);
  assert.equal(prompts.length,2);
  await relay.close();
  await assert.rejects(fetch(relay.url));
});

test('récurrence au calendrier local et saut des périodes manquées',()=>{
  const past=+new Date(2026,2,23,9,15);
  const after=+new Date(2026,2,30,10,15);
  assert.equal(nextTime({frequency:'weekly',next:past},after),+new Date(2026,3,6,9,15));
  assert.equal(nextTime({frequency:'daily',next:past},after),+new Date(2026,2,31,9,15));
  assert.equal(nextTime({frequency:'once',next:past},after),null);
});
