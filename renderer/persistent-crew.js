// Commandes du fil d'équipe. Les adresses sont propres au fil, jamais au carnet de comptes.
(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const el=(tag,text,cls='')=>{
    const n=document.createElement(tag);
    n.className=cls;
    n.textContent=text;
    return n;
  };
  const button=(name,action,cls='btn-sm')=>{
    const n=el('button',name,cls);
    n.type='button';
    n.onclick=action;
    return n;
  };
  const paused=m=>m.manual || m.until>Date.now();
  function init({chat,code,where,problem,fill,board,openSoftware,accessChanged}) {
    const dialog=$('teamDialog'),bar=$('teamBar'),list=$('teamList'),prompt=$('chatPrompt');
    const status=$('teamStatus');
    let busy=false;
    let changeScripts;
    const programs=new Map();
    const workDrafts=new Map();
    const workflows=new Map();
    $('teamArmed').onclick=()=>{workflows.delete(where()?.thread);draw();};
    function paintWork(thread,squad,lock,save) {
      const body=$('teamWorkBody'),saved=squad.workspace;
      const people=[squad.leader,...squad.members];
      let value=workDrafts.get(thread);
      if (!value || value.base!==JSON.stringify(saved)) {
        value={base:JSON.stringify(saved),data:structuredClone(saved)};
        workDrafts.delete(thread);
      }
      const {tasks,notes}=value.data;
      for (const t of tasks) t.id ||= crypto.randomUUID();
      $('teamDesign').disabled=lock;
      $('teamDesign').onclick=()=>{
        if (lock || busy || where()?.thread!==thread) return;
        if (workDrafts.has(thread)) {info.textContent='Enregistrez d’abord les changements du tableau.';return;}
        workflows.set(thread,{design:true});
        dialog.close();
        draw();
        prompt.focus();
      };
      const proposal=squad.proposal || [];
      $('teamImport').onclick=()=>{
        if (lock || busy || where()?.thread!==thread || tasks.some(t=>proposal.some(u=>u.id===t.id))) return;
        if (tasks.length+proposal.length>30) {info.textContent='Le tableau est limité à 30 tâches. Libérez des lignes avant l’ajout.';return;}
        tasks.push(...structuredClone(proposal));
        changed();drawTasks();
        info.textContent='Proposition ajoutée au brouillon. Relisez puis enregistrez le tableau.';
      };
      $('teamPrepare').disabled=lock || !tasks.some(t=>t.state==='todo' && t.alias!=='Coordination');
      $('teamPrepare').onclick=()=>{
        if (lock || busy || where()?.thread!==thread) return;
        if (workDrafts.has(thread)) {info.textContent='Enregistrez d’abord les changements du tableau.';return;}
        workflows.set(thread,{rounds:Number($('teamWaves').value),rebalance:$('teamRebalance').checked});
        dialog.close();
        if (!prompt.value.trim()) fill('Exécute les tâches disponibles du tableau en respectant les dépendances et les fichiers réservés.');
        draw();
        prompt.focus();
      };
      body.replaceChildren();
      const rows=el('div',''),info=el('small','');
      const apply=button('Enregistrer le tableau',()=>{
        if (tasks.some(t=>!t.title.trim())) {info.textContent='Donnez un titre à chaque tâche.';return;}
        save(value.data);
      });
      apply.id='teamWorkSave';
      function changed() {
        workDrafts.set(thread,value);
        info.textContent='Modifications à enregistrer';
        apply.disabled=lock;
      }
      apply.disabled=true;
      if (workDrafts.has(thread)) changed();
      const add=button('+ Ajouter une tâche',()=>{
        if (tasks.length>=30) return;
        tasks.push({id:crypto.randomUUID(),title:'',alias:'Auto',state:'todo'});
        changed();drawTasks();
        rows.lastChild.querySelector('input').focus();
      });
      add.id='teamWorkAdd';
      function select(t,key,items,title) {
        const n=el('select','');
        n.setAttribute('aria-label',title);
        for (const [k,v] of items) n.add(new Option(v,k));
        n.value=t[key];
        n.onchange=()=>{t[key]=n.value;changed();count();};
        return n;
      }
      function count() {
        const done=tasks.filter(t=>t.state==='done').length,blocked=tasks.filter(t=>t.state==='blocked').length;
        $('teamWorkCount').textContent=done+'/'+tasks.length+' terminées'+(blocked?' · '+blocked+' bloquées':'');
      }
      function drawTasks() {
        count();
        $('teamImport').hidden=!proposal.length || tasks.some(t=>proposal.some(u=>u.id===t.id));
        $('teamImport').disabled=lock;
        rows.replaceChildren();
        add.disabled=tasks.length>=30;
        if (add.disabled) rows.append(el('small','30 tâches. Retirez une ligne pour accueillir de nouvelles missions.'));
        for (const [i,t] of tasks.entries()) {
          const row=el('div','','team-task'),title=el('input','');
          title.type='text';title.maxLength=180;title.value=t.title;title.placeholder='Intitulé de la tâche';
          title.setAttribute('aria-label','Tâche '+(i+1));
          title.oninput=()=>{t.title=title.value;changed();};
          const remove=button('×',()=>{
            if (tasks.some(u=>u.after?.includes(t.id))) {info.textContent='Retirez les dépendances à cette tâche avant de la supprimer.';return;}
            tasks.splice(i,1);changed();drawTasks();
          });
          remove.setAttribute('aria-label','Supprimer la tâche '+(i+1));
          row.append(title,select(t,'alias',[['Auto','Automatique'],...people.map(m=>[m.alias,'@'+m.alias])],'Responsable'),
            select(t,'state',[['todo','À faire'],['doing','En cours'],['blocked','Bloquée'],['review','À valider'],['done','Terminée']],'État'),remove);
          const more=el('details','','team-task-details');
          const summary=el('summary','');
          const describe=()=>{
            const ids=(t.after || []).map(id=>tasks.findIndex(u=>u.id===id)+1);
            summary.textContent='Tâche '+(i+1)+(ids.length?' · Après '+ids.join(', '):' · Dépendances')+
              (t.files?.length?' · '+t.files.length+' fichier(s) réservé(s)':' et fichiers');
          };
          describe();more.append(summary);
          tasks.forEach((other,j)=>{
            if (t===other) return;
            const label=el('label',''),input=el('input','');
            input.type='checkbox';input.checked=!!t.after?.includes(other.id);
            input.onchange=()=>{
              t.after=input.checked?[...(t.after || []),other.id]:t.after.filter(id=>id!==other.id);
              changed();describe();
            };
            label.append(input,el('span',' Après '+(j+1)+' · '+(other.title || 'Nouvelle tâche')));
            more.append(label);
          });
          const files=el('textarea','');
          files.rows=2;files.maxLength=3840;files.placeholder='Fichiers réservés, un chemin relatif par ligne (8 maximum)';
          files.setAttribute('aria-label','Fichiers réservés à la tâche '+(i+1));
          files.value=(t.files || []).join('\n');
          files.oninput=()=>{t.files=files.value.split('\n').map(s=>s.trim().replace(/\\/g,'/')).filter(Boolean);changed();describe();};
          more.append(files);row.append(more);rows.append(row);
        }
      }
      drawTasks();
      const decisions=el('textarea','');
      decisions.id='teamDecisions';
      decisions.setAttribute('aria-label','Décisions communes');
      decisions.maxLength=2500;decisions.rows=3;decisions.value=value.data.decisions;
      decisions.placeholder='Décisions à conserver pour les prochains tours…';
      decisions.oninput=()=>{value.data.decisions=decisions.value;changed();};
      const details=el('details','');
      details.append(el('summary','Notes épinglées par membre'));
      for (const {alias} of people) {
        const field=el('textarea',''),label=el('label','@'+alias);
        field.maxLength=1000;field.rows=2;field.value=notes[alias] || '';
        field.setAttribute('aria-label','Note pour '+alias);
        field.oninput=()=>{notes[alias]=field.value;changed();};
        label.append(field);details.append(label);
      }
      const actions=el('div','','code-row');
      actions.append(apply,info);
      body.append(rows,add,el('small','Décisions communes'),decisions,details,actions);
      if (lock) for (const n of body.querySelectorAll('button,textarea,select,input')) n.disabled=true;
    }
    function options(waiting) {
      const selected=programs.get(where()?.thread);
      const workflow=workflows.get(where()?.thread);
      if (workflow?.design) return {team:true,design:true};
      return {team:true,...(!waiting && selected?.length?{missionSoftware:[...selected]}:{}),...(workflow?{workflow}:{})};
    }
    let request=0;
    const grantLabel=n=>n?n+' logiciel'+(n>1?'s autorisés':' autorisé'):'Aucun accès automatique';
    const checked=list=>[...list.querySelectorAll('input:checked')].map(n=>n.value);
    async function software() {
      const {id,thread,project,state,local}=where(),ticket=++request;
      const box=$('teamPrograms'),items=$('teamProgramList'),grants=$('teamGrantList');
      const save=$('teamGrantSave'),revoke=$('teamGrantRevoke'),once=$('teamOneTurn');
      const previous=state.squad.granted || [],keys=previous.map(e=>e.key);
      const locked=!local || !!state.active || !!state.queue;
      $('teamSoftware').hidden=locked;
      grants.replaceChildren();
      items.replaceChildren();
      save.disabled=true;
      revoke.hidden=!keys.length;
      once.hidden=true;
      $('teamGrantCount').textContent=grantLabel(keys.length);
      box.hidden=locked && !keys.length;
      async function apply(selection) {
        if (busy || where()?.state!==state || ticket!==request) return;
        busy=true;
        box.inert=true;
        try {
          const result=await chat.team(id,thread,{member:id,type:'software',keys:selection}).catch(()=>null);
          if (where()?.state!==state) return;
          if (!result?.ok) return info(problem(result?.error || 'storage'));
          state.squad=result.squad;
          if (!selection.length) programs.delete(thread);
          scriptsPanel();
          draw();
          if (dialog.open) {
            info(selection.length?'Accès enregistrés pour cette conversation.':'Les logiciels nécessitent à nouveau votre accord.');
            await software();
          }
        } finally {busy=false;box.inert=false;}
      }
      save.onclick=()=>apply(checked(grants));
      revoke.onclick=()=>apply([]);
      function row(item,granted) {
        const label=el('label',''),input=document.createElement('input');
        const badge=el('span',granted?'Autorisé':'Sur demande',granted?'crew-available':'');
        input.type='checkbox';
        input.checked=granted;
        input.value=item.key;
        input.onchange=()=>{
          const next=checked(grants);
          badge.textContent=input.checked===granted?(granted?'Autorisé':'Sur demande'):(granted?'À retirer':'À autoriser');
          badge.className=input.checked && granted?'crew-available':'';
          save.disabled=next.length===keys.length && next.every(k=>keys.includes(k));
        };
        label.title=item.file;
        label.append(input,el('strong',item.label+(item.kind==='git'?' · lecture seule':'')),badge,
          el('small',item.file));
        grants.append(label);
      }
      for (const item of previous) row(item,true);
      if (locked) return;
      if (!keys.length) grants.append(el('small','Vérification des logiciels partagés…'));
      const result=await code.software(id,project,{action:'status'}).catch(()=>null);
      if (ticket!==request || where()?.state!==state || !dialog.open) return;
      if (!keys.length) grants.replaceChildren();
      if (!result?.ok) return grants.append(el('small',problem(result?.error || 'storage')));
      const available=result.items.filter(i=>i.available && i.shared && !keys.includes(i.key));
      const selected=(programs.get(thread) || []).filter(key=>available.some(i=>i.key===key));
      if (selected.length) programs.set(thread,selected);
      else programs.delete(thread);
      draw();
      if (!keys.length && !available.length) grants.append(el('small','Dans les logiciels locaux du projet, partagez au moins un logiciel avec les agents.'));
      for (const item of available) {
        row(item,false);
        const label=el('label',''),input=document.createElement('input');
        input.type='checkbox';
        input.checked=selected.includes(item.key);
        input.value=item.key;
        input.onchange=()=>{
          programs.set(thread,checked(items));
          draw();
        };
        label.append(input,el('span',item.label+(item.kind==='git'?' · lecture seule':'')));
        label.title=item.file;
        items.append(label);
      }
      once.hidden=!items.childElementCount;
    }
    const addresses=()=>{
      const squad=where()?.state?.squad;
      if (!squad) return [];
      return [{alias:'Tous',name:'Tous les participants disponibles'},...squad.members,squad.leader]
        .map(m=>({title:'@'+m.alias,hint:m.name+(paused(m)?' · En pause':''),paused:paused(m)}));
    };
    function draw() {
      const current=where(),squad=current?.state?.squad;
      const recipients=$('teamRecipients');
      bar.hidden=!squad;
      recipients.replaceChildren();
      if (!squad) {
        if (dialog.open) dialog.close();
        list.replaceChildren();
        $('teamShared').textContent='';
        return;
      }
      const n=squad.members.filter(m=>!paused(m)).length;
      $('teamAccessCount').textContent=OVCR.teamAccess.summary(OVCR.teamAccess.current(squad));
      const policy=workflows.get(current.thread);
      $('teamArmed').hidden=!policy;
      if (policy) $('teamArmed').textContent=policy.design?'Proposer un plan · lecture seule ×':'Tableau · '+policy.rounds+' lot(s) max. ×';
      $('teamManage').textContent='Équipe persistante · '+n+'/'+squad.members.length+
        (squad.projectEdits?' · Projet autorisé':'')+
        (squad.studio?.active?' · Scène autorisée':'')+
        (squad.scripts?.some(e=>e.grants.some(g=>g.active))?' · Scripts autorisés':'')+
        (squad.granted?.length?' · '+grantLabel(squad.granted.length):'')+
        (programs.get(current.thread)?.length?' · Sélection pour un tour':'');
      $('teamManage').title='Modifications du projet, logiciels locaux, participants, quotas et mémoire';
      for (const address of addresses()) {
        const b=button(address.title,()=>{
          if (prompt.readOnly || where()?.thread!==current.thread) return;
          const previous=prompt.value.replace(/^(@(Tous|Coordination|Claude[1-9]\d{0,2}|Codex[1-9]\d{0,2})\s+)+/i,'');
          fill(address.title+' '+previous);
        },'team-address');
        b.disabled=!!address.paused;
        b.title=address.hint;
        recipients.append(b);
      }
    }
    function info(s) {
      if (!$('teamDetail').hidden) $('accessFineStatus').textContent=s;
      status.hidden=!s;
      status.textContent=s;
    }
    function scriptsPanel() {
      const {state,local}=where() || {};
      if (!state?.squad) return;
      const items=state.squad.scripts || [],lock=!!state.active || !!state.queue || !local;
      const area=$('teamScriptList'),save=$('teamScriptSave'),revoke=$('teamScriptRevoke');
      const all=items.flatMap(item=>item.grants);
      const count=all.filter(g=>g.active).length,included=items.filter(item=>item.included).length;
      $('teamScriptCount').textContent=(count?count+' accord'+(count>1?'s':''):'')+
        (count && included?' · ':'')+(included?included+' via Logiciels locaux':!count?'Sur demande':'');
      area.replaceChildren();
      save.disabled=true;
      save.hidden=true;
      revoke.hidden=!all.length;
      revoke.onclick=()=>changeScripts({revoke:'all'});
      save.onclick=()=>changeScripts({keys:checked(area)});
      if (!items.length) area.append(el('small','Partagez Blender, Python ou Node.js dans les logiciels locaux du projet.'));
      for (const item of items) {
        const row=el('div','','script-entry');
        const full=item.grants.find(g=>g.active && g.path===null);
        const selectable=!lock && !item.included && !full;
        const title=el(selectable?'label':'strong','');
        if (selectable) {
          save.hidden=false;
          const input=el('input','');
          input.type='checkbox';input.value=item.key;
          input.onchange=()=>{save.disabled=!checked(area).length;};
          title.append(input);
        }
        title.append(el('strong',item.label));
        row.append(title,el('span',item.included?'Inclus dans Logiciels locaux':full?'Tous les scripts':item.grants.some(g=>g.active)?'Scripts sélectionnés':'Sur demande',
          item.included || full?'crew-available':''),el('small',item.file));
        area.append(row);
        for (const grant of item.grants) {
          const detail=el('div','','script-entry');
          detail.append(el('span',(grant.path || 'Tous les scripts de '+item.label)+(grant.active?'':' · Accord expiré')),
            button('Retirer',()=>changeScripts({revoke:grant.id})));
          area.append(detail);
        }
      }
    }
    function studioPanel() {
      const current=where();
      const studio=current?.state?.squad?.studio || {};
      const lock=!current?.local || !!current.state.active || !!current.state.queue;
      const active=!!studio.active,button=$('teamStudioToggle');
      $('teamStudio').classList.toggle('approved',active);
      $('teamStudioState').textContent=active?'Accord actif':studio.available?'À chaque action':studio.saved?'Accord en attente':'Aucune scène partagée';
      button.textContent=active?'Redemander à chaque action':'Autoriser pour ce fil';
      button.disabled=!active && (lock || !studio.available);
      $('teamStudioForget').hidden=active || !studio.saved;
      $('teamStudioHint').textContent=(studio.available?studio.label+' · '+(active?
        'Créations, modifications, copies, rendus et exports autorisés pour les agents de ce fil. Le retrait s’applique dès la prochaine action.':
        'Autorisez les agents de ce fil à modifier cette scène sans valider chaque action.')+
        (studio.temporary?' Sans fichier, l’accord expire à la déconnexion.':' L’accord est conservé pour ce fichier après redémarrage.'):
        'Dans Blender Studio, connectez la scène avec le partage des agents activé.')+
        (!active && studio.saved?' Accord mémorisé pour '+studio.saved+'.':'')+
        ' Le lancement de scripts reste indépendant.';
    }
    async function refreshStudio() {
      const {id,thread,state}=where() || {};
      if (!state?.squad || !dialog.open || busy) return;
      const result=await chat.team(id,thread,{member:id,type:'studio'}).catch(()=>null);
      if (!result?.ok || busy || where()?.state!==state || !dialog.open) return;
      state.squad.studio=result.studio;
      if (JSON.stringify(state.squad.scripts)!==JSON.stringify(result.scripts)) {
        state.squad.scripts=result.scripts;
        scriptsPanel();
      }
      studioPanel();
      draw();
    }
    $('blendDialog').addEventListener('close',refreshStudio);
    function paint() {
      const current=where();
      if (!current?.state?.squad) return;
      const {id,thread,state}=current,squad=state.squad;
      const lock=!!state.active || !!state.queue || !current.local;
      paintWork(thread,squad,lock,value=>change(squad.leader,{type:'workspace',value}));
      const candidates=$('teamCandidate'),join=$('teamJoin');
      candidates.replaceChildren(...(squad.available || []).map(q=>new Option((q.tool==='codex'?'Codex':'Claude')+' · '+q.name,q.id)));
      join.disabled=lock || !candidates.value || squad.members.length>=4;
      join.onclick=()=>change(squad.leader,{type:'addMember',id:candidates.value,hint:$('teamSpecialty').value});
      $('teamLeave').replaceChildren(...squad.members.map(m=>{
        const leave=button('Retirer @'+m.alias,()=>{
          if (window.confirm('Retirer @'+m.alias+' et sa note épinglée ? Ses tâches passeront en attribution automatique et les autorisations du fil seront retirées.')) change(m,{type:'removeMember'});
        });
        leave.disabled=lock || squad.members.length<=1;
        return leave;
      }));
      const active=!!squad.projectEdits,toggle=$('teamEditsToggle');
      $('teamEdits').classList.toggle('approved',active);
      $('teamEditsState').textContent=active?'Accord actif':'À chaque envoi';
      toggle.textContent=active?'Redemander à chaque envoi':'Autoriser pour ce fil';
      toggle.disabled=lock && !active;
      toggle.onclick=()=>change(squad.leader,{type:'edits',value:!active});
      changeScripts=action=>change(squad.leader,{type:'scripts',...action});
      scriptsPanel();
      studioPanel();
      $('teamStudioToggle').onclick=()=>change(squad.leader,{type:'studio',value:!state.squad.studio?.active});
      $('teamStudioForget').onclick=()=>change(squad.leader,{type:'studio',value:false});
      $('teamEditsHint').textContent=active?
        'Les envois couverts, y compris ceux en file, partent sans confirmation. Réglez les pièces jointes, hooks et vérifications dans la vue d’ensemble.':
        'Autorisez les envois ordinaires et ceux de la file sans nouvelle confirmation. Les agents utilisent leurs abonnements. Les modifications et suppressions sans conflit sont intégrées après sauvegarde.';
      list.replaceChildren();
      $('teamShared').textContent=squad.shared || 'Le résumé apparaîtra après le premier tour.';
      info(lock?'Vous pouvez retirer des accès. Les autres réglages seront disponibles sur le projet d’origine une fois le travail et la file terminés.':'');
      async function change(member,action) {
        const revoke=['edits','studio'].includes(action.type) && action.value===false || action.type==='scripts' && !!action.revoke;
        if (lock && !revoke || busy || where()?.state!==state) return;
        busy=true;
        list.inert=true;
        $('teamWorkBody').inert=true;
        toggle.disabled=true;
        $('teamStudio').inert=true;
        $('teamScripts').inert=true;
        info(revoke?'Retrait de l’accord…':'Vérification du profil…');
        try {
          const result=await chat.team(id,thread,{member:member.id,...action}).catch(()=>null);
          if (where()?.state!==state) return;
          if (!result?.ok) return info(action.type==='workspace' && result?.error==='invalid'?
            'Vérifiez que les dépendances ne forment pas de boucle et que chaque ligne réserve au plus 8 chemins relatifs valides.':problem(result?.error || 'storage'));
          state.squad=result.squad;
          if (action.type==='workspace') workDrafts.delete(thread);
          if (['removeMember','addMember'].includes(action.type)) {
            accessChanged();
            programs.delete(thread);workflows.delete(thread);workDrafts.delete(thread);
            $('teamSpecialty').value='';
            await software();
          }
          draw();
          if (dialog.open) {
            paint();
            info(action.type==='scripts'?(revoke?'Accord retiré pour les prochains lancements.':'Scripts autorisés pour ce fil.'):
              action.type==='studio'?(revoke?'Blender Studio demandera à nouveau votre accord dès la prochaine action.':'Scène autorisée pour ce fil.'):
              revoke?'Confirmation rétablie dès le prochain envoi.':action.type==='quota'?'Vérification terminée.':'Réglage enregistré pour cette équipe.');
          }
        } finally {busy=false;list.inert=false;$('teamWorkBody').inert=false;$('teamStudio').inert=false;$('teamScripts').inert=false;toggle.disabled=lock && !state.squad.projectEdits;}
      }
      for (const member of [squad.leader,...squad.members]) {
        const lead=member===squad.leader;
        const card=el('article','','crew-box'),head=el('div','','code-row');
        const title=el('strong','@'+member.alias,'team-alias');
        head.append(title,el('span',member.name),el('span','','topbar-spacer'));
        if (!lead) head.append(button(member.manual?'Réactiver':'Mettre en pause',()=>change(member,{type:'pause',value:!member.manual})));
        const reload=button('Vérifier le quota',()=>change(member,{type:'quota'}));
        head.append(reload);
        card.append(head);
        const meter=(member.usage || []).map(row=>row.name+' · '+row.percent+' %').join('   /   ');
        const detail=member.manual?'Pause manuelle':paused(member)?
          'Quota en pause · nouvelle vérification à partir de '+new Date(member.until).toLocaleString('fr-FR'):'';
        card.append(el('small',[detail,meter || 'Quota non communiqué',member.hint].filter(Boolean).join(' · '),detail?'crew-warning':''));
        if (lead) card.append(el('small',OVCR.agentModels.describe(state)+' · Réglable dans le chat'));
        else {
          if (!lock) {
            const picker=OVCR.agentModels.picker(chat,member,member);
            const save=button('Appliquer',()=>change(member,{type:'model',...picker.value()}));
            save.disabled=true;
            picker.row.addEventListener('change',()=>{save.disabled=false;});
            picker.row.append(save);
            card.append(picker.row);
          } else card.append(el('small',OVCR.agentModels.describe(member)));
          const d=el('details','');
          d.append(el('summary','Mémoire individuelle'),el('div',member.memory || 'Aucun rapport dans ce fil pour le moment.'));
          card.append(d);
        }
        if (lock) for (const b of card.querySelectorAll('button')) b.disabled=true;
        list.append(card);
      }
    }
    $('teamAccess').onclick=()=>{
      const {id,thread,p,dir,state,local}=where();
      if (busy || !state.squad) return;
      const current=()=>where()?.thread===thread && where()?.id===id && dialog.open;
      OVCR.teamAccess.open({p,dir,squad:state.squad,locked:!local || !!state.active || !!state.queue,
        latest:()=>current() && where().state.squad,
        catalogChanged:async()=>{
          const updated=await chat.history(id,thread).catch(()=>null);
          if (current() && updated?.squad) {
            where().state.squad=updated.squad;
            draw();paint();await software();
          }
        },
        submit:async value=>{
          if (!current()) return 'Le fil a changé.';
          const result=await chat.team(id,thread,{member:id,type:'access',value}).catch(()=>null);
          if (!result?.ok) return result?.error==='cancelled'?'Aucune modification enregistrée.':problem(result?.error || 'storage');
          if (!current()) return;
          where().state.squad=result.squad;
          accessChanged();
          programs.delete(thread);
          draw();paint();await software();
          info(value?'Autorisations du fil enregistrées.':'Accords du fil retirés. Les prochaines actions nécessiteront une confirmation.');
        }});
    };
    $('teamManage').onclick=()=>{
      if (!where()?.state?.squad) return;
      paint();
      dialog.showModal();
      refreshStudio();
      software();
    };
    $('teamBoard').onclick=()=>{
      const current=where();
      if (current?.state?.squad) board(current.id,current.thread);
    };
    $('teamSoftware').onclick=()=>{
      const {id,thread,local,state}=where();
      if (!local || state.active || state.queue || busy) return;
      openSoftware(async()=>{
        const updated=await chat.history(id,thread).catch(()=>null);
        if (where()?.state!==state || !dialog.open) return;
        if (!updated?.squad) return info(problem(updated?.error || 'storage'));
        state.squad=updated.squad;
        studioPanel();
        scriptsPanel();
        draw();
        await software();
      });
    };
    $('teamClose').onclick=()=>dialog.close();
    dialog.onclose=()=>{
      request++;
      list.replaceChildren();
      $('teamShared').textContent='';
      $('teamPrograms').open=false;
      if ($('accessDialog').open) $('accessDialog').close();
      $('teamScripts').open=false;
      $('teamScriptList').replaceChildren();
      changeScripts=null;
      $('teamWork').open=false;
      $('teamRoster').open=false;
      $('teamWaves').value='1';
      $('teamRebalance').checked=false;
      $('teamWorkBody').replaceChildren();
      $('teamOneTurn').open=false;
      $('teamProgramList').replaceChildren();
      $('teamGrantList').replaceChildren();
      $('teamGrantSave').onclick=$('teamGrantRevoke').onclick=null;
      $('teamEditsToggle').onclick=null;
      $('teamStudioToggle').onclick=$('teamStudioForget').onclick=null;
    };
    function render(line,m) {
      if (!m.crew?.persistent) return;
      let box=line.querySelector('.team-events');
      if (!box) {
        box=el('div','','team-events');
        line.querySelector('.crew-link').before(box);
      }
      box.replaceChildren();
      if (m.crew.workflow) {
        const f=m.crew.workflow;
        box.append(el('small','Tableau · lot '+f.round+'/'+f.rounds+(f.paused?' · En pause':f.ready!==undefined?' · '+f.ready+' tâche(s) prête(s)':'')));
        if (m.pending && f.round<f.rounds) box.append(button('Pause après ce lot',async e=>{
          const c=where();
          if (await chat.pauseMission(c.id,c.thread,m.id)) {e.target.disabled=true;e.target.textContent='Pause demandée';}
        }));
      }
      for (const x of m.crew.excluded || []) box.append(el('small','@'+x.alias+' · '+x.reason));
      for (const e of m.crew.live?.events || []) if (e.from==='user') {
        const n=Object.keys(e.delivered || {}).length;
        const label=e.to==='lead'?'Coordination':n?'Transmise à '+n+' agent'+(n>1?'s':''):m.pending?'En attente':'Non transmise';
        box.append(el('div',e.text),el('small',label));
      }
    }
    return {draw,addresses,render,options,consume:thread=>{programs.delete(thread);workflows.delete(thread);}};
  }
  OVCR.persistentCrew={init};
})();
