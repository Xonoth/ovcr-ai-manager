// Lecture locale uniquement. Les archives Web et les dossiers externes
// n'accordent jamais un droit de reprise sur une session du CLI.
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { isId, MAX_ANSWER } = require('./chat-runner');
const {originalQuestion} = require('./chat-context');
const followUp=require('./chat-followup');

function timestamp(value) {
  const ms = typeof value === 'number' ? (value < 1e12 ? value * 1000 : value) : Date.parse(value);
  return Number.isFinite(ms) && ms > 0 && ms < 8640000000000000 ? Math.floor(ms) : 0;
}
function text(value) {
  if (typeof value === 'string') return value.trim();
  if (!Array.isArray(value)) return '';
  return value.map(part => typeof part === 'string' ? part :
    ['text','input_text','output_text'].includes(part?.type) && typeof part.text === 'string' ? part.text : '').join('\n').trim();
}

function transcript(id, title, messages, modified, cwd) {
  if (typeof id !== 'string' || !id || id.length > 200) return null;
  let updated = timestamp(modified), turn,expectsSuggestion=false;
  const turns = [];
  for (const { role, body, date, replace } of messages) {
    if (!body) continue;
    const at = timestamp(date);
    updated = Math.max(updated,at);
    if (role === 'user') {
      expectsSuggestion=!!cwd && body.includes(followUp.instruction);
      turn = { id:randomUUID(), question:cwd ? originalQuestion(body) : body, answer:'', at:at || updated || 1, error:null };
      turns.push(turn);
    } else if (role === 'assistant' && turn) {
      const part=expectsSuggestion?followUp.split(body):{answer:body};
      if (replace) {
        turn.answer='';
        delete turn.followUp;
      }
      turn.answer += (turn.answer ? '\n\n' : '') + part.answer;
      if (part.followUp) turn.followUp=part.followUp;
    }
  }
  if (!turns.length) return null;
  const name = (typeof title === 'string' && title.trim() || turns[0].question)
    .replace(/[\s\x00-\x1f\u202a-\u202e\u2066-\u2069]+/g,' ').trim().slice(0,100);
  if (turns.some(t => t.question.length > 32000 || t.question.includes('\0') || t.answer.length > MAX_ANSWER)) return null;
  return { id, title:name || 'Discussion importée', turns, updated:updated || 1, cwd };
}

function branch(nodes, leaf, parent) {
  const result = [], visited = new Set();
  while (leaf && nodes.has(leaf)) {
    if (visited.has(leaf)) return [];
    visited.add(leaf);
    const item = nodes.get(leaf);
    result.push(item);
    leaf = item?.[parent];
  }
  return result.reverse();
}

function web(tool, item) {
  if (tool === 'claude') {
    if (!Array.isArray(item?.chat_messages)) return null;
    const nodes = item.chat_messages;
    const map = new Map(nodes.filter(m => m?.uuid).map(m => [m.uuid,m]));
    const leaf = item.current_leaf_message_uuid || nodes.at(-1)?.uuid;
    const records = map.get(leaf)?.parent_message_uuid ? branch(map,leaf,'parent_message_uuid') : nodes;
    return transcript(item.uuid,item.name,records.filter(m => ['human','assistant'].includes(m?.sender)).map(m => ({
      role:m.sender === 'human' ? 'user' : 'assistant', body:text(m.text) || text(m.content), date:m.created_at
    })),item.updated_at);
  }
  if (!item?.mapping || typeof item.mapping !== 'object') return null;
  const nodes = new Map(Object.entries(item.mapping));
  const leaf = item.current_node || [...nodes.keys()].at(-1);
  const messages = [];
  for (const node of branch(nodes,leaf,'parent')) {
    const m = node?.message;
    if (!['user','assistant'].includes(m?.author?.role) || m.metadata?.is_visually_hidden_from_conversation || m.channel === 'analysis'
        || (m.recipient && m.recipient !== 'all') || !['text','multimodal_text'].includes(m.content?.content_type)) continue;
    messages.push({ role:m.author.role, body:text(m.content.parts), date:m.create_time });
  }
  return transcript(item.conversation_id || item.id,item.title,messages,item.update_time);
}

