// Ne conserver que des catégories connues et les chemins relatifs du projet.
// Les détails de commande sont éphémères. Aucune sortie brute dans l'archive.
const path = require('node:path');
const {scrub}=require('./project-tests');
const excerpt=(value,n)=>typeof value==='string'?scrub(value.slice(0,n+256)).trim().slice(0,n):'';
const claudeKinds = new Map(Object.entries({
  Read:'read',Glob:'list',Grep:'search',Write:'write',Edit:'edit',MultiEdit:'edit',NotebookEdit:'edit',
  Bash:'command',PowerShell:'command',Agent:'agent',Task:'agent',TodoWrite:'tasks',TaskCreate:'tasks',TaskUpdate:'tasks',TaskList:'tasks',WebSearch:'web',WebFetch:'web'
}));
const codexKinds = new Map(Object.entries({
  command_execution:'command',file_change:'edit',web_search:'web',mcp_tool_call:'mcp',
  collab_tool_call:'agent',todo_list:'tasks',image_view:'read',context_compaction:'compact'
}));
function createActivity({tool,cwd,live}) {
  const events = new Map();
  let tasks=[];
  function plan(rows) {
    if (!Array.isArray(rows)) return;
    tasks=rows.slice(0,40).map(t=>({
      text:excerpt(t?.step || t?.content || t?.text,180),
      state:t?.completed || t?.status==='completed'?'done':['inProgress','in_progress'].includes(t?.status)?'active':'pending'
    })).filter(t=>t.text);
  }
  function relative(file) {
    if (typeof file!=='string' || !file || file.length>4096 || /[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(file)) return '';
    const name = path.relative(cwd,path.resolve(cwd,file));
    if (path.isAbsolute(name) || name.startsWith('..') || name.includes(':')) return '';
    return name.split(path.sep).join('/').slice(0,120);
  }
  function record(id,kind,state,file,command,output,code) {
    if (typeof id!=='string' || !id || id.length>160) return;
    const prev = events.get(id);
    if (!prev && !kind) return;
    const name = relative(file) || prev?.file;
    const item={kind:kind || prev.kind,state,...(name ? {file:name} : {})};
    if (live) {
      item.started=prev?.started || Date.now();
      if (state!=='active') item.duration=Math.max(0,Date.now()-item.started);
      if (Number.isSafeInteger(code)) item.code=code;
      if (item.kind==='command') {
        item.command=excerpt(command,400) || prev?.command;
        item.output=excerpt(output,700) || prev?.output;
      }
    }
    events.set(id,item);
    if (events.size>40) events.delete(events.keys().next().value);
  }
  function track(msg) {
    if (tool==='codex') {
      const row = msg.item;
      if (!row || !['item.started','item.updated','item.completed'].includes(msg.type)) return;
      const kind = codexKinds.get(row.type);
      if (!kind) return;
      if (row.type==='todo_list') plan(row.items);
      const bad = ['failed','declined','error','cancelled'].includes(row.status) || (Number.isInteger(row.exit_code) && row.exit_code!==0);
      const state = bad ? 'error' : msg.type==='item.completed' ? 'done' : 'active';
      if (row.type==='file_change' && Array.isArray(row.changes) && row.changes.length) {
        events.delete(row.id);
        for (const [i,change] of row.changes.slice(0,40).entries()) {
          if (typeof row.id==='string') record(row.id+'/'+i,change?.kind==='add' ? 'write' : change?.kind==='delete' ? 'delete' : 'edit',state,change?.path);
        }
      } else record(row.id,kind,state,null,row.command,row.aggregated_output,row.exit_code);
      return;
    }
    function block(part) {
      if (part?.type==='tool_use') {
        if (part.name==='TodoWrite') plan(part.input?.todos);
        record(part.id,String(part.name).startsWith('mcp__') ? 'mcp' : claudeKinds.get(part.name) || 'tool','active',part.input?.file_path,part.input?.command);
      }
      if (part?.type==='tool_result') {
        const text=Array.isArray(part.content)?part.content.find(x=>x?.type==='text')?.text:part.content;
        record(part.tool_use_id,null,part.is_error ? 'error' : 'done',null,null,text);
      }
    }
    if (msg.type==='stream_event' && msg.event?.type==='content_block_start') block(msg.event.content_block);
    if (['assistant','user'].includes(msg.type) && Array.isArray(msg.message?.content)) msg.message.content.forEach(block);
  }
  function snapshot(final = false) {
    return [...events.values()].map(item=>{
      const copy={...item};
      delete copy.started;
      if (final) {
        delete copy.command;
        delete copy.output;
        if (copy.state==='active') copy.state='unknown';
      }
      return copy;
    });
  }
  return {track,snapshot,plan,tasks:()=>tasks};
}
module.exports = {createActivity};
