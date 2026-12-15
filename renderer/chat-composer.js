// Commandes de l’interface et mentions de fichiers, isolées par brouillon.
(function () {
  'use strict';
  const $ = id=>document.getElementById(id);
  const el = (tag,text)=>{
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  };
  const commands = [
    ['plan','Préparer un plan en lecture seule'],
    ['review','Relire le code en lecture seule'],
    ['memory','Consignes permanentes partagées du projet'],
    ['context','Afficher le contexte estimé et régler le seuil du résumé'],
    ['compact','Préparer un résumé pour la suite de la discussion'],
    ['git','Changements, branches, commits, Pull et Push'],
    ['checks','Tests, corrections automatiques et revue croisée'],
    ['auto','Préparer une mission autonome avec des limites'],
    ['checkpoints','Restaurer les fichiers d’une étape ou d’une mission'],
    ['fork','Continuer dans une branche de conversation'],
    ['retry','Modifier la dernière demande dans une nouvelle branche'],
    ['diff','Comparer les fichiers avant et après un message'],
    ['undo','Annuler ou rétablir la modification d’un fichier'],
    ['rewind','Revoir les versions de cette conversation'],
    ['mention','Joindre un fichier du projet'],
    ['mcp','Connecter et choisir des outils MCP'],
    ['agents','Analyser ou modifier des copies en parallèle'],
    ['skills','Créer et utiliser des commandes personnalisées'],
    ['hooks','Déclencher des scripts du projet sur un événement'],
    ['equipe','Répartir et intégrer automatiquement les changements'],
    ['automations','Planifier des tâches de lecture seule'],
    ['model','Choisir le modèle de cette discussion'],
    ['effort','Changer le niveau de raisonnement'],
    ['permissions','Choisir les droits sur le projet'],
    ['new','Ouvrir une nouvelle discussion'],
    ['resume','Rechercher une discussion du profil'],
    ['status','Voir le profil, le projet et les réglages'],
    ['usage','Actualiser les limites du compte'],
    ['help','Afficher cette liste']
  ];
  const labels = {read:'Lecture',list:'Liste de fichiers',edit:'Modification',write:'Écriture',delete:'Suppression',
    tasks:'Liste de tâches',web:'Recherche Web',search:'Recherche',command:'Exécution d’une commande',
    agent:'Sous-agent',mcp:'Outil MCP',compact:'Réduction du contexte',tool:'Appel d’un outil'};
  const states = {active:'En cours',done:'Terminé',error:'Échec',unknown:'Fin non signalée'};
  function activity(box,events,pending) {
    if (!events?.length) {box.hidden = true;return;}
    const latest = events.findLast(x=>x.state==='active') || events.at(-1);
    const title = labels[latest.kind] + (latest.file ? ' · '+latest.file : '');
    const summary = el('summary',(events.length===40?'40 dernières actions':events.length+(events.length>1?' actions':' action'))+' · '+title);
    const list = document.createElement('ol');
    for (const event of events) {
      const row = el('li',labels[event.kind]);
      row.dataset.state = event.state;
      if (event.file) row.append(el('code',event.file));
      const duration=event.duration!==undefined?' · '+(event.duration/1000).toFixed(1)+' s':'';
      const code=event.code!==undefined?' · code '+event.code:'';
      row.append(el('small',states[event.state]+code+duration));
      if (event.command || event.output) {
        const detail=el('pre',[event.command,event.output].filter(Boolean).join('\n'));
        detail.title='Extrait temporaire · Masquage partiel des données sensibles';
        row.append(detail);
      }
      list.append(row);
    }
    if (box.hidden && pending) box.open = true;
    box.hidden = false;
    box.replaceChildren(summary,list);
    if (pending && box.open) list.scrollTop = list.scrollHeight;
  }
  function init({chat,scope,notice,problem,mode,studio,revisions,branches,workspace,skills,addresses=()=>[]}) {
    const prompt = $('chatPrompt'), list = $('chatSuggestions'), attached = $('chatFiles');
    const attach = $('chatAttach'), help = $('chatCommands');
    const drafts = new Map();
    let index = 0, items = [], serial = 0, listing, key, trigger, locked = true;
    function close() {
      serial++;
      trigger = null;
      list.hidden = true;
      list.replaceChildren();
      items = [];
      prompt.removeAttribute('aria-activedescendant');
    }
    function files() { return drafts.get(key) || []; }
    function chips() {
      attached.replaceChildren();
      attached.hidden = !files().length;
      for (const name of files()) {
        const remove = el('button','@ '+name+'  ×');
        remove.type = 'button';
        remove.title = 'Retirer '+name;
        remove.disabled = locked;
        remove.onclick = ()=>{
          drafts.set(key,files().filter(x=>x!==name));
          chips();
          prompt.focus();
        };
        attached.append(remove);
      }
    }
    function reset(next) {
      close();
      listing = null;
      key = next;
      chips();
    }
    function controls(disabled) {
      attach.disabled = help.disabled = disabled;
      if (locked===disabled) return;
      locked = disabled;
      if (locked) close();
      chips();
    }
    function input(text,caret = text.length) {
      prompt.focus();
      prompt.value = text;
      prompt.setSelectionRange(caret,caret);
      prompt.dispatchEvent(new Event('input'));
    }
    function insertMention() {
      if (!scope().projectId) { notice('Choisissez un projet avant de joindre un fichier.'); return; }
      const at = prompt.selectionStart;
      const left = prompt.value.slice(0,at);
      const token = (left && !/\s$/.test(left) ? ' ' : '')+'@';
      input(left+token+prompt.value.slice(prompt.selectionEnd),at+token.length);
    }
    function picker(id) {
      const node = $(id);
      if (node.disabled) return notice('Ce réglage est indisponible pour le moment.');
      node.focus();
      try { node.showPicker(); } catch { /* Sélection possible au clavier. */ }
    }
    function command(name,rest) {
      close();
      if (addresses().length && ['plan','review','auto','equipe','agents','mcp','skills','hooks','automations'].includes(name)) {
        notice('Commande indisponible dans ce fil. Utilisez @Coordination pour demander un plan ou une revue en lecture seule.');
        return false;
      }
      if (skills().some(skill=>skill.name===name)) return input('/'+name+' '+rest);
      input(rest);
      if (name==='plan' || name==='review') { mode(name); return; }
      if (name==='auto') {
        if ($('chatAccess').disabled || $('chatAccess').querySelector('[value="mission"]').disabled) {
          notice('Terminez la discussion en cours et videz la file avant de lancer une mission.');
          return;
        }
        mode('mission');
        return;
      }
      if (['diff','undo','rewind','checkpoints'].includes(name)) return revisions.open();
      if (name==='fork' || name==='retry') return branches.prepare(name==='fork'?'after':'retry');
      if (['memory','context','compact','git','checks'].includes(name)) return workspace.open(name);
      if (name==='equipe') {
        if (studio.activateAuto()) {
          notice('Équipe auto · Les fichiers sans conflit seront intégrés au projet après sauvegarde.');
          return true;
        }
        notice('Sélectionnez un projet hors Duo, Plan et Revue et retirez les outils MCP avant de lancer l’équipe.');
        return false;
      }
      if (['mcp','agents','automations','skills','hooks'].includes(name)) return studio.open(name);
      if (name==='mention') {
        if (rest && !/\s/.test(rest)) return input('@'+rest);
        return insertMention();
      }
      if (name==='new') return $('newChat').click();
      if (name==='resume') { $('chatSearch').focus(); $('chatSearch').select(); return; }
      if (name==='model') return picker('chatModel');
      if (name==='effort') return picker('chatEffort');
      if (name==='permissions') return picker('chatAccess');
      if (name==='usage') {
        if ($('chatUsage').hidden) return notice('Les limites sont disponibles avec un abonnement.');
        $('chatUsageRefresh').click();
        return;
      }
      if (name==='status') {
        const text = id=>$(id).selectedOptions[0]?.textContent;
        notice([$('chatIdentity').textContent,$('chatFolder').title || 'Aucun projet',text('chatModel'),text('chatEffort'),text('chatAccess')].join(' · '));
        return;
      }
      if (name==='help') showCommands('',false);
    }
    function select(i) {
      index = i;
      const nodes = list.querySelectorAll('[role=option]');
      for (const [j,node] of nodes.entries()) node.setAttribute('aria-selected',String(i===j));
      if (nodes[i]) {
        prompt.setAttribute('aria-activedescendant',nodes[i].id);
        nodes[i].scrollIntoView({block:'nearest'});
      }
    }
    function choose(i) {
      const choice = items[i];
      if (!choice || locked || !trigger) return;
      if (trigger.type==='command') return command(choice.value,trigger.typed?'':prompt.value);
      if (choice.address) {
        const {start,end}=trigger;
        const value=choice.title+' ';
        close();
        return input(prompt.value.slice(0,start)+value+prompt.value.slice(end),start+value.length);
      }
      if (files().length>=8) {close(); notice('Vous pouvez joindre jusqu’à 8 fichiers.');return;}
      drafts.set(key,[...files(),choice.value]);
      const {start,end} = trigger;
      close();
      chips();
      input(prompt.value.slice(0,start)+prompt.value.slice(end),start);
    }
    function display(choices,title,empty) {
      items = choices;
      list.hidden = false;
      list.replaceChildren(el('strong',title));
      if (!choices.length) list.append(el('p',empty));
      choices.forEach(({title,hint},i)=>{
        const option = document.createElement('div');
        option.setAttribute('role','option');
        option.id = 'chatSuggestion-'+i;
        option.append(el('code',title),el('span',hint));
        option.title = title;
        option.onmousedown = e=>e.preventDefault();
        option.onclick = ()=>choose(i);
        list.append(option);
      });
      select(0);
      list.scrollTop = 0;
    }
    function showCommands(filter,typed) {
      trigger = {type:'command',typed};
      const custom=skills().map(s=>[s.name,'Skill · '+(s.description || 'Consigne personnalisée')]);
      const found = [...commands,...custom].filter(([name])=>name.startsWith(filter.toLowerCase()))
        .map(([value,hint])=>({value,title:'/'+value,hint}));
      display(found,'Commandes du chat','Commande inconnue. Tapez / pour voir les raccourcis.');
    }
    async function suggest() {
      close();
      if (locked || prompt.selectionStart!==prompt.selectionEnd) return;
      const end = prompt.selectionStart, left = prompt.value.slice(0,end);
      if (/^\/[a-z0-9_-]*$/i.test(prompt.value)) return showCommands(prompt.value.slice(1),true);
      const mention = left.match(/(?:^|\s)@([^@\s]*)$/);
      if (!mention) return;
      const query = mention[1].toLowerCase();
      const recipients=addresses().filter(a=>!a.paused && a.title.toLowerCase().startsWith('@'+query))
        .map(a=>({...a,address:true}));
      const {owner,projectId,source} = scope();
      if (!projectId) return display([],'Fichiers du projet','Sélectionnez un dossier dans le chat.');
      const current = serial;
      trigger = {type:'file',start:end-mention[1].length-1,end};
      if (!listing || Date.now()-listing.at>10000) {
        listing = {at:Date.now(),result:chat.files(owner,projectId,source).catch(()=>null)};
      }
      display(recipients,recipients.length?'Équipe et fichiers':'Fichiers du projet','Recherche en cours…');
      const result = await listing.result;
      if (current!==serial || locked) return;
      if (!result?.ok) { listing=null; return display(recipients,recipients.length?'Équipe':'Fichiers du projet',problem(result?.error || 'storage')); }
      const found = result.names.filter(name=>name.toLowerCase().includes(query) && !files().includes(name));
      const sorted = found.sort((a,b)=>a.length-b.length || a.localeCompare(b,'fr'));
      display([...recipients,...sorted.slice(0,40).map(value=>({value,title:value,hint:'Joindre'}))],
        (recipients.length?'Équipe et fichiers · ':'Fichiers du projet · ')+found.length+(result.capped?' · liste partielle':'')+' · 192 Ko au total',
        'Aucun autre fichier correspondant.');
    }
    function keydown(event) {
      if (event.isComposing || list.hidden) return false;
      if (event.key==='Escape') {
        event.preventDefault();
        event.stopPropagation();
        close();
        return true;
      }
      if (!items.length || event.shiftKey || !['Enter','Tab','ArrowUp','ArrowDown'].includes(event.key)) return false;
      event.preventDefault();
      if (['Tab','Enter'].includes(event.key)) choose(index);
      else select((index+(event.key==='ArrowDown'?1:-1)+items.length)%items.length);
      return true;
    }
    function selectedSkill(text=prompt.value) {
      const match=text.match(/^\/([a-z][a-z0-9_-]*)(?:\s|$)/i);
      return match && skills().find(s=>s.name===match[1].toLowerCase());
    }
    function beforeSend() {
      close();
      if (selectedSkill()) return true;
      const match = prompt.value.match(/^\/([a-z][a-z0-9_-]*)(?:\s+([\s\S]*))?$/i);
      if (!match) return true;
      const name = match[1].toLowerCase(), rest = match[2] || '';
      if (!commands.some(([value])=>value===name)) {
        notice('Commande inconnue. Tapez / pour voir les commandes disponibles.');
        return false;
      }
      const activated=command(name,rest);
      if (activated===false) return false;
      return !!rest.trim() && (name==='plan' || name==='review' || name==='equipe' && activated===true);
    }
    attach.onclick = insertMention;
    help.onclick = ()=>{ close();prompt.focus();showCommands('',false); };
    prompt.addEventListener('blur',close);
    prompt.addEventListener('click',suggest);
    prompt.addEventListener('keyup',event=>{
      if (['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) suggest();
    });
    return {reset,controls,suggest,keydown,beforeSend,selectedSkill,files,clear:owner=>drafts.delete(owner)};
  }
  OVCR.chatComposer = {init,activity};
})();
