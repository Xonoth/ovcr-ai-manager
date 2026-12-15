// Les sélections d'outils ne valent que pour le prochain envoi du brouillon.
(function () {
  'use strict';
  const $ = id=>document.getElementById(id);
  const el = (tag,cls,text)=>{
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text!==undefined) node.textContent = text;
    return node;
  };
  function button(text,click) {
    const node = el('button','btn-sm',text);
    node.type='button';
    node.onclick=click;
    return node;
  }
  const roles = {
    explore:['Exploration','Localiser les fichiers, dépendances et points d’entrée utiles.'],
    review:['Relecture','Rechercher les erreurs, les régressions et les cas limites.'],
    tests:['Tests','Examiner la couverture et proposer les vérifications prioritaires.']
  };
  const names = {once:'Une fois',daily:'Chaque jour',weekly:'Chaque semaine'};
  const writing = {explore:'Implémenter la fonctionnalité dans le code principal.',
    review:'Corriger les défauts et les cas limites.',tests:'Créer ou adapter les tests du projet.'};
  const date = value=>new Date(value).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'});
  function init({chat,openThread,problem,where,mode,skillCatalog,useSkill}) {
    const dialog = $('studioDialog'), tabs = dialog.querySelectorAll('[data-studio]');
    const drafts = new Map(), selection = key=>drafts.get(key) || {};
    const serverForm = $('studioServerForm'), taskForm = $('studioTaskForm');
    let current, data, choice, missions, busy=false;
    const access=$('chatAccess'), copies=$('studioCopies'), automatic=$('studioAutoTeam');
    const rules=OVCR.studioRules.init({chat,problem,dialog,skillCatalog,useSkill});
    function disableCopies(draft) {
      delete draft.worktrees;
      delete draft.autoTeam;
      delete draft.copies;
      delete draft.missions;
    }
    function status(text='') {
      $('studioStatus').textContent=text;
      $('studioStatus').hidden=!text;
    }
    function chips() {
      const area = $('studioChips'), {key} = where(), draft=selection(key);
      area.replaceChildren();
      function remove(label,fn) {
        const node=button(label+'  ×',()=>{fn();chips();});
        node.title='Retirer '+label;
        area.append(node);
      }
      if (draft.copies) {
        if (draft.worktrees) remove('Git Worktrees',()=>delete draft.worktrees);
        access.value=draft.autoTeam?'autoTeam':'copies';
        remove(draft.autoTeam?'Équipe auto · Intégration automatique':'Copies séparées',()=>disableCopies(draft));
      } else if (['copies','autoTeam'].includes(access.value)) access.value='read';
      for (const role of draft.agents || []) remove(roles[role][0],()=>{
        draft.agents=draft.agents.filter(x=>x!==role);
        if (draft.missions) delete draft.missions[role];
        if (!draft.agents.length) disableCopies(draft);
      });
      if (draft.mcp) remove('MCP · '+draft.mcp.tools.join(', '),()=>delete draft.mcp);
      if (draft.browser) remove('Pilotage IA · Aperçu Web',()=>delete draft.browser);
      area.hidden=!area.childElementCount;
    }
    function reports(area,list,tasks) {
      if (!area || !Array.isArray(list)) return;
      const expanded=new Set([...area.querySelectorAll('details[open]')].map(d=>d.dataset.role));
      area.replaceChildren();
      for (const report of list) {
        if (!Object.hasOwn(roles,report.role)) continue;
        const row=el('details','studio-report');
        row.dataset.role=report.role;
        row.open=expanded.has(report.role);
        const state = report.state==='done'?'Rapport':report.state==='active'?'En cours…':'Échec';
        row.append(el('summary','',roles[report.role][0]+' · '+state));
        if (report.mission || tasks) row.append(el('small','',report.mission || tasks.find(item=>item.role===report.role)?.mission || writing[report.role]));
        row.append(el('div','',report.text || (report.error?problem(report.error):'Analyse en cours…')));
        area.append(row);
      }
    }
    function count() {
      const n=choice.agents.length, m=choice.mcp?.tools.length || 0;
      $('studioApply').disabled=!!choice.copies && !choice.autoTeam && !n;
      $('studioCount').textContent=choice.autoTeam ? 'Équipe auto · Intégration activée' : choice.copies ? (n ? n+' copie'+(n>1?'s':'')+' · Intégration manuelle' : 'Choisissez au moins un sous-agent.')
        : n+' sous-agent'+(n>1?'s':'')+' · '+m+' outil'+(m>1?'s':'')+' MCP';
      copies.disabled=!!(current.p.duo || !current.p.projectId || choice.mcp || ['review','plan'].includes(access.value));
      automatic.disabled=copies.disabled;
      $('studioTreesOption').hidden=!choice.copies;
      $('studioCopyInfo').textContent=current.p.duo ? 'Terminez le Duo avant de créer des copies.' :
        !current.p.projectId ? 'Choisissez d’abord un projet dans le chat.' :
        choice.mcp ? 'Retirez les outils MCP pour activer les copies.' :
        copies.disabled ? 'Quittez le mode Plan ou Revue pour activer les copies.' :
        choice.copies ? 'Une copie locale par sous-agent. L’agent principal reste en lecture seule. Vous choisirez les fichiers à intégrer.' :
        'Par défaut, les sous-agents lisent le projet et transmettent leurs rapports à l’agent principal.';
    }
    function check(title,description,active,onChange) {
      const label=el('label','studio-check'), input=el('input'), copy=el('span');
      input.type='checkbox';
      input.checked=active;
      input.onchange=()=>{status();onChange(input);count();};
      copy.append(el('strong','',title),el('small','',description));
      label.append(input,copy);
      return label;
    }
    function drawRoles() {
      automatic.checked=!!choice.autoTeam;
      $('studioManual').hidden=$('studioRoles').hidden=automatic.checked;
      $('studioAutoInfo').hidden=!automatic.checked;
      copies.checked=!!choice.copies;
      $('studioRoles').replaceChildren(...Object.entries(roles).map(([id,[label,hint]])=>{
        const mission=el('input','form-input');
        const card=check(label,choice.copies ? writing[id] : hint,choice.agents.includes(id),input=>{
          if (input.checked) choice.agents.push(id);
          else choice.agents=choice.agents.filter(role=>role!==id);
          mission.hidden=!input.checked;
        });
        if (!choice.copies) return card;
        const block=el('div','studio-mission');
        mission.dataset.role=id;
        mission.maxLength=400;
        mission.placeholder='Consigne spécifique ou fichiers à modifier (facultatif)';
        mission.setAttribute('aria-label','Consigne pour '+label);
        mission.value=missions[id] || '';
        mission.hidden=!choice.agents.includes(id);
        mission.oninput=()=>{missions[id]=mission.value;};
        block.append(card,mission);
        return block;
      }));
    }
    copies.onchange=()=>{
      choice.copies=copies.checked;
      drawRoles();
      count();
      status();
    };
    automatic.onchange=()=>{
      choice.autoTeam=automatic.checked;
      choice.copies=automatic.checked;
      drawRoles();
      count();
      status();
    };
    function serverAction(action,id) {
      return load(async()=>{
        const result=await chat.server(current.p.id,current.source,action,{id});
        if (result.ok) {
          if (choice.mcp?.id===id) delete choice.mcp;
          for (const saved of drafts.values()) if (saved.mcp?.id===id) delete saved.mcp;
          chips();
        }
        return result;
      });
    }
    function drawServers() {
      const area=$('studioServers');
      area.replaceChildren();
      for (const server of data.servers) {
        const card=el('div','studio-card'), head=el('div','code-row'), actions=el('div','code-row');
        actions.append(button('Actualiser',()=>serverAction('refresh',server.id)),
          button('Retirer',()=>serverAction('remove',server.id)));
        head.append(el('strong','',server.name),actions);
        card.append(head,el('small','',server.url));
        const tools=el('div','studio-tools');
        for (const tool of server.tools) {
          const selected=choice.mcp?.id===server.id && choice.mcp.tools.includes(tool.name);
          tools.append(check(tool.name,tool.description,selected,input=>{
            if (input.checked) {
              if (choice.copies) {
                input.checked=false;
                return status('Désactivez les copies séparées dans Sous-agents avant de choisir un outil MCP.');
              }
              if (choice.mcp && choice.mcp.id!==server.id) {
                input.checked=false;
                return status('Décochez d’abord les outils de l’autre serveur. Un seul serveur est disponible par message.');
              }
              if (choice.mcp?.tools.length>=12) {
                input.checked=false;
                return status('Choisissez au maximum 12 outils par message.');
              }
              choice.mcp ||= {id:server.id,tools:[]};
              choice.mcp.tools.push(tool.name);
            } else {
              choice.mcp.tools=choice.mcp.tools.filter(name=>name!==tool.name);
              if (!choice.mcp.tools.length) delete choice.mcp;
            }
          }));
        }
        card.append(tools);
        area.append(card);
      }
    }
    function drawTasks() {
      const {p,source,model,effort,projects}=current, area=$('studioTasks');
      const project=id=>projects.find(item=>item.id===id)?.dir;
      area.replaceChildren();
      taskForm.hidden=source!=='subscription' || !project(p.projectId) || !!p.duo;
      if (taskForm.hidden) area.append(el('p','studio-hint','Pour planifier une tâche, choisissez un profil avec abonnement et un projet hors Duo.'));
      $('studioDefaults').textContent=[project(p.projectId),model || 'Modèle auto',effort || 'Raisonnement auto'].join(' · ');
      for (const task of data.tasks) {
        const card=el('div','studio-card'), head=el('div','code-row'), actions=el('div','code-row studio-actions');
        const act=action=>load(()=>chat.task(p.id,action,{id:task.id}));
        const ended=task.frequency==='once' && task.next<Date.now() && !task.enabled;
        head.append(el('strong','',task.name),el('small','',ended?'Terminée':task.enabled?'Prévue le '+date(task.next):'En pause'));
        card.append(head,el('small','',[names[task.frequency],project(task.projectId),task.model || 'Modèle auto',task.effort].filter(Boolean).join(' · ')),
          el('p','',task.prompt));
        actions.append(button('Lancer maintenant',()=>act('run')));
        if (!ended) actions.append(button(task.enabled?'Suspendre':'Réactiver',()=>act(task.enabled?'pause':'resume')));
        actions.append(button('Supprimer',()=>{if (window.confirm('Supprimer la tâche « '+task.name+' » et conserver ses discussions ?')) act('remove');}));
        card.append(actions);
        if (task.runs.length) {
          const logs=el('details','studio-log');
          logs.append(el('summary','','Exécutions récentes ('+task.runs.length+')'));
          for (const run of task.runs) {
            const row=el('div','code-row');
            const state={running:'En cours',done:'Terminée',missed:'Échéance passée',interrupted:'Interrompue'}[run.status] || problem(run.status);
            row.append(el('small','',date(run.at)+' · '+state));
            if (run.threadId) row.append(button('Voir le chat',()=>{dialog.close();openThread(run.threadId);}));
            logs.append(row);
          }
          card.append(logs);
        }
        area.append(card);
      }
    }
    async function load(action) {
      if (busy) return;
      busy=true;
      dialog.inert=true;
      status(action?'Opération en cours…':'');
      try {
        const result=action && await action();
        const response=await chat.studio(current.p.id,current.source);
        if (!response.ok) return status(problem(response.error));
        data=response;
        drawRoles();
        drawServers();
        drawTasks();
        count();
        status(result && !result.ok ? problem(result.error) : '');
      } catch { status('Impossible de charger les outils du profil.'); }
      finally {busy=false;dialog.inert=false;}
    }
    function tab(name) {
      const ruleTab=['skills','hooks'].includes(name);
      for (const t of tabs) t.setAttribute('aria-pressed',String(t.dataset.studio===name));
      $('studioMcp').hidden=name!=='mcp';
      $('studioAgents').hidden=name!=='agents';
      $('studioAutomations').hidden=name!=='automations';
      $('studioFooter').hidden=name==='automations' || ruleTab;
      $('studioRules').hidden=!ruleTab;
      if (ruleTab) rules.show(current,name);
      dialog.scrollTop=0;
      status();
    }
    async function open(name='mcp') {
      if (busy || dialog.open || $('chatStudio').disabled) return;
      current=where();
      // Une file en pause peut attendre la revalidation d’un Hook ou d’une Skill.
      for (const t of tabs) t.disabled=current.rulesOnly && !['skills','hooks'].includes(t.dataset.studio);
      if (current.rulesOnly && !['skills','hooks'].includes(name)) name='hooks';
      choice=structuredClone({agents:[],...selection(current.key)});
      $('studioTrees').checked=!!choice.worktrees;
      missions=choice.missions || {};
      for (const area of ['studioTasks','studioServers','studioRoles']) $(area).replaceChildren();
      serverForm.reset();
      taskForm.reset();
      const next=new Date(Date.now()+3600000);
      $('studioTime').value=new Date(next.getTime()-next.getTimezoneOffset()*60000).toISOString().slice(0,16);
      $('studioDefaults').textContent='';
      $('studioOwner').textContent=(current.p.tool==='claude'?'Claude Code':'Codex')+' · '+current.p.name+(current.source==='api'?' · API':'');
      tab(name);
      count();
      dialog.showModal();
      if (['skills','hooks'].includes(name)) {
        data=null;
      } else await load();
      $('studioClose').focus({preventScroll:true});
    }
    serverForm.onsubmit=event=>{
      event.preventDefault();
      load(async()=>{
        const result=await chat.server(current.p.id,current.source,'add',{
          name:$('studioServerName').value.trim(),url:$('studioServerUrl').value.trim()
        });
        if (result.ok) serverForm.reset();
        return result;
      });
    };
    taskForm.onsubmit=event=>{
      event.preventDefault();
      const {p,model,effort}=current;
      load(async()=>{
        const result=await chat.task(p.id,'add',{projectId:p.projectId,model,effort,
          name:$('studioTaskName').value.trim(),prompt:$('studioPrompt').value.trim(),
          frequency:$('studioFrequency').value,next:new Date($('studioTime').value).getTime()});
        if (result.ok) $('studioTaskName').value=$('studioPrompt').value='';
        return result;
      });
    };
    for (const t of tabs) t.onclick=()=>{
      if (!rules.leave()) return;
      tab(t.dataset.studio);
      if (!data && !['skills','hooks'].includes(t.dataset.studio)) load();
    };
    dialog.oncancel=event=>{if (busy || !rules.leave()) event.preventDefault();};
    $('studioReload').onclick=()=>load();
    $('studioClose').onclick=()=>{if (rules.leave()) dialog.close();};
    function activateAuto() {
      if ($('chatStudio').disabled) return false;
      const {key,p}=where();
      if (p.duo || !p.projectId || selection(key).mcp || ['review','plan'].includes(access.value)) return false;
      mode('read');
      drafts.set(key,{autoTeam:true,copies:true,agents:[]});
      chips();
      return true;
    }
    $('studioApply').onclick=()=>{
      if (choice.copies) {
        mode('read');
        if (choice.autoTeam) choice={autoTeam:true,copies:true,agents:[]};
        else choice.missions=Object.fromEntries(choice.agents.map(id=>[id,missions[id]?.trim() || '']));
        if ($('studioTrees').checked) choice.worktrees=true;
        else delete choice.worktrees;
      } else disableCopies(choice);
      drafts.set(current.key,choice);
      dialog.close();
      chips();
      $('chatPrompt').focus();
    };
    $('chatStudio').onclick=()=>open();
    return {open,chips,reports,selection,activateAuto,clear:key=>drafts.delete(key),
      bindBrowser(key,partition) {
        const draft=selection(key);
        if (draft.copies || draft.mcp || draft.agents?.length) return false;
        draft.browser=partition;
        drafts.set(key,draft);
        chips();
        return true;
      },
      unbindBrowser(partition) {
        for (const draft of drafts.values()) if (draft.browser===partition) delete draft.browser;
        if (current && choice?.browser===partition) delete choice.browser;
      },
      resetAccess(key) {
        const draft=selection(key);
        if (draft.copies) {disableCopies(draft);chips();}
      }};
  }
  OVCR.chatStudio={init};
})();
