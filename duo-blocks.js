// Diff à N versions. Chaque intervalle est exprimé dans les lignes du
// projet d'origine. Deux insertions au même emplacement demandent un choix.
const {isUtf8}=require('node:buffer');
const {diffLines}=require('./line-diff');
function plan(base,writers) {
  const valid=file=>file && file.bytes.length<=256*1024 && !file.bytes.includes(0) && isUtf8(file.bytes)
    && file.bytes.toString().split('\n').length<=12000;
  if (!valid(base) || !writers.length || writers.some(([,file])=>!valid(file))) return;
  const original=base.bytes.toString();
  const lines=original.match(/[^\n]*\n|[^\n]+$/g) || [];
  const edits=[];
  for (const [key,file] of writers) {
    const changes=[];
    diffLines(original,file.bytes.toString(),changes);
    changes.pop();
    for (const {start,end,after} of changes) edits.push({key,start,end,after});
    if (edits.length>750) return;
  }
  const groups=[];
  for (const edit of edits.sort((a,b)=>a.start-b.start || a.end-b.end)) {
    const last=groups.at(-1);
    // Des lignes voisines sont souvent liées (bornes, variable et son usage).
    // Comme Git, demander un choix au lieu de les réunir sans conflit.
    if (!last || edit.start>last.end) {
      groups.push({start:edit.start,end:edit.end,edits:[edit]});
    } else {
      last.end=Math.max(last.end,edit.end);
      last.edits.push(edit);
    }
  }
  if (!groups.length || groups.length>250) return;
  const slice=(a,b)=>lines.slice(a,b).join('');
  const blocks=groups.map(({start,end,edits})=>{
    const values={original:slice(start,end)};
    const changes=new Set();
    for (const [key] of writers) {
      let cursor=start,text='';
      const local=edits.filter(e=>e.key===key);
      if (!local.length) continue;
      for (const edit of local) {
        text+=slice(cursor,edit.start)+edit.after;
        cursor=edit.end;
      }
      values[key]=text+slice(cursor,end);
      changes.add(values[key]);
    }
    return {start,end,values,conflict:changes.size>1,suggest:changes.size>1?null:edits[0].key};
  });
  function compose(picks) {
    if (!Array.isArray(picks) || picks.length!==blocks.length) return;
    let at=0,text='';
    for (const [i,{start,end,values}] of blocks.entries()) {
      if (typeof picks[i]!=='string' || !Object.hasOwn(values,picks[i])) return;
      text+=slice(at,start)+values[picks[i]];
      at=end;
    }
    return {bytes:Buffer.from(text+slice(at)),mode:base.mode};
  }
  return {blocks,compose,conflicts:blocks.filter(b=>b.conflict).length};
}
module.exports={plan};
