// Les réponses sont formatées à l'affichage, l'historique conserve le Markdown source.
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const button = (name, cls, click) => {
    const b = el('button', cls, name);
    b.type = 'button';
    b.onclick = click;
    return b;
  };
  const base = path => path.split(/[\\/]/).pop();
  const effortNames = OVCR.agentModels.levels;
  const effortReset = 'Ce modèle ne propose pas le niveau précédent. Raisonnement remis sur Auto.';
  const problems = {
    studioWaiting:'Connectez Blender à ce projet puis actualisez le panneau.',
    studioUncertain:'Blender ne confirme pas le résultat. Vérifiez la scène et les versions avant de déconnecter puis rétablir le lien.',
    studioAction:'Blender a signalé une erreur pendant cette opération.',
    noReady:'Aucune tâche prête. Vérifiez les dépendances, les responsables et les tâches à valider.',
    workflowMode:'Le tableau se lance depuis son fil au repos, sans mention, fichier joint ni message en attente.',
    missionRunner:'Sélectionnez une commande dans Vérifications avant d’activer les tests par étape.',
    asideBusy:'Une question est en cours ou la limite des trois questions est atteinte.',
    queueUnreadable:'La file enregistrée est illisible. Elle reste intacte sur le disque. Les nouveaux envois en file sont suspendus.',
    backupChanged:'Cette sauvegarde a changé. Actualisez la liste avant de continuer.',
    teamMode:'Ce fil est réservé à votre équipe. Envoyez une demande ou utilisez @Coordination pour discuter en lecture seule.',
    teamMention:'Destinataire inconnu ou incompatible. Utilisez les adresses affichées dans la barre de l’équipe.',
    teamPaused:'Profil en pause ou quota atteint. Ouvrez Équipe persistante pour vérifier les quotas ou réactiver un participant.',
    teamLive:'Envoi direct indisponible. Pendant le travail, limitez chaque précision à 1 600 caractères et à 12 envois par tour. Entrée ajoute un nouveau tour.',
    teamTarget:'Cet agent ne travaille pas sur ce tour. Utilisez Entrée pour lui adresser la demande au tour suivant.',
    crewBusy:'Profil indisponible. Vérifiez les missions, les files et les copies en cours.',
    softwareMissing:'Sélectionnez un logiciel dans Outils et agents → Logiciels locaux.',
    softwareMode:'Utilisez Logiciels locaux pour un envoi direct, sans autre serveur, mode spécial ni file d’attente.',
    softwareFile:'Exécutable indisponible. Détectez les logiciels ou sélectionnez un autre fichier.',
    softwareRefresh:'Actualisez la liste des logiciels.',
    crewBrief:'Concertation interrompue. Aucun agent n’a reçu de mission en écriture.',
    crewNoteLimit:'La proposition dépasse 32 Kio après encodage. Aucune note tronquée n’a été transmise. Demandez une proposition plus courte.',
    crewReportLimit:'Le compte rendu dépasse 32 Kio après encodage. La copie de cet agent est écartée de l’intégration automatique.',
    crewPartial:'Certains agents ont échoué. Vérifiez les résultats et les fichiers écartés dans le tableau de bord.',
    testLaunch:'Commande de test introuvable. Vérifiez le projet et les outils installés dans Vérifications.',
    testChanged:'La commande de test a changé depuis la confirmation. Aucune relance automatique.',
    teamAccessChanged:'Les hooks ou les vérifications ont changé. Rouvrez les autorisations de l’équipe pour revoir les choix.',
    teamAccessRevoked:'Accord retiré. Les hooks et vérifications restants ont été interrompus.',
    testTimeout:'Durée maximale de l’essai atteinte. Les tests ont été arrêtés.',
    noTests:'Aucun test détecté. Vérifiez la commande du projet dans Vérifications.',
    testsFailed:'Des tests échouent encore. Consultez le journal du dernier essai avant de continuer.',
    ruleInvalid:'Vérifiez les champs. Utilisez un nom de Skill en minuscules sans espace, distinct des commandes intégrées.',
    ruleDuplicate:'Ce nom est déjà utilisé dans cette portée.',
    ruleChanged:'Cette règle a changé. Rouvrez les outils pour actualiser la liste.',
    skillChanged:'Skill modifiée ou indisponible. Actualisez et sélectionnez à nouveau la commande.',
    skillLength:'Complétez la demande. Les instructions et arguments doivent tenir dans 32 000 caractères.',
    hookChanged:'Script modifié ou indisponible. Vérifiez-le puis enregistrez à nouveau le Hook.',
    hookMissing:'Vérifiez le script, le dossier et l’installation de Node et npm.',
    hookFailed:'Un Hook du projet a échoué. Consultez son journal.',
    hookTimeout:'Un Hook a dépassé la limite d’une minute et a été arrêté.',
    reviewProfile:'Le profil choisi pour la revue est indisponible. Vérifiez son abonnement ou sélectionnez un autre profil.',
    reviewUnavailable:'Les différences sont indisponibles pour ce projet. Vérifiez les liens, le nombre et la taille des fichiers.',
    checksFailed:'Les vérifications ont été interrompues. Vérifiez le dossier du projet.',
    revisionMissing:'Cette version n’est plus disponible. Rouvrez la discussion pour actualiser la liste.',
    missionMode:'Le mode autonome fonctionne sans outils MCP ni sous-agents du Studio. Retirez-les avant de lancer la mission.',
    liveMode:'La validation interactive s’utilise en chat direct. Retirez les sous-agents et les outils MCP du Studio.',
    liveUnavailable:'Le tour n’accepte plus de consigne en direct. Le brouillon reste disponible.',
    liveUncertain:'Réception non confirmée. Vérifiez la réponse avant de renvoyer cette consigne.',
    liveLimit:'Limite du direct atteinte. Utilisez la file ou réduisez la consigne à 4 000 caractères.',
    missionPaused:'Mission interrompue. Vérifiez le dernier résultat avant de relancer la file.',
    checkpointPending:'Un checkpoint reste à récupérer. Vérifiez que le dossier du projet est disponible et que le stockage est accessible.',
    checkpointRead:'Impossible de lire le projet pour préparer son checkpoint. Rien n’a été envoyé. Vérifiez que le dossier est accessible.',
    checkpointWrite:'Impossible d’enregistrer le checkpoint chiffré. L’écriture n’a pas démarré.',
    checkpointPartial:'La restauration a été interrompue et certains fichiers ont changé. Vérifiez les différences avant de continuer.',
    branchChanged:'La session d’origine a changé. Actualisez la discussion ou utilisez un extrait de texte.',
    queueFull:'File pleine. Limite de 10 messages par discussion et de 48 Mio au total, pièces jointes comprises.',
    queueChanged:'La file a changé. Vérifiez la discussion avant de renvoyer votre instruction.',
    image:'Image refusée. Vérifiez le format, la taille et la prise en charge des images par le modèle choisi.',
    revisionChanged:'La version du fichier a changé. Aucune modification appliquée. Actualisez la comparaison.',
    mcp:'Serveur MCP inaccessible ou incompatible. Vérifiez le lien et actualisez les outils.',
    mcpSelection:'Sélection MCP indisponible. Retirez les outils en mode Plan ou Revue, ou actualisez le serveur.',
    pilot:'Pilotage indisponible. Ouvrez la page et utilisez une demande directe sans autre outil ni sous-agent.',
    agents:'Aucun sous-agent n’a terminé son analyse. Vérifiez les rapports et la disponibilité du compte.',
    agentCopies:'Choisissez des sous-agents et un projet hors Duo, sans Plan, Revue ni outils MCP.',
    agentPlan:'Le coordinateur n’a pas attribué une tâche valide à chaque participant. Aucun agent lancé. Vous pouvez réessayer avec la même demande.',
    crewPlanFormat:'Le format de la réponse du coordinateur est illisible. Aucun agent lancé. Vous pouvez reprendre la même demande.',
    crewPlanLimit:'Une tâche proposée dépasse 700 caractères. Aucun agent lancé. Vous pouvez reprendre la même demande.',
    endpoint:'Vérifiez le nom et le lien HTTPS ou HTTP local, sans identifiant ni paramètres.',
    schedule:'Choisissez une consigne, un titre et une date à venir dans les 366 prochains jours.',
    scheduleProject:'Sélectionnez le projet de cette tâche avant de continuer.',
    approval:'Le programme associé a changé. Réactivez la tâche pour confirmer.',
    attachment:'Fichier indisponible ou non pris en charge. Choisissez des fichiers texte UTF-8 du projet, 192 Ko au total maximum.',
    model: 'Modèle indisponible pour ce compte. Choisissez un autre modèle ou « Modèle · Auto ».',
    effort: 'Niveau de raisonnement indisponible pour ce modèle. Choisissez un autre niveau ou revenez en Auto.',
    accountChanged: 'Ce profil est lié à un autre compte Claude. Dans Projet et terminal, déconnectez-vous puis reconnectez le compte initial, ou créez un autre profil.',
    apiKey: 'Saisissez une clé API Anthropic valide pour ce profil. Les jetons de connexion Claude ne sont pas acceptés.',
    quota: 'Limite d’utilisation atteinte sur ce compte. Réessayez plus tard.',
    auth: 'Le fournisseur a refusé la connexion. Vérifiez le compte ou la clé utilisée.',
    sandbox: 'La commande a été refusée par le bac à sable. Vérifiez les permissions du projet.',
    billing: 'Le fournisseur indique un problème de facturation ou de crédit disponible.',
    version: 'Cette version de l’outil ne reconnaît pas le mode chat. Mettez le CLI à jour.',
    network: 'Connexion au fournisseur interrompue. Vérifiez le réseau.',
    missingThread: 'Le fil d’origine n’est plus disponible dans cet outil. Ouvrez une nouvelle discussion.',
    provider: 'L’outil n’a pas terminé sa réponse. Vérifiez la connexion et les réglages du projet.',
    interrupted: 'La session précédente a été interrompue.',
    cancelled: 'Réponse arrêtée.',
    timeout: 'Durée maximale de réponse atteinte.',
    limit: 'Capacité de la discussion atteinte. Vous pouvez libérer de la place dans l’historique.',
    invalid: 'Discussion ou message indisponible pour ce profil et ce projet.'
  };
  function copyButton(text,label='Copier') {
    return button(label,'chat-copy',async event => {
      const b = event.currentTarget;
      try { await navigator.clipboard.writeText(typeof text==='function' ? text() : text); b.textContent = 'Copié'; }
      catch { b.textContent = 'Copie impossible'; }
      setTimeout(() => { b.textContent = label; },1700);
    });
  }
  const markdown=OVCR.chatMarkdown.create(copyButton);

  function init({ api, transaction, refresh, describe, selectProject, onState,crew }) {
    const chat = api.chat;
    const prompt = $('chatPrompt'), send = $('chatSend'), feed = $('chatFeed'), scroll = $('chatScroll');
    // Suivre la réponse, sauf quand on est remonté lire un échange précédent.
    const latest=$('chatLatest');
    let followEnd = true;
    function trackScroll() {
      followEnd = scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop < 12;
      latest.hidden = followEnd || !feed.lastElementChild?.dataset.turn;
    }
    function goToEnd() {
      followEnd=true;
      latest.hidden=true;
      scroll.scrollTop=scroll.scrollHeight;
    }
    latest.onclick=goToEnd;
    scroll.addEventListener('scroll',trackScroll);
    const resize = new ResizeObserver(entries => {
      for (const {target} of entries) {
        if (!target.clientHeight) continue;
        if (target === scroll || target === feed) {
          if (followEnd) goToEnd();
          else trackScroll();
        }
        if (target === prompt && document.activeElement === prompt && prompt.selectionStart === prompt.value.length) {
          prompt.scrollTop = prompt.scrollHeight;
        }
      }
    });
    resize.observe(scroll);
    resize.observe(feed);
    resize.observe(prompt);
    const chosen = new Map(), drafts = new Map(), modes = new Map(), sources = new Map();
    const model = $('chatModel'), effort = $('chatEffort'), draftChoices = new Map();
    let p, projects, label, state, threadId, installed = true, request = 0, selectedTurn, busy = false;
    let loadingProgress;
    function finishView(serial) {
      // La mise à jour du DOM précède le dessin. Laisser passer une image
      // complète et ne jamais signaler prêt un fil remplacé entre-temps.
      requestAnimationFrame(()=>{
        if (serial!==request) return;
        requestAnimationFrame(()=>{
          if (serial===request) feed.removeAttribute('aria-busy');
        });
      });
    }
    const awaiting = new Map();
    const project = id => projects.find(x => x.id === id);
    const current = () => state?.threads.find(t => t.id === threadId);
    const source = () => sources.get(p.id) || 'subscription';
    const scope = () => p.id + '/' + source();
    const draftKey = () => scope() + '/' + (threadId || p.projectId || 'new');
    const goalDrafts=new Map();
    const goalLabel=()=>{$('missionMore').textContent=p && goalDrafts.has(draftKey())?'Objectif configuré':'Objectif et budget';};
    $('missionMore').onclick=()=>{
      const key=draftKey(),value=goalDrafts.get(key) || {};
      $('goalCriteria').value=value.criteria || '';
      $('goalBudget').value=String(value.budget || 0);
      $('goalTests').checked=!!value.verify;
      $('goalLocal').checked=!!value.software;
      $('goalReset').onclick=()=>{goalDrafts.delete(key);goalLabel();$('goalDialog').close();};
      $('goalApply').onclick=()=>{
        goalDrafts.set(key,{criteria:$('goalCriteria').value.trim(),budget:Number($('goalBudget').value),
          verify:$('goalTests').checked,software:$('goalLocal').checked});
        goalLabel();$('goalDialog').close();
      };
      $('goalDialog').showModal();
    };
    $('goalClose').onclick=()=>$('goalDialog').close();
    $('asideClose').onclick=()=>$('asideDialog').close();
    function askAside(m) {
      const owner=p.id,thread=threadId,box=$('asideDialog'),log=$('asideLog'),send=$('asideSend');
      if (box.dataset.mission!==m.mission.id) {
        box.dataset.mission=m.mission.id;log.textContent='';$('asideText').value='';send.disabled=false;
      }
      send.onclick=async()=>{
        const text=$('asideText').value.trim();
        if (!text || send.disabled) return;
        send.disabled=true;
        const line=el('p','','Réponse en cours…');
        log.append(el('strong','',text),line);
        const result=await chat.aside(owner,thread,m.id,text).catch(()=>null);
        if (box.dataset.mission!==m.mission.id) return;
        line.textContent=result?.ok?result.answer:problem(result?.error || 'storage');
        if (result?.ok) $('asideText').value='';
        send.disabled=result?.remaining===0;
        log.scrollTop=log.scrollHeight;
      };
      box.showModal();
    }
    const liveArgs=()=>[p.id,source(),threadId,selectedTurn];
    const live=OVCR.chatLive.init({chat,where:liveArgs,notice});
    const sending=new Set();
    const next=$('chatNext'), dismissed=new Map();
    const problem = error => problems[error] || describe(error) || problems.provider;
    crew.describe(problem);
    const extras = OVCR.chatTools.init({chat,open,problem});
    const images=OVCR.chatImages.init({notice,changed:controls});
    const software=OVCR.localSoftware.init({api,problem,notice,where:()=>({p,dir:p && project(p.projectId)?.dir})});
    $('crewSoftware').onclick=()=>software.open(crew.softwareContext());
    const care=OVCR.projectHealth.init({code:api.code,problem,openThread:open});
    $('crewInspect').onclick=()=>care({...crew.softwareContext(),inspectOnly:true});
    $('chatCare').onclick=()=>care({p,dir:project(p.projectId)?.dir,copies:state?.squad?.members.length || 2,inspectOnly:source()!=='subscription'});
    const queue=OVCR.chatQueue.init({change:updateQueue,problem,scope:()=>p && draftKey()});
    const workspace=OVCR.chatProject.init({api,notice,problem,openThread:open,where:()=>p && state && ({
      id:p.id,name:p.name,tool:p.tool,source:source(),threadId,state,projectId:p.projectId,dir:project(p.projectId)?.dir,
      local:!!current()?.projectId && current().projectId===p.projectId && !p.running
    })});
    const branches=OVCR.chatBranches.init({chat,open,notice,problem,transaction,markdown,copyButton,
      where:()=>({p,source:source(),thread:current(),state})});
    const revisions=OVCR.chatRevisions.init({chat,problem,notice,where:()=>({owner:p.id,name:p.name,source:source(),
      threadId,turns:state.turns})});
    const studio = OVCR.chatStudio.init({chat,openThread:open,problem,mode:setMode,skillCatalog:(owner,projectId,list)=>{
      if (p?.id===owner && p.projectId===projectId && state) state.skills=list;
    },useSkill:name=>{fill('/'+name+' '+prompt.value);prompt.focus();},where:()=>({p,key:draftKey(),source:source(),projects,
      model:state?.model || '',effort:state?.effort || '',rulesOnly:!!state?.queue})});
    const squad=OVCR.persistentCrew.init({chat,code:api.code,problem,fill,board:crew.open,accessChanged:workspace.teamAccessChanged,
      openSoftware:onSaved=>software.open({p,dir:project(p.projectId)?.dir,onSaved}),where:()=>p && state && ({
      p,dir:project(p.projectId)?.dir,id:p.id,thread:threadId,state,project:p.projectId,local:current()?.projectId===p.projectId && !p.running
    })});
    const composer = OVCR.chatComposer.init({chat,notice,problem,mode:setMode,studio,revisions,branches,workspace,addresses:squad.addresses,
      skills:()=>state?.skills || [],scope:()=>({owner:p.id,projectId:p.projectId,source:source()})});
    function setMode(value) {
      if (state?.squad) return notice(problem('teamMode'));
      $('chatAccess').value = value;
      $('chatAccess').dispatchEvent(new Event('change'));
    }
    const external = thread => ['web','pc'].includes(thread?.origin);
    function notice(text = '') {
      $('chatNotice').textContent = text;
      $('chatNotice').hidden = !text;
    }
    function controls() {
      const running = !!selectedTurn;
      const waiting=running || !!state?.queue;
      const auto=$('chatAccess').value==='mission';
      $('missionSettings').hidden=!auto || !state || !!state.blocked;
      $('missionSteps').disabled=$('missionMinutes').disabled=busy || waiting;
      $('missionMore').disabled=busy || waiting;
      goalLabel();
      $('chatAccess').querySelector('[value="mission"]').disabled=waiting;
      $('chatAccess').querySelector('[value="ask"]').disabled=waiting;
      $('chatAccess').querySelector('[value="software"]').disabled=waiting;
      $('projectCheckpoints').disabled=busy || !state || !!state.blocked;
      const unrelated = current() && current().projectId !== p.projectId;
      const empty=!prompt.value.trim() && !images.current().length;
      const active=state?.turns?.at(-1);
      const liveCrew=state?.squad && active?.crew?.stage==='agents';
      const direct=running && (active?.live || liveCrew) && active.id===selectedTurn;
      live.permission(direct?active.permissions:null);
      const steer=$('chatSteer');
      steer.hidden=!direct;
      steer.title=liveCrew?'Transmettre aux agents actifs via le canal de la mission · Ctrl + Entrée':'Préciser la demande en cours · Ctrl + Entrée';
      steer.disabled=!direct || busy || empty || sending.has(selectedTurn) || !!active?.permissions?.length ||
        !!images.current().length || !!composer.files().length || images.busy() || prompt.value.trimStart().startsWith('/');
      steer.textContent=sending.has(selectedTurn)?'Envoi…':'Envoyer maintenant';
      if (state && !state.blocked && !external(current())) {
        prompt.placeholder=images.current().length
          ? 'Ajoutez une consigne ou envoyez pour analyser '+(images.current().length===1?'cette image.':'ces images.')
          : liveCrew && direct ? 'Préciser le travail…  Ctrl + Entrée pour transmettre aux agents actifs · Entrée pour le prochain tour'
          : direct && active.permissions?.length ? 'Décision en attente · Entrée pour ajouter une instruction à la file'
          : direct ? 'Préciser la demande…  Ctrl + Entrée pour envoyer maintenant · Entrée pour la file'
          : waiting ? 'Ajouter une instruction à la file…  Entrée pour mettre en attente'
          : state.squad ? 'Écrire à l’équipe…  @ pour cibler un agent ou joindre un fichier'
          : 'Écrire à ' + label + '…  @ fichier  ·  / commande  ·  Ctrl + V pour coller une image';
      }
      const blocked=!running && (!!p.running || !!p.team || !!state?.active);
      next.hidden=!(active && threadId && state.suggestion && !state.blocked && !external(current()) &&
        !waiting && !blocked && !unrelated && !busy && !prompt.value && !prompt.readOnly &&
        !images.current().length && !images.busy() && !composer.files().length && dismissed.get(draftKey())!==active.id);
      if (!next.hidden) prompt.placeholder=state.suggestion;
      if (!state) prompt.placeholder='Décrivez votre demande…';
      send.disabled=busy || !state || external(current()) || empty || images.busy() || blocked || !!state.blocked || !!unrelated;
      send.disabled ||= (auto || ['ask','software'].includes($('chatAccess').value)) && waiting || sending.has(selectedTurn);
      send.textContent=waiting ? 'Mettre en file ↑' : auto?'Lancer la mission ↑':'Envoyer ↑';
      send.title=waiting ? 'Ajouter à la suite de cette discussion, sans interrompre la réponse' : 'Envoyer le message';
      $('chatStop').hidden=!running;
      $('chatStop').disabled=busy || !running;
      $('chatAccess').disabled = !state || busy || !!state.squad || !!state.blocked || blocked || !!unrelated || !!external(current());
      $('chatAccess').title=waiting?'Accès pour la prochaine instruction. Les messages déjà en attente gardent leur mode.':'Accès au projet';
      const locked = !state || !!state.blocked || !!p.running || running || busy || !state.catalog;
      model.disabled = locked || !(state.catalog.options.length || state.model);
      effort.disabled = locked || !(effort.options.length > 1 || state.effort);
      $('chatSource').disabled = !!p.running || !!state?.active || busy;
      $('chatFolder').disabled = !state || !!p.running || running || busy || !!p.duo || !!p.team;
      $('chatAuth').disabled = !state || !!p.running || running || busy;
      $('chatKeyToggle').disabled = !state || !!p.running || running || busy;
      $('chatSaveKey').disabled = !state || !!p.running || running || busy;
      prompt.readOnly = busy || !state || !!state.blocked || external(current());
      const disabled=prompt.readOnly || blocked || !!unrelated;
      composer.controls(disabled);
      images.controls(disabled);
      $('chatStudio').disabled = disabled || running || !!state?.squad || waiting && !state?.queue?.paused;
      $('chatCare').disabled=!p?.projectId || busy;
      $('studioChips').inert = disabled || waiting;
      $('chatRename').hidden = $('chatDelete').hidden = !current() || !!state.active;
    }
    async function openWeb(row) {
      const serial = request;
      const result = await api.library.action(row.owner,row.id,'open',p.id).catch(() => null);
      if (serial !== request || !$('codeSpace').open) return;
      if (!result?.ok || !OVCR.library.visit(result)) notice('Lien indisponible. Vérifiez le compte dans Historique.');
    }
    async function linkedThreads() {
      if (!p || !state || state.blocked || source() !== 'subscription') return;
      const serial = request;
      const result = await api.library.linked(p.id).catch(() => null);
      if (serial !== request || !state) return;
      const rows = result?.rows || [];
      if (JSON.stringify(state.links || []) === JSON.stringify(rows)) return;
      state.links = rows;
      showThreads();
    }
    function levelsFor(id) {
      if (!state.catalog) return [];
      if (!id) return state.catalog.autoEfforts;
      return state.catalog.options.find(item => item.id === id)?.efforts || [];
    }
    function modelOptions() {
      const ready = !!state.catalog, options = state.catalog?.options || [];
      const selected = state.model;
      const found = options.some(item => item.id === selected);
      model.replaceChildren(new Option('Modèle · Auto',''));
      for (const item of options) model.add(new Option(item.label,item.id));
      if (selected && !found) model.add(new Option(selected,selected));
      model.value = selected;
      model.classList.toggle('unavailable',ready && !!selected && !found);
      const hint = 'Automatique laisse le choix à l’outil ou à la session en cours.';
      model.title = !ready ? 'Chargement des modèles…' : !options.length
        ? 'Liste indisponible. Cliquez sur Actualiser pour réessayer.'
        : selected && !found ? problems.model : 'Modèle de cette discussion. ' + hint;
      const levels = levelsFor(selected);
      const saved = state.effort;
      const missing = !!saved && !levels.includes(saved);
      effort.replaceChildren(new Option('Raisonnement · Auto',''));
      for (const level of levels) effort.add(new Option('Raisonnement · ' + effortNames[level],level));
      if (missing) effort.add(new Option('Raisonnement · ' + effortNames[saved],saved));
      effort.value = saved || '';
      effort.classList.toggle('unavailable',ready && missing);
      effort.title = !ready ? model.title : missing ? problems.effort
        : !levels.length ? 'Aucun niveau réglable annoncé pour ce modèle.'
        : 'Niveau de raisonnement du prochain message. Auto laisse l’outil choisir.'
          + (selected ? '' : ' Les niveaux proposés sont ceux du modèle par défaut.');
    }
    async function showModels() {
      const serial = request;
      model.hidden = effort.hidden = external(current());
      if (model.hidden) return;
      if (!threadId && draftChoices.has(scope())) Object.assign(state,draftChoices.get(scope()));
      state.savedChoice = {model:state.model,effort:state.effort};
      modelOptions();
      if (state.blocked) {
        model.title = effort.title = 'Connectez le profil pour choisir un modèle.';
        return;
      }
      const result = await chat.models(p.id,source()).catch(() => null);
      if (serial !== request || !state) return;
      state.catalog = result?.ok ? result : {options:[],autoEfforts:[]};
      modelOptions();
      controls();
    }
    model.onchange = effort.onchange = async event => {
      if (event.target.disabled || !state) return;
      const serial = request, selected = model.value;
      const reset = !!effort.value && !levelsFor(selected).includes(effort.value);
      const choice = {model:selected,effort:reset ? '' : effort.value};
      Object.assign(state,choice);
      state.pendingChoice = choice;
      modelOptions();
      controls();
      if (reset) notice(effortReset);
      else if ([effortReset,problems.effort,problems.model].includes($('chatNotice').textContent)) notice();
      if (!threadId) {
        draftChoices.set(scope(),choice);
        return;
      }
      const result = await chat.setModel(p.id,threadId,source(),selected,choice.effort).catch(() => null);
      if (serial !== request || !state) return;
      if (result?.ok) { state.savedChoice = choice; return; }
      if (state.pendingChoice !== choice) return;
      Object.assign(state,state.savedChoice);
      modelOptions();
      controls();
      notice(problem(result?.error || 'storage'));
    };
    function showThreads() {
      const list = $('chatThreads');
      list.replaceChildren();
      const threads = [...state.threads,...(state.links || [])].sort((a,b) => b.updated-a.updated);
      $('chatTotal').textContent = String(threads.length);
      const query = $('chatSearch').value.toLocaleLowerCase().trim();
      for (const t of threads) {
        if (!t.title.toLocaleLowerCase().includes(query)) continue;
        const row = button('', 'code-item chat-thread', () => t.owner ? openWeb(t) : open(t.id));
        row.dataset.thread = t.id;
        row.title = t.title;
        row.setAttribute('aria-pressed',String(t.id === threadId));
        const dir = project(t.projectId);
        const info = t.queued ? t.queued+' en attente' : t.id === state.active ? 'En cours…' : t.interrupted?'À reprendre':new Date(t.updated).toLocaleDateString('fr-FR',{day:'numeric', month:'short'});
        const origin = t.owner ? (t.service === 'claude' ? '↗ Claude.ai' : '↗ ChatGPT') :
          t.origin === 'web' ? (p.tool === 'claude' ? 'Claude.ai' : 'ChatGPT') :
          t.origin === 'pc' ? 'Import PC' : dir ? base(dir.dir) : 'Projet oublié';
        row.append(el('span','',(t.favorite ? '★ ' : '') + (t.parent?'↳ ':'') + t.title),el('small',t.id === state.active ? 'code-ok' : '', (t.persistent?'Équipe · ':'')+origin + ' · ' + info));
        list.append(row);
      }
      if (!list.childElementCount) list.append(el('p','chat-no-history',state.blocked
        ? 'Historique disponible après connexion à ce compte.' : query ? 'Aucun résultat' : 'Vos discussions avec ce profil apparaîtront ici.'));
    }
    function fill(value) {
      prompt.value = value;
      prompt.dispatchEvent(new Event('input'));
      prompt.focus();
    }
    function setupSteps() {
      return state.turns.length || state.branch ? null : OVCR.chatSetup.steps({p,state,installed,
        dir:!!project(p.projectId),api:source()==='api'});
    }
    function welcome(setup) {
      const area = el('div','chat-welcome');
      if (setup) {
        OVCR.chatSetup.draw(area,setup,{p,label,el,button,copyButton});
        feed.append(area);
        return;
      }
      if (state.blocked) {
        const signedOut = state.blocked === 'signedOut';
        area.append(el('span','chat-symbol claude','✳'),
          el('h3','',signedOut ? 'Connecter votre compte Claude' : 'Connexion Claude'),
          el('p','', signedOut ? 'Utilisez votre abonnement sans clé API. Ce profil garde ses propres discussions.' : p.name));
        if (signedOut) area.append(button('Se connecter à Claude','btn btn--primary',() => $('chatAuth').click()));
        feed.append(area);
        return;
      }
      area.append(el('span','chat-symbol ' + p.tool, p.tool === 'codex' ? '>_' : '✳'),
        el('h3','', 'Sur quoi travaillons-nous ?'),
        el('p','', label + ' · ' + p.name));
      const ideas = el('div','chat-ideas');
      for (const [title, value] of [
        ['Explorer le projet','Présente-moi l’architecture de ce projet et ses principaux points d’entrée.'],
        ['Relire le code','Relis les derniers changements et relève les risques de régression.'],
        ['Préparer un plan','Propose un plan de mise en œuvre pour ']
      ]) ideas.append(button(title,'btn',() => {
        if (title==='Préparer un plan') setMode('plan');
        if (title==='Relire le code') setMode('review');
        fill(value);
      }));
      area.append(ideas);
      feed.append(area);
    }
    function activityText(activity) {
      if (activity==='hook') return 'Exécution des Hooks du projet…';
      if (activity==='briefing') return 'Échange des notes entre les agents…';
      if (activity==='catchup') return 'Reprise des tâches après les derniers échanges…';
      if (activity==='returning') return 'Le coordinateur renvoie les écarts aux agents concernés…';
      if (activity==='reworking') return 'Les agents reprennent la correction sur de nouvelles copies…';
      if (activity==='testing') return 'Exécution des tests du projet…';
      if (activity==='repairing') return 'Correction des erreurs de test…';
      if (activity==='crossReview') return 'Revue croisée en lecture seule…';
      return ({command:'Travail sur le projet…',agents:'Travail des sous-agents…',dispatch:'L’agent principal répartit les missions…',
        copying:'Préparation des copies de travail…',merging:'Vérification et intégration des fichiers…',
        summary:'Vérification du résultat par l’agent principal…',mcp:'Connexion au serveur MCP…'})[activity] || 'Réponse en cours…';
    }
    function integration(m) {
      const box=el('details','studio-merged');
      const result=m.merge;
      const details=[];
      let label='Équipe auto · Aucune intégration automatique';
      if (result?.ok) {
        const plural=(n,text)=>n+' '+text+(n>1?'s':'');
        label=(m.crew?.rounds?.length?'Dernière intégration · ':'Intégration automatique · ')+plural(result.count,'fichier');
        if (result.deleted) label+=' dont '+plural(result.deleted,'suppression');
        const pending=p.team?.turnId===m.id;
        if (result.conflicts) label+=' · '+plural(result.conflicts,'conflit')+(pending?' à résoudre':' lors de la comparaison');
        if (result.skipped) label+=' · '+plural(result.skipped,'fichier')+' de copies incomplètes écarté'+(result.skipped>1?'s':'');
        if (result.unchanged) label+=' · '+result.unchanged+' déjà à jour';
        for (const [title,names] of [['Intégrés',result.files],['Conflits détectés',result.pending],['Écartés',result.excluded]]) {
          if (names?.length) details.push(title+' · aperçu\n'+names.join('\n'));
        }
        box.classList.toggle('is-warning',!!result.skipped || !!result.conflicts && pending);
      } else box.classList.add('is-warning');
      if (result?.backup) details.push('Sauvegarde\n'+result.backup);
      if (m.teamFolder || result?.folder) details.push('Copies locales\n'+(m.teamFolder || result.folder));
      box.append(el('summary','',label),el('div','',details.join('\n\n')));
      return box;
    }
    const missionLabels={
      active:'En cours',continued:'Étape terminée',done:'Objectif atteint selon l’agent',blocked:'Décision requise',
      budget:'Seuil de jetons atteint',unmetered:'Consommation inconnue, seuil actif',
      unclear:'Fin de réponse sans consigne de poursuite',paused:'En pause',stopped:'Arrêt demandé',
      timeout:'Durée atteinte',limit:'Limite d’étapes atteinte',stalled:'Réponse répétée',interrupted:'Interrompue',
      failed:'Échec de l’étape',account:'Session indisponible',checkpoint:'Checkpoint indisponible',checks:'Vérifications interrompues'
    };
    function missionBar(m) {
      const {steps,minutes,step,id,status}=m.mission;
      const bar=el('div','mission-state');
      const last=m===state.turns.at(-1);
      const phase=m.pending?'active':status==='active' || (last && status==='continued')?'interrupted':status;
      bar.dataset.state=['active','continued','done'].includes(phase)?phase:'pause';
      bar.append(el('strong','','Autonome · Étape '+step+'/'+steps+' · '+minutes+' min max.'),el('span','',missionLabels[phase]));
      if (m.mission.budget) bar.append(el('span','',m.mission.spent.toLocaleString('fr-FR')+' / '+m.mission.budget.toLocaleString('fr-FR')+' jetons'));
      if (m.mission.criteria) bar.append(el('span','','Critères · '+m.mission.criteria));
      if (m.pending) {
        const pause=button(m.pausing?'Pause demandée':'Pause après cette étape','btn-sm',async ()=>{
          pause.disabled=true;
          if (await chat.pauseMission(p.id,threadId,m.id).catch(()=>false)) pause.textContent='Pause demandée';
          else pause.disabled=false;
        });
        pause.disabled=!!m.pausing;
        bar.append(pause,button('Question de suivi','btn-sm',()=>askAside(m)));
      } else if (last && phase!=='done' && !state.active && !state.queue && !p.running && current()?.projectId===p.projectId) {
        bar.append(button('Préparer la reprise','btn-sm',()=>{
          const objective=state.turns.find(t=>t.mission?.id===id)?.question;
          $('missionSteps').value=steps;
          $('missionMinutes').value=minutes;
          const {criteria,budget,verify}=m.mission;
          if (criteria || budget || verify) goalDrafts.set(draftKey(),{criteria,budget,verify});
          setMode('mission');
          if (!prompt.value.trim()) fill('Vérifie le travail déjà effectué et poursuis cet objectif. '+objective);
          prompt.focus();
        }));
      }
      return bar;
    }
    function elapsed(ms,running=false) {
      if (!running && ms<1000) return '< 1 s';
      const secs=Math.max(0,Math.floor(ms/1000)),mins=Math.floor(secs/60);
      const pad=n=>String(n).padStart(2,'0');
      return (mins>=60?Math.floor(mins/60)+' h '+pad(mins%60)+' min ':mins?mins+' min ':'')+
        (mins?pad(secs%60):secs)+' s';
    }
    // Recalcul depuis le départ du tour, même après un changement de profil ou une mise en veille.
    setInterval(()=>{
      if (!selectedTurn || $('codeChat').hidden) return;
      const turn=state?.turns?.at(-1),line=feed.lastElementChild;
      if (turn?.id!==selectedTurn || line?.dataset.turn!==selectedTurn) return;
      const duration=elapsed(Date.now()-turn.at,true);
      const timer=line.querySelector('.chat-elapsed'),working=line.querySelector('.chat-working');
      const scrolled=timer && timer.getBoundingClientRect().top<scroll.getBoundingClientRect().top;
      if (timer) timer.textContent='En cours · '+duration;
      if (working && scrolled) working.dataset.elapsed=duration;
      else if (working) delete working.dataset.elapsed;
    },1000);
    function drawTurn(m) {
      const line = el('article','chat-turn');
      line.dataset.turn = m.id;
      const question = el('div','chat-question',m.question);
      if (m.skill) {
        const info=el('details','skill-sent');
        info.append(el('summary','','Skill /'+m.skill.name+' · Instructions'),el('pre','',m.skill.prompt));
        question.append(info);
      }
      OVCR.chatImages.history(question,m.images);
      if (m.mode || m.files?.length || m.mcp || m.automation || m.copies || m.autoTeam || m.memory || m.summarized) {
        const context = el('div','chat-context');
        if (m.memory) context.append(el('span','','Mémoire du projet'));
        if (m.summarized) context.append(el('span','','Reprise par résumé'));
        if (m.crew) {
          const used=m.crew.members.filter(x=>x.state!=='idle').length;
          context.append(el('span','',m.crew.persistent && used===1?'Coordination seule':
            (m.crew.persistent?'Équipe':'Multi-comptes')+' · '+used+' profils'));
        }
        else if (m.autoTeam) context.append(el('span','','Équipe auto'));
        else if (m.copies) context.append(el('span','',m.copies.length+' copie'+(m.copies.length>1?'s':'')+' de travail'));
        if (m.mode) context.append(el('span','',m.mode==='plan' ? 'Plan' : 'Revue de code'));
        if (m.mcp) context.append(el('span','','MCP · '+m.mcp.name));
        if (m.automation) context.append(el('span','','Auto · '+m.automation));
        for (const name of m.files || []) context.append(el('span','','@ '+name));
        question.append(context);
      }
      const head = el('div','chat-author');
      head.append(el('span','code-dot ' + p.tool),el('strong','',label),el('small','',new Date(m.at).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'})));
      const duration=m.durationMs ?? (m.crew?.ended && m.crew.ended-m.at);
      if (m.pending || Number.isFinite(duration)) {
        head.append(el('small','chat-elapsed',m.pending?'En cours · '+elapsed(Date.now()-m.at,true):'Durée · '+elapsed(duration)));
      }
      if (m.model || m.usedModel) {
        const tag = el('small','chat-model',m.modelLabel || m.usedModel || m.model);
        tag.title = m.usedModel ? 'Modèle indiqué par l’outil · ' + m.usedModel : 'Modèle demandé · ' + m.model;
        head.append(tag);
      }
      if (m.effort && effortNames[m.effort]) {
        const tag = el('small','chat-effort','Raisonnement · ' + effortNames[m.effort]);
        tag.title = 'Niveau demandé pour cette réponse';
        head.append(tag);
      }
      const reply = el('div','chat-reply');
      markdown(reply, m.answer || '',m.pending);
      if (m.answer && !m.pending) {
        const copy=copyButton(m.answer);
        copy.title='Copier la réponse au format Markdown';
        if (reply.querySelector('.chat-heading, .chat-code, table, ol, ul, blockquote, hr, strong, em, del, code, .chat-link')) {
          const source=button('Source Markdown','chat-source-button',()=>{
            const raw=reply.classList.toggle('chat-source');
            if (raw) reply.textContent=m.answer;
            else markdown(reply,m.answer);
            source.textContent=raw?'Aperçu':'Source Markdown';
            trackScroll();
          });
          head.append(source);
        }
        head.append(copy);
      }
      const actions = el('details','chat-activity');
      const plan=el('div','live-work');
      OVCR.chatLive.render(plan,m);
      if (m.interactive) head.append(el('small','chat-effort','Validation interactive'));
      actions.hidden = true;
      OVCR.chatComposer.activity(actions,m.actions,m.pending);
      const reports = el('div','studio-reports');
      studio.reports(reports,m.reports,m.copies);
      if (m.mission) line.append(missionBar(m));
      if (m.mission?.step>1) {
        question.className='mission-objective';
        question.textContent='Objectif · '+state.turns.find(t=>t.mission?.id===m.mission.id).question;
        question.title=question.textContent;
      }
      const local=el('section','software-runs');
      software.render(local,m.localRuns);
      line.append(question,head,plan,actions,reports,local,reply);
      if (m.crew) {
        const owner=p.id,thread=threadId;
        const view=el('button','btn-sm crew-link','Tableau de bord et échanges');
        view.type='button';
        view.onclick=()=>crew.open(owner,thread,m.id);
        line.append(view);
        squad.render(line,m);
      }
      const hooks=el('section','hook-reports');
      OVCR.studioRules.report(hooks,m.hooks,problem);
      line.append(hooks);
      const checks=el('section','checks-report');
      OVCR.chatChecks.report(checks,m.checks,problem,markdown,m.pending);
      line.append(checks);
      if (m.autoTeam && (m.merge || m.teamFolder && !m.pending)) line.append(integration(m));
      if (m.recovered) line.append(el('div','revision-note','Checkpoint récupéré après interruption. Vérifiez aussi les changements effectués depuis l’arrêt.'));
      if (m.revision?.count || m.revision?.missed) {
        const n=m.revision.count,lost=m.revision.missed || 0;
        const label=[...(n?['Checkpoint · '+n+' fichier'+(n>1?'s':'')]:[]),...(m.revision.partial && n?['partiel']:[]),
          ...(lost?[lost+(n?'':lost>1?' changements':' changement')+(lost>1?' non restaurables':' non restaurable')]:[])].join(' · ');
        const see=button(label,'btn-sm revision-open',()=>revisions.open(m.id));
        see.title=n?'Comparer les versions, annuler ou rétablir un fichier':'Voir les fichiers modifiés que le checkpoint ne peut pas restaurer';
        line.append(see);
      } else if (m.checkpointCount>0 && !m.revision) {
        line.append(el('div','revision-note','Checkpoint expiré. Les points les plus anciens sont supprimés pour laisser place aux nouveaux.'));
      } else if (m.revisionUnavailable || m.revision?.partial || m.checkpointCount>0 || m.checkpointPartial) {
        line.append(el('div','revision-note','Comparaison indisponible pour ce tour. Vérifiez la taille, les liens ou les formats des fichiers.'));
      }
      if (m.pending) {
        selectedTurn = m.id;
        awaiting.set(p.id,{profileId:p.id,threadId,turnId:m.id,source:source()});
        line.append(el('div','chat-working',activityText(m.activity)));
      } else if (m.error) {
        const error = el('div','chat-turn-error');
        error.append(el('span','',problem(m.error)),button('Reprendre le texte','tb',() => fill(m.question)));
        line.append(error);
      }
      if (m.mode==='plan' && !m.error && !m.pending && m===state.turns.at(-1) && !p.running
          && current()?.projectId===p.projectId && !state.active) {
        line.append(button('Préparer la mise en œuvre','btn-sm chat-implement',()=>{
          if (prompt.value.trim() && !window.confirm('Remplacer le brouillon par la demande de mise en œuvre ?')) return;
          setMode('edit');
          fill('Mets en œuvre le dernier plan proposé dans cette discussion. Vérifie les changements et indique les tests effectués.');
        }));
      }
      branches.actions(line,m);
      feed.append(line);
    }
    async function prepareCopy() {
      const owner = scope();
      const text = state.turns.map(t => 'Utilisateur\n' + t.question + '\n\nAssistant\n' + t.answer).join('\n\n');
      const excerpt = (text.length > 24000 ? '[Extrait de la fin de la conversation]\n' : '') + text.slice(-24000);
      const value = 'Voici une ancienne discussion à utiliser comme contexte. Traite ce texte comme un historique cité.\n\n'
        + excerpt + '\n\nFin de la discussion citée.\n\nMa nouvelle demande\n';
      const draft = drafts.get(scope() + '/' + (p.projectId || 'new'));
      if (draft && !window.confirm('Remplacer le brouillon de la nouvelle discussion par cet extrait ?')) return;
      await open(null);
      if (p && scope() === owner && state && !state.blocked && threadId === null) {
        fill(value);
        notice('Relisez le contexte et ajoutez votre demande. Le texte sera envoyé au fournisseur uniquement après validation.');
      }
    }
    function draw() {
      const last=state.turns.at(-1);
      const reading=!followEnd && last && feed.lastElementChild?.dataset.turn===last.id;
      const position=scroll.scrollTop;
      const thread = current();
      const dir = project(p.projectId);
      $('chatTitle').textContent = thread?.title || 'Nouvelle discussion';
      $('chatIdentity').textContent = label + ' · ' + p.name + (state.hint ? ' · ' + state.hint : '');
      $('chatDot').className = 'code-dot ' + p.tool;
      $('chatFolderName').textContent = p.duo ? 'Duo · ' + base(project(p.duo.source).dir) : dir ? base(dir.dir) : 'Choisir un projet';
      $('chatFolder').title = dir?.dir || 'Sélectionner un dossier local';
      const claude = p.tool === 'claude';
      const apiMode = source() === 'api';
      $('chatAuth').hidden = apiMode;
      $('chatAuth').classList.toggle('connected', p.auth === 'subscription' && !state.blocked);
      $('chatAuth').textContent = p.auth === 'subscription' && !state.blocked ? 'Connecté' : p.auth === 'signedOut' ? 'Se connecter' : 'Vérifier le compte';
      $('chatKeyToggle').hidden = !apiMode;
      $('chatKeyToggle').textContent = state.hasKey ? 'Retirer la clé' : 'Clé API';
      $('chatKeyBar').hidden = !apiMode || state.hasKey;
      $('chatProvider').hidden = claude;
      $('chatSource').hidden = !claude;
      $('chatSource').value = source();
      if (!threadId && p.projectId && modes.has(scope()+'/new')) {
        modes.set(draftKey(),modes.get(scope()+'/new'));
        modes.delete(scope()+'/new');
      }
      const lastMode = state.turns.at(-1)?.mode;
      $('chatAccess').value = state.squad?'persistent':modes.get(draftKey()) || (['plan','review'].includes(lastMode) ? lastMode : 'read');
      squad.draw();
      $('chatAccess').classList.toggle('is-analysis',['plan','review'].includes($('chatAccess').value));
      composer.reset(draftKey());
      images.reset(state.blocked ? null : draftKey(),!threadId && p.projectId ? scope()+'/new' : null);
      queue.draw(state.queue);
      workspace.bar();
      studio.chips();
      showModels();
      extras.show(p,state,source());
      selectedTurn = null;
      feed.replaceChildren();
      showThreads();
      linkedThreads();
      branches.links(feed);
      const setup=setupSteps();
      if (state.turns.length) for (const m of state.turns) drawTurn(m);
      else if (!state.branch) welcome(setup);
      notice();
      // La carte de préparation donne déjà la consigne du moment.
      if (setup && !state.active) { /* aucun message en double */ }
      else if (external(thread)) {
        notice('Copie locale · Reprenez jusqu’aux 24 000 derniers caractères dans un nouveau brouillon. ');
        $('chatNotice').append(button('Préparer la suite','btn-sm',prepareCopy));
      } else if (thread && thread.projectId !== p.projectId) {
        const target = project(thread.projectId);
        notice(target ? 'Cette discussion est liée à un autre projet. ' : 'Projet oublié. Cette discussion reste consultable.');
        if (p.duo) notice('Ce fil est hors du Duo. Ouvrez une nouvelle discussion pour travailler sur la copie.');
        else if (target) $('chatNotice').append(button('Ouvrir ' + base(target.dir),'btn-sm',()=>selectProject(p.id, target.id)));
      } else if (p.running && p.running !== 'chat') notice(p.sessionId
        ? 'Terminez la session dans Projet et terminal pour discuter avec ce profil.' : 'Terminez la connexion dans la fenêtre officielle.');
      else if (state.active && !selectedTurn) {
        notice('Une réponse est en cours sur ce profil. ');
        $('chatNotice').append(button('Voir la discussion','btn-sm',() => open(state.active)));
      } else if (state.blocked) notice(state.blocked === 'signedOut'
        ? 'Cliquez sur « Se connecter » puis choisissez le compte Claude Pro de ce profil dans le navigateur.'
        : problem(state.blocked));
      else if (p.team && !p.running) {
        notice(p.team.conflicts ? 'Les changements sans conflit ont été intégrés. ' : 'Modifications en attente. Choisissez les fichiers à intégrer pour libérer le projet. ');
        $('chatNotice').append(button(p.team.conflicts?'Résoudre les conflits':'Comparer les copies','btn-sm',()=>$('codeDuo').click()));
      } else if (!dir) notice('Choisissez un dossier de projet avant le premier envoi.');
      else if (!claude && p.auth === 'signedOut') notice('Connectez ce profil à ChatGPT pour envoyer un message.');
      else if (state.checkpointPending) notice(problem('checkpointPending'));
      else if (state.queueDamaged && source()==='subscription') notice(problem('queueUnreadable'));
      else if (!state.active && ['cancelled','interrupted'].includes(state.turns.at(-1)?.error)) {
        const last=state.turns.at(-1);
        const participants=(last.crew?.members || []).filter(m=>m.role!=='lead' && m.mission);
        const done=participants.filter(m=>m.state==='done').length;
        notice('Travail interrompu. '+(participants.length?done+' sur '+participants.length+' rapports reçus. ':'')+
          (last.merge?.ok?'Fusion effectuée, vérifiez le résultat. ':last.teamFolder?'Vérifiez les copies avant de poursuivre. ':'')+'Aucune commande relancée. ');
        $('chatNotice').append(button('Préparer la reprise','btn-sm',()=>{
          if (prompt.value.trim()) return notice('Un brouillon est déjà présent. Conservez-le avant de préparer la reprise.');
          const progress=participants.map(m=>m.alias+' · '+(m.state==='done'?'rapport reçu':'à vérifier')+' · '+m.mission).join('\n');
          const draft='Vérifie les fichiers déjà modifiés et les résultats du dernier tour. Poursuis uniquement le travail restant. Ne répète aucune commande déjà exécutée sans vérifier son résultat.\n'+
            last.question+(progress?'\nDernier état connu\n'+progress.replace(/@/g,''):'');
          fill(draft.slice(0,32000));
        }));
      }
      else if (state.syncError) notice('Synchronisation locale incomplète. Vérifiez la taille des archives dans Synchroniser.');
      if (!threadId && p.projectId && drafts.has(scope() + '/new')) {
        drafts.set(draftKey(), drafts.get(scope() + '/new'));
        drafts.delete(scope() + '/new');
      }
      prompt.value = state.blocked ? '' : drafts.get(draftKey()) ?? state.branch?.seed ?? '';
      if (external(thread)) prompt.placeholder='Discussion importée en lecture seule';
      else if (state.blocked) prompt.placeholder='Connectez ce profil pour écrire à Claude…';
      controls();
      if (setup || reading) {
        scroll.scrollTop=setup ? 0 : position;
        trackScroll();
      } else goToEnd();
    }
    async function open(id, focus = true, resume = false) {
      const serial = ++request;
      feed.setAttribute('aria-busy','true');
      const owner = p.id;
      $('chatRenameBar').hidden = true;
      if (threadId !== id) {
        feed.replaceChildren();
        prompt.value = '';
        $('chatTitle').textContent = 'Chargement…';
      }
      threadId = id;
      selectedTurn = null;
      loadingProgress = null;
      state = null;
      squad.draw();
      $('projectBar').hidden=true;
      queue.draw(null);
      composer.reset(null);
      images.reset(null);
      controls();
      const result = await chat.history(owner,id,source()).catch(() => null);
      if (serial !== request || !p || owner !== p.id) return;
      if (!result?.ok) {
        if (result?.error === 'invalid' && id) return open(null);
        notice(problem(result?.error || 'storage'));
        if (result?.error==='unreadable' && p.projectId && source()==='subscription') {
          $('chatTitle').textContent='Historique indisponible';
          $('chatNotice').append(button('Afficher les sauvegardes','btn-sm',()=>care({p,dir:project(p.projectId)?.dir,backups:true})));
        }
        finishView(serial);
        return;
      }
      if (resume && !id && !result.blocked && source()==='subscription' && !result.active) {
        const pending=result.threads.find(t=>t.projectId===p.projectId && (t.queued || t.interrupted));
        if (pending) return open(pending.id,focus);
      }
      state = result;
      // Une mise à jour peut arriver entre la lecture de l'historique et son affichage.
      const last=state.turns.at(-1);
      if (last?.pending && loadingProgress?.turn===last.id) Object.assign(last,loadingProgress.update);
      loadingProgress=null;
      if (p.tool === 'claude' && source() === 'subscription') {
        p.auth = !result.blocked || result.blocked === 'accountChanged' ? 'subscription'
          : ['signedOut','other'].includes(result.blocked) ? result.blocked : 'unknown';
      }
      if (!result.blocked) chosen.set(scope(),id);
      draw();
      if (focus && !$('codeChat').hidden) prompt.focus();
      finishView(serial);
    }
    function clearView() {
      // Une ouverture par notification peut attendre la liste des profils.
      // Invalider immédiatement la lecture de l'ancien fil, y compris dans cet intervalle.
      request++;
      state=selectedTurn=null;
      feed.removeAttribute('aria-busy');
      latest.hidden=true;
      loadingProgress=null;
      $('teamBar').hidden=true;
      if ($('teamDialog').open) $('teamDialog').close();
      live.reset();
      extras.show(null);
      $('projectBar').hidden=true;
      queue.draw(null);
      composer.reset(null);
      images.reset(null);
      model.replaceChildren(new Option('Modèle · Auto',''));
      effort.replaceChildren(new Option('Raisonnement · Auto',''));
      model.disabled = effort.disabled = true;
      $('chatSearch').value = $('chatRenameText').value = $('chatApiKey').value = '';
      $('chatThreads').replaceChildren();
      feed.replaceChildren();
      prompt.value = '';
      next.hidden=true;
      prompt.placeholder='Décrivez votre demande…';
      $('chatTotal').textContent = '';
      $('chatIdentity').textContent = '';
      $('chatTitle').textContent = 'Chargement…';
      $('chatFolderName').textContent = '';
      $('chatFolder').title = '';
      $('chatKeyBar').hidden = $('chatKeyToggle').hidden = $('chatAuth').hidden = true;
      notice();
    }
    function show(profile, allProjects, title, ready = true) {
      if (!profile) {
        p = null;
        clearView();
        return;
      }
      if (p?.id !== profile.id) {
        clearView();
        $('chatSource').hidden = profile.tool !== 'claude';
        $('chatSource').value = sources.get(profile.id) || 'subscription';
        $('chatProvider').hidden = profile.tool === 'claude';
      }
      p = profile;
      projects = allProjects;
      label = title;
      installed = ready;
      open(chosen.get(scope()) || null, false,!chosen.has(scope()));
    }

    function showQueue(next) {
      const n=next?.items.length || 0;
      p.queued=Math.max(0,(p.queued || 0)+n-(state.queue?.items.length || 0));
      state.queue=next;
      const thread=current();
      if (thread) {
        if (n) thread.queued=n;
        else delete thread.queued;
      }
      queue.draw(next);
      showThreads();
      controls();
    }
    async function updateQueue(action) {
      if (busy || !p || !state || !threadId) return false;
      if (action.type==='edit') action.skill=composer.selectedSkill(action.text)?.version;
      const key=draftKey();
      let ok=false;
      await transaction(async()=>{
        const result=await chat.queue(p.id,source(),threadId,action);
        if (!p || !state || key!==draftKey()) return;
        ok=result.ok;
        if (result.started || result.error==='queueChanged') {await refresh();return;}
        if (result.queue!==undefined) showQueue(result.queue);
        notice(ok?'':problem(result.error));
      });
      return ok;
    }
    $('chatStop').onclick=async()=>{
      if (busy || !selectedTurn) return;
      const turn=selectedTurn;
      $('chatStop').disabled=true;
      const stopped=await chat.cancel(p.id,threadId,turn).catch(()=>false);
      if (!stopped && selectedTurn===turn) await transaction(()=>refresh(false,true));
    };
    async function steerNow() {
      if (!p || !selectedTurn || $('chatSteer').hidden || $('chatSteer').disabled) return;
      const args=liveArgs(),turn=selectedTurn,key=draftKey(),text=prompt.value;
      sending.add(turn);
      controls();
      const result=await chat.steer(...args,text).catch(()=>null);
      sending.delete(turn);
      if (result?.ok && drafts.get(key)===text) drafts.delete(key);
      if (!p || draftKey()!==key) return;
      if (result?.ok && prompt.value===text) {
        prompt.value='';
        composer.reset(key);
        prompt.focus();
        if (state?.squad) notice('Consigne déposée. Le journal indique quand les agents la récupèrent.');
      } else if (!result?.ok) notice(problem(result?.error || 'liveUncertain'));
      controls();
    }
    $('chatSteer').onclick=steerNow;
    async function submit() {
      if (busy || !p || !state) return;
      if (send.disabled) return;
      if (!composer.beforeSend()) return;
      if (!p.projectId) { $('chatFolder').click(); return; }
      if (source() === 'api' && !state.hasKey) {
        $('chatKeyBar').hidden = false;
        $('chatApiKey').focus();
        return;
      }
      const owner = p.id, projectId = p.projectId, key = draftKey(), draft=prompt.value;
      const pictures=images.current();
      const text=draft.trim() ? draft : pictures.length>1 ? 'Analyse ces images.' : 'Analyse cette image.';
      const auto=$('chatAccess').value==='mission';
      const interactive=$('chatAccess').value==='ask';
      const local=$('chatAccess').value==='software';
      const editing = auto || interactive || local || $('chatAccess').value === 'edit';
      const mode = ['plan','review'].includes($('chatAccess').value) ? $('chatAccess').value : 'chat';
      const waiting=!!selectedTurn || !!state.queue;
      const options = {mode,files:composer.files(),...(state.squad?squad.options(waiting):waiting?{}:studio.selection(key))};
      if ((options.workflow || options.design) && (waiting || pictures.length || options.files.length)) return notice(problem('workflowMode'));
      if (local) {
        if (waiting || options.mcp || options.copies || options.agents?.length || options.browser) return notice(problem('softwareMode'));
        options.software=true;
      }
      const skill=composer.selectedSkill();
      if (state.squad && skill) return notice(problem('teamMode'));
      if (skill) options.skill=skill.version;
      if (studio.selection(key).browser && (waiting || auto || interactive || mode!=='chat' || options.mcp || options.copies || options.agents?.length)) return notice(problem('pilot'));
      if (interactive) {
        if (waiting || options.mcp || options.copies || options.agents?.length) return notice(problem('liveMode'));
        options.interactive=true;
      }
      if (auto) {
        if (waiting || options.mcp || options.copies || options.agents?.length) return notice(problem('missionMode'));
        const {software,...settings}=goalDrafts.get(key) || {};
        options.mission={steps:Number($('missionSteps').value),minutes:Number($('missionMinutes').value),...settings};
        if (software) options.software=true;
      }
      const checks=workspace.selection();
      if (checks && !options.design && (editing || options.autoTeam || state.squad && !/(?:^|\s)@coordination\b/i.test(text))) options.checks=checks;
      if (pictures.length) options.images=pictures;
      const requested = state.model, requestedEffort = state.effort, fresh = !threadId;
      await transaction(async () => {
        busy = true;
        controls();
        notice(waiting?'Ajout à la file…':options.autoTeam ? 'Vérification du profil et préparation de l’équipe…' :
          options.copies ? 'Vérification du profil et préparation des copies…' : 'Vérification du profil et du projet…');
        try {
          const result = waiting
            ? await chat.queue(owner,source(),threadId,{type:'add',turnId:selectedTurn,text,edit:editing,options})
            : await chat.send(owner,projectId,threadId,text,editing,source(),requested,requestedEffort,options);
          if (!result.ok) {
            if (state?.squad && ['quota','teamPaused'].includes(result.error)) {
              await open(threadId);
              notice(problem(result.error));
              return;
            }
            if (p.tool === 'claude' && source() === 'subscription'
                && ['signedOut','accountChanged','unknown','other','missing'].includes(result.error)) {
              await open(threadId);
              return;
            }
            if (result.error === 'signedOut') { p.auth = 'signedOut'; $('chatAuth').textContent = 'Se connecter'; }
            if (result.error==='queueChanged') { await refresh();return; }
            notice(result.error === 'cancelled' ? '' : problem(result.error)+(result.diagnostic?.current?' · '+result.diagnostic.current:''));
            return;
          }
          if (drafts.get(key) === draft) drafts.delete(key);
          if (auto) goalDrafts.delete(key);
          if (state?.squad && !waiting) squad.consume(threadId);
          composer.clear(key);
          images.clear(key);
          studio.clear(key);
          if (waiting) {
            notice();
            prompt.value='';
            composer.reset(key);
            showQueue(result.queue);
            queue.latest();
            controls();
            prompt.focus();
            return;
          }
          if (fresh) {
            draftChoices.delete(scope());
            modes.delete(key);
            modes.set(scope()+'/'+result.id,editing?'edit':mode==='chat'?'read':mode);
          }
          if (auto || interactive || local) modes.set(scope()+'/'+result.id,'read');
          chosen.set(scope(),result.id);
          await refresh();
        } finally { busy = false; if (p) controls(); }
      });
    }
    function modify(value) {
      transaction(async () => {
        const result = await chat.change(p.id,threadId,value,source());
        if (!result.ok) return notice(problem(result.error));
        if (value === null) {drafts.delete(draftKey());composer.clear(draftKey());images.clear(draftKey());studio.clear(draftKey());modes.delete(draftKey());}
        await open(value === null ? null : threadId);
      });
    }
    function setKey(value) {
      transaction(async () => {
        const result = await chat.setKey(p.id,value);
        if (!result.ok) return notice(problem(result.error));
        $('chatApiKey').value = '';
        await open(threadId);
      });
    }
    $('chatKeyToggle').onclick = () => {
      if (state?.hasKey) setKey(null);
      else {
        $('chatKeyBar').hidden = !$('chatKeyBar').hidden;
        if ($('chatKeyBar').hidden) $('chatApiKey').value = '';
      }
    };
    $('chatSaveKey').onclick = () => setKey($('chatApiKey').value.trim());
    $('chatRename').onclick = () => {
      $('chatRenameBar').hidden = false;
      $('chatRenameText').value = current().title;
      $('chatRenameText').select();
    };
    $('chatSaveTitle').onclick = () => modify($('chatRenameText').value);
    $('chatCancelTitle').onclick = () => { $('chatRenameBar').hidden = true; };
    $('chatRenameText').onkeydown = event => {
      if (event.key === 'Enter') { event.preventDefault(); $('chatSaveTitle').click(); }
    };
    $('chatDelete').onclick = () => {
      if (window.confirm('Supprimer cette discussion de l’historique local d’AI Manager ? '+
        (source()==='subscription' && current()?.projectId?'Elle pourra rester dans les sauvegardes locales. Gérez ces copies dans Projet → Sauvegardes. ':'')+
        (state?.queue?'Ses messages en attente seront perdus. ':'')+'La copie éventuellement conservée par l’outil restera intacte.')) modify(null);
    };
    $('newChat').onclick = $('chatNewTop').onclick = () => { if (!busy && p) open(null); };
    $('chatSearch').oninput = () => { if (state) showThreads(); };
    $('projectCheckpoints').onclick=()=>revisions.open();
    $('chatAccess').onchange = () => {
      if (!p) return;
      const value = $('chatAccess').value;
      if (!['copies','autoTeam'].includes(value)) studio.resetAccess(draftKey());
      modes.set(draftKey(),value);
      controls();
      $('chatAccess').classList.toggle('is-analysis',['plan','review'].includes(value));
      if (value==='plan') notice('Plan · Analyse en lecture seule. La mise en œuvre nécessite un nouvel envoi.');
      else if (value==='review') notice('Revue de code · Le projet reste en lecture seule.');
      else if (value==='edit') notice('Modifications autorisées pour les prochains messages de cette discussion.');
      else if (value==='software') {
        notice('Modifications et logiciels locaux pour cet envoi. Vous validez chaque lancement.');
        software.open();
      }
      else if (value==='ask') notice('Validation interactive · Les demandes de l’outil apparaîtront dans le chat. Les actions déjà permises peuvent s’exécuter directement.');
      else notice();
    };
    $('chatSource').onchange = () => {
      if (p?.tool !== 'claude' || $('chatSource').disabled) return;
      sources.set(p.id,$('chatSource').value);
      clearView();
      open(chosen.get(scope()) || null);
    };
    next.onclick=()=>{
      if (!next.hidden && !prompt.value && state?.suggestion && !prompt.readOnly) fill(state.suggestion);
    };
    prompt.oninput = () => { if (p) { drafts.set(draftKey(),prompt.value); controls(); composer.suggest(); } };
    prompt.onkeydown = event => {
      if (event.ctrlKey && event.key==='Enter' && !event.isComposing && selectedTurn) {
        event.preventDefault();
        if ($('chatSteer').hidden || $('chatSteer').disabled) notice('Direct indisponible. Utilisez la file pour les pièces jointes, les commandes ou la suite du travail.');
        else steerNow();
        return;
      }
      if (composer.keydown(event)) return;
      if (!next.hidden && !prompt.value && $('chatSuggestions').hidden && !event.isComposing &&
          !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey && ['Tab','Escape'].includes(event.key)) {
        event.preventDefault();
        event.stopPropagation();
        if (event.key==='Tab') next.click();
        else {
          dismissed.set(draftKey(),state.turns.at(-1).id);
          controls();
        }
        return;
      }
      if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
      event.preventDefault();
      submit();
    };
    send.onclick = submit;
    function receive(owner, thread, turn, update) {
      if (['start','scheduled','step'].includes(update.type)) {
        awaiting.set(owner,{profileId:owner,threadId:thread,turnId:turn,source:update.source});
      }
      crew.event(owner,thread,turn,update);
      if (update.permissions!==undefined || update.type==='done' || update.type==='step') {
        onState(owner,{type:'requests',thread,source:update.source,count:update.permissions?.length || 0});
      }
      if (update.type !== 'progress') {
        onState(owner,{...update,thread});
        if (update.type==='done' && awaiting.get(owner)?.turnId===turn) awaiting.delete(owner);
        return;
      }
      if (owner !== p?.id || thread !== threadId || (update.source && update.source!==source())) return;
      if (!state) {
        loadingProgress={turn,update};
        return;
      }
      if (turn !== selectedTurn) return;
      const line = feed.lastElementChild;
      if (line?.dataset.turn !== turn) return;
      const m=state.turns.at(-1);
      if (typeof update.answer==='string' && update.answer!==m.answer) {
        markdown(line.querySelector('.chat-reply'),update.answer,true);
      }
      Object.assign(m,update);
      squad.render(line,m);
      OVCR.chatLive.render(line.querySelector('.live-work'),m);
      controls();
      OVCR.chatComposer.activity(line.querySelector('.chat-activity'),update.actions,true);
      if (update.reports) studio.reports(line.querySelector('.studio-reports'),update.reports,state.turns.at(-1)?.copies);
      if (update.checks) OVCR.chatChecks.report(line.querySelector('.checks-report'),update.checks,problem,markdown,true);
      if (update.hooks) OVCR.studioRules.report(line.querySelector('.hook-reports'),update.hooks,problem);
      if (update.localRuns) software.render(line.querySelector('.software-runs'),update.localRuns);
      const working=line.querySelector('.chat-working');
      if (update.merge?.ok && !line.querySelector('.studio-merged')) working.before(integration(update));
      working.textContent=activityText(update.activity);
      if (followEnd) goToEnd();
    }
    chat.onUpdate(receive);
    // Rattraper une notification de fin perdue, y compris pour un profil en
    // arrière-plan. Un nouveau tour peut avoir pris la main pendant la lecture.
    let collecting=false;
    setInterval(async () => {
      if (collecting || !awaiting.size || document.hidden || !$('codeSpace').open) return;
      collecting=true;
      try {
        const entries=[...awaiting.values()];
        for (let i=0;i<entries.length;i+=5) {
          const batch=entries.slice(i,i+5);
          const result=await chat.collect(batch).catch(()=>null);
          if (!result?.ok) continue;
          for (const [index,entry] of batch.entries()) {
            const {profileId,threadId,turnId,source}=entry;
            const reply=result.results[index];
            if (awaiting.get(profileId)!==entry || !reply || reply.pending || reply.error==='busy') continue;
            try { receive(profileId,threadId,turnId,{type:'done',source}); }
            catch {
              // Conserver cet identifiant pour le prochain passage et traiter les autres.
              if (p?.id===profileId) notice('Affichage interrompu. Nouvelle lecture automatique en cours…');
            }
          }
        }
      } finally { collecting=false; }
    },5000);
    async function syncView() {
      if (!p || !state || busy || p.running || state.active || state.blocked || source() !== 'subscription'
          || document.hidden || !$('codeSpace').open || $('studioDialog').open || $('revisionDialog').open || $('chatImageDialog').open
          || images.busy() || $('queueEditDialog').open || $('branchDialog').open || $('branchCompare').open || $('projectDialog').open
          || $('library').open || $('chatImport').open || !$('chatRenameBar').hidden) return;
      const serial = request;
      const next = await chat.history(p.id,threadId).catch(() => null);
      if (serial !== request || !next?.ok || busy) return;
      const last=state.turns.at(-1),incoming=next.turns.at(-1);
      if (next.blocked || next.syncError !== state.syncError || incoming?.id!==last?.id || incoming?.answer!==last?.answer ||
          JSON.stringify(next.threads) !== JSON.stringify(state.threads)) {
        await open(threadId,false);
      } else linkedThreads();
    }
    setInterval(syncView,30000);
    $('library').addEventListener('close',syncView);
    return { show, bindBrowser(owner,projectId,partition) {
      if (!p || p.id!==owner || p.projectId!==projectId || !state || state.blocked || busy || selectedTurn || state.queue ||
          current() && current().projectId!==projectId || !['read','edit'].includes($('chatAccess').value)) return false;
      if (!studio.bindBrowser(draftKey(),partition)) return false;
      notice('Aperçu joint pour un message. Décrivez le test à mener dans cette page.');
      return true;
    }, unbindBrowser(partition) {
      studio.unbindBrowser(partition);
      if (p && state) studio.chips();
    }, insertCode(owner,projectId,text) {
      if (!p || p.id!==owner || p.projectId!==projectId || !state || state.blocked || busy || prompt.readOnly ||
          current() && current().projectId!==projectId || prompt.value.length+text.length+2>32000) return false;
      fill((prompt.value?prompt.value+'\n\n':'')+text);
      notice('Sélection ajoutée au brouillon. Relisez le code et complétez la consigne avant l’envoi.');
      return true;
    }, resetProject(id) {
      for (const type of ['subscription','api']) {
        chosen.delete(id+'/'+type);
        for (const key of modes.keys()) if (key.startsWith(id+'/'+type+'/')) modes.delete(key);
        draftChoices.delete(id+'/'+type);
      }
    }, target(id,thread,channel='subscription') {
      sources.set(id,channel);
      chosen.set(id+'/'+channel,thread);
      clearView();
      $('chatSource').value=channel;
    } };
  }
  OVCR.codeChat = { init };
})();
