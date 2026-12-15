// Les choix portent seulement sur des segments reconstruits depuis l'archive.
// Ne pas accepter de contenu arbitraire, même après un premier choix partiel.
const {diffLines}=require('./line-diff');
function review(before,after) {
  const segments=[];
  const diff=diffLines(before,after,segments);
  const {suffix}=segments.pop();
  const count=segments.length;
  function compose(picks) {
    if (!Array.isArray(picks) || !count || count>250 || picks.length!==count) return;
    const out=[];
    for (const [i,s] of segments.entries()) {
      if (typeof picks[i]!=='boolean') return;
      out.push(s.prefix,picks[i]?s.after:s.before);
    }
    return out.join('')+suffix;
  }
  function match(text) {
    if (!count || count>250 || typeof text!=='string') return;
    if (text===before || text===after) return Array(count).fill(text===after);
    let paths=new Map([[0,[]]]);
    for (const block of segments) {
      const next=new Map();
      for (const [at,choices] of paths) {
        if (!text.startsWith(block.prefix,at)) continue;
        const start=at+block.prefix.length;
        for (const take of [true,false]) {
          const part=take?block.after:block.before;
          if (!text.startsWith(part,start)) continue;
          const end=start+part.length;
          next.set(end,next.has(end) || !choices?null:[...choices,take]);
        }
      }
      if (!next.size || next.size>32) return;
      paths=next;
    }
    const result=paths.get(text.length-suffix.length);
    if (result && compose(result)===text) return result;
  }
  return {diff,compose,match};
}
module.exports={review};
