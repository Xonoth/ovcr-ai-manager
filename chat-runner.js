// Une invocation par tour. Seuls les identifiants rendus par les CLI
// peuvent servir à reprendre une conversation. Aucun shell ni pseudo-terminal.
const { spawn } = require('node:child_process');
const { StringDecoder } = require('node:string_decoder');
const { environment, terminalArguments, claudeSubscriptionOptions } = require('./code-tools');
const { tokenCount } = require('./chat-usage');
const { validModel, validEffort } = require('./chat-probe');
const {createActivity} = require('./chat-activity');
const {createLive}=require('./chat-live');
const {codexFiles,claudeInput}=require('./chat-images');
const followUp=require('./chat-followup');

const isId = value => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
const MAX_ANSWER = 128000;

async function command(ctx,imagePaths=[],schemaPath) {
  const { tool, home, remote, edit, apiKey } = ctx;
  const schema=ctx.planSchema || ctx.reviewSchema;
  if (ctx.planSchema && (!ctx.planner || !ctx.child) ||
      ctx.reviewSchema && (!ctx.teamSummary || ctx.child || ctx.planner || ctx.planSchema || ctx.forkFrom) ||
      schema && (edit || remote!==null || (tool==='codex' && !schemaPath))) {
    throw new Error('plan');
  }
  const fork=ctx.forkFrom;
  if (fork!=null && (!isId(fork) || remote!==null || ctx.child)) throw new Error('conversation');
  if (remote !== null && !isId(remote)) throw new Error('conversation');
  if (ctx.model !== undefined && ctx.model !== '' && !validModel(ctx.model)) throw new Error('model');
  const model = ctx.model ? ['--model',ctx.model] : [];
  if (ctx.effort !== undefined && ctx.effort !== '' && !validEffort(ctx.effort)) throw new Error('effort');
  const effort = !ctx.effort ? [] : tool === 'codex'
    ? ['-c','model_reasoning_effort="' + ctx.effort + '"'] : ['--effort',ctx.effort];
  const env = environment(process.env, tool, home);
  const relay = ctx.relay;
  const live=ctx.live && !ctx.child && !ctx.scheduled && !ctx.teamSummary && !relay && !(tool==='codex' && ctx.autonomous);
  if (ctx.interactive && (!live || !edit)) throw new Error('permissions');
  if (relay!==undefined && !/^http:\/\/127\.0\.0\.1:\d{1,5}\/mcp\/[0-9a-f-]{36}$/.test(relay)) throw new Error('mcp');
  if (tool === 'codex') {
    const options = await terminalArguments({ ...ctx, action: 'start' });
    if (live) return {env,live:true,args:[...options,'app-server']};
    if (relay) options.push('-c','mcp_servers.aimanager.url='+JSON.stringify(relay),
      '-c','mcp_servers.aimanager.required=true','-c','mcp_servers.aimanager.default_tools_approval_mode="approve"');
    // Garder l’authentification du profil, sans charger des serveurs ou hooks
    // ajoutés à son config.toml pour une invocation du terminal interactif.
    const isolated = relay || ctx.child || ctx.scheduled || ctx.teamSummary || ctx.autonomous;
    return { env, args: [...options, ...effort, 'exec', '--json', ...(isolated?['--ignore-user-config']:[]),
      ...(ctx.child?['--ephemeral']:[]), ...(schema?['--output-schema',schemaPath]:[]),
      ...model, '--sandbox', edit ? 'workspace-write' : 'read-only',
      '--skip-git-repo-check', ...(fork ? ['fork'] : remote ? ['resume'] : []),
      ...imagePaths.map(file=>'--image='+file), ...(fork || remote ? [fork || remote] : []), '-'] };
  }
  if (tool !== 'claude') throw new Error('tool');
  let flags;
  if (ctx.source === 'subscription' && apiKey === undefined) {
    flags = claudeSubscriptionOptions();
  } else if (ctx.source === 'api' && validKey(apiKey)) {
    env.ANTHROPIC_API_KEY = apiKey;
    flags = ['--bare', '--setting-sources', '', '--strict-mcp-config'];
  } else throw new Error('key');
  if (relay) {
    // Le mode de dépannage ignore même les serveurs explicitement fournis.
    // Seul le relais local contrôlé et approuvé pour ce tour est chargé.
    if (ctx.source==='subscription') {
      flags = flags.filter(x=>x!=='--safe-mode');
      flags.push('--setting-sources','');
    }
    flags.push('--mcp-config',JSON.stringify({mcpServers:{aimanager:{type:'http',url:relay}}}),
      '--allowedTools','mcp__aimanager');
  }
  if (ctx.child) flags.push('--no-session-persistence');
  if (schema) flags.push('--json-schema',JSON.stringify(schema));
  if (live) {
    // Rendre la checklist de session disponible également sur les modèles
    // qui n'activent pas d'outil de suivi des tâches par défaut.
    env.CLAUDE_CODE_ENABLE_TASKS='0';
    env.CLAUDE_CODE_ENABLE_TODO_TOOLS='1';
    if (ctx.source==='api') flags.push('--restricted');
    const tools='Read,Glob,Grep,TodoWrite'+(edit?',Edit,Write':'')+(ctx.interactive?',Bash':'');
    return {env,live:true,args:[...flags,...model,...effort,'--print','--verbose','--output-format','stream-json',
      '--input-format','stream-json','--include-partial-messages','--replay-user-messages',
      '--append-system-prompt','Pour un travail en plusieurs étapes, utilise TodoWrite et tiens les tâches à jour.',
      '--tools',tools,'--allowedTools','TodoWrite','--permission-mode',ctx.interactive?'default':edit?'acceptEdits':'dontAsk',
      ...(ctx.interactive?['--permission-prompt-tool','stdio']:[]),
      ...(fork?['--resume',fork,'--fork-session']:remote?['--resume',remote]:[])]};
  }
  return { env, args: [...flags, ...model, ...effort, '--print', '--verbose', '--output-format', 'stream-json',
    '--include-partial-messages',
    ...(ctx.images?.length ? ['--input-format','stream-json'] : []),
    '--tools', edit ? 'Read,Glob,Grep,Edit,Write' : 'Read,Glob,Grep',
    '--permission-mode', edit ? 'acceptEdits' : 'dontAsk',
    ...(fork ? ['--resume',fork,'--fork-session'] : remote ? ['--resume', remote] : [])] };
}

