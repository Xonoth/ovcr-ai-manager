// Les noms et les contenus du projet sont rendus exclusivement en texte.
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const el = (tag,cls,text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text!==undefined) node.textContent = text;
    return node;
  };
  const names = {codex:'Codex',claude:'Claude Code',both:'Identique',conflict:'Conflit',original:'Projet actuel',
    explore:'Exploration',review:'Relecture',tests:'Tests',merged:'Fusionnable',
    agent1:'Agent 1',agent2:'Agent 2',agent3:'Agent 3',agent4:'Agent 4'};
  const actions = {add:'Ajouter',edit:'Modifier',delete:'Supprimer'};
  const changes = {add:'Ajout',edit:'Modification',delete:'Suppression'};
  const plural = (n,label) => n+' '+label+(n>1?'s':'');
  function init({client,chat,transaction,describe,changed}) {
    const dialog = $('duoDialog'), trigger = $('codeDuo'), submit = $('duoSubmit');
    const review = $('duoReview'), status = $('duoStatus'), compare = $('duoCompare'), rows = $('duoRows');
    const leave = $('duoLeave'), reload = $('duoRefresh'), safe = $('duoSafe');
    const peer = el('select','form-input');
    peer.id = 'duoPeer';
    peer.setAttribute('aria-label','Deuxième profil du Duo');
    let first, active, snapshot, busy, serial = 0, selected = new Map(), offset;
    let candidates,choices;
    const pageSize = 100;
    const participants = ()=>active?.roles || ['codex','claude'];
    function update(profile,editing) {
      trigger.disabled = !profile || profile.archived || !!editing;
      trigger.classList.toggle('is-duo',!!(profile?.duo || profile?.team));
      trigger.lastElementChild.textContent = profile?.team?.conflicts ? 'Résoudre les conflits' :
        profile?.team ? 'Comparer les copies' : profile?.duo ? 'Duo actif' : 'Duo';
      trigger.title = profile?.team ? 'Examiner les fichiers des sous-agents' : 'Codex et Claude sur le même projet';
    }
    function info(text = '',error = false) {
      status.hidden = !text;
      status.textContent = text;
      status.classList.toggle('code-error',error);
    }
    function controls() {
      const n = selected.size;
      submit.textContent = !active ? 'Créer le Duo' : (active.conflicts?'Appliquer mes choix':'Intégrer et terminer') + (n ? ' ('+n+')' : '');
      submit.disabled = busy || (active ? !n : !first.projectId || !peer.value || !!first.running);
      leave.disabled = reload.disabled = safe.disabled = peer.disabled = $('duoClose').disabled = !!busy;
      rows.inert = compare.inert = !!busy;
      $('duoMembers').inert=!!busy;
    }
    function action(text,fn) {
      if (busy) return;
      transaction(async () => {
        busy = true;
        controls();
        info(text);
        try {
          const result = await fn();
          if (!result.ok && result.error!=='cancelled') info(describe(result.error)+(result.diagnostic?.current?' · '+result.diagnostic.current:'')+(result.backup?' '+result.backup:''),true);
          else if (!result.ok) info('Opération annulée.');
        } catch { info(describe('duoIo'),true); }
        finally { busy = false; controls(); }
      });
    }
    function card(tool,person) {
      const block = el('div','duo-person');
      const heading = el('strong','duo-heading',names[tool]);
      heading.prepend(el('span','code-dot '+tool));
      block.append(heading,person ? el('span','',person.name) : peer);
      if (person?.running) block.append(el('small','code-ok','Session en cours'));
      if (active && person?.duo?.choice) block.append(el('small','',OVCR.agentModels.describe(person.duo.choice)));
      if (!active && person) {
        choices[tool]=OVCR.agentModels.picker(chat,person);
        block.append(choices[tool].row);
      }
      return block;
    }
    function updatePeer() {
      const profile=candidates.find(p=>p.id===peer.value);
      if (!profile || active) return;
      const pick=OVCR.agentModels.picker(chat,profile);
      choices[profile.tool]?.row.remove();
      choices[profile.tool]=pick;
      peer.after(pick.row);
    }
    function open(profile,data) {
      first = profile;
      active = first.team || first.duo;
      const source = data.projects.find(x=>x.id===(active?.source || first.projectId));
      const other = data.profiles.find(p=>p.id===active?.peer);
      choices={};
      candidates = data.profiles.filter(p=>p.tool!==first.tool && !p.archived && !p.duo && !p.team && !p.running);
      peer.replaceChildren(...candidates.map(p=>new Option(p.name,p.id)));
      if (!candidates.length) peer.add(new Option('Aucun profil libre',''));
      $('duoTitle').textContent = active?.conflicts ? 'Résoudre les conflits' :
        first.team ? 'Modifications des sous-agents' : active ? 'Comparer les modifications' : 'Travailler en duo';
      $('duoHelp').textContent = active?.conflicts
        ? 'Seuls les fichiers en conflit sont affichés. Les autres changements sont déjà intégrés. Les fichiers remplacés ou supprimés seront sauvegardés.'
        : 'Seuls les fichiers sélectionnés seront intégrés. Les copies resteront sur le disque. Les versions remplacées et supprimées seront sauvegardées.';
      leave.textContent = active?.conflicts ? 'Garder les versions du projet' : 'Terminer sans intégrer';
      safe.hidden=!!active?.conflicts;
      $('duoOrigin').textContent = source?.dir || 'Aucun projet sélectionné';
      const a = first.tool==='codex';
      dialog.classList.toggle('is-team',!!first.team);
      if (first.team) {
        $('duoMembers').replaceChildren(...participants().map(role=>el('span','duo-by '+role,names[role])));
        $('duoMembers').prepend(el('strong','',names[first.tool]+' · '+first.name));
      } else $('duoMembers').replaceChildren(card('codex',a ? first : other),card('claude',a ? other : first));
      if (!active) updatePeer();
      $('duoSetup').hidden = !!active;
      $('duoTrees').checked=false;
      if (active?.worktrees) $('duoOrigin').textContent+=' · Git Worktrees · '+active.folder;
      dialog.classList.toggle('is-review',!!active);
      leave.hidden = reload.hidden = !active;
      resetReview();
      dialog.showModal();
      controls();
      if (active) {
        if (first.running || other?.running) info(describe('duoBusy')+' Puis cliquez sur Actualiser.');
        else load();
      } else if (!source) info('Sélectionnez un projet dans le chat avant de créer le Duo.');
      else if (first.running) info(describe('duoBusy'));
      else if (!peer.value) info('Ajoutez un profil '+names[a?'claude':'codex']+' ou libérez une session.');
      else info();
    }
    function resetReview() {
      serial++;
      selected = new Map();
      snapshot = null;
      offset = 0;
      rows.replaceChildren();
      compare.replaceChildren();
      review.hidden = compare.hidden = true;
    }
    function load() {
      resetReview();
      action('Comparaison des fichiers…',async () => {
        const result = await client.duoReview(active.id);
        if (!result.ok) return result;
        snapshot = result;
        const list = result.rows, conflicts = list.filter(r=>!r.blocked && r.author==='conflict').length;
        const external = list.filter(r=>r.blocked || r.external).length;
        const summary = !list.length ? 'Aucune différence à intégrer. Les copies se trouvent dans '+active.folder
          : active.conflicts ? (external ? 'Le projet a aussi été modifié. Vérifiez la version actuelle avant de la remplacer.' :
            'Cliquez sur un fichier pour comparer les propositions. La version actuelle est conservée par défaut.')
          : external ? 'Le projet d’origine a changé. Les fichiers concernés sont protégés.'
            : 'Cliquez sur un fichier pour comparer les versions. En cas de conflit, choisissez la version à garder.';
        const incomplete=active.conflicts ? [] : (result.incomplete || []).map(role=>names[role]);
        info(incomplete.length ? 'Travail potentiellement incomplet · '+incomplete.join(', ')+'. Vérifiez les fichiers de ces copies un par un. '+summary : summary);
        $('duoSummary').textContent = active.conflicts ? plural(list.length,'fichier')+' à trancher' : plural(list.length,'fichier')+' · '+plural(conflicts,'conflit');
        review.hidden = !list.length;
        renderRows();
        return result;
      });
    }
    function renderRows() {
      const list = snapshot.rows;
      rows.replaceChildren();
      for (let i=offset;i<Math.min(offset+pageSize,list.length);i++) {
        const item = list[i];
        const line = el('div','duo-line');
        const file = el('button','tb',item.name);
        file.title = 'Comparer · '+item.name;
        file.onclick = () => showFile(i);
        const author = el('span','duo-by '+(item.blocked?'blocked':item.external?'conflict':item.author),
          item.blocked?'Protégé':item.external?'Projet modifié':names[item.author]);
        const writers = participants().filter(tool=>item[tool]);
        const type = el('span','duo-kind',item.author==='conflict'?'À trancher':changes[item[writers[0]]]);
        author.title=writers.map(tool=>names[tool]).join(' · ');
        const select = el('select','form-input');
        select.setAttribute('aria-label','Version à intégrer pour '+item.name);
        select.add(new Option('Garder le projet',''));
        select.disabled = item.blocked;
        if (!item.blocked) for (const tool of writers) {
          if (item.author==='both' && tool!==writers[0]) continue;
          select.add(new Option(actions[item[tool]] + (active.conflicts || item.author==='conflict' ? ' · '+names[tool] : ''),tool));
        }
        if (item.author==='merged') select.add(new Option('Fusionner les blocs','merged'));
        const choice=selected.get(i);
        if (Array.isArray(choice)) select.add(new Option('Choix par bloc','blocks'));
        select.value = Array.isArray(choice)?'blocks':choice || '';
        select.onchange = () => {
          if (select.value==='blocks') return showFile(i);
          if (select.value) selected.set(i,select.value);
          else selected.delete(i);
          if (compare.dataset.file===String(i)) showFile(i);
          controls();
        };
        line.append(file,type,author,select);
        rows.append(line);
      }
      if (list.length>pageSize) {
        const pager = el('div','code-row');
        for (const step of [-pageSize,pageSize]) {
          const btn = el('button','btn-sm',step<0?'Précédent':'Suivant');
          btn.disabled = offset+step<0 || offset+step>=list.length;
          btn.onclick = () => {offset+=step;renderRows();};
          pager.append(btn);
        }
        rows.append(pager);
      }
      rows.scrollTop = 0;
    }
    async function showFile(index) {
      const current = ++serial;
      const result = await client.duoRead(active.id,snapshot.token,index).catch(()=>null);
      if (current!==serial || !dialog.open) return;
      compare.replaceChildren();
      compare.hidden = false;
      if (!result?.ok) { info(describe(result?.error),true); return; }
      compare.append(el('strong','',snapshot.rows[index].name));
      compare.dataset.file=String(index);
      if (result.blocks) showBlocks(index,result.blocks);
      const columns = el('div','duo-versions duo-full');
      for (const key of ['original',...participants()]) {
        const v = result.versions[key];
        const body = !v ? 'Fichier absent' : v.binary ? 'Fichier binaire · '+v.size+' octets'
          : !v.size ? 'Fichier vide' : v.text+(v.truncated?'\n… Aperçu limité à 64 Ko':'');
        const panel = el('section');
        panel.append(el('small','duo-by '+key,names[key]),el('pre','',body));
        columns.append(panel);
      }
      if (result.blocks) {
        const full=el('details','duo-source');
        full.append(el('summary','','Voir les fichiers complets'),columns);
        compare.append(full);
      } else compare.append(columns);
      compare.scrollIntoView({block:'nearest'});
    }
    function showBlocks(index,blocks) {
      const box=el('div','merge-choices');
      const old=selected.get(index);
      const choices=Array.isArray(old)?old.slice():blocks.map(b=>b.suggest);
      const apply=el('button','btn-sm');
      const state=()=>{
        const left=choices.filter(v=>!v).length;
        apply.disabled=!!left;
        apply.textContent=left?plural(left,'bloc')+' à trancher':'Retenir ces choix pour ce fichier';
      };
      box.append(el('span','duo-muted','Chaque bloc est comparé au projet initial. Validez vos choix avant de changer de fichier.'));
      blocks.forEach(({start,end,values,conflict},i)=>{
        const row=el('div','merge-row'), select=el('select','form-input');
        const label=(conflict?'Conflit · ':'')+(end===start?'Insertion avant L'+(start+1):'L'+(start+1)+(end>start+1?' – '+end:''));
        row.append(el('strong','',label));
        select.setAttribute('aria-label','Version du bloc '+(i+1));
        if (conflict) select.add(new Option('Choisir…',''));
        const versions=el('div','duo-versions');
        for (const [key,text] of Object.entries(values)) {
          select.add(new Option(names[key],key));
          const panel=el('section');
          panel.dataset.version=key;
          panel.append(el('small','duo-by '+key,names[key]),el('pre','',text || '∅'));
          versions.append(panel);
        }
        select.value=choices[i] || '';
        select.onchange=()=>{
          choices[i]=select.value;
          for (const part of versions.children) part.classList.toggle('picked',part.dataset.version===select.value);
          state();
        };
        select.onchange();
        row.append(select);
        box.append(row,versions);
      });
      apply.onclick=()=>{
        if (choices.every(k=>k==='original')) selected.delete(index);
        else selected.set(index,choices.slice());
        const top=rows.scrollTop;
        renderRows();rows.scrollTop=top;controls();
        info('Choix mémorisés pour '+snapshot.rows[index].name+'. Confirmez l’intégration pour écrire dans le projet.');
      };
      box.append(apply);
      compare.append(box);
    }
    safe.onclick = () => {
      snapshot.rows.forEach((item,index)=>{
        const tool = participants().find(key=>item[key]);
        const partial = snapshot.incomplete?.some(role=>item[role]);
        if (!partial && !item.blocked && item.author!=='conflict' && item[tool]!=='delete' && !selected.has(index)) selected.set(index,item.author==='merged'?'merged':tool);
      });
      renderRows();
      controls();
    };
    peer.onchange = ()=>{updatePeer();controls();};
    reload.onclick = load;
    $('duoClose').onclick = () => dialog.close();
    dialog.oncancel = e=>{if (busy) e.preventDefault();};
    dialog.onclose = resetReview;
    function finish(choices) {
      action('Vérification des fichiers…',async () => {
        const result = await client.duoFinish(active.id,snapshot?.token || null,choices);
        if (result.ok) {
          dialog.close();
          await changed(first.team ? [] : [first.id,active.peer],(active.conflicts?'Conflits résolus':first.team?'Comparaison terminée':'Duo terminé')+' · '+plural(result.count,'fichier')+' intégré'+(result.count>1?'s':'')+'. Copies conservées dans '+result.folder);
        }
        return result;
      });
    }
    leave.onclick = () => finish([]);
    submit.onclick = () => {
      if (active) return finish([...selected].map(([index,tool])=>Array.isArray(tool)?{index,tool:'blocks',picks:tool}:{index,tool}));
      action('Préparation des deux copies locales…',async () => {
        const other = peer.value;
        const result = await client.duoCreate(first.id,other,first.projectId,$('duoTrees').checked,
          {codex:choices.codex.value(),claude:choices.claude.value()});
        if (result.ok) {
          dialog.close();
          await changed([first.id,other],'Duo prêt · '+plural(result.count,'fichier')+' par copie. Activez les modifications dans chaque chat, donnez une tâche à chaque profil puis ouvrez Duo actif pour comparer.');
        }
        return result;
      });
    };
    return {open,update};
  }
  OVCR.codeDuo = {init};
})();
