(function () {
  'use strict';
  const $=id=>document.getElementById(id);
  function node(tag,cls,text) {
    const n=document.createElement(tag);
    n.className=cls;
    n.textContent=text;
    return n;
  }
  function button(cls,text,title,action) {
    const b=node('button',cls,text);
    b.type='button';
    b.title=title;
    b.setAttribute('aria-label',title);
    b.onclick=action;
    return b;
  }
  function describe(item) {
    const mode=item.edit?'Modifications':item.mode==='plan'?'Plan':item.mode==='review'?'Revue':'Lecture seule';
    return [mode,item.tests?'Tests':'',item.crossReview?'Revue croisée':'',...item.files.map(name=>'@ '+name),...item.images].filter(Boolean).join(' · ');
  }
  function init({change,problem,scope}) {
    const box=$('chatQueue'),rows=$('queueRows'),toggle=$('queueToggle'),pause=$('queuePause');
    const dialog=$('queueEditDialog'),text=$('queueText'),save=$('queueSave');
    let queue=null,editing=null,collapsed=false;
    function header() {
      if (!queue) return;
      const count=queue.items.length;
      toggle.textContent=(collapsed?'▸ ':'▾ ')+count+' en attente';
      toggle.title=count+' sur 10 · Les files des abonnements sont chiffrées et reviennent en pause après redémarrage.';
      toggle.setAttribute('aria-expanded',String(!collapsed));
      rows.hidden=collapsed;
      pause.textContent=queue.paused?'Reprendre':'Pause';
      pause.title=queue.paused?'Reprendre les envois dans l’ordre':'Laisser finir la réponse en cours, puis attendre';
      $('queueNext').textContent=queue.paused?'En pause':'Après la réponse en cours';
      const reason=$('queueReason');
      reason.hidden=!queue.reason;
      reason.textContent=queue.reason==='cancelled'?'Envoi interrompu. Les prochaines instructions restent en attente.'
        :queue.reason==='restored'?'File restaurée après fermeture. Vérifiez le projet, puis cliquez sur Reprendre.'
        :queue.reason==='duoLocked'?'Terminez la comparaison des copies avant de reprendre.'
        :queue.reason?problem(queue.reason):'';
    }
    toggle.onclick=()=>{collapsed=!collapsed;header();};
    pause.onclick=()=>change({type:queue.paused?'resume':'pause'});
    $('queueClear').onclick=()=>{
      if (window.confirm('Retirer tous les messages en attente de cette discussion ?')) change({type:'clear'});
    };
    async function edit(item) {
      const key=scope();
      if (!queue.paused && !await change({type:'pause',id:item.id})) return;
      if (key!==scope() || !queue?.items.some(x=>x.id===item.id)) return;
      editing={key,id:item.id};
      text.value=item.text;
      save.disabled=false;
      $('queueEditInfo').textContent=describe(item)+'\nLa file est en pause. Cliquez sur Reprendre pour poursuivre les envois.';
      dialog.showModal();
      text.focus();
    }
    text.oninput=()=>{save.disabled=!text.value.trim();};
    save.onclick=async()=>{
      if (editing?.key!==scope() || !text.value.trim()) return;
      save.disabled=true;
      const ok=await change({type:'edit',id:editing.id,text:text.value});
      if (ok) dialog.close();
      else $('queueEditInfo').textContent='Modification impossible. Copiez votre texte et vérifiez la file.';
      save.disabled=false;
    };
    $('queueCancel').onclick=()=>dialog.close();
    dialog.onclose=()=>{editing=null;text.value='';$('queueEditInfo').textContent='';};
    function draw(next) {
      queue=next;
      box.hidden=!next;
      const top=rows.scrollTop;
      rows.replaceChildren();
      if (!next) return;
      header();
      for (const [i,item] of next.items.entries()) {
        const act=type=>change({type,id:item.id});
        const line=node('div','queue-row','');
        const info=describe(item);
        const prompt=button('queue-question',item.text,'Modifier le message '+(i+1)+' et mettre la file en pause',()=>edit(item));
        prompt.title=item.text+'\n'+info+'\nCliquer pour modifier et mettre en pause';
        const up=button('tb queue-up','↑','Avancer le message '+(i+1),()=>act('up'));
        const down=button('tb queue-down','↓','Reculer le message '+(i+1),()=>act('down'));
        up.disabled=i===0;
        down.disabled=i===next.items.length-1;
        const tag=node('span','queue-tag',info);
        tag.title=info;
        line.append(node('b','',String(i+1)),prompt,tag,up,down,
          button('tb queue-remove','×','Retirer le message '+(i+1),()=>act('remove')));
        rows.append(line);
      }
      rows.scrollTop=top;
    }
    return {draw,latest(){collapsed=false;header();rows.scrollTop=rows.scrollHeight;}};
  }
  OVCR.chatQueue={init};
})();
