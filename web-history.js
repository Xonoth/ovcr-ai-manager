// Index de navigation local. Aucune lecture des pages, des cookies ou de
// l'historique Chromium. Seules les conversations ouvertes sont indexées.
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { writeAtomicText } = require('./atomic-file');

const ownerKey = account => createHash('sha256').update(JSON.stringify([account.id,account.profile])).digest('hex');
const fail = error => ({ok:false,error});
function conversation(service, raw) {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password || url.port
        || url.searchParams.get('temporary-chat') === 'true') return null;
    const match = service === 'claude' && url.hostname === 'claude.ai'
      ? /^\/chat\/([a-f0-9-]{36})\/?$/i.exec(url.pathname)
      : service === 'chatgpt' && url.hostname === 'chatgpt.com'
        ? /^\/(?:g\/g-[\w-]{1,180}\/)?c\/([a-f0-9-]{36})\/?$/i.exec(url.pathname) : null;
    if (!match || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(match[1])) return null;
    return { key:service+'/'+match[1].toLowerCase(), url:url.origin+url.pathname.replace(/\/$/,'') };
  } catch { return null; }
}

function titleOf(title) {
  if (typeof title !== 'string' || /https?:\/\/|^(?:chatgpt\.com|claude\.ai)\//i.test(title)) return '';
  const name = title.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ')
    .replace(/ (?:–|—|-|\|) (?:ChatGPT|Claude)$/i,'').trim().slice(0,200);
  return /^(?:Claude|ChatGPT|New chat|Nouvelle discussion|Just a moment…|Un instant…)$/i.test(name) ? '' : name;
}

function createWebHistory({ root, storage, keyReady, accounts, profiles, guest }) {
  const file = path.join(root,'web-history.dat');
  let chain = Promise.resolve(), pending = 0;
  let cache;
  const last = new WeakMap();
  async function load() {
    if (cache) return cache;
    try {
      if ((await fs.stat(file)).size > 32000000) return null;
      const bytes = Buffer.from(await fs.readFile(file,'utf8'),'base64');
      const data = JSON.parse((await storage.decryptStringAsync(bytes)).result);
      if (data?.version !== 1 || !Array.isArray(data.rows) || !Array.isArray(data.links)) return null;
      if (!data.rows.every(r => r && typeof r.id === 'string' && typeof r.title === 'string'
          && Number.isSafeInteger(r.updated) && conversation(r.service,r.url)?.url === r.url
          && conversation(r.service,r.url)?.key === r.key && /^[a-f0-9]{64}$/.test(r.owner))) return null;
      return cache = data;
    } catch (e) {
      return e.code === 'ENOENT' ? {version:1,rows:[],links:[]} : null;
    }
  }
  async function save(data) {
    const text = JSON.stringify(data);
    if (Buffer.byteLength(text) > 12000000) return fail('limit');
    if (!await keyReady()) return fail('key');
    const bytes = await storage.encryptStringAsync(text);
    await writeAtomicText(file,bytes.toString('base64'));
    cache = data;
    return {ok:true};
  }
  function operation(fn) {
    return (...args) => {
      if (pending >= 50) return Promise.resolve(fail('busy'));
      pending++;
      chain = chain.then(async () => {
        const current = await accounts();
        if (!current?.ok) return fail('accounts');
        const data = await load();
        if (!data) return fail('unreadable');
        return fn(data,current.accounts,...args);
      }).catch(() => fail('storage')).finally(() => { pending--; });
      return chain;
    };
  }
  function find(list,id) {
    const a = list.find(x => x.id === id);
    return a && a.profile && list.filter(x => x.profile === a.profile).length === 1 ? a : null;
  }

  // La fenêtre donne seulement l'identifiant d'une vue. Le processus
  // principal vérifie le propriétaire de la vue et observe ses navigations.
  const attach = operation(async (_data,list,id,service,viewId) => {
    const acc = find(list,id);
    if (!acc || !['claude','chatgpt'].includes(service) || !Number.isSafeInteger(viewId)) return fail('invalid');
    const view = guest(viewId,acc.profile);
    if (!view) return fail('invalid');
    const owner = ownerKey(acc);
    const old = last.get(view);
    if (old) return {ok:old.owner === owner && old.service === service};
    const state = {owner,service,priorTitle:'',key:''};
    last.set(view,state);
    function record() {
      if (view.isDestroyed()) return;
      const item = conversation(service,view.getURL());
      const name = titleOf(view.getTitle());
      if (!item) { state.key = ''; state.priorTitle = name; return; }
      const changed = state.key !== item.key;
      if (!changed && state.priorTitle === name) return;
      // Les applications Web changent parfois de chemin avant de mettre
      // à jour le titre. Ne pas recopier le titre du fil précédent.
      const title = changed && name === state.priorTitle ? '' : name;
      state.key = item.key;
      state.priorTitle = name;
      capture(id,owner,service,item,title);
    }
    view.on('did-navigate',record);
    view.on('did-navigate-in-page',(_event,_url,main) => { if (main) record(); });
    view.on('page-title-updated',record);
    view.on('did-finish-load',record);
    record();
    return {ok:true};
  });
  const capture = operation(async (data,list,id,owner,service,item,title) => {
    const acc = find(list,id);
    if (!acc || ownerKey(acc) !== owner) return fail('invalid');
    const prev = data.rows.find(r => r.owner === owner && r.key === item.key);
    const name = title || prev?.title || (service === 'claude' ? 'Discussion Claude' : 'Discussion ChatGPT');
    const row = { ...item,owner,service,title:name,id:prev?.id || randomUUID(),updated:Date.now(),favorite:!!prev?.favorite };
    const rows = [row,...data.rows.filter(r => r !== prev)];
    return save({...data,rows});
  });

  const catalog = operation((data,list) => ({
    ok:true,accounts:list.filter(a => find(list,a.id)).map(a => ({
      id:a.id,name:a.name,profile:a.profile,links:data.links.filter(l => l.owner === ownerKey(a)).map(l => l.profile)
    }))
  }));
  const history = operation((data,list,id) => {
    const a = find(list,id);
    if (!a) return fail('invalid');
    const owner = ownerKey(a);
    return {ok:true, rows:data.rows.filter(r => r.owner === owner).map(({id,title,updated,favorite,service}) =>
      ({id,title,updated,favorite,service}))};
  });
  const link = operation(async (data,list,id,profileId) => {
    const acc = id === null ? null : find(list,id);
    if (id !== null && !acc) return fail('invalid');
    const result = await profiles();
    const p = result.ok && result.profiles.find(x => x.id === profileId && !x.archived);
    if (!p) return fail('invalid');
    const owner = acc && ownerKey(acc);
    const links = data.links.filter(l => l.profile !== profileId && !(l.owner === owner && l.tool === p.tool));
    if (owner) links.push({owner,profile:profileId,tool:p.tool});
    return save({...data,links});
  });
  const linked = operation((data,list,profileId) => {
    const link = data.links.find(l => l.profile === profileId);
    if (!link) return {ok:true,rows:[]};
    const acc = list.find(a => ownerKey(a) === link.owner);
    if (!acc || !find(list,acc.id)) return fail('invalid');
    const service = link.tool === 'claude' ? 'claude' : 'chatgpt';
    const rows = data.rows.filter(r => r.owner === link.owner && r.service === service)
      .map(({id,title,updated,favorite}) => ({id,title,updated,favorite,owner:acc.id,service}));
    return {ok:true,rows};
  });
  const action = operation(async (data,list,id,ref,action,profileId) => {
    const acc = find(list,id);
    if (!acc) return fail('invalid');
    const row = data.rows.find(r => r.owner === ownerKey(acc) && r.id === ref);
    if (!row) return fail('invalid');
    if (profileId !== undefined && !data.links.some(l => l.owner === row.owner && l.profile === profileId
        && l.tool === (row.service === 'claude' ? 'claude' : 'codex'))) return fail('invalid');
    if (action === 'open') return {ok:true,id:acc.id,profile:acc.profile,service:row.service,url:row.url};
    if (action === 'forget') return save({...data,rows:data.rows.filter(r => r !== row)});
    if (action !== 'favorite') return fail('invalid');
    return save({...data,rows:data.rows.map(r => r === row ? {...row,favorite:!row.favorite} : r)});
  });
  return {attach,catalog,history,link,linked,action,isIdle:()=>!pending,whenIdle:async () => { while (pending) await chain; }};
}
module.exports = { createWebHistory, conversation, titleOf };
