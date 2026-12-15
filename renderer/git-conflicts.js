(function(){
  'use strict';
  const $=id=>document.getElementById('conflict'+id);
  const parse=OVCR.mergeBlocks;
  function init({changed,back,save,suggest}) {
    const pane=document.getElementById('gitResolver'),result=$('Result'),whole=$('Whole');
    let view,index,position,blocks,choice,initial,previous;
    function clear() {
      pane.hidden=true;
      document.getElementById('gitHeading').hidden=false;
      view=previous=null;
      initial=result.value='';
      blocks=[];
      for (const name of ['File','Left','Right','Ancestor','OursLabel','Progress','Info','Hint']) $(name).textContent='';
    }
    function open(data,i,repo,tool) {
      view=data;
      index=i;
      position=0;
      previous=null;
      initial=(data.working ?? data.ours ?? data.theirs ?? '').replace(/\r\n?/g,'\n');
      result.value=initial;
      result.scrollTop=result.scrollLeft=0;
      choice=data.binary?'':data.working===null?'':'edit';
      $('File').textContent=$('File').title=data.name;
      $('Suggest').textContent='Proposer avec '+(tool==='codex'?'Codex':'Claude Code');
      $('Suggest').hidden=data.binary || data.oursMissing || data.theirsMissing;
      $('OursLabel').textContent=repo.sequence==='rebase'?'Base du rebase':'Version actuelle'+(repo.branch?' · '+repo.branch:'');
      $('TheirsLabel').textContent=repo.sequence==='rebase'?'Commit rejoué':'Version entrante'+(repo.incoming?' · '+repo.incoming:'');
      $('Base').open=false;
      whole.checked=false;
      document.getElementById('gitHeading').hidden=true;
      document.getElementById('gitRepo').hidden=true;
      pane.hidden=false;
      render(true);
    }
    function render(scroll=false) {
      const parsed=parse(result.value,view.size);
      blocks=parsed.blocks;
      position=Math.min(position,Math.max(0,blocks.length-1));
      const count=blocks.length;
      const tooLong=result.value.length+(view.base?.length || 0)>64000 || count>50;
      $('Suggest').disabled=tooLong || !count || parsed.broken;
      $('Suggest').title=tooLong?'Limite de 50 blocs et 64 000 caractères avec l’ancêtre commun':
        !count || parsed.broken?'Aucun bloc complet à proposer':'Proposer une résolution des blocs restants sans modifier les autres lignes';
      const full=whole.checked || !count || choice!=='edit';
      const part=full?null:blocks[position];
      const unresolved=choice==='edit' && (!!count || parsed.broken);
      whole.disabled=!count || choice!=='edit';
      if (whole.disabled) whole.checked=true;
      $('Progress').textContent=count?'Conflit '+(position+1)+' sur '+count:
        parsed.broken?'Marqueurs incomplets':'Fichier entier';
      $('Prev').disabled=$('Next').disabled=full || count<2;
      const content=(value,missing)=>missing?'Fichier supprimé':view.binary?'Fichier binaire ou volumineux':
        value || 'Aucune ligne';
      $('Left').textContent=content(part?part.left:view.ours,view.oursMissing);
      $('Right').textContent=content(part?part.incoming:view.theirs,view.theirsMissing);
      const base=part?part.base:view.base;
      $('Base').hidden=base==null;
      $('Ancestor').textContent=base || '';
      const button=missing=>missing?'Supprimer':full?'Garder ce fichier':'Garder ce bloc';
      $('Ours').textContent=button(view.oursMissing);
      $('Theirs').textContent=button(view.theirsMissing);
      $('Both').hidden=full;
      $('Undo').disabled=!previous;
      $('Reset').disabled=!previous && result.value===initial && choice==='edit';
      $('Save').disabled=!choice || unresolved;
      $('Save').textContent=choice==='delete'?'Confirmer la suppression':'Marquer comme résolu';
      result.hidden=choice!=='edit';
      $('Info').textContent=choice==='delete'?'Suppression du fichier':choice==='ours'?'Version actuelle':choice==='theirs'?'Version entrante':
        !choice?'Choisissez une version':unresolved?(parsed.broken?'Vérifiez les marqueurs restants':count+' bloc'+(count>1?'s':'')+' à résoudre'):'Prêt à enregistrer';
      $('Hint').textContent=unresolved?'Choisissez une version par bloc ou corrigez le texte directement.':
        choice==='edit'?'Relisez le résultat. La validation écrit le fichier et l’ajoute à l’index.':'Le choix sera appliqué après confirmation.';
      if (scroll && part) {
        const line=result.value.slice(0,part.start).split('\n').length-1;
        result.scrollTop=Math.max(0,(line-1)*20.8);
        result.setSelectionRange(part.start,part.end);
      }
    }
    function pick(side) {
      previous={text:result.value,position,choice,full:whole.checked};
      const block=whole.checked?null:blocks[position];
      if (block) {
        const value=side==='ours'?block.left:side==='theirs'?block.incoming:block.left+block.incoming;
        result.setRangeText(value,block.start,block.end,'end');
      } else if (side==='ours'?view.oursMissing:view.theirsMissing) choice='delete';
      else if (view.binary) choice=side;
      else {
        choice='edit';
        result.value=view[side];
        result.scrollTop=0;
      }
      changed(true);
      render(true);
    }
    $('Ours').onclick=()=>pick('ours');
    $('Theirs').onclick=()=>pick('theirs');
    $('Both').onclick=()=>pick('both');
    $('Prev').onclick=()=>{position=(position+blocks.length-1)%blocks.length;render(true);};
    $('Next').onclick=()=>{position=(position+1)%blocks.length;render(true);};
    whole.onchange=()=>render(true);
    $('Undo').onclick=()=>{
      if (!previous) return;
      result.value=previous.text;
      position=previous.position;
      choice=previous.choice;
      whole.checked=previous.full;
      previous=null;
      changed(result.value!==initial || choice!=='edit');
      render(true);
    };
    $('Reset').onclick=()=>{
      if (!window.confirm('Revenir au fichier affiché à l’ouverture et abandonner les choix non enregistrés ?')) return;
      result.value=initial;
      position=0;
      choice=view.binary || view.working===null?'':'edit';
      whole.checked=false;
      previous=null;
      changed(false);
      render(true);
    };
    result.oninput=()=>{
      previous=null;
      changed(true);
      render();
    };
    $('Suggest').onclick=()=>suggest({index,stamp:view.stamp,draft:result.value});
    function propose(value) {
      previous={text:result.value,position,choice,full:whole.checked};
      result.value=value;
      choice='edit';
      position=0;
      result.scrollTop=0;
      changed(true);
      render();
    }
    $('Back').onclick=back;
    $('Save').onclick=()=>save({index,stamp:view.stamp,choice,value:choice==='edit'?result.value:undefined});
    return {open,clear,propose};
  }
  OVCR.gitConflicts={init};
})();
