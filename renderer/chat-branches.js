(function () {
  'use strict';
  const $=id=>document.getElementById(id);
  const el=(tag,cls,text='')=>{
    const node=document.createElement(tag);
    node.className=cls;
    node.textContent=text;
    return node;
  };
  function button(label,cls,click) {
    const node=el('button',cls,label);
    node.type='button';
    node.onclick=click;
    return node;
  }
  function init({chat,open,notice,problem,transaction,where,markdown,copyButton}) {
    const dialog=$('branchDialog'),name=$('branchName'),native=$('branchNative'),submit=$('branchCreate');
    const compare=$('branchCompare'),columns=$('branchColumns');
    $('compareClose').onclick=()=>compare.close();
    compare.onclose=()=>{if (!compare.open) columns.replaceChildren();};
    function column(label,turns,chosen) {
      const box=el('section','branch-column');
      const head=el('div','code-row'),pick=el('select','form-input'),body=el('div','branch-answer');
      pick.setAttribute('aria-label',label);
      body.tabIndex=0;
      const available=turns.filter(t=>!t.pending && t.answer);
      for (const [i,t] of turns.entries()) {
        if (t.pending || !t.answer) continue;
        const time=new Date(t.at).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'});
        const option=new Option('Message '+(i+1)+' · '+time,t.id);
        option.title=t.question.slice(0,180);
        pick.add(option);
      }
      pick.disabled=available.length===1;
      if (available.some(m=>m.id===chosen)) pick.value=chosen;
      function show() {
        const m=available[pick.selectedIndex];
        const model=m.modelLabel || m.usedModel || m.model || 'Auto';
        head.replaceChildren(el('strong','',label),el('small','',model),copyButton(m.answer));
        const reply=el('div','chat-reply');
        markdown(reply,m.answer);
        body.replaceChildren(el('div','branch-query',m.question),reply);
        body.scrollTop=0;
      }
      pick.onchange=show;
      show();
      box.append(head,pick,body);
      return box;
    }
    async function sideBySide() {
      const {state,p,source}=where();
      const b=state.branch;
      const original=await chat.history(p.id,b.parent,source).catch(()=>null);
      if (state!==where().state || compare.open) return;
      if (!original?.ok || original.blocked || !original.turns.some(t=>t.answer && !t.pending)) {
        return notice('Aucune réponse disponible dans la discussion d’origine.');
      }
      const index=original.turns.findIndex(t=>t.id===b.turn);
      const selected=b.kind==='retry'?b.turn:original.turns[index+1]?.id || b.turn;
      columns.replaceChildren(column('Original',original.turns,selected),column('Variante',state.turns));
      compare.showModal();
    }
    let target,working=false;
    function explanation() {
      const first=target.kind==='retry'?'La demande sélectionnée sera modifiable. Sa réponse et la suite du fil sont exclues. ':'';
      const text=native.checked?'La nouvelle session reprend le contexte de la discussion d’origine, y compris les pièces déjà partagées.'
        :target.empty?'Le brouillon commencera sans historique.':'Seuls les 24 000 derniers caractères du texte précédent peuvent être repris. Les pièces jointes sont à ajouter de nouveau.';
      $('branchExplanation').textContent=first+text+'\n\nLa discussion d’origine reste intacte. Les deux fils partagent les mêmes fichiers du projet.';
    }
    function controls(value) {
      working=value;
      name.disabled=native.disabled=$('branchClose').disabled=value;
      submit.disabled=value || !name.value.trim();
    }
    function prepare(kind,turn) {
      if (dialog.open) return;
      const {p,state,thread,source}=where();
      if (!state || !thread || !state.turns.length) return notice('Choisissez une discussion avec au moins une réponse.');
      if (p.running || state.active || p.team) return notice('Terminez le travail en cours avant de créer une branche.');
      if (!p.projectId || thread.projectId && thread.projectId!==p.projectId) return notice('Sélectionnez le projet de cette discussion avant de créer une branche.');
      turn ||= state.turns.at(-1);
      const position=state.turns.indexOf(turn)+1;
      if (!position || kind==='after' && (turn.error || !turn.answer)) return notice('Utilisez /retry pour reprendre une demande interrompue.');
      const retry=kind==='retry';
      target={id:p.id,source,parent:thread.id,turn:turn.id,kind,empty:retry && position===1 && !state.branch?.text};
      $('branchTitle').textContent=retry?'Modifier et réessayer':'Créer une branche';
      $('branchOrigin').textContent=p.name+' · '+thread.title+' · Message '+position;
      $('branchQuestion').textContent=turn.question;
      name.value=((retry?'Variante · ':'Suite · ')+thread.title).slice(0,100);
      native.checked=!retry && position===state.turns.length && !!state.canFork;
      $('branchOption').hidden=!native.checked;
      $('branchError').hidden=true;
      explanation();
      controls(false);
      dialog.showModal();
      name.select();
    }
    native.onchange=explanation;
    name.oninput=()=>controls(false);
    name.onkeydown=e=>{
      if (e.key==='Enter' && !e.isComposing) {e.preventDefault();submit.click();}
    };
    $('branchClose').onclick=()=>dialog.close();
    dialog.oncancel=e=>{if (working) e.preventDefault();};
    dialog.onclose=()=>{
      if (dialog.open) return;
      target=null;
      name.value='';
      for (const id of ['branchOrigin','branchQuestion','branchExplanation','branchError']) $(id).textContent='';
    };
    submit.onclick=()=>transaction(async()=>{
      if (!target || working || !name.value.trim()) return;
      const {id,source,parent,turn,kind}=target;
      controls(true);
      try {
        const result=await chat.branch(id,source,parent,turn,kind,name.value,native.checked).catch(()=>null);
        if (!result?.ok) {
          $('branchError').textContent=problem(result?.error || 'storage');
          $('branchError').hidden=false;
          return;
        }
        dialog.close();
        const current=where();
        if (current.p?.id===id && current.source===source) await open(result.id);
      } finally {controls(false);}
    });
    function actions(line,turn) {
      const {p,state,thread}=where();
      if (turn.pending || state.active || p.running || p.team || !p.projectId || thread.projectId && thread.projectId!==p.projectId) return;
      const bar=el('div','branch-actions');
      if (!turn.error && turn.answer) bar.append(button('Créer une branche','tb branch-fork',()=>prepare('after',turn)));
      bar.append(button('Modifier et réessayer','tb branch-retry',()=>prepare('retry',turn)));
      line.append(bar);
    }
    function links(feed) {
      const {state,thread}=where();
      if (!thread) return;
      const b=state.branch,children=state.threads.filter(t=>t.parent===thread.id);
      if (!b && !children.length) return;
      const panel=el('section','branch-panel');
      if (b) {
        const head=el('div','branch-path');
        head.append(el('strong','',b.kind==='retry'?'Variante du message '+b.position:'Branche après le message '+b.position));
        if (b.parentTitle) head.append(button('← '+b.parentTitle,'tb branch-parent',()=>open(b.parent)));
        panel.append(head);
        const info=b.native?'Contexte de la session d’origine':b.text?'Contexte repris en texte':'Sans historique préalable';
        panel.append(el('p','',info+' · Même dossier de projet'));
        if (b.text) {
          const preview=el('details','branch-preview');
          const summary=b.native?'Aperçu du texte d’origine':'Texte repris dans la nouvelle session';
          preview.append(el('summary','',summary+(b.truncated?' · Extrait':'')),el('pre','',b.text));
          panel.append(preview);
        }
        if (!state.turns.length) panel.append(el('p','branch-guide',b.kind==='retry'
          ?'Ajustez votre demande ci-dessous et joignez de nouveau les fichiers utiles avant l’envoi.'
          :'Écrivez votre prochaine demande ci-dessous. Le premier envoi ouvrira une session indépendante.'));
        else if (b.parentTitle && state.turns.some(t=>t.answer && !t.pending)) {
          panel.append(button('Comparer les réponses','btn-sm branch-compare',sideBySide));
        }
      }
      if (children.length) {
        const related=el('details','branch-children');
        related.append(el('summary','',children.length+' branche'+(children.length===1?'':'s')+' de cette discussion'));
        for (const child of children) related.append(button(child.title,'tb',()=>open(child.id)));
        panel.append(related);
      }
      feed.append(panel);
    }
    return {actions,links,prepare};
  }
  OVCR.chatBranches={init};
})();