function validKey(key) {
  return typeof key === 'string' && /^sk-ant-api[a-zA-Z0-9_-]{20,480}$/.test(key);
}

function classify(text) {
  if (/image.{0,80}(invalid|size|large|support|process|format)|(?:unsupported|invalid|cannot read|does not support).{0,30}image/i.test(text)) return 'image';
  if (/mcp.{0,80}(?:failed|error|unavailable)|failed.{0,80}mcp/i.test(text)) return 'mcp';
  if (/rate.?limit|quota|usage limit|too many requests|429/i.test(text)) return 'quota';
  if (/reasoning[_ .-]?effort|--effort|effort (level|is not supported)|unsupported effort/i.test(text)) return 'effort';
  if (/model.{0,150}(?:not (?:available|supported|found|allowed)|unavailable|does not exist|not have access)|(?:invalid|unsupported|unknown|access to (?:the|this)) model|model_not_found/i.test(text)) return 'model';
  if (/credit balance|billing|insufficient.credit/i.test(text)) return 'billing';
  if (/unauthori[sz]ed|authentication|sign in|invalid.*key|not logged|\/login|oauth.*expired|401\b/i.test(text)) return 'auth';
  if (/session.*not found|no (?:conversation|session)|thread not found|could not find.*thread|no rollout/i.test(text)) return 'missingThread';
  if (/sandbox|MXC|permission denied/i.test(text)) return 'sandbox';
  if (/unknown option|unrecognized|unexpected argument/i.test(text)) return 'version';
  if (/network|connect|timed? out/i.test(text)) return 'network';
  return 'provider';
}

