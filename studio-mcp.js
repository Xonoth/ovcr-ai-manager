// Client MCP Streamable HTTP. Les CLI ne voient que la sélection du tour,
// via une adresse éphémère locale, sans accès direct au serveur configuré.
const http = require('node:http');
const {randomUUID} = require('node:crypto');

const protocol = '2025-11-25';
const safeTool = value => typeof value==='string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,62}$/.test(value);
function endpoint(value) {
  if (typeof value!=='string' || value.length>512 || /[\s\\?#\x00-\x1f]/.test(value)) return null;
  try {
    const url = new URL(value);
    const loopback = ['localhost','127.0.0.1','[::1]'].includes(url.hostname);
    if (url.username || url.password || !(url.protocol==='https:' || loopback && url.protocol==='http:')) return null;
    return url.href;
  } catch { return null; }
}

async function reply(response,id) {
  if (!response.ok || !response.body) throw new Error('mcp');
  const stream = response.headers.get('content-type')?.includes('text/event-stream');
  let pending = '', size = 0;
  const decoder = new TextDecoder();
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size>1024*1024) throw new Error('mcp');
    pending += decoder.decode(chunk,{stream:true});
    if (stream) {
      const blocks = pending.split(/\r?\n\r?\n/);
      pending = blocks.pop();
      for (const block of blocks) {
        const data = block.split(/\r?\n/).filter(l=>l.startsWith('data:')).map(l=>l.slice(5).trimStart()).join('\n');
        if (!data) continue;
        const json = JSON.parse(data);
        if (json.id===id) return json;
      }
    }
  }
  return JSON.parse(pending+decoder.decode());
}

async function connect(url,signal) {
  if (!endpoint(url)) throw new Error('mcp');
  let session, version, seq = 0;
  const headers = () => ({'Content-Type':'application/json',Accept:'application/json, text/event-stream',
    ...(version ? {'MCP-Protocol-Version':version} : {}),...(session ? {'Mcp-Session-Id':session} : {})});
  async function rpc(method,params,notify = false) {
    const id = notify ? undefined : ++seq;
    const timeout = AbortSignal.timeout(method==='tools/call'?60000:10000);
    const res = await fetch(url,{method:'POST',headers:headers(),redirect:'error',credentials:'omit',
      signal:signal ? AbortSignal.any([signal,timeout]) : timeout,body:JSON.stringify({jsonrpc:'2.0',id,method,params})});
    if (!res.ok) {await res.body?.cancel();throw new Error('mcp');}
    if (method==='initialize') {
      session = res.headers.get('mcp-session-id');
      if (session && !/^[!-~]{1,512}$/.test(session)) throw new Error('mcp');
    }
    if (notify) {await res.body?.cancel();return;}
    const obj = await reply(res,id);
    if (obj?.id!==id || obj.jsonrpc!=='2.0' || !obj.result || obj.error) throw new Error('mcp');
    return obj.result;
  }
  async function close() {
    if (!session) return;
    try {
      const res = await fetch(url,{method:'DELETE',headers:headers(),redirect:'error',credentials:'omit',signal:AbortSignal.timeout(2000)});
      await res.body?.cancel();
    } catch { /* La terminaison côté serveur est facultative. */ }
  }
  try {
    const info = await rpc('initialize',{protocolVersion:protocol,capabilities:{},clientInfo:{name:'ai-manager',version:'1.0'}});
    if (!['2025-03-26','2025-06-18',protocol].includes(info.protocolVersion)) throw new Error('mcp');
    version = info.protocolVersion;
    await rpc('notifications/initialized',{},true);
    const tools = new Map();
    let cursor;
    for (let page=0;page<4;page++) {
      const result = await rpc('tools/list',cursor ? {cursor} : {});
      if (!Array.isArray(result.tools)) throw new Error('mcp');
      for (const tool of result.tools) {
        if (!safeTool(tool?.name) || tool.inputSchema?.type!=='object' || tools.size>=100) continue;
        const description = String(tool.description || '').replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,' ').slice(0,512);
        tools.set(tool.name,{name:tool.name,description,inputSchema:tool.inputSchema});
      }
      cursor = result.nextCursor;
      if (!cursor || typeof cursor!=='string' || tools.size>=100) break;
    }
    if (!tools.size) throw new Error('mcp');
    return {tools,call:(name,args)=>rpc('tools/call',{name,arguments:args}),close};
  } catch (e) { await close();throw e; }
}