function local(tool, raw, expected, internal) {
  const messages = [], legacy = [];
  let cwd, id, title, afterTool=false;
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue;
    const row = JSON.parse(line);
    if (!row) continue;
    if (tool === 'claude') {
      if (row.isSidechain || row.isMeta || row.isCompactSummary) continue;
      if (internal && row.type === 'api-request-route' && row.credential === 'key') return null;
      if (row.type === 'custom-title') title = row.customTitle;
      if (!['user','assistant'].includes(row.type) || row.message?.role !== row.type) continue;
      if (row.sessionId !== expected || (internal && row.cwd && cwd && cwd !== row.cwd)) return null;
      id = row.sessionId;
      cwd ||= row.cwd;
      const body = text(row.message.content);
      // Les sorties d’outils ne sont pas de nouvelles questions. Le prochain
      // texte de Claude remplace l'annonce qui précédait l'appel.
      if (row.type==='user' && Array.isArray(row.message.content) && row.message.content.some(b=>b?.type==='tool_result')) {
        afterTool=true;
        if (!body) continue;
      }
      if (row.type === 'user' && /^<(?:local-command|command-name|command-message|system-reminder|task-notification)/.test(body)) continue;
      messages.push({role:row.type,body,date:row.timestamp,replace:afterTool});
      if (body) afterTool=false;
    } else {
      const m = row.payload;
      if (!m) continue;
      if (row.type === 'session_meta') {
        if (m.id !== expected || m.source?.subagent || m.agent_role) return null;
        id = m.id;
        cwd = m.cwd;
      }
      if (m.phase === 'commentary' || m.channel === 'analysis') continue;
      if (row.type === 'event_msg' && ['user_message','agent_message'].includes(m.type)) {
        legacy.push({role:m.type === 'user_message' ? 'user':'assistant',body:text(m.message),date:row.timestamp,replace:m.phase==='final_answer'});
      }
      if (row.type !== 'response_item' || m.type !== 'message' || !['user','assistant'].includes(m.role)) continue;
      const body = text(m.content);
      if (m.role === 'user' && /^(?:<(?:environment_context|permissions instructions|app-context|turn_aborted|subagent_notification|collaboration_mode)|# AGENTS\.md instructions)/i.test(body)) continue;
      messages.push({role:m.role,body,date:row.timestamp,replace:m.phase==='final_answer'});
    }
  }
  if (!isId(id)) return null;
  return transcript(id,title,messages.some(m => m.role === 'user') ? messages : legacy,null,cwd);
}

const safe = async file => !path.relative(file,await fs.realpath(file));
async function collect({tool,kind,paths,project,projects,seen,filesOnly = false}) {
  const found = new Map();
  let skipped = 0, bytes = 0, count = 0, capped = false, folders = 0;
  const internal = kind === 'profile';
  function add(item,file) {
    if (!item) { skipped++; return; }
    if (internal && (typeof item.cwd !== 'string' || !path.isAbsolute(item.cwd)
        || !(projects || [project]).some(dir => !path.relative(dir,item.cwd)))) return;
    if (found.size >= 3000) { capped = true; return; }
    const key = createHash('sha256').update(kind + '/' + tool + '/' + item.id).digest('hex');
    if (!found.has(key) || found.get(key).updated < item.updated) found.set(key,{...item,key,file});
  }
  async function file(file, id) {
    try {
      const stat = await fs.lstat(file);
      const signature = stat.size + '/' + stat.mtimeMs;
      if (seen?.get(file) === signature) return;
      if (!stat.isFile() || stat.nlink !== 1 || !await safe(file) || stat.size > 64*1024*1024) { skipped++; return; }
      if (++count > 1200 || (bytes += stat.size) > 160*1024*1024) { capped = true; return; }
      const raw = (await fs.readFile(file,'utf8')).replace(/^\uFEFF/,'');
      if (kind === 'web') {
        const list = JSON.parse(raw);
        if (!Array.isArray(list)) { skipped++; return; }
        for (const obj of list) {
          if (capped) break;
          add(web(tool,obj));
        }
      } else {
        add(local(tool,raw,id,internal),file);
        seen?.set(file,signature);
      }
    } catch { skipped++; }
  }
  async function walk(dir, depth) {
    try {
      if (++folders > 1700) { capped = true; return; }
      if (!await safe(dir)) return;
      const entries = await fs.readdir(dir,{withFileTypes:true});
      for (const entry of entries.sort((a,b) => b.name.localeCompare(a.name))) {
        if (capped) break;
        const f = path.join(dir,entry.name);
        if (entry.isDirectory() && depth > 0 && (tool === 'claude' || /^\d{2,4}$/.test(entry.name))) {
          await walk(f,depth-1);
        } else if (entry.isFile() && entry.name.endsWith('.jsonl')) {
          const id = entry.name.slice(-42,-6);
          if (isId(id) && (tool === 'claude' ? entry.name === id+'.jsonl' : entry.name.startsWith('rollout-'))) await file(f,id);
        }
      }
    } catch (e) { if (e.code !== 'ENOENT') skipped++; }
  }
  if (kind === 'web') {
    for (const f of paths) if (!capped && /\.json$/i.test(f)) await file(f);
  } else if (filesOnly) {
    for (const f of paths) {
      if (capped) break;
      const id = path.basename(f).slice(-42,-6);
      if (f.endsWith('.jsonl') && isId(id)) await file(f,id);
    }
  } else await walk(paths[0],tool === 'claude' ? 1 : 3);
  return { items:[...found.values()].sort((a,b) => b.updated-a.updated), skipped, capped };
}

module.exports = { collect, local, web };