function runChat(ctx, update, start = spawn, prepare = command) {
  const schema=ctx.planSchema || ctx.reviewSchema;
  const suggest=ctx.suggest && !ctx.child && !ctx.planner && !schema && !ctx.scheduled && !ctx.autonomous;
  if (suggest) ctx={...ctx,text:require('./chat-context').withSuggestion(ctx.text)};
  let child, stopped = false, fault, complete = false, remote = ctx.remote;
  let answer = '', preview = '', activity = 'thinking', timer, dirty;
  let tokens, usedModel, live, closing, startup, commentary='';
  let messageId, phase, nextClaudeMessage=false;
  const pastMessages=new Set();
  const actions = createActivity(ctx);
  const finish = error => {
    live?.dispose();
    const steps = actions.snapshot(true);
    return {...(suggest?followUp.split(answer || preview):{answer:answer || preview}),remote,error:stopped ? 'cancelled' : error,
      ...live?.view(true),...(actions.tasks().length?{tasks:actions.tasks()}:{}),
      ...(steps.length ? {actions:steps} : {}),...(tokens ? {tokens} : {}),...(usedModel ? {usedModel} : {})};
  };
  function stop(reason) {
    live?.dispose();
    if (!reason) stopped = true;
    else fault = reason;
    if (child && child.exitCode === null && !child.killed) child.kill();
  }
  function report() {
    if (dirty || stopped) return;
    dirty = setTimeout(() => {
      dirty = null;
      const current=answer || preview || commentary;
      if (!stopped) update({ answer: suggest?followUp.split(current,true).answer:current, activity, actions:actions.snapshot(),
        ...(actions.tasks().length?{tasks:actions.tasks()}:{}),...live?.view() });
    }, 75);
  }
  function event(msg) {
    if (!msg || typeof msg !== 'object' || stopped || fault) return;
    const type = msg.type;
    if (type==='thread.started' || msg.subtype==='init') clearTimeout(startup);
    actions.track(msg);
    if (ctx.tool==='claude' && msg.parent_tool_use_id) return report();
    if (ctx.tool === 'claude' && type === 'assistant' && validModel(msg.message?.model)) {
      usedModel = msg.message.model;
    }
    if (type === (ctx.tool === 'codex' ? 'turn.completed' : 'result')) tokens = tokenCount(ctx.tool,msg.usage);
    const sessionId = ctx.tool === 'codex' ? msg.thread_id : msg.session_id;
    if (type === 'thread.started' || (ctx.tool === 'claude' && (type === 'result' || msg.subtype === 'init'))) {
      if (!isId(sessionId) || (remote && remote !== sessionId) || sessionId===ctx.forkFrom) return stop('missingThread');
      remote = sessionId;
    }
    if (ctx.tool === 'codex') {
      if (type==='thread.started' && validModel(msg.model)) usedModel=msg.model;
      // Les deltas appartiennent à un message. La fin contient son texte intégral,
      // même si le CLI a déjà envoyé une progression ou rejoue la notification.
      const item=msg.item?.type==='agent_message' ? msg.item : null;
      if (type==='live.delta' || (item && (type==='item.started' || type==='item.completed'))) {
        const id=item?.id ?? msg.itemId;
        if (pastMessages.has(id)) return;
        if (id!==messageId || type==='item.started') {
          if (messageId && id!==messageId) pastMessages.add(messageId);
          messageId=id;
          phase=item?.phase;
          preview='';
          if (phase==='commentary') commentary='';
        }
        if (type==='live.delta' && typeof msg.text==='string') {
          answer='';
          if (phase==='commentary') commentary=(commentary+msg.text).slice(0,4000);
          else preview+=msg.text;
        }
        if (type==='item.completed') {
          if (id) pastMessages.add(id);
          const full=typeof item.text==='string' ? item.text : null;
          if ((item.phase ?? phase)==='commentary') {
            commentary=(full ?? (preview || commentary)).slice(0,4000);
            answer='';
          } else if (full || preview) {
            answer=full || preview;
            commentary='';
          }
          preview='';
        }
      }
      if (type === 'turn.failed') fault = classify(msg.error?.message);
      if (type === 'error') preview = '';
      if (type === 'turn.completed') complete = true;
      if (type === 'item.started' && msg.item?.type === 'command_execution') activity = 'command';
      if (type === 'item.completed') activity = 'thinking';
    } else {
      if (type === 'stream_event') {
        const part = msg.event;
        // Un appel d’outil peut séparer deux messages d’un même tour. Garder
        // ensemble les différents blocs du message, sans le texte du précédent.
        if (part?.type==='message_start' || part?.type==='message_stop') nextClaudeMessage=true;
        if (part?.type === 'content_block_delta' && part.delta?.type === 'text_delta'
            && typeof part.delta.text === 'string') {
          if (nextClaudeMessage) {
            answer=preview='';
            complete=false;
            nextClaudeMessage=false;
          }
          preview+=part.delta.text;
        }
        if (part?.content_block?.type === 'tool_use') activity = 'command';
      }
      if (type === 'result') {
        if (ctx.planSchema && msg.subtype==='error_max_structured_output_retries') fault='crewPlanFormat';
        else if (msg.is_error || msg.subtype !== 'success') fault = classify(msg.result);
        else if (schema && Object.hasOwn(msg,'structured_output')) {
          answer=JSON.stringify(msg.structured_output);
          complete=true;
        }
        else if (typeof msg.result === 'string') { answer = msg.result; complete = true; }
      }
      if (type === 'user') {
        nextClaudeMessage=true;
        activity='thinking';
      }
    }
    if (answer.length > MAX_ANSWER || preview.length > MAX_ANSWER) {
      answer = (answer || preview).slice(0, MAX_ANSWER);
      return stop('limit');
    }
    report();
  }
  const files=codexFiles();
  const done = (async () => {
    let paths=[];
    if (ctx.images?.length && ctx.tool==='codex') {
      try { paths=await files.stage(ctx.neutral,ctx.images); }
      catch { return finish('image'); }
    }
    const schemaPath=schema && ctx.tool==='codex' ? await files.schema(ctx.neutral,schema) : undefined;
    const { env, args, live:duplex } = await prepare(ctx,paths,schemaPath);
    if (stopped) return finish();
    return new Promise(resolve => {
      child = start(ctx.exe, args, { windowsHide: true, shell: false, cwd: ctx.cwd, env, stdio: ['pipe','pipe','pipe'] });
      const decoder = new StringDecoder('utf8');
      let pending = '', errorKind;
      const line = raw => {
        if (raw.length > 4194304) return stop('limit');
        if (!raw.trim()) return;
        try {
          const msg = JSON.parse(raw);
          if (msg?.type === 'error') errorKind = classify(msg.message);
          if (live) live.receive(msg);
          else event(msg);
        } catch (e) { if (live && !(e instanceof SyntaxError)) stop('provider'); }
      };
      child.stdout.on('data', chunk => {
        pending += decoder.write(chunk);
        const lines = pending.split('\n');
        pending = lines.pop();
        if (pending.length > 4194304) { pending = ''; return stop('limit'); }
        for (const raw of lines) line(raw);
      });
      child.stderr.on('data', chunk => {
        const kind = classify(chunk.toString('utf8'));
        if (kind !== 'provider') errorKind = kind;
      });
      child.stdin.on('error', () => { errorKind ||= 'launch'; if (live && !closing) stop('launch'); });
      child.on('error', () => { fault = 'launch'; });
      child.once('close', code => {
        line(pending + decoder.end());
        const ok = (code === 0 || !!closing) && complete && remote && (answer || preview).trim();
        resolve(finish(fault || (ok ? null : errorKind || 'provider')));
      });
      timer = setTimeout(() => stop('timeout'), 30 * 60 * 1000);
      if (duplex) {
        live=createLive(ctx,{paths,event,stop,report,classify,isId,plan:actions.plan,
          write(message) {
            if (!child.stdin.writable || stopped || fault) return stop('launch');
            child.stdin.write(JSON.stringify(message)+'\n');
          },
          close() {
            closing=setTimeout(()=>{if(child.exitCode===null && !child.killed) child.kill();},2200);
            child.stdin.end();
          }});
        startup=setTimeout(()=>stop('version'),45000);
        live.start();
      } else child.stdin.end(ctx.tool==='claude' && ctx.images?.length ? claudeInput(ctx) : ctx.text, 'utf8');
    });
  })().catch(() => finish('launch')).finally(() => {
    clearTimeout(dirty);clearTimeout(timer);clearTimeout(closing);clearTimeout(startup);return files.clear();
  });
  return {done,cancel:()=>stop(),steer:text=>live?.steer(text),decide:(id,allow)=>live?.decide(id,allow)};
}

module.exports = { runChat, command, validKey, isId, MAX_ANSWER };
