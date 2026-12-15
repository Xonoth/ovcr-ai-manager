(function(){
  'use strict';
  // Les positions correspondent toujours au texte édité, y compris si l’utilisateur
  // a ajouté des lignes avant le bloc ou corrigé un bloc manuellement.
  function parse(text,size) {
    const marks=new RegExp('^(?:<{'+size+'}|>{'+size+'}|[|]{'+size+'}|={'+size+'})(?:[ \\t][^\\n]*)?(?:\\n|$)','gm');
    const blocks=[];
    let part=null,broken=false;
    for (const m of text.matchAll(marks)) {
      const symbol=m[0][0],after=m.index+m[0].length;
      if (symbol==='<' && !part) part={start:m.index,from:after};
      else if (symbol==='|' && part && part.baseFrom===undefined && !part.right) {
        part.left=text.slice(part.from,m.index);
        part.baseFrom=after;
      } else if (symbol==='=' && part && !part.right) {
        if (part.baseFrom) part.base=text.slice(part.baseFrom,m.index);
        else part.left=text.slice(part.from,m.index);
        part.right=after;
      } else if (symbol==='>' && part?.right) {
        blocks.push({...part,end:after,incoming:text.slice(part.right,m.index)});
        part=null;
      } else broken=true;
    }
    return {blocks,broken:broken || !!part};
  }
  if (typeof module!=='undefined' && module.exports) module.exports=parse;
  else OVCR.mergeBlocks=parse;
})();
