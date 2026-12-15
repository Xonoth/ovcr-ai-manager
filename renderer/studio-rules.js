// Éditeur commun aux deux profils. Le contenu importé reste du texte.
(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const el=(tag,text,cls='')=>{
    const node=document.createElement(tag);
    node.className=cls;
    node.textContent=text;
    return node;
  };
  const button=(label,fn)=>{
    const b=el('button',label,'btn-sm');
    b.type='button';
    b.onclick=fn;
    return b;
  };
  const providers={both:'Codex et Claude Code',codex:'Codex',claude:'Claude Code'};
  const events={changed:'Après modification de fichiers',before:'Avant la demande',success:'Après réussite',failure:'Après échec',commit:'Avant un commit'};
  const descriptions={
    changed:'Une fois par demande, après les changements de texte détectés et avant les vérifications. Par exemple pour formater les fichiers.',
    before:'Exécuté avant le premier appel de l’agent. Un échec bloque cet appel.',
    success:'Après la réponse finale et les éventuelles vérifications réussies.',
    failure:'Après une erreur de l’agent ou des vérifications. Les annulations ne déclenchent pas ce Hook.',
    commit:'Avant un commit depuis le panneau Git. Un échec ou un changement du dépôt bloque le commit.'
  };
  function report(area,reports,problem) {
    if (!area || !reports?.length) return;
    const entries=reports.map((item,i)=>{
      const row=document.createElement('details');
      row.open=!!area.children[i]?.open;
      const active=item.status==='running',ok=item.status==='ok';
      const state=active?'En cours…':ok?'Réussi':problem(item.status);
      const time=item.ms===undefined?'':' · '+(item.ms/1000).toFixed(1)+' s';
      row.append(el('summary','Hook · '+item.name+' · '+state+time,ok?'ok':active?'':'error'),
        el('pre',events[item.event]+'\n'+item.label+(item.code!=null?' · code '+item.code:'')+(item.log?'\n\n'+item.log:'')));
      return row;
    });
    area.replaceChildren(...entries);
  }
  function parseMarkdown(value,filename) {
    const raw=value.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n');
    const header=raw.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
    if (raw.startsWith('---\n') && !header) throw new Error();
    const meta={};
    for (const line of (header?.[1] || '').split('\n')) {
      const pair=line.match(/^(name|description):\s*(.*?)\s*$/);
      if (!pair) continue;
      const v=pair[2];
      meta[pair[1]]=v.startsWith('"')?JSON.parse(v):v.replace(/^'(.*)'$/,'$1').replace(/^[>|][-+]?$/,'');
    }
    const text=raw.slice(header?.[0].length || 0).trim();
    if (!text || text.length>12000 || text.includes('\0')) throw new Error();
    return {text,name:meta.name || (/^skill\.md$/i.test(filename)?'':filename.replace(/\.md$/i,'').toLowerCase()),
      description:meta.description || ''};
  }
  function init({chat,problem,dialog,skillCatalog,useSkill}) {
    const list=$('ruleList'),form=$('ruleForm'),title=$('ruleTitle'),help=$('ruleHelp');
    const name=$('ruleName'),tool=$('ruleTool'),scope=$('ruleScope'),enabled=$('ruleEnabled');
    const description=$('skillDescription'),text=$('skillText'),event=$('hookEvent'),runner=$('hookRunner');
    const script=$('hookScript'),file=$('hookFile'),input=$('ruleFile');
    let current,hook,data,editing,busy=false,dirty=false,serial=0;
    for (const [value,label] of Object.entries(events)) event.add(new Option(label,value));
    function status(message='',error=false) {
      const area=$('ruleStatus');
      area.classList.toggle('code-error',error);
      area.textContent=message;
      area.hidden=!message;
    }
    function leave() {
      if (busy) return false;
      if (dirty && !window.confirm('Abandonner les changements de cette règle ?')) return false;
      dirty=false;
      return true;
    }
    function reset() {
      editing=null;
      dirty=false;
      form.hidden=true;
      list.hidden=false;
      $('ruleImport').hidden=hook;
      $('ruleNew').hidden=false;
      title.textContent=hook?'Hooks du projet':'Skills personnalisées';
      help.textContent=hook?(data.duo?'Gérez les Hooks depuis le projet d’origine, hors Duo.':!data.dir?'Choisissez un projet dans le chat pour créer un Hook.':
        'Scripts locaux pour les demandes en écriture et les commits. Vérifiez la commande avant de confirmer. '+data.dir):
        'Utilisez /nom dans le chat. Les Skills actives du projet ont priorité sur les globales pour le même outil.';
      $('ruleNew').textContent=hook?'+ Nouveau Hook':'+ Nouvelle Skill';
      $('ruleNew').disabled=hook && (!data.dir || data.duo);
    }
    function update() {
      const npm=runner.value==='npm';
      $('hookNpmLabel').hidden=!npm;
      $('hookNodeLabel').hidden=npm;
      script.required=hook && npm;
      file.required=hook && !npm;
      text.required=!hook;
      $('hookHint').textContent=descriptions[event.value]+' Durée maximale d’une minute. Le script s’exécute avec vos droits Windows.';
      $('skillExample').textContent='Exemple · /'+(name.value || 'design')+' la page d’accueil';
    }
    function edit(entry,imported) {
      editing=entry || null;
      form.reset();
      status();
      dirty=!!imported;
      title.textContent=(entry?'Modifier':'Créer')+(hook?' un Hook':' une Skill');
      help.textContent=hook?'Cette règle est liée au dossier du projet. Les sorties seront visibles dans le journal local.':
        'Les instructions sont envoyées uniquement lorsque vous utilisez la commande. Évitez les secrets.';
      form.hidden=false;
      list.hidden=$('ruleImport').hidden=$('ruleNew').hidden=true;
      $('skillFields').hidden=$('ruleScopeLabel').hidden=hook;
      $('hookFields').hidden=!hook;
      $('ruleNameLabel').textContent=hook?'Nom du Hook':'Commande sans /';
      name.placeholder=hook?'Vérifier le style':'design';
      name.maxLength=hook?60:40;
      name.value=entry?.name || imported?.name || '';
      tool.value=entry?.tool || 'both';
      scope.options[0].disabled=!data.dir;
      scope.value=entry?.global || !data.dir?'global':'project';
      scope.disabled=!!entry;
      enabled.checked=entry?.enabled ?? true;
      if (hook) {
        const choices=data.scripts.map(id=>new Option('npm run '+id,id));
        if (entry?.runner==='npm' && !data.scripts.includes(entry.command)) choices.push(new Option(entry.command+' · absent',''));
        script.replaceChildren(...choices);
        runner.options[0].disabled=!choices.length;
        runner.value=entry?.runner || (choices.length?'npm':'node');
        if (entry?.runner==='npm') script.value=entry.command;
        if (entry?.runner==='node') file.value=entry.command;
        event.value=entry?.event || 'changed';
      } else {
        description.value=entry?.description || imported?.description || '';
        text.value=entry?.text || imported?.text || '';
      }
      update();
      name.focus();
    }
    async function request(change,message) {
      if (busy) return;
      const n=++serial;
      busy=true;dialog.inert=true;
      status('Chargement…');
      try {
        const {id,projectId}=current.p;
        const result=await chat.rules(id,projectId,change);
        if (serial!==n) return;
        if (!result?.ok) return status(problem(result?.error),true);
        data=result;
        skillCatalog(id,projectId,data.catalog);
        reset();
        draw();
        status(message);
      } catch {status('Impossible de lire ou d’enregistrer ces règles.',true);}
      finally {busy=false;dialog.inert=false;}
    }
    function payload(action,entry) {
      return {action,kind:hook?'hook':'skill',global:!hook && (entry?entry.global:scope.value==='global'),
        ...(entry?{id:entry.id,version:entry.version}:{})};
    }
    function draw() {
      const entries=hook?data.hooks:data.skills;
      list.replaceChildren();
      if (!entries.length && !$('ruleNew').disabled) {
        const empty=el('div','','rule-card');
        empty.append(el('strong',hook?'Aucun Hook configuré':'Commencer avec une Skill'),
          el('p',hook?'Automatisez vos contrôles avec un script npm ou un fichier JavaScript du projet.':
            'Créez une commande ou adaptez un exemple avant de l’enregistrer.'));
        if (!hook) {
          const examples=el('div','','code-row');
          for (const [id,label,body] of [
            ['design','Améliorer une interface','Examine $ARGUMENTS. Vérifie la hiérarchie visuelle, le contraste, les états interactifs et le rendu mobile. Propose des améliorations cohérentes avec le design existant.'],
            ['debug','Reproduire et corriger un bug','Reproduis ce problème, isole sa cause, puis ajoute un test de régression et propose une correction minimale.\n\n$ARGUMENTS'],
            ['documentation','Documenter une fonctionnalité','Documente $ARGUMENTS pour une personne qui découvre le projet. Inclus les prérequis, un exemple vérifiable et les erreurs courantes.']
          ]) examples.append(button('/'+id,()=>edit(null,{name:id,description:label,text:body})));
          empty.append(examples);
        }
        list.append(empty);
      }
      for (const entry of entries) {
        const card=el('article','','rule-card'),head=el('div','','code-row rule-top'),actions=el('div','','code-row');
        head.append(el('strong',(hook?'':'/')+entry.name),el('span',providers[entry.tool],'rule-badge'));
        if (!hook) head.append(el('span',entry.global?'Global':'Projet','rule-badge'));
        head.append(el('span',entry.enabled?'Actif':'En pause','rule-badge'+(entry.enabled?' active':'')));
        card.append(head);
        if (hook) {
          const label=el('p',events[entry.event]+' · ');
          label.append(el('code',(entry.runner==='node'?'node ./':'npm run ')+entry.command));
          card.append(label);
        } else {
          const view=el('details','');
          view.append(el('summary','Voir les instructions'),el('pre',entry.text));
          if (entry.description) card.append(el('p',entry.description));
          card.append(view);
          if (data.catalog.some(s=>s.version===entry.version)) actions.append(button('Utiliser',()=>{
            dialog.close();
            useSkill(entry.name);
          }));
          actions.append(button('Copier SKILL.md',async()=>{
            try {
              await navigator.clipboard.writeText(['---','name: '+entry.name,'description: '+JSON.stringify(entry.description),'---','',entry.text].join('\n'));
              status('Markdown copié.');
            } catch {status('Presse-papiers inaccessible.',true);}
          }));
        }
        actions.append(button('Modifier',()=>edit(entry)),
          button(entry.enabled?'Suspendre':'Activer',()=>request(payload('toggle',entry),entry.enabled?'Règle suspendue.':'Règle active.')),
          button('Supprimer',()=>{
            if (window.confirm('Supprimer « '+entry.name+' » pour tous les profils concernés ?')) request(payload('remove',entry),'Règle supprimée.');
          }));
        card.append(actions);
        list.append(card);
      }
    }
    form.oninput=()=>{dirty=true;update();};
    form.onsubmit=e=>{
      e.preventDefault();
      const value={tool:tool.value,name:name.value.trim(),enabled:enabled.checked};
      if (hook) Object.assign(value,{event:event.value,runner:runner.value,command:runner.value==='npm'?script.value:file.value.trim()});
      else Object.assign(value,{name:value.name.replace(/^\//,'').toLowerCase(),text:text.value.trim(),description:description.value.trim()});
      request({...payload('save',editing),value},hook?'Hook enregistré.':'Skill enregistrée.');
    };
    $('skillArg').onclick=()=>{
      text.setRangeText('$ARGUMENTS',text.selectionStart,text.selectionEnd,'end');
      dirty=true;
      text.focus();
    };
    $('ruleNew').onclick=()=>edit();
    $('ruleCancel').onclick=()=>{reset();status();};
    $('ruleImport').onclick=()=>{input.value='';input.click();};
    input.onchange=async()=>{
      const f=input.files[0],ticket=serial;
      if (!f) return;
      try {
        if (f.size>64000 || !/\.md$/i.test(f.name)) throw new Error();
        const draft=parseMarkdown(await f.text(),f.name);
        if (ticket!==serial || !dialog.open || hook || !form.hidden) return;
        edit(null,draft);
        status('Vérifiez les instructions importées. Seuls le nom, la description simple et le corps Markdown sont repris.');
      } catch {status('Fichier Markdown invalide ou trop long. Limite de 12 000 caractères pour les instructions.',true);}
    };
    dialog.addEventListener('close',()=>{
      if (dialog.open) return; // Réouverture avant la livraison de l’événement précédent.
      serial++;
      data=editing=current=null;
      dirty=false;form.reset();input.value='';list.replaceChildren();
    });
    function show(owner,type) {
      current=owner;
      hook=type==='hooks';
      form.hidden=true;
      list.replaceChildren();
      $('ruleNew').disabled=true;
      $('ruleImport').hidden=true;
      title.textContent=help.textContent='';
      request();
    }
    return {show,leave};
  }
  OVCR.studioRules={init,report};
})();
