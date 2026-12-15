// Échanges de contrôle avec les CLI locaux, depuis le dossier neutre du
// profil. Aucune saisie utilisateur et aucun identifiant de session repris.
const { spawn } = require('node:child_process');
const { environment, terminalArguments, claudeSubscriptionOptions } = require('./code-tools');

function query(ctx,args,start,begin,receive) {
  return new Promise(resolve => {
    const child = start(ctx.exe,args,{ windowsHide:true, shell:false, cwd:ctx.neutral,
      env:environment(process.env,ctx.tool,ctx.home), stdio:['pipe','pipe','ignore'] });
    const timer = setTimeout(() => finish(),15000);
    let pending = '', size = 0, finished = false;
    function finish(data) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (child.exitCode === null) child.kill();
      resolve(data);
    }
    function send(data) { child.stdin.write(JSON.stringify(data) + '\n'); }
    function line(raw) {
      if (finished || !raw.trim()) return;
      let msg;
      try { msg = JSON.parse(raw); } catch { return; }
      receive(msg,send,finish);
    }
    child.once('error',() => finish());
    child.once('close',() => { line(pending); finish(); });
    child.stdin.on('error',() => finish());
    child.stdout.setEncoding('utf8');
    child.stdout.on('data',chunk => {
      if (finished) return;
      size += chunk.length;
      if (size > 2097152) return finish();
      const lines = (pending + chunk).split('\n');
      pending = lines.pop();
      for (const raw of lines) line(raw);
    });
    begin(send,child.stdin);
  });
}

async function codexQuery(ctx,models,start) {
  const options = await terminalArguments({ ...ctx, action:'start' });
  const result = [];
  let id = 1;
  return query(ctx,[...options,'app-server'],start,send => {
    send({id,method:'initialize',params:{clientInfo:{name:'ai_manager',title:'AI Manager',version:'1.0.0'}}});
  },(msg,send,finish) => {
    if (msg?.id !== id) return;
    if (!msg.result) return finish();
    if (id === 1) {
      send({method:'initialized',params:{}});
      if (!models) return send({id:++id,method:'account/rateLimits/read'});
    } else {
      if (!models) return finish(msg.result);
      if (!Array.isArray(msg.result.data)) return finish();
      result.push(...msg.result.data.slice(0,100));
      if (!msg.result.nextCursor || id >= 5) return finish(result);
    }
    const params = {limit:100,includeHidden:false};
    if (id > 1) params.cursor = msg.result.nextCursor;
    send({id:++id,method:'model/list',params});
  });
}

function claudeQuery(ctx,models,start) {
  const base = ctx.source === 'api' ? ['--bare','--setting-sources','','--strict-mcp-config'] : claudeSubscriptionOptions();
  // Seul le rapport a besoin d'une commande interne. La découverte des
  // modèles s'arrête dès le message d'initialisation, sans tour de chat.
  const flags = models ? [...base,'--input-format','stream-json'] : base.filter(x => x !== '--disable-slash-commands');
  return query(ctx,[...flags,'--print','--verbose','--output-format','stream-json',
    '--no-session-persistence','--tools','','--permission-mode','dontAsk'],start,(send,stdin) => {
    if (models) send({type:'control_request',request_id:'models',request:{subtype:'initialize'}});
    stdin.end(models ? '' : '/usage');
  },(msg,_send,finish) => {
    if (models && msg?.type === 'control_response' && msg.response?.request_id === 'models') {
      finish(msg.response.response?.models);
    } else if (!models && msg?.type === 'assistant' && msg.usage_report) finish(msg.usage_report);
  });
}

const validModel = id => typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}(?:\[1m\])?$/.test(id);
// Les modes de délégation et de travail continu ne sont pas de simples
// niveaux de raisonnement. Ne proposer que les niveaux annoncés par le CLI.
const efforts = ['none','minimal','low','medium','high','xhigh','max'];
const validEffort = value => efforts.includes(value);
function effortLevels(tool,entry) {
  const claude = tool === 'claude';
  const levels = claude ? entry.supportedEffortLevels : entry.supportedReasoningEfforts;
  if (!Array.isArray(levels) || (claude && entry.supportsEffort === false)) return [];
  const available = new Set(levels.map(level => claude ? level : level?.reasoningEffort));
  return efforts.filter(level => available.has(level) && (!claude || !['none','minimal'].includes(level)));
}
function catalog(tool,items) {
  const options = new Map();
  let autoEfforts = [];
  if (Array.isArray(items)) for (const entry of items) {
    const id = tool === 'claude' ? entry?.value : entry?.model || entry?.id;
    if (!validModel(id) || entry.hidden || options.has(id)) continue;
    const levels = effortLevels(tool,entry);
    if (tool === 'claude' ? id === 'default' : entry.isDefault === true) autoEfforts = levels;
    if (id === 'default') continue;
    const name = typeof entry.displayName === 'string' && entry.displayName
      .replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,96);
    options.set(id,{id,label:name || id,efforts:levels});
  }
  return {options:[...options.values()],autoEfforts};
}

async function readModels(ctx,start = spawn) {
  const probe = ctx.tool === 'claude' ? claudeQuery : codexQuery;
  return catalog(ctx.tool,await probe(ctx,true,start));
}

async function usageData(ctx,start = spawn) {
  const probe = ctx.tool === 'claude' ? claudeQuery : codexQuery;
  return probe(ctx,false,start);
}

module.exports = { readModels, validModel, validEffort, catalog, usageData };
