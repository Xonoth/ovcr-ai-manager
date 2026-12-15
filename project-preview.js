// Une session éphémère par aperçu. Aucun serveur n'est ouvert sur le PC.
const {randomUUID}=require('node:crypto');
const path=require('node:path');
const {checked}=require('./code-duo');
const {validName}=require('./chat-context');
const staticOrigin='https://preview.invalid';
const types=new Map(Object.entries({
  '.html':'text/html','.htm':'text/html','.js':'text/javascript','.mjs':'text/javascript',
  '.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json',
  '.svg':'image/svg+xml','.png':'image/png','.jpeg':'image/jpeg','.jpg':'image/jpeg','.gif':'image/gif',
  '.webp':'image/webp','.ico':'image/x-icon','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf','.avif':'image/avif'
}));
function localUrl(raw) {
  if (typeof raw!=='string' || raw.length>1500 || !/^http:\/\/(?:localhost|127\.0\.0\.1):[0-9]{1,5}(?:\/|$)/i.test(raw) ||
    /[\x00-\x20\\]/.test(raw)) return;
  try {
    const url=new URL(raw);
    if (!url.username && !url.password && Number(url.port)>0) return url;
  } catch { /* adresse incomplète */ }
}
function resource(name) {
  const ext=path.extname(name).toLowerCase();
  if (!types.has(ext) || !validName(name.slice(0,-ext.length)+'.asset')) return;
  if (!validName(name) && !['.png','.jpg','.jpeg','.gif','.webp','.ico','.woff','.woff2','.ttf','.avif'].includes(ext)) return;
  return types.get(ext);
}
function allowed(origin,value) {
  try {
    const url=new URL(value);
    if (url.username || url.password) return false;
    return url.origin===origin && ['https:','http:'].includes(url.protocol) ||
      (origin!==staticOrigin && url.protocol==='ws:' && 'http://'+url.host===origin);
  } catch {return false;}
}
const policy="default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; base-uri 'self'; form-action 'none'; object-src 'none'; frame-src 'none'; worker-src 'none'";
async function serve(root,request) {
  const reject=()=>new Response('Ressource indisponible',{status:404,headers:{'Content-Type':'text/plain','Cache-Control':'no-store'}});
  try {
    if (!['GET','HEAD'].includes(request.method) || !allowed(staticOrigin,request.url)) return reject();
    let name=decodeURIComponent(new URL(request.url).pathname.slice(1));
    if (!name || name.endsWith('/')) name+='index.html';
    const mime=resource(name);
    if (!mime) return reject();
    const file=await checked(root,name);
    if (!file || file.bytes.length>8*1024*1024) return reject();
    return new Response(request.method==='HEAD'?null:file.bytes,{headers:{'Content-Type':mime+(/^(text|application)/.test(mime)?'; charset=utf-8':''),
      'X-Content-Type-Options':'nosniff','Content-Security-Policy':policy,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
  } catch {return reject();}
}
function create({session,confirm}) {
  const active=new Map(),isolated=new WeakSet();
  function drop(key) {
    const item=active.get(key);
    if (!item) return;
    active.delete(key);
    clearTimeout(item.timer);
    item.ses.clearStorageData().catch(()=>{});
  }
  async function open({key:owner,dir,profile,tool,request,valid}) {
    const {name,url}=request;
    const local=typeof url==='string';
    const target=local?localUrl(url):null;
    if (local && !target || !local && (!validName(name) || !/\.html?$/i.test(name))) return {ok:false,error:'address'};
    const src=local?target.href:staticOrigin+'/'+name.split('/').map(encodeURIComponent).join('/');
    if (!local && !await checked(dir,name).catch(()=>null)) return {ok:false,error:'missing'};
    if (local && !await confirm({name:profile,tool,dir,origin:target.origin})) return {ok:false,error:'cancelled'};
    if (!valid() || active.size>=4) return {ok:false,error:'busy'};
    const key='preview-'+randomUUID(),origin=local?target.origin:staticOrigin;
    const ses=session.fromPartition(key,{cache:false});
    isolated.add(ses);
    for (const preload of ses.getPreloadScripts()) ses.unregisterPreloadScript(preload.id);
    ses.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false));
    ses.setPermissionCheckHandler(()=>false);
    ses.setDevicePermissionHandler(()=>false);
    ses.setDisplayMediaRequestHandler((_request,callback)=>callback({}));
    ses.on('will-download',event=>event.preventDefault());
    const live=()=>active.has(key) && valid();
    ses.webRequest.onBeforeRequest((details,callback)=>{
      callback({cancel:!live() || !allowed(origin,details.url)});
    });
    if (!local) ses.protocol.handle('https',req=>live()?serve(dir,req):new Response(null,{status:403}));
    const timer=setTimeout(()=>drop(key),30000);
    timer.unref?.();
    active.set(key,{ses,src,timer,used:false,owner,origin,logs:[],requests:[],live});
    return {ok:true,partition:key,src};
  }
  function attach(partition,src) {
    const item=active.get(partition);
    if (!item || item.used || src!==item.src) return false;
    item.used=true;
    return true;
  }
  function guard(contents) {
    if (!isolated.has(contents.session)) return false;
    contents.setWindowOpenHandler(()=>({action:'deny'}));
    contents.on('will-attach-webview',event=>event.preventDefault());
    for (const [key,item] of active) if (contents.session===item.ses) {
      clearTimeout(item.timer);
      item.contents=contents;
      const log=text=>{
        item.logs.push(require('./project-tests').scrub(String(text)).slice(0,600));
        if (item.logs.length>40) item.logs.shift();
      };
      contents.on('console-message',event=>log(event.message));
      item.ses.webRequest.onCompleted(e=>{
        if (!allowed(item.origin,e.url)) return;
        const resource=new URL(e.url).pathname.slice(0,320);
        item.requests.push({method:e.method,path:resource,status:e.statusCode,type:e.resourceType});
        if (item.requests.length>60) item.requests.shift();
        if (e.statusCode>=400) log('HTTP '+e.statusCode+' '+resource);
      });
      item.ses.webRequest.onErrorOccurred(e=>log(e.error+' · '+e.resourceType));
      const origin=new URL(item.src).origin;
      const check=(event,url)=>{if (!active.has(key) || !allowed(origin,url)) event.preventDefault();};
      contents.on('will-navigate',check);
      contents.on('will-redirect',check);
      contents.once('destroyed',()=>drop(key));
      break;
    }
    return true;
  }
  function page(owner,partition) {
    const item=active.get(partition);
    if (!item || owner!==item.owner || !item.used || !item.live() || !item.contents || item.contents.isDestroyed()
        || !allowed(item.origin,item.contents.getURL())) return;
    return item;
  }
  async function pick(owner,{partition,x,y}) {
    const item=page(owner,partition);
    if (!item || ![x,y].every(n=>Number.isFinite(n) && n>=0 && n<1)) return {ok:false,error:'preview'};
    const element=await require('./preview-pilot').run(item.contents,{action:'pick',x,y}).catch(()=>null);
    return element && page(owner,partition)===item?{ok:true,element,path:new URL(item.contents.getURL()).pathname}:{ok:false,error:'pick'};
  }
  function pilot(owner,partition,approve) {
    const item=page(owner,partition);
    if (item) return require('./preview-pilot').create(item,()=>page(owner,partition)===item,approve);
  }
  return {open,guard,attach,pick,pilot,reset:()=>{for(const key of active.keys()) drop(key);}};
}
module.exports={localUrl,resource,allowed,serve,create};