async function discover(url) {
  const client = await connect(url,AbortSignal.timeout(15000));
  try { return [...client.tools.values()].map(({name,description})=>({name,description:description.slice(0,180)})); }
  finally { await client.close(); }
}

async function bridge({url,tools,approve,local},signal) {
  const client = local || await connect(url,signal);
  if (!tools.length || tools.some(name=>!client.tools.has(name))) {await client.close();throw new Error('mcp');}
  const token = '/mcp/'+randomUUID();
  let calls = 0, softwareCalls=0, pending = false, closed = false, host;
  const server = http.createServer({maxHeaderSize:8192,requestTimeout:15000},async (req,res)=>{
    const stop = status=>{res.writeHead(status);res.end();};
    if (closed || req.url!==token || req.headers.host!==host || req.headers.origin) return stop(403);
    if (req.method!=='POST') return stop(405);
    let id;
    const send = data=>{
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
      res.end(JSON.stringify({jsonrpc:'2.0',id,...data}));
    };
    const error = (code,message)=>send({error:{code,message}});
    try {
      let raw = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length>65536) return stop(413);
      }
      const msg = JSON.parse(raw);
      id = msg.id;
      if (msg.jsonrpc!=='2.0') return stop(400);
      if (id===undefined) return stop(202);
      switch (msg.method) {
        case 'initialize': return send({result:{protocolVersion:msg.params?.protocolVersion || protocol,
          capabilities:{tools:{}},serverInfo:{name:'ai-manager',version:'1.0'}}});
        case 'ping': return send({result:{}});
        case 'tools/list':
          local?.listed?.();
          return send({result:{tools:tools.map(name=>client.tools.get(name))}});
        case 'tools/call': {
          const name = msg.params?.name, args = msg.params?.arguments ?? {};
          if (!tools.includes(name) || typeof args!=='object' || Array.isArray(args)) return error(-32602,'Outil non autorisé');
          const detail = JSON.stringify(args,null,2).replace(/[\u202a-\u202e\u2066-\u2069]/g,c=>'\\u'+c.charCodeAt(0).toString(16));
          if (detail.length>3500 || pending || closed || signal.aborted) return error(-32603,'Appel refusé');
          // Un rendu ne doit pas épuiser le budget des échanges team_send et team_sync.
          const count=local && ['local_run','local_preview','blender_studio'].includes(name)?++softwareCalls:++calls;
          if (count>12) return error(-32603,'Appel refusé');
          pending = true;
          try {
            if (!await approve(name,detail) || signal.aborted || closed || res.destroyed) return error(-32603,'Appel annulé');
            const result = await client.call(name,args);
            if (local) return send({result});
            const content = Array.isArray(result.content) ? result.content.filter(x=>x?.type==='text' && typeof x.text==='string')
              .map(x=>x.text).join('\n') : '';
            const text = content || JSON.stringify(result.structuredContent ?? {});
            return send({result:{content:[{type:'text',text:text.slice(0,64000)}],isError:!!result.isError}});
          } finally { pending = false; }
        }
        default: return error(-32601,'Méthode indisponible');
      }
    } catch { if (!res.headersSent) error(-32603,'Serveur MCP indisponible'); }
  });
  const close = async () => {
    if (closed) return;
    closed = true;
    server.close();
    server.closeAllConnections();
    await client.close();
  };
  try {
    await new Promise((resolve,reject)=>{
      server.once('error',reject);
      server.listen(0,'127.0.0.1',resolve);
    });
    host = '127.0.0.1:'+server.address().port;
    if (signal.aborted) throw new Error('cancelled');
    signal.addEventListener('abort',close,{once:true});
    return {url:'http://'+host+token,close};
  } catch (e) {await close();throw e;}
}
module.exports = {endpoint,safeTool,discover,bridge};
