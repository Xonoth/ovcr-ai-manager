(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const number=n=>n.toLocaleString('fr-FR');
  const titles={memory:'Mémoire du projet',context:'Gestion du contexte',git:'Git du projet',checks:'Vérifications automatiques'};
  const errors={
    gitMissing:'Git est introuvable. Vérifiez son installation et redémarrez AI Manager.',
    gitRoot:'Sélectionnez le dossier racine du dépôt comme projet.',
    gitName:'Nom de branche invalide ou déjà utilisé.',
    gitDirty:'Créez un commit ou rangez vos modifications avant de changer de branche.',
    gitEmpty:'Créez un premier commit avant de changer de branche.',
    gitChanged:'Le dépôt a changé. Actualisez les différences avant de continuer.',
    hookChanged:'Hook indisponible ou modifié. Vérifiez le script puis enregistrez-le dans Outils et agents → Hooks.',
    hookFailed:'Commit bloqué par un Hook du projet.',
    hookTimeout:'Le Hook a dépassé une minute. Commit annulé.',
    gitConflict:'Une fusion, un conflit ou une opération Git est en cours. Terminez-la avant de continuer.',
    gitLock:'Le dépôt est verrouillé par une autre opération Git. Réessayez ensuite.',
    gitPath:'Git signale un chemin que cette vue ne peut pas représenter.',
    gitTrust:'Git refuse ce dépôt en raison de son propriétaire. Vérifiez le dossier du projet.',
    gitLimit:'Le dépôt ou les différences dépassent la limite d’affichage.',
    gitPreview:'Aperçu indisponible pour ce fichier binaire, volumineux ou protégé.',
    gitIdentity:'Git a besoin d’un nom et d’un e-mail configurés pour créer un commit.',
    gitAuth:'Git n’a pas pu se connecter. Vérifiez les accès HTTPS ou la clé SSH du dépôt sur ce PC.',
    gitBranch:'Sélectionnez une branche locale avec au moins un commit.',
    gitAddress:'Saisissez une adresse sans identifiants, par exemple https://serveur/groupe/projet.git ou git@serveur:groupe/projet.git.',
    gitRemote:'Vérifiez la configuration du dépôt distant. Il faut une seule adresse par opération et une branche cible valide, sans mode miroir.',
    gitRemoteBranch:'La branche est introuvable sur ce dépôt. Vérifiez la destination ou publiez la branche avec Push.',
    gitPullDirty:'Validez ou mettez de côté les modifications et les fichiers non suivis avant le Pull.',
    gitTimeout:'Délai dépassé. Vérifiez l’état du dépôt distant avant de réessayer.',
    gitNetwork:'Dépôt inaccessible. Vérifiez la connexion, l’adresse du dépôt et vos droits d’accès.',
    gitRejected:'Le serveur a refusé la publication. Vérifiez les règles de protection de la branche et vos droits.',
    gitDiverged:'Les historiques divergent. Utilisez « Fusionner… » pour examiner les changements récupérés.',
    gitMergeDirty:'Validez ou mettez de côté vos modifications avant de fusionner.',
    gitConflictFile:'Ce chemin ou ce type de fichier demande une résolution dans un outil Git externe.',
    gitMarkers:'Il reste des marqueurs de conflit dans le résultat. Terminez la résolution avant de valider.',
    proposalSize:'Cette proposition nécessite des blocs texte complets. Limites de 50 blocs et 64 000 caractères avec l’ancêtre commun.',
    proposalInvalid:'L’agent n’a pas proposé une résolution exploitable pour chaque bloc. Votre brouillon est conservé.',
    gitFailure:'Git n’a pas terminé cette opération. Vérifiez l’état du dépôt et sa configuration.',
    contextChanged:'Une réponse a été ajoutée. Rouvrez le contexte pour actualiser le résumé.',
    memoryChanged:'Les consignes ont changé. Rouvrez la mémoire avant de les modifier.',
    cancelled:'Action annulée.'
  };
  function el(tag,cls,text='') {
    const n=document.createElement(tag);
    n.className=cls;
    n.textContent=text;
    return n;
  }
  function init({api,where,notice,problem,openThread}) {
    const dialog=$('projectDialog'),tabs=[...dialog.querySelectorAll('[data-project-tab]')];
    const memory=$('memoryText'),summary=$('summaryText'),auto=$('contextAuto'),limit=$('contextLimit');
    const gitList=$('gitList'),diff=$('gitDiff'),message=$('gitMessage'),name=$('gitName'),branches=$('gitBranches');
    const remote=$('gitRemote'),pull=$('gitPull'),push=$('gitPush');
    const address=$('gitAddress'),link=$('gitLink');
    const checks=OVCR.chatChecks.init({api,changed:()=>{dirty=true;},save:()=>{dirty=false;closeProject();}});
    const resolver=OVCR.gitConflicts.init({
      suggest:fields=>gitAction('suggest',fields),
      changed:value=>{dirty=value;},
      back:()=>{
        if (!leave()) return;
        dirty=false;
        resolver.clear();
        status();
        renderGit();
      },
      save:fields=>gitAction('resolve',fields)
    });
    let current,tab,working=false,version,dirty=false,repo,previewId=0,refresh=false;
    const describe=error=>errors[error] || problem(error);
    const matches=()=>{
      const live=where();
      return current && live?.id===current.id && live.projectId===current.projectId &&
        live.threadId===current.threadId && live.source===current.source;
    };
    function status(text='',error=false) {
      $('projectStatus').textContent=text;
      $('projectStatus').hidden=!text;
      $('projectStatus').classList.toggle('is-error',error);
    }
    function bar() {
      const view=where();
      const c=view?.state?.context;
      $('projectBar').hidden=!c || !view.projectId;
      if (!c) return;
      checks.bar(view);
      $('projectMemory').textContent=c.memory?'Mémoire active':'Mémoire';
      $('projectMemory').classList.toggle('active',!!c.memory);
      $('projectEstimate').textContent=c.pending?'Résumé prêt':view.threadId?'Contexte ≈ '+number(c.estimated):'Contexte';
      $('projectContext').title='Estimation du texte · '+number(c.estimated)+' jetons · Seuil '+number(c.threshold);
      $('projectContext').classList.toggle('active',c.pending);
      $('projectGauge').style.setProperty('--used',Math.min(100,100*c.estimated/c.threshold)+'%');
    }
    function lock(value) {
      working=value;
      dialog.setAttribute('aria-busy',String(value));
      for (const section of ['memoryPane','contextPane','gitPane','checksPane']) $(section).inert=value;
      $('projectClose').disabled=value;
      for (const btn of tabs) btn.disabled=value;
    }
    async function run(fn) {
      if (working) return;
      lock(true);
      status();
      try {await fn();}
      catch {status(problem('storage'),true);}
      finally {lock(false);}
    }
    function leave() {
      return !dirty || window.confirm('Abandonner les modifications non enregistrées de cet onglet ?');
    }
    function open(which) {
      const view=where();
      if (!view?.projectId) return notice('Choisissez un projet pour ouvrir ces outils.');
      if (dialog.open || working) return;
      current=view;
      refresh=dirty=false;
      message.value=name.value='';
      dialog.showModal();
      select(which==='compact'?'context':which);
      if (which==='compact' && canCompact()) preview();
    }
    function closeProject() {
      dialog.close();
      // L'événement close est différé. Verrouiller le chat dès la fermeture
      // si la mémoire ou le résumé impose une relecture du fil.
      finishClose();
    }
    function finishClose() {
      if (dialog.open || !current) return;
      const update=refresh && matches(),thread=current?.threadId;
      current=repo=null;
      resolver.clear();
      previewId++;
      memory.value=summary.value=message.value=name.value=address.value='';
      for(const id of ['projectLocation','gitList','gitDiff','gitBranches','gitRemote','gitTarget','gitTracking','gitHead','gitPath','projectStatus']) $(id).replaceChildren();
      if (update) openThread(thread);
    }
    $('projectClose').onclick=()=>{if (!working && leave()) closeProject();};
    dialog.oncancel=e=>{e.preventDefault();if (!working && leave()) closeProject();};
    dialog.onclose=finishClose;
    for (const btn of tabs) btn.onclick=()=>select(btn.dataset.projectTab);
    function select(which) {
      if (working || !leave()) return;
      resolver.clear();
      dirty=false;
      tab=which;
      $('projectTitle').textContent=titles[which];
      $('projectLocation').textContent=current.name+' · '+current.dir;
      dialog.classList.toggle('is-git',tab==='git');
      for (const btn of tabs) {
        const key=btn.dataset.projectTab;
        $(key+'Pane').hidden=key!==tab;
        btn.setAttribute('aria-pressed',String(key===tab));
      }
      status();
      if (tab==='checks') return run(async()=>{
        const result=await checks.open(current);
        if (!result.ok) status(describe(result.error),true);
      });
      if (tab==='git') return gitAction('status');
      if (tab==='memory') return run(async()=>{
        $('memoryPane').hidden=true;
        const r=await api.code.memory(current.id,current.projectId);
        if (!r.ok) return status(describe(r.error),true);
        version=r.version;
        memory.value=r.text;
        $('memoryEnabled').checked=r.enabled;
        $('projectLocation').textContent=r.dir;
        memoryCount();
        $('memoryPane').hidden=false;
      });
      drawContext();

    }
    function memoryCount() {
      $('memoryCount').textContent=number(memory.value.length)+' / 8 000';
      $('memorySave').disabled=$('memoryEnabled').checked && !memory.value.trim();
    }
    memory.oninput=$('memoryEnabled').onchange=()=>{dirty=true;memoryCount();};
    async function saveMemory(remove) {
      if (!matches()) return status('Projet indisponible. Rouvrez la fenêtre.',true);
      if (remove && !window.confirm('Effacer les consignes partagées de ce projet pour tous ses profils ?')) return;
      await run(async()=>{
        const result=await api.code.memory(current.id,current.projectId,{text:remove?'':memory.value,
          version,enabled:!remove && $('memoryEnabled').checked});
        if (!result.ok) return status(describe(result.error),true);
        dirty=false;
        version=result.version;
        memory.value=result.text;
        $('memoryEnabled').checked=result.enabled;
        memoryCount();
        refresh=true;
        status(remove?'Mémoire effacée.':result.enabled?'Mémoire active pour les prochains messages du projet.':'Consignes enregistrées et désactivées.');
      });
    }
    $('memorySave').onclick=()=>saveMemory(false);
    $('memoryClear').onclick=()=>saveMemory(true);
    function canCompact() {
      return current.threadId && current.state.turns.length && !current.state.active && current.local;
    }
    function meter() {
      const c=current.state.context;
      $('contextCount').textContent='≈ '+number(c.estimated)+' / '+number(Number(limit.value))+' jetons';
      $('contextProgress').value=Math.min(100,100*c.estimated/Number(limit.value));
    }
    function drawContext() {
      const c=current.state.context;
      limit.value=String(c.threshold);
      auto.checked=c.auto;
      meter();
      const ready=!!canCompact();
      $('contextHelp').textContent='Estimation locale du texte, environ 4 caractères par jeton. Le seuil est réglable et indépendant du quota du compte.';
      $('summaryTitle').textContent=c.pending?'Résumé prêt pour le prochain envoi':c.summary?'Dernier résumé utilisé':'Résumé local';
      summary.value=c.summary;
      $('summaryDismiss').hidden=!c.pending;
      $('summaryApply').disabled=true;
      for (const control of [summary,auto,limit,$('contextSave'),$('summaryPreview'),$('summaryDismiss')]) control.disabled=!ready;
      summary.readOnly=!c.pending;
      if (!ready) status('Ouvrez une discussion de ce projet et attendez la fin de la réponse pour ajuster son contexte.');
    }
    function request(type) {
      return api.chat.context(current.id,current.source,current.threadId,{type,last:current.state.turns.at(-1)?.id,
        auto:auto.checked,threshold:Number(limit.value),text:summary.value});
    }
    function preview() {
      return run(async()=>{
        const r=await request('preview');
        if (!r.ok) return status(describe(r.error),true);
        summary.value=r.text;
        summary.readOnly=false;
        $('summaryTitle').textContent='Résumé à vérifier';
        $('summaryApply').disabled=!summary.value.trim();
        status('Relisez le résumé, puis validez pour l’utiliser au prochain envoi.');
      });
    }
    for (const control of [auto,limit]) control.onchange=()=>{dirty=true;meter();};
    summary.oninput=()=>{
      dirty=true;
      const edited=summary.value!==current.state.context.summary;
      $('summaryApply').disabled=!summary.value.trim();
      $('contextSave').disabled=$('summaryPreview').disabled=edited;
      status(edited?'« Utiliser au prochain envoi » enregistre aussi les réglages du contexte.':'');
    };
    $('summaryPreview').onclick=preview;
    function apply(type) {
      return run(async()=>{
        const result=await request(type);
        if (!result.ok) return status(describe(result.error),true);
        dirty=false;
        refresh=true;
        closeProject();
      });
    }
    $('summaryApply').onclick=()=>apply('compact');
    $('summaryDismiss').onclick=()=>apply('dismiss');
    $('contextSave').onclick=()=>apply('settings');
    function gitRequest(type,fields={}) {
      return api.code.git(current.id,current.projectId,{...fields,type,token:repo?.token});
    }
    function actions() {
      if (!repo?.initialized) return;
      const disabled=repo.busy || repo.locked;
      $('gitCreate').disabled=disabled || !repo.head || !name.value.trim();
      $('gitSwitch').disabled=disabled || !repo.head || !branches.value || branches.value===repo.branch || !!repo.files.length;
      $('gitMergeLocal').disabled=$('gitSwitch').disabled || !repo.branch;
      $('gitMergeLocal').title=repo.files.length?errors.gitMergeDirty:'Fusionner la branche sélectionnée dans '+repo.branch;
      $('gitSwitch').title=repo.files.length?errors.gitDirty:'Activer la branche locale';
      const n=repo.files.filter(f=>!f.conflict && f.x!=='?' && f.x!==' ').length;
      $('gitCommit').textContent=repo.merging?'Terminer la fusion':'Créer le commit'+(n?' · '+n:'');
      $('gitCommit').disabled=repo.merging?repo.busy || !!repo.unresolved:disabled || !n || !message.value.trim();
    }
    name.oninput=message.oninput=branches.onchange=actions;
    function syncControls() {
      const selected=repo.remotes[remote.selectedIndex];
      const reason=!selected?'Aucun dépôt distant configuré.':!repo.head || !repo.branch?errors.gitBranch:
        selected.blocked?errors.gitRemote:repo.locked?errors.gitConflict:repo.busy?'Projet occupé.':null;
      const target=selected?selected.name+'/'+selected.target:'';
      $('gitTarget').textContent=$('gitTarget').title=target;
      const stats=selected?.ahead===undefined?'Suivi indisponible':
        'Dernier état connu · ↑ '+selected.ahead+' en avance · ↓ '+selected.behind+' en retard';
      const info=reason || (selected.setup?'Premier Push avec suivi de branche':stats);
      $('gitTracking').textContent=$('gitTracking').title=info;
      pull.disabled=!!reason || !!repo.files.length;
      $('gitMergeRemote').hidden=!selected?.tip;
      $('gitMergeRemote').disabled=pull.disabled;
      $('gitMergeRemote').title=repo.files.length?errors.gitMergeDirty:'Fusionner la dernière version récupérée de '+target;
      push.disabled=!!reason;
      pull.title=reason || (repo.files.length?errors.gitPullDirty:'Récupérer '+target+' sans créer de commit de fusion');
      push.title=reason || 'Publier les commits de '+repo.branch+' vers '+target;
    }
    remote.onchange=syncControls;
    address.oninput=()=>{link.disabled=repo.busy || repo.locked || !address.value.trim();};
    link.onclick=()=>gitAction('link',{address:address.value.trim()});
    pull.onclick=()=>gitAction('pull',{index:remote.selectedIndex});
    push.onclick=()=>gitAction('push',{index:remote.selectedIndex});
    $('gitMergeRemote').onclick=()=>gitAction('mergeRemote',{index:remote.selectedIndex,tip:repo.remotes[remote.selectedIndex].tip});
    $('gitMergeLocal').onclick=()=>gitAction('mergeLocal',{index:repo.branches.indexOf(branches.value)});
    $('gitAbortMerge').onclick=()=>gitAction('abortMerge');
    $('gitNextConflict').onclick=()=>gitAction('conflict',{index:repo.files.findIndex(f=>f.conflict)});
    function gitAction(type,fields={}) {
      return run(async()=>{
        if (type!=='status' && !matches()) return status('Projet indisponible. Rouvrez la fenêtre.',true);
        previewId++;
        if (type==='status') {
          $('gitRepo').hidden=$('gitEmpty').hidden=true;
          $('gitHead').textContent='Lecture du dépôt…';
        }
        const transfer=type==='push' || type==='pull';
        if (transfer) status(type==='push'?'Push · Confirmation et publication des commits…':'Pull · Confirmation et récupération des commits…');
        if (type==='suggest') {
          const turnId=crypto.randomUUID();
          $('proposalProgress').hidden=false;
          $('proposalStop').disabled=false;
          $('proposalStop').onclick=()=>{
            $('proposalStop').disabled=true;
            api.chat.cancel(current.id,null,turnId).catch(()=>{});
          };
          try {
            const r=await gitRequest(type,{...fields,source:current.source,model:current.state.model || '',
              effort:current.state.effort || '',turnId});
            if (!r.ok) return status(describe(r.error),true);
            if (!matches()) return status('Projet indisponible. Rouvrez la fenêtre.',true);
            resolver.propose(r.value);
            status('Proposition IA dans le brouillon. Relisez le fichier entier avant de le valider. « Annuler le choix » restaure le brouillon précédent.');
          } finally {
            $('proposalProgress').hidden=true;
            $('proposalStop').onclick=null;
          }
          return;
        }
        const result=await gitRequest(type,fields);
        if (result.hooks?.length) {
          const last=result.hooks.at(-1);
          if (!result.ok) return status(describe(result.error)+' · '+last.name+' · '+(last.log || last.label).slice(-450),true);
        }
        if (!result.ok) {
          if (type==='status') $('gitHead').textContent='Dépôt indisponible';
          if (transfer && result.error!=='cancelled') {
            const latest=await gitRequest('status');
            if (latest.ok) { repo=latest; renderGit(); }
          }
          if (result.error==='gitDiverged' && type==='push') return status('Push refusé. Récupérez les commits distants avec Pull avant de réessayer. Aucun envoi forcé.',true);
          return status(describe(result.error),true);
        }
        if (type==='conflict') {
          dirty=false;
          return resolver.open(result,fields.index,repo,current.tool);
        }
        if (type==='resolve') {
          dirty=false;
          resolver.clear();
        }
        if (repo?.branch!==result.branch) remote.replaceChildren();
        repo=result;
        if (['commit','finishMerge','abortMerge'].includes(type)) message.value='';
        if (type==='link') address.value='';
        if (type==='create') name.value='';
        if (transfer) {
          const r=result.remotes[fields.index];
          const target=r?r.name+'/'+r.target:'';
          const done=type==='push'?'Push terminé. Commits publiés sur '+target+'.':'Pull terminé. Branche mise à jour depuis '+target+'.';
          status(result.upToDate?(type==='push'?'Aucun commit à publier.':'Aucun nouveau commit à récupérer.'):done);
        } else if (type==='mergeRemote' || type==='mergeLocal') {
          status(repo.merging?'Fusion préparée. Vérifiez le résultat avant de créer le commit.':'Branche déjà à jour.');
        } else if (type!=='status') status(({commit:'Commit local créé.',init:'Dépôt initialisé.',link:'Dépôt origin enregistré. Aucun transfert effectué.',create:'Nouvelle branche activée.',
          resolve:'Fichier résolu et ajouté à l’index.',abortMerge:'Fusion abandonnée.',finishMerge:'Fusion terminée. Commit local créé.',
          switch:'Branche activée.',stage:'Fichier ajouté à l’index.',unstage:'Fichier retiré de l’index.'})[type]);
        if (result.hooks?.length) status('Commit local créé. Hooks réussis · '+result.hooks.map(h=>h.name).join(', '));
        renderGit();
      });
    }
    function gitEntry(target,side,index,title,code) {
      const row=el('div','git-row');
      const pick=el('button','git-pick');
      pick.title=title;
      pick.append(el('b','',code),el('span','',title));
      pick.onclick=side==='conflict'?()=>gitAction('conflict',{index}):()=>loadDiff(row,side,index,title);
      row.append(pick);
      if (side==='conflict') {
        pick.disabled=repo.busy || repo.unsupported;
        pick.title='Résoudre · '+title;
      } else if (side!=='log') {
        const stage=side==='working';
        const act=el('button','tb git-stage',stage?'+':'−');
        act.title=(stage?'Ajouter à l’index · ':'Retirer de l’index · ')+title;
        act.setAttribute('aria-label',act.title);
        act.disabled=repo.busy || repo.locked;
        act.onclick=()=>gitAction(stage?'stage':'unstage',{index});
        row.append(act);
      }
      target.append(row);
    }
    function renderGit() {
      $('gitRepo').hidden=!repo.initialized;
      $('gitEmpty').hidden=repo.initialized;
      $('gitInit').disabled=repo.busy;
      if (!repo.initialized) {
        $('gitHead').textContent='Aucun dépôt local';
        return;
      }
      if (repo.unsupported || repo.busy) status(repo.unsupported?errors.gitConflict:'Projet occupé. Consultation seule pendant le travail des agents.',true);
      else if (repo.sequence) status(repo.unresolved?'Opération en cours · '+repo.sequence+'. Résolvez les fichiers ici, puis poursuivez dans Git.':
        'Résolution terminée. Poursuivez l’opération '+repo.sequence+' dans Git.');
      const resolving=(repo.unresolved || repo.merging) && !repo.unsupported;
      $('gitMergeBar').hidden=!resolving;
      $('gitBranchRow').hidden=!!resolving;
      $('gitNextConflict').hidden=!repo.unresolved;
      $('gitNextConflict').disabled=repo.busy;
      $('gitAbortMerge').hidden=!repo.merging;
      $('gitAbortMerge').disabled=repo.busy;
      $('gitMergeState').textContent=repo.unresolved?repo.unresolved+' fichier'+(repo.unresolved>1?'s':'')+' en conflit':
        'Fusion prête · Vérifiez l’index avant de terminer';
      message.placeholder=repo.merging?'Fusionner les modifications dans '+repo.branch:'Décrire les changements dans l’index…';
      const n=repo.files.length;
      $('gitHead').textContent=(repo.branch || 'HEAD détachée')+'  ·  '+(n?n+' fichier'+(n>1?'s modifiés':' modifié'):'Aucune modification locale');
      const preferred=repo.remotes.find(r=>r.name===remote.value) || repo.remotes.find(r=>r.tracked) ||
        repo.remotes.find(r=>r.name==='origin') || repo.remotes[0];
      remote.replaceChildren(...repo.remotes.map(r=>new Option(r.name,r.name)));
      remote.disabled=!preferred;
      $('gitSyncRow').hidden=!!resolving || !preferred;
      $('gitLinkRow').hidden=!!resolving || !!preferred;
      address.oninput();
      if (preferred) remote.value=preferred.name;
      else remote.add(new Option('Aucun',''));
      syncControls();
      branches.replaceChildren(...repo.branches.map(b=>new Option(b,b)));
      if (!repo.branch || !repo.branches.length) branches.add(new Option(repo.branch || 'HEAD détachée',''),0);
      branches.value=repo.branches.includes(repo.branch)?repo.branch:'';
      gitList.replaceChildren();
      for (const side of ['conflict','working','staged','log']) {
        if (side==='conflict' && !repo.unresolved) continue;
        const items=side==='log'?repo.recent:repo.files;
        const segment=el('div','git-group');
        segment.dataset.side=side;
        const labels={conflict:'À résoudre',working:'Modifications',staged:'Dans l’index',log:'Commits récents'};
        const heading=el('strong','',labels[side]);
        segment.append(heading);
        for (const [i,f] of items.entries()) {
          if (side==='log') gitEntry(segment,side,i,f.subject,f.id.slice(0,7));
          else if (f.conflict) {
            if (side==='conflict') gitEntry(segment,side,i,f.name,'!');
          } else if (side==='working' && f.y!==' ') gitEntry(segment,side,i,f.name,f.y==='?'?'A':f.y);
          else if (side==='staged' && !['?',' '].includes(f.x)) gitEntry(segment,side,i,f.name,f.x);
        }
        const count=segment.childElementCount-1;
        if (!count) segment.append(el('small','','Aucun élément'));
        else heading.textContent+=' · '+count;
        gitList.append(segment);
      }
      $('gitPath').textContent='Différences';
      $('gitStats').textContent='';
      diff.textContent='Choisissez un fichier ou un commit pour voir les différences.';
      $('gitHelp').textContent=repo.head?'Ajoutez avec + et retirez avec −. Le commit local inclut tout l’index.':'Ajoutez un fichier à l’index avec + pour créer le premier commit.';
      if (resolving) $('gitHelp').textContent=repo.unresolved?'Sélectionnez un fichier en conflit pour choisir les blocs à garder ou modifier le résultat.':
        'Le commit de fusion inclura tout l’index. Vous pourrez le publier ensuite avec Push.';
      actions();
      const first=gitList.querySelector('[data-side=working] .git-pick, [data-side=staged] .git-pick, [data-side=log] .git-pick');
      if (repo.unresolved) {
        $('gitPath').textContent='Fichiers en conflit';
        const panel=el('div','git-conflict-list');
        const labels={UU:'Modifié des deux côtés',AA:'Ajouté des deux côtés',UD:'Supprimé côté entrant',DU:'Supprimé côté actuel',
          AU:'Ajout local',UA:'Ajout entrant',DD:'Supprimé des deux côtés'};
        for (const [i,f] of repo.files.entries()) {
          if (!f.conflict) continue;
          const row=el('div','code-row'),caption=el('div','');
          caption.append(el('strong','',f.name),el('small','',labels[f.x+f.y]));
          const button=el('button','btn-sm','Comparer →');
          button.disabled=repo.busy || repo.unsupported;
          button.onclick=()=>gitAction('conflict',{index:i});
          row.append(caption,button);
          panel.append(row);
        }
        diff.replaceChildren(panel);
      } else if (first) first.onclick();
    }
    async function loadDiff(row,side,index,title) {
      const serial=++previewId;
      gitList.querySelector('.current')?.classList.remove('current');
      row.classList.add('current');
      $('gitPath').textContent=title;
      $('gitPath').title=title;
      $('gitStats').textContent='';
      diff.textContent='Comparaison…';
      const r=await gitRequest('diff',{side,index}).catch(()=>null);
      if (serial!==previewId || !dialog.open || tab!=='git') return;
      if (!r?.ok) {diff.textContent=describe(r?.error || 'gitFailure');return;}
      if (!r.diff) {diff.textContent='Aucune différence de texte.';return;}
      const lines=r.diff.split('\n'),content=el('div','git-lines');
      let added=0,removed=0;
      for (const line of lines.slice(0,2000)) {
        const kind=/^(diff --git |index |@@|--- |\+\+\+ )/.test(line)?'meta':line.startsWith('+')?'add':line.startsWith('-')?'delete':'';
        if (kind==='add') added++;
        if (kind==='delete') removed++;
        content.append(el('div',kind?'git-'+kind:'',line || ' '));
      }
      if (r.truncated || lines.length>2000) content.append(el('div','git-meta','Aperçu limité aux premières lignes.'));
      diff.replaceChildren(content);
      diff.scrollTop=diff.scrollLeft=0;
      $('gitStats').textContent='+'+added+'  −'+removed;
    }
    $('gitRefresh').onclick=()=>gitAction('status');
    $('gitInit').onclick=()=>gitAction('init');
    $('gitCreate').onclick=()=>gitAction('create',{name:name.value.trim()});
    $('gitSwitch').onclick=()=>gitAction('switch',{index:repo.branches.indexOf(branches.value)});
    $('gitCommit').onclick=()=>gitAction(repo.merging?'finishMerge':'commit',{message:message.value.trim() || message.placeholder});
    $('projectMemory').onclick=()=>open('memory');
    $('projectContext').onclick=()=>open('context');
    $('projectGit').onclick=()=>open('git');
    $('projectChecks').onclick=()=>open('checks');
    return {bar,open,selection:()=>checks.selection(where()),teamAccessChanged:()=>{
      const current=where();
      if (current?.state?.squad) checks.reset(current);
      bar();
    }};
  }
  OVCR.chatProject={init};
})();
