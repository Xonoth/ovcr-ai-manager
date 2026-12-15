// Une seule fenêtre pour préparer une mission et suivre les comptes réservés.
// Les messages du tableau proviennent du fil du coordinateur.
(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const el=(tag,text,cls='')=>{
    const n=document.createElement(tag);
    n.className=cls;
    n.textContent=text;
    return n;
  };
  const labels={codex:'Codex',claude:'Claude Code'};
  const states={idle:'Non sollicité',waiting:'En attente',dispatch:'Répartition des missions',planning:'Répartition',copying:'Préparation des copies',
    briefing:'Échange des notes',talking:'Concertation',ready:'Note prête',agents:'Travail en parallèle',writing:'En écriture',
    merging:'Intégration',summary:'Bilan',done:'Terminé',conflict:'Conflits à résoudre',error:'Échec',stopped:'Arrêté',interrupted:'Interrompu',
    adjusting:'Réexamen du plan',catchup:'Reprise des tâches',resuming:'Reprise',blocked:'Blocage signalé'};
  const step={waiting:0,dispatch:0,copying:0,briefing:1,agents:2,catchup:2,merging:3,conflict:3,summary:4,done:5};
  const kinds={direction:'Consigne',question:'Question',answer:'Réponse',progress:'Avancée',blocked:'Blocage',collision:'Fichier commun',
    revision:'Mission révisée',decision:'Décision',warning:'Alerte'};
  const label=p=>labels[p.tool]+' · '+p.name;
  const occupied=p=>p.running || p.queued || p.team || p.duo;
  function init({api,profile,focusChat,refresh}) {
    const dialog=$('crewDialog'),form=$('crewForm'),goal=$('crewGoal'),start=$('crewStart'),select=$('crewSelect');
    let leader,people=[],project,entries=[],selected,current,busy=false,problem,serial=0,timer;
    let lastKey,pendingConflicts,logChoice,logThread,leadChoice;
    const rights=OVCR.teamAccess;
    let access=rights.empty();
    function notice(text='',error=false) {
      $('crewNotice').textContent=text;
      $('crewNotice').hidden=!text;
      $('crewNotice').classList.toggle('code-error',error);
    }
    function count(data) {
      const n=data.profiles.filter(p=>p.crewThread || p.coordinator).length;
      $('crewCount').textContent=n;
      $('crewCount').hidden=!n;
    }
    function pane(board) {
      form.hidden=board;
      $('crewBoard').hidden=!board;
      $('crewCompose').setAttribute('aria-pressed',String(!board));
      $('crewMonitor').setAttribute('aria-pressed',String(board));
      notice();
    }
    function summarize() {
      const persistent=$('crewPersistent').checked;
      $('crewAccessRow').hidden=!persistent;
      $('crewAccess').disabled=!project || !leader || !!occupied(leader);
      $('crewAccessCount').textContent=rights.summary(access);
      $('crewGrants').hidden=persistent || !$('crewGrantList').childElementCount;
      if (persistent) $('crewLive').checked=true;
      $('crewLive').disabled=persistent;
      $('teamHelp').textContent=persistent?'Choisissez les autorisations avant le premier envoi. Vous pourrez les modifier dans le fil.':'Un objectif et un bilan dans un nouveau fil.';
      start.textContent=persistent?'Créer l’équipe et envoyer':'Lancer la mission';
      const n=people.filter(p=>p.check.checked).length;
      const count={codex:0,claude:0};
      for (const person of people) {
        const {p,check,hint}=person;
        check.disabled=!!occupied(p) || n>=4 && !check.checked;
        hint.hidden=!check.checked;
        person.alias.hidden=!persistent || !check.checked;
        if (!person.alias.hidden) person.alias.textContent='@'+(p.tool==='codex'?'Codex':'Claude')+(++count[p.tool]);
        if (check.checked && !person.choice) {
          person.choice=OVCR.agentModels.picker(api.chat,p,person.initial);
          hint.after(person.choice.row);
        }
        if (person.choice) person.choice.row.hidden=!check.checked;
        check.closest('article').classList.toggle('chosen',check.checked);
      }
      $('crewTotal').textContent=n+' / 4';
      const max=2*n+2+($('crewLive').checked?2+n:0)+(persistent?1:0);
      $('crewCost').textContent=n? (n+1)+' profils · jusqu’à '+max+' appels IA'+(persistent?' par tour':''):'Choisissez au moins un participant';
      start.disabled=!leader || !project || !!occupied(leader) || !n || !goal.value.trim() || busy;
    }
    let verified,checkId=0;
    async function testBlender(item) {
      const ticket=checkId;
      dialog.inert=true;
      item.test='Vérification en cours…';
      showSoftware();
      try {
        const result=await api.code.software(leader.id,project.id,{action:'testBlender',index:item.index}).catch(()=>null);
        if (ticket!==checkId || !dialog.open) return;
        item.test=result?.ok?result.version+' · lancement réussi':result?.detail || problem(result?.error);
        item.failed=!result?.ok;
        showSoftware();
      } finally {dialog.inert=false;}
    }
    function showSoftware() {
      const box=$('crewSoftwareStatus');
      if (!verified) return;
      const labels=items=>items.map(i=>i.label).join(', ');
      const shared=verified.filter(i=>i.shared && i.available);
      const missing=verified.filter(i=>i.shared && !i.available);
      const privateOnly=verified.filter(i=>!i.shared);
      box.replaceChildren();
      if (shared.length) box.append(el('div','Partagés avec les agents · '+labels(shared),'crew-available'));
      else box.append(el('div','Aucun logiciel disponible pour les agents.'));
      for (const item of shared.filter(i=>i.kind==='blender')) {
        const row=el('div','','code-row crew-test'),button=el('button','Tester '+item.label,'btn-sm');
        button.type='button';
        button.disabled=!!occupied(leader);
        button.onclick=()=>testBlender(item);
        row.append(button,el('span',item.test || 'Sans appel IA',item.failed?'code-error':item.test?'crew-available':''));
        box.append(row);
      }
      if (missing.length) box.append(el('div','Fichier absent ou modifié · '+labels(missing)+'. Vérifiez les logiciels locaux.','crew-warning'));
      if (privateOnly.length) box.append(el('div','Chat uniquement · '+labels(privateOnly)));
      if (/\b(blender|bpy|3d|glb|gltf)\b|\.blend\b|rendu[s]? (intérieur|extérieur)/i.test(goal.value) && !verified.some(i=>i.shared && i.kind==='blender')) {
        box.append(el('div','Blender non partagé. Dans « Logiciels locaux », cochez « Partager avec les agents » pour la version souhaitée.','crew-warning'));
      }
    }
    function grantChoices(items) {
      const list=$('crewGrantList'),count=$('crewGrantCount'),shared=items.filter(i=>i.available && i.shared);
      $('crewGrants').hidden=$('crewPersistent').checked || !shared.length;
      list.replaceChildren();
      const updateCount=()=>{count.textContent=list.querySelectorAll('input:checked').length+' / '+shared.length;};
      for (const item of shared) {
        const row=el('label',''),input=document.createElement('input');
        input.type='checkbox';
        input.value=item.key;
        input.disabled=!!occupied(leader);
        input.onchange=updateCount;
        row.title=item.file;
        const label=el('span',item.label+(item.kind==='git'?' · lecture seule':''));
        row.append(input,label,el('small',item.file));
        list.append(row);
      }
      updateCount();
    }
    async function checkSoftware() {
      const box=$('crewSoftwareStatus'),ticket=++checkId;
      verified=null;
      grantChoices([]);
      box.hidden=!project;
      if (!project) return;
      box.textContent='Vérification des logiciels partagés…';
      const result=await api.code.software(leader.id,project.id,{action:'status'}).catch(()=>null);
      if (ticket!==checkId || !dialog.open) return;
      if (!result?.ok) {
        box.textContent='Logiciels non vérifiés. '+problem(result?.error);
        return;
      }
      verified=result.items;
      grantChoices(verified);
      showSoftware();
    }
    goal.addEventListener('input',showSoftware);
    function prepare(data) {
      leader=data.profiles.find(p=>p.id===profile()?.id && !p.archived);
      project=leader && data.projects.find(q=>q.id===leader.projectId);
      const key=leader?.id+'/'+project?.id;
      if (key!==lastKey) {form.reset();people=[];leadChoice=null;lastKey=key;access=rights.empty();}
      const info=$('crewLeader');
      $('crewSoftware').disabled=!project || !!occupied(leader);
      checkSoftware();
      info.replaceChildren(el('strong',leader?label(leader):'Aucun profil'),el('small',project?.dir || 'Aucun projet sélectionné'));
      if (leader && !occupied(leader)) {
        leadChoice=OVCR.agentModels.picker(api.chat,leader,leadChoice?.value());
        info.append(leadChoice.row);
      }
      if (!project) notice('Sélectionnez le profil coordinateur et son projet dans le chat avant de lancer une mission.');
      else if (occupied(leader)) notice('Ce profil est déjà occupé. Terminez son activité ou choisissez un autre coordinateur dans le chat.');
      const list=$('crewPeople');
      list.replaceChildren();
      people=data.profiles.filter(p=>!p.archived && p.id!==leader?.id).map(p=>{
        const old=people.find(item=>item.p.id===p.id);
        const row=el('article','','crew-box');
        const lab=el('label','','code-row'),check=document.createElement('input'),hint=document.createElement('input');
        check.type='checkbox';
        check.value=p.id;
        check.checked=!!old?.check.checked && !occupied(p);
        check.onchange=summarize;
        hint.className='form-input';
        hint.value=old?.hint.value || '';
        hint.maxLength=180;
        hint.placeholder='Domaine suggéré (facultatif)';
        hint.setAttribute('aria-label','Domaine de '+p.name);
        const alias=el('span','','team-alias');
        lab.append(check,el('span',labels[p.tool],'crew-tool '+p.tool),el('strong',p.name),alias);
        if (occupied(p)) lab.append(el('small','Occupé'));
        row.append(lab,hint);
        list.append(row);
        return {p,check,hint,alias,initial:old?.choice?.value() || old?.initial};
      });
      if (!people.length) list.append(el('p','Ajoutez un autre profil Codex ou Claude Code dans Espace Code.'));
      summarize();
    }
    function clock() {
      if (!current) return;
      const b=current.crew;
      const sec=Math.max(0,Math.floor(((b.ended || Date.now())-b.started)/1000));
      $('crewClock').textContent=!b.ended && !current.pending?'':Math.floor(sec/60)+' min '+String(sec%60).padStart(2,'0')+' s';
    }
    function feed(board) {
      const live=board.live,items=live?.events || [],area=$('crewStream');
      const direct=!!live && (logChoice ?? items.length>0);
      $('crewReviewCount').textContent=live?'Examens du plan · '+live.reviews+' / 2':'';
      $('crewLogTitle').hidden=!!live;
      $('crewTabs').hidden=!live;
      $('crewFeedTab').setAttribute('aria-pressed',String(direct));
      $('crewPlanTab').setAttribute('aria-pressed',String(!direct));
      $('crewFeedTab').textContent=(current.pending?'En direct':'Journal')+' · '+items.length;
      $('crewMessages').hidden=direct;
      area.hidden=!direct;
      if (!direct) return;
      const name=role=>({lead:'Coordination',team:'Équipe',system:'AI Manager',user:'Vous'})[role] ||
        board.members.find(m=>m.role===role)?.name || role;
      const near=area.scrollTop<10,offset=area.scrollHeight-area.scrollTop;
      area.replaceChildren();
      if (!items.length) area.append(el('p','Les messages et les décisions apparaîtront ici pendant le travail.'));
      for (const e of [...items].reverse()) {
        const row=el('article','','crew-event '+e.kind);
        const head=el('div','','code-row'),stamp=new Date(e.at).toLocaleTimeString('fr-FR');
        head.append(el('b',kinds[e.kind]),el('span',name(e.from)+' → '+name(e.to)),el('time',stamp));
        row.append(head,el('div',e.text));
        const targets=Object.keys(e.delivered || {});
        if (targets.length) row.append(el('small','Transmis à '+targets.map(id=>name(id)+(e.delivered[id]==='resume'?' (reprise)':'')).join(', ')));
        else if (e.to.startsWith('agent')) row.append(el('small',current.pending?'En attente de transmission':'Non transmis'));
        area.append(row);
      }
      if (!near) area.scrollTop=area.scrollHeight-offset;
    }
    $('crewFeedTab').onclick=()=>{logChoice=true;feed(current.crew);};
    $('crewPlanTab').onclick=()=>{logChoice=false;feed(current.crew);};
    function paint() {
      const {crew:b,merge,pending,error}=current;
      const openConflict=merge?.conflicts && (pending || current.id===pendingConflicts);
      const stage=!pending && error==='interrupted'?'interrupted':
        b.stage==='conflict' && !openConflict?'done':b.stage;
      $('crewResult').hidden=false;
      $('crewQuestion').textContent=current.question;
      $('crewStage').textContent=states[stage]+' · '+(b.members.length===1?'Coordination seule':b.members.length+' profils');
      $('crewStop').hidden=!pending;
      $('crewRetry').hidden=!!b.persistent || !!pending || !['agentPlan','crewPlanFormat','crewPlanLimit'].includes(error) ||
        selected.owner!==profile()?.id || !selected.projectId || selected.projectId!==profile()?.projectId;
      $('crewStop').disabled=false;
      clock();
      const position=step[stage] ?? -1;
      [...$('crewSteps').children].forEach((item,i)=>{item.className=i<position?'complete':i===position?'active':'';});
      const cards=$('crewCards');
      const logs=$('crewMessages'),expanded=new Set([...logs.querySelectorAll('details[open]')].map(n=>n.dataset.key));
      const cardsTop=cards.scrollTop,logsTop=logs.scrollTop;
      const focus=logs.contains(document.activeElement)?document.activeElement.closest('details')?.dataset.key:null;
      cards.replaceChildren();
      const rows=[];
      function entry(key,title,text,kind) {
        const d=el('details','','crew-entry '+kind);
        d.dataset.key=key;
        d.open=expanded.has(key);
        d.append(el('summary',title),el('div',text));
        rows.push(d);
      }
      for (const [i,m] of b.members.entries()) {
        const caption=m.alias?'@'+m.alias:i?'Agent '+i:'Coordination';
        const card=el('article','','crew-box');
        const head=el('div','','code-row');
        const state=stage==='interrupted' && m.state==='waiting'?stage:m.blocked && m.state==='writing'?'blocked':m.state;
        head.append(el('span',labels[m.tool],'crew-tool '+m.tool),el('strong',m.name),el('span',states[state],'crew-state '+state));
        const channel=!b.live || !i?'':m.connected?' · Canal utilisé':m.state==='writing'?' · Canal en attente':
          m.state==='done' || m.state==='resuming'?' · Aucun échange direct':'';
        card.append(head,el('small',caption+channel+(m.revision?' · Mission révisée × '+m.revision:'')+(m.resumed?' · Reprise':'')+(m.tokens?' · '+m.tokens.toLocaleString('fr-FR')+' jetons':'')));
        if (m.model!==undefined) card.append(el('small',OVCR.agentModels.describe(m)));
        if (pending && m.inactive) card.append(el('small','Aucune activité reçue depuis 3 minutes. Vérifiez les demandes en attente.','crew-warning'));
        if (m.assignment) card.append(el('small',m.assignment.title+(m.assignment.files.length?' · '+m.assignment.files.join(', '):''),'crew-software'));
        if (!i && b.replanned) card.append(el('small','Répartition initiale invalide · nouvel essai du coordinateur','crew-warning'));
        if (!i && b.interruptedStage) card.append(el('small','Dernière étape enregistrée · '+(states[b.interruptedStage] || b.interruptedStage),'crew-warning'));
        if (!i && b.projectEdits) card.append(el('small','Envoi couvert par l’accord du fil','crew-available'));
        if (b.software) {
          const names=Object.values(b.software);
          if (!i) {
            card.append(el('small',names.length?'Partagés avec les agents · '+names.join(', '):'Aucun logiciel partagé','crew-software'));
            const durable=b.conversationSoftware || [];
            const granted=(b.approvedSoftware || (b.blenderApproved?['blender']:[])).filter(key=>!durable.includes(key));
            if (durable.length) card.append(el('small',(pending?'Autorisés pour la conversation':'Accord de conversation lors de ce tour')+
              ' · '+durable.map(key=>b.software[key]).join(', '),'crew-available'));
            if (granted.length) {
              const status=pending && !b.ended?'Autorisés pour la mission':'Accord de mission terminé';
              card.append(el('small',status+' · '+granted.map(key=>b.software[key]).join(', '),'crew-available'));
            } else if (names.length && pending && !durable.length) card.append(el('small','Validation à chaque lancement'));
          }
          else if (names.length) {
            const latest=new Map((m.launches || []).map(run=>[run.program,run]));
            if (!latest.size) card.append(el('small',m.listed?'Outils reçus · aucun lancement':
              m.state==='done' || m.state==='error'?'Aucune demande d’outil local':'Logiciels accessibles en phase de travail','crew-software'));
            for (const [program,run] of latest) {
              const status={unknown:'Résultat à vérifier après interruption',confirm:'Confirmation Windows en attente',running:'En cours',done:run.version?'Version vérifiée':'Exécution terminée',error:run.error || 'Échec'};
              const color={done:'crew-available',error:'code-error',confirm:'crew-warning'};
              card.append(el('small',b.software[program]+' · '+status[run.state],'crew-software '+(color[run.state] || '')));
            }
          }
        }
        if (m.mission) card.append(el('p',m.mission));
        if (m.activity) card.append(el('small',m.activity,'crew-activity'));
        if (m.error) card.append(el('small',problem(m.error),'code-error'));
        cards.append(card);
        if (m.mission) entry(m.role+'plan','Coordination → '+caption+' · '+m.name,m.original?
          'Mission initiale\n'+m.original+'\n\nMission actuelle\n'+m.mission:m.mission,'plan');
      }
      for (const [key,kind,to] of [['note','note','Équipe'],['report','report','Coordination']]) {
        b.members.forEach((m,i)=>{
          if (m[key]) entry(m.role+key,(m.alias?'@'+m.alias:'Agent '+i)+' · '+m.name+' → '+to,m[key],kind);
        });
      }
      if (!rows.length) rows.push(el('p','Le plan, les notes communes et les comptes rendus apparaîtront ici.'));
      logs.replaceChildren(...rows);
      feed(b);
      cards.scrollTop=cardsTop;
      logs.scrollTop=logsTop;
      if (focus) rows.find(n=>n.dataset.key===focus)?.querySelector('summary')?.focus({preventScroll:true});
      const count=(n,s)=>n+' '+s+(n===1?'':'s');
      $('crewOutcome').textContent=merge?.ok?count(merge.count,'fichier')+' intégré'+(merge.count===1?'':'s')+' · '+count(merge.conflicts,'conflit')+' · '+count(merge.skipped,'écarté'):
        pending?'Vous pouvez fermer ce tableau sans interrompre la mission.':'Retrouvez le détail dans le chat du coordinateur.';
      const messages=[];
      for (const excluded of b.excluded || []) messages.push('@'+excluded.alias+' · '+excluded.reason);
      if (error) messages.push(problem(error));
      if (openConflict) messages.push('Ouvrez le chat puis « Résoudre les conflits » pour comparer les versions.');
      else if (merge?.conflicts) messages.push('La comparaison des conflits est terminée. Les compteurs décrivent l’intégration initiale.');
      notice(messages.join(' '),!!error);
    }
    async function read(entry,turnId) {
      const ticket=++serial;
      selected=entry;
      if (entry?.thread!==logThread) {
        logThread=entry?.thread;
        logChoice=undefined;
        $('crewStream').replaceChildren();
      }
      current=null;
      $('crewTurn').hidden=true;
      pendingConflicts=entry?.conflict;
      $('crewMessages').replaceChildren();
      $('crewCards').replaceChildren();
      $('crewResult').hidden=true;
      $('crewEmpty').hidden=!!entry;
      if (!entry) return;
      notice('Lecture de la mission…');
      const r=await api.chat.history(entry.owner,entry.thread,'subscription').catch(()=>null);
      if (ticket!==serial || !dialog.open) return;
      const turns=r?.turns?.filter(m=>m.crew) || [];
      const turn=turns.find(m=>m.id===turnId) || turns.at(-1);
      if (!turn) return notice(problem(r?.blocked || r?.error || 'missingThread'),true);
      $('crewTurn').replaceChildren(...turns.map((m,i)=>new Option('Tour '+(i+1)+' · '+m.question.slice(0,40),m.id)).reverse());
      $('crewTurn').value=turn.id;
      $('crewTurn').hidden=turns.length<2;
      logChoice=undefined;
      pendingConflicts=entry.conflict;
      entry.projectId=r.threads.find(t=>t.id===entry.thread)?.projectId;
      current=turn;
      paint();
    }
    async function load(board,owner,thread,turnId) {
      const ticket=++serial;
      selected=current=null;
      pane(board);
      $('crewResult').hidden=$('crewEmpty').hidden=true;
      notice('Chargement…');
      dialog.inert=true;
      try {
        const data=await api.code.list(false);
        if (!dialog.open || ticket!==serial) return;
        if (!data.ok) return notice(problem(data.error),true);
        count(data);
        const p=data.profiles.find(q=>q.id===profile()?.id);
        const active=data.profiles.filter(q=>q.crewThread);
        if (board===undefined) board=!!active.length;
        pane(board);
        if (!board) return prepare(data);
        entries=active.map(q=>({owner:q.id,thread:q.crewThread,title:'En cours · '+label(q)}));
        const host=data.profiles.find(q=>q.id===(owner || p?.coordinator || p?.id) && !q.archived);
        if (host) {
          const history=await api.chat.history(host.id,null,'subscription');
          if (ticket!==serial || !dialog.open) return;
          for (const t of history.threads || []) {
            if (t.crew && !entries.some(e=>e.thread===t.id)) entries.push({owner:host.id,thread:t.id,title:host.name+' · '+t.title,
              conflict:host.team?.conflicts?host.team.turnId:null});
          }
          if (history.blocked && !entries.length) notice(problem(history.blocked),true);
        }
        select.replaceChildren(...entries.map(e=>new Option(e.title,e.thread)));
        select.disabled=!entries.length;
        const choice=entries.find(e=>e.thread===thread) || entries.find(e=>e.owner===host?.id) || entries[0];
        if (choice) select.value=choice.thread;
        dialog.inert=false;
        await read(choice,turnId);
      } catch {notice('Tableau indisponible. Réessayez avec Actualiser.',true);}
      finally {dialog.inert=false;}
    }
    function open(owner,thread,turnId) {
      if (dialog.open) return;
      dialog.showModal();
      timer=setInterval(clock,1000);
      load(thread?true:undefined,owner,thread,turnId);
    }
    function event(owner,thread,turn,update) {
      if (!dialog.open || selected?.owner!==owner || selected.thread!==thread || current && turn!==current.id) return;
      if (update.type==='done') {
        load(true,owner,thread);
      } else if (current && update.crew) {
        current.crew=update.crew;
        if (update.merge) current.merge=update.merge;
        paint();
      }
    }
    $('crewAccess').onclick=()=>{
      if (!leader || !project || occupied(leader) || !$('crewPersistent').checked) return;
      const key=lastKey;
      rights.open({p:leader,dir:project.dir,draft:access,catalogChanged:checkSoftware,submit:value=>{
        if (key!==lastKey) return 'Le projet a changé.';
        access=value;
        summarize();
      }});
    };
    form.onsubmit=async e=>{
      e.preventDefault();
      if (busy || start.disabled) return;
      const crew=people.filter(u=>u.check.checked).map(u=>({id:u.p.id,hint:u.hint.value.trim(),...u.choice.value()}));
      const {model,effort}=leadChoice.value();
      const options={mode:'chat',files:[],autoTeam:true,copies:true,crew};
      if ($('crewPersistent').checked) {options.persistent=true;options.teamAccess=access;}
      const selectedSoftware=[...$('crewGrantList').querySelectorAll('input:checked')].map(input=>input.value);
      if (!options.persistent && selectedSoftware.length) options.missionSoftware=selectedSoftware;
      if ($('crewLive').checked) options.adaptive=true;
      if ($('crewTrees').checked) options.worktrees=true;
      busy=true;
      dialog.inert=true;
      notice('Vérification des profils et des abonnements…');
      try {
        const r=await api.chat.send(leader.id,project.id,null,goal.value.trim(),false,'subscription',model,effort,options);
        if (!r.ok) {
          if (['softwareRefresh','softwareFile'].includes(r.error)) checkSoftware();
          if (options.persistent && ['studioWaiting','softwareRefresh','softwareFile'].includes(r.error)) {
            return notice('La scène ou une installation a changé. Rouvrez « Choisir les accès » et vérifiez la sélection.',true);
          }
          const p=people.find(u=>u.p.id===r.peer)?.p || leader;
          return notice(r.error==='cancelled'?'Lancement annulé.':label(p)+' · '+problem(r.error)+(r.diagnostic?.current?' · '+r.diagnostic.current:''),r.error!=='cancelled');
        }
        goal.value='';
        access=rights.empty();
        grantChoices([]);
        focusChat(leader.id,r.id,'subscription');
        await load(true,leader.id,r.id);
      } catch {notice('La mission n’a pas pu être ouverte. Consultez le chat.',true);}
      finally {busy=false;dialog.inert=false;}
    };
    goal.oninput=summarize;
    $('crewPersistent').onchange=$('crewOnce').onchange=summarize;
    $('crewTurn').onchange=()=>read(selected,$('crewTurn').value);
    $('crewLive').onchange=summarize;
    select.onchange=()=>read(entries.find(e=>e.thread===select.value));
    $('crewOpen').onclick=()=>open();
    $('crewReload').onclick=()=>load(true,selected?.owner,selected?.thread,current?.id);
    $('crewCompose').onclick=()=>load(false);
    $('crewRetry').onclick=async()=>{
      if (!current || !selected || $('crewRetry').hidden) return;
      const {owner,projectId}=selected;
      const question=current.question;
      if (lastKey===owner+'/'+projectId && goal.value.trim() && goal.value!==question) {
        return notice('Un brouillon existe déjà dans « Nouvelle mission ». Conservez-le ou effacez-le avant de reprendre cette demande.',true);
      }
      await load(false);
      if (!dialog.open || form.hidden || leader?.id!==owner || project?.id!==projectId) return;
      goal.value=question;
      summarize();
      notice('Vérifiez les participants et leurs priorités avant de relancer la mission.');
      goal.focus();
    };
    $('crewMonitor').onclick=()=>load(true);
    $('crewClose').onclick=()=>dialog.close();
    $('crewStop').onclick=async()=>{
      if (!selected || !current?.pending) return;
      $('crewStop').disabled=true;
      const {owner,thread}=selected;
      if (!await api.chat.cancel(owner,thread,current.id)) await load(true,owner,thread);
    };
    $('crewChat').onclick=()=>{
      if (!selected) return;
      const {owner,thread}=selected;
      dialog.close();
      focusChat(owner,thread,'subscription');
    };
    dialog.oncancel=e=>{if (busy || dialog.inert) e.preventDefault();};
    dialog.onclose=()=>{
      if (dialog.open) return;
      clearInterval(timer);
      serial++;
      checkId++;
      verified=null;
      grantChoices([]);
      access=rights.empty();
      selected=current=null;
      entries=[];
      for (const id of ['crewCards','crewMessages','crewStream','crewQuestion','crewSelect','crewTurn']) $(id).replaceChildren();
      refresh();
    };
    return {open,event,count,describe:fn=>{problem=fn;},softwareContext:()=>({p:leader,dir:project?.dir,copies:people.filter(q=>q.check.checked).length,onSaved:checkSoftware})};
  }
  OVCR.crew={init};
})();
