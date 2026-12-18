(function () {
  'use strict';
  const $=id=>document.getElementById(id);
  const el=(tag,text,cls='')=>{
    const node=document.createElement(tag);
    node.className=cls;
    node.textContent=text;
    return node;
  };
  const labels={add:'Ajout',delete:'Suppression',edit:'Modification'};
  const reasons={binary:'image ou fichier binaire',protected:'fichier protégé',size:'texte trop volumineux',budget:'trop de texte modifié pour un seul point',
    link:'lien',name:'nom non pris en charge',unreadable:'fichier illisible',generated:'fichiers générés'};
  const status={
    none:'Ces changements sont signalés mais aucun ne peut être restauré. Utilisez votre propre copie ou Git.',
    undo:'Le fichier correspond à la version obtenue après ce message.',
    redo:'La version initiale est en place.',
    mixed:'Version personnalisée. Ajustez les blocs à conserver avant d’appliquer.',
    busy:'Le projet est occupé. Terminez les opérations en cours puis actualisez.',
    project:'Sélectionnez le projet de cette discussion pour modifier ses fichiers.',
    changed:'Le fichier a changé ou est inaccessible. Restauration bloquée pour protéger vos modifications.'
  };

  function renderDiff(diff,picks,changed) {
    $('revisionStats').replaceChildren(el('span','+'+diff.added,'rev-add'),el('span','−'+diff.removed,'rev-delete'));
    const lines=$('revisionLines');
    lines.replaceChildren();
    lines.scrollTop=lines.scrollLeft=0;
    const body=el('div','','revision-body');
    lines.append(body);
    if (!diff.rows.length) body.append(el('div','Fichier vide','revision-gap'));
    let index=0,lastBlock=-1;
    function page() {
      const fragment=document.createDocumentFragment();
      const end=Math.min(index+350,diff.rows.length);
      while (index<end) {
        const row=diff.rows[index++];
        if (picks && row.block!==undefined && row.block!==lastBlock) {
          lastBlock=row.block;
          const bar=el('div','','revision-block');
          const n=row.block;
          bar.append(el('strong','Bloc '+(n+1)+' / '+picks.length));
          for (const take of [false,true]) {
            const b=el('button',take?'Garder la modification':'Revenir à l’original','tb');
            b.type='button';
            b.setAttribute('aria-pressed',String(take===picks[n]));
            b.onclick=()=>{
              picks[n]=take;
              for (const entry of bar.querySelectorAll('button')) entry.setAttribute('aria-pressed',String(entry===b));
              for (const line of body.querySelectorAll('[data-block="'+n+'"]')) line.classList.toggle('is-discarded',line.classList.contains('rev-add')!==take);
              changed();
            };
            bar.append(b);
          }
          fragment.append(bar);
        }
        if (row.kind==='gap') {
          fragment.append(el('div','⋯  '+row.count+' lignes inchangées','revision-gap'));
          continue;
        }
        const kind=row.kind==='+'?'add':row.kind==='-'?'delete':'same';
        const line=el('div','','revision-line rev-'+kind);
        if (picks && row.block!==undefined) {
          line.dataset.block=row.block;
          line.classList.toggle('is-discarded',picks[row.block]!== (row.kind==='+'));
        }
        line.append(el('span',row.left??''),el('span',row.right??''),el('b',row.kind),el('code',row.text));
        fragment.append(line);
      }
      body.append(fragment);
      if (index<diff.rows.length) {
        const more=el('button','Afficher les lignes suivantes','btn-sm');
        more.onclick=()=>{more.remove();page();};
        lines.append(more);
      }
    }
    page();
  }

  function init({chat,where,notice,problem}) {
    const dialog=$('revisionDialog'),turn=$('revisionTurn'),files=$('revisionFiles'),
      apply=$('revisionApply'),refresh=$('revisionRefresh'),close=$('revisionClose'),message=$('revisionStatus');
    let args=null, busy=false, result=null;
    const batch=$('revisionBatch');
    const blocks=$('revisionBlocks');
    let picks;
    const countChanges=()=>picks?.filter((v,i)=>v!==result.blocks.picks[i]).length || 0;
    function choose() {
      const count=countChanges();
      lock(false);
      message.textContent=count?count+' bloc'+(count>1?'s':'')+' à appliquer. Confirmez pour modifier le fichier.':status[result.state];
    }
    const scope=()=>turn.value.startsWith('mission:')?'mission':'step';
    const turnId=()=>turn.value.split(':').at(-1);
    function lock(value) {
      busy=value;
      const count=countChanges();
      turn.disabled=busy || !!count;
      close.disabled=refresh.disabled=busy;
      for (const button of files.children) button.disabled=busy || !!count;
      $('revisionLines').inert=busy;
      apply.disabled=busy || !!count || !['undo','redo'].includes(result?.state);
      batch.disabled=busy || !!count || !result?.batch;
      blocks.hidden=!picks;
      blocks.disabled=busy || !count;
      blocks.textContent=count?'Appliquer · '+count+' bloc'+(count>1?'s':''):'Appliquer les blocs';
      refresh.textContent=count?'Réinitialiser':'Actualiser';
    }
    function clear() {
      result=null;
      picks=null;
      blocks.hidden=true;
      batch.hidden=true;
      files.replaceChildren();
      for (const id of ['revisionStats','revisionLines','revisionName','revisionHint','revisionTotal']) $(id).replaceChildren();
      apply.textContent='Annuler la modification';
    }
    async function show(index=0,token=null,note='') {
      lock(true);
      message.textContent='Vérification du fichier…';
      try {
        const r=await chat.revision(...args,turnId(),index,token,scope());
        if (!r?.ok) {clear();message.textContent=problem(r?.error);return;}
        result=r;
        const count=r.entries.length;
        $('revisionTotal').textContent=count+' fichier'+(count>1?'s':'')+(r.partial?' · Liste partielle':'');
        const scroll=files.scrollTop;
        files.replaceChildren(...r.entries.map(({name,kind},i)=>{
          const button=el('button','','revision-entry');
          button.title=labels[kind]+' · '+name;
          button.setAttribute('aria-pressed',String(i===index));
          button.append(el('b',labels[kind][0],'rev-'+kind),el('span',name));
          button.onclick=()=>show(i,r.token);
          return button;
        }));
        const missed=r.missed || [];
        if (missed.length) {
          files.append(el('div','Non restaurables · '+missed.length,'revision-missed-title'));
          files.append(...missed.map(({name,kind,why,count})=>{
            const row=el('div','','revision-entry revision-missed');
            row.title=labels[kind]+' · '+name;
            const text=el('span',name);
            text.append(el('small',(count>1?count+' ':'')+reasons[why]));
            row.append(el('b',labels[kind][0]),text);
            return row;
          }));
        }
        files.scrollTop=scroll;
        if (!count) {
          for (const id of ['revisionName','revisionStats','revisionHint']) $(id).replaceChildren();
          $('revisionLines').replaceChildren(el('div','Aucun contenu enregistré pour ce tour.','revision-gap'));
          picks=null;
          batch.hidden=true;
          message.textContent=status.none;
          return;
        }
        const current=r.entries[index];
        $('revisionName').textContent=current.name;
        $('revisionName').title=current.name;
        picks=r.blocks?.picks.slice();
        renderDiff(r.diff,picks,choose);
        const info=r.diff.before===r.diff.after?r.diff.after:r.diff.before+' → '+r.diff.after;
        $('revisionHint').textContent=info+'  ·  '+(missed.length?'Les fichiers non restaurables resteront tels quels. ':r.partial?'Certains fichiers ont été exclus. ':'')+
          'Seuls les fichiers sont restaurés. La discussion et l’index Git sont conservés. Les modifications d’autres outils peuvent aussi apparaître.';
        batch.hidden=!r.batch;
        if (r.batch) {
          batch.textContent=(r.batch.undo?'Restaurer le point · '+r.batch.undo:'Rétablir tout · '+r.batch.redo);
        } else if (['undo','redo','changed'].includes(r.state)) {
          $('revisionHint').textContent+=' Restauration groupée bloquée car au moins un fichier a changé ou est inaccessible.';
        }
        apply.textContent=r.state==='redo'?'Rétablir la modification':'Annuler la modification';
        if ((r.state==='undo' && current.kind==='add') || (r.state==='redo' && current.kind==='delete')) {
          apply.textContent='Supprimer le fichier';
        }
        message.textContent=note || status[r.state];
      } catch { clear();message.textContent=problem('storage'); }
      finally {lock(false);}
    }
    function open(id) {
      if (dialog.open) return;
      const {owner,name,source,threadId,turns}=where();
      const choices=turns.filter(m=>m.revision?.count || m.revision?.missed).reverse();
      if (!choices.length) {
        notice('Aucune modification enregistrée pour cette discussion. Le suivi commence au prochain envoi avec modification de fichiers texte.');
        return;
      }
      args=[owner,source,threadId];
      $('revisionOwner').textContent=name+' · '+(source==='subscription'?'Abonnement':'API');
      const expired=turns.filter(m=>m.checkpointCount>0 && !m.revision).length;
      $('revisionKept').textContent=choices.length+' point'+(choices.length>1?'s':'')+' dans cette discussion, depuis le '+
        new Date(choices.at(-1).at).toLocaleDateString('fr-FR')+(expired?'. '+expired+' plus ancien'+(expired>1?'s ont expiré':' a expiré')+'.':'.');
      const options=[],seen=new Set();
      const title=m=>new Date(m.at).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'})+' · '+m.question.replace(/\s+/g,' ').slice(0,100);
      for (const m of choices) {
        if (m.mission && !seen.has(m.mission.id)) {
          seen.add(m.mission.id);
          const steps=turns.filter(t=>t.mission?.id===m.mission.id);
          if (steps.length>1 && m.canRestoreMission) {
            options.push(new Option('Mission entière · '+title(steps[0]),'mission:'+m.id));
          }
        }
        options.push(new Option((m.mission?'Étape '+m.mission.step+' · ':'')+title(m),m.id));
      }
      turn.replaceChildren(...options);
      if (choices.some(m=>m.id===id)) turn.value=id;
      dialog.showModal();
      return show();
    }
    turn.onchange=()=>show();
    refresh.onclick=()=>show(result?.index);
    async function restore(all,partial=false) {
      if (partial?blocks.disabled:all?batch.disabled:apply.disabled) return;
      const {index,token,state}=result;
      lock(true);
      try {
        const action=partial?{type:'blocks',hash:result.blocks.hash,picks:[...picks]}:all?(result.batch.undo?'undoAll':'redoAll'):state;
        const r=await chat.restore(...args,turnId(),index,token,action,scope());
        if (partial && r?.error==='cancelled') {lock(false);message.textContent='Opération annulée. Vos choix restent visibles.';return;}
        const done={undoAll:'Point restauré.',redoAll:'Modifications rétablies.',undo:'Modification annulée.',redo:'Modification rétablie.'}[action];
        await show(index,token,r?.ok?(partial?'Blocs appliqués.':done):r?.error==='cancelled'?'Opération annulée.':problem(r?.error));
      } catch {clear();message.textContent=problem('storage');lock(false);}
    }
    apply.onclick=()=>restore(false);
    batch.onclick=()=>restore(true);
    blocks.onclick=()=>restore(false,true);
    close.onclick=()=>dialog.close();
    dialog.oncancel=e=>{if (busy) e.preventDefault();};
    dialog.onclose=()=>{
      if (dialog.open) return;
      clear();
      args=null;
      turn.replaceChildren();
      $('revisionOwner').textContent=$('revisionKept').textContent=message.textContent='';
    };
    return {open};
  }
  OVCR.chatRevisions={init};
})();
