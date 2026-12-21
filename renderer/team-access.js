(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const el=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;return node;};
  const empty=()=>({project:false,attachments:false,hooks:null,checks:null,studio:null,programs:[],scripts:[],once:[],keep:[]});
  function summary(value) {
    return [value.project?'Projet':'',value.attachments?'Pièces jointes':'',value.hooks?'Hooks':'',
      value.checks?'Vérifications':'',value.studio?'Scène Blender':'',
      value.programs.length?value.programs.length+' logiciel'+(value.programs.length>1?'s':''):'',
      value.scripts.length || value.keep.length?'Scripts':'',value.once.length?value.once.length+' pour un tour':'']
      .filter(Boolean).join(' · ') || 'Confirmation à la demande';
  }
  function current(squad) {
    const value=empty();
    value.project=!!squad.projectEdits;
    value.attachments=!!squad.attachments;
    value.hooks=squad.hooks || null;
    value.checks=squad.checks || null;
    value.studio=squad.studio?.active?'active':squad.studio?.saved?'keep':null;
    value.programs=(squad.granted || []).map(e=>e.key);
    for (const item of squad.scripts || []) if (!item.included) {
      if (item.grants.some(g=>g.active && !g.path)) value.scripts.push(item.key);
      else if (item.grants.some(g=>g.active)) value.keep.push(item.key);
    }
    return value;
  }
  const dialog=$('accessDialog'),apply=$('accessApply'),reset=$('accessReset'),list=$('accessList');
  const runner=$('accessRunner'),retries=$('accessRetries'),reviewer=$('accessReviewer');
  const checks=$('accessChecks'),hooks=$('accessHooks'),attachments=$('accessAttachments');
  let tools,context,draft,scene,version=0,loading=false,dirty=false;
  let openedFromOverview=null;
  function notice(message='') {
    $('accessNotice').hidden=!message;
    $('accessNotice').textContent=message;
  }
  function read() {
    const value=empty();
    value.project=$('accessProject').checked;
    value.attachments=attachments.checked;
    value.hooks=hooks.checked?hooks.dataset.key:null;
    if (checks.checked) value.checks={runner:runner.value,retries:Number(retries.value),reviewer:reviewer.value,
      key:runner.selectedOptions[0]?.dataset.key || ''};
    value.studio=$('accessStudio').checked && scene?scene.token:$('accessKeep').checked?'keep':null;
    for (const select of list.querySelectorAll('select')) if (select.value) value[select.value].push(select.dataset.key);
    return value;
  }
  function reflect() {
    $('accessCheckOptions').hidden=!checks.checked;
    retries.disabled=!runner.value;
    if (!runner.value) retries.value='0';
    const missing=checks.checked && !runner.value && !reviewer.value;
    $('accessCheckHint').textContent=missing?'Choisissez une commande ou un profil de revue.':
      [runner.value?'Les tests exécutent le code du projet avec vos droits Windows.':'',
        Number(retries.value)?'Le coordinateur reçoit les journaux et peut corriger directement le projet.':'',
        reviewer.value?'Le profil de revue reçoit les différences de texte et utilise son abonnement.':''].filter(Boolean).join(' ');
    $('accessProjectHint').hidden=$('accessProject').checked || !(attachments.checked || checks.checked || hooks.checked);
    apply.disabled=loading || !!context?.locked || missing;
  }
  function setLoading(flag) {
    loading=flag;
    reflect();
    reset.disabled=flag;
    $('accessChoices').disabled=flag || !!context?.locked;
    $('accessClose').disabled=flag;
    $('accessFine').disabled=$('accessOverview').disabled=flag;
  }
  function paintExtras(catalog) {
    attachments.checked=draft.attachments;
    const active=catalog.hooks;
    hooks.dataset.key=active.key || '';
    hooks.disabled=!active.key;
    hooks.checked=!!active.key && active.key===draft.hooks;
    $('accessHookNames').textContent=active.error?'Script modifié ou indisponible. Vérifiez-le dans l’onglet Hooks.':
      active.key?active.names.join(' · ')+' — Exécution avec vos droits Windows. Tout changement nécessite un nouvel accord.':
        'Aucun hook de chat actif. Configurez-les dans l’onglet Hooks du projet.';
    runner.replaceChildren(new Option('Aucun test',''));
    for (const command of catalog.commands) {
      const option=new Option(command.label,command.id);
      option.dataset.key=command.key;
      runner.add(option);
    }
    reviewer.replaceChildren(new Option('Sans revue',''),
      ...catalog.profiles.map(o=>new Option(o.label+(o.busy?' · occupé':''),o.id)));
    const config=draft.checks;
    const matches=config && (!config.runner || catalog.commands.some(c=>c.id===config.runner && c.key===config.key)) &&
      (!config.reviewer || catalog.profiles.some(p=>p.id===config.reviewer));
    checks.checked=!!matches;
    checks.disabled=!catalog.commands.length && !catalog.profiles.length;
    runner.value=matches?config.runner:'';
    reviewer.value=matches?config.reviewer:'';
    retries.value=matches?String(config.retries):'0';
    if (draft.hooks && !hooks.checked || config && !matches) {
      notice('Les hooks ou les vérifications ont changé. Vérifiez les options décochées avant de valider.');
    }
  }
  function paint(items,link,catalog) {
    const {squad}=context;
    const editing=!!squad;
    const saved=squad?.studio?.saved;
    scene=link.scene;
    $('accessProject').checked=draft.project;
    paintExtras(catalog);
    $('accessStudio').disabled=!scene;
    $('accessStudio').checked=!!scene && (draft.studio===scene.token || draft.studio==='active' && squad?.studio?.token===scene.token);
    $('accessScene').textContent=scene?scene.label+' · Création, modification, rendus et exports.'+
      (scene.temporary?' Accord limité à cette connexion.':'') : link.linked?'Liaison privée ou en attente. Activez le partage avec les agents.':
      'Connectez une scène partagée pour autoriser les modifications.';
    $('accessConnect').textContent=link.linked?'Ouvrir Studio':'Relier Blender';
    const keep=!!saved && (!scene || squad.studio.token!==scene.token || !squad.studio.active);
    $('accessSaved').hidden=!keep;
    $('accessKeepLabel').textContent=keep?'Conserver l’accord enregistré pour '+saved:'';
    $('accessKeep').checked=keep && ['active','keep'].includes(draft.studio);
    list.replaceChildren();
    const available=items.filter(e=>e.shared && e.available);
    for (const item of available) {
      const row=el('div',''),name=el('div',''),select=el('select','');
      row.className='access-program';
      name.append(el('strong',item.label+(item.kind==='git'?' · lecture seule':'')),el('small',item.file));
      select.dataset.key=item.key;
      select.setAttribute('aria-label','Accès à '+item.label+' · '+item.file);
      select.add(new Option('Sur demande',''));
      if (!editing) select.add(new Option('Premier tour seulement','once'));
      if (squad?.scripts?.some(e=>e.key===item.key && e.grants.some(g=>g.active && g.path))) select.add(new Option('Scripts sélectionnés','keep'));
      const scripts=['blender','python','node'].includes(item.kind);
      if (scripts) select.add(new Option('Scripts seuls','scripts'));
      select.add(new Option(scripts?'Logiciel et scripts':'Logiciel pour le fil','programs'));
      select.value=['programs','scripts','once','keep'].find(k=>draft[k].includes(item.key)) || '';
      select.onchange=()=>select.classList.toggle('chosen',!!select.value);
      select.onchange();
      row.append(name,select);list.append(row);
    }
    if (!available.length) list.append(el('small','Aucun logiciel partagé disponible. Ouvrez « Gérer les logiciels » pour en ajouter.'));
    if (items.some(e=>e.shared && !e.available) ||
        ['programs','scripts','once','keep'].some(k=>draft[k].some(key=>!available.some(e=>e.key===key)))) {
      notice('Une installation est indisponible ou a changé. Vérifiez la liste avant de valider. Les accords absents de la sélection seront retirés.');
    }
    if (draft.studio && draft.studio!=='active' && draft.studio!=='keep' && draft.studio!==scene?.token) notice('La liaison Blender a changé. Vérifiez la scène et sélectionnez-la à nouveau.');
  }
  async function reload() {
    const ticket=++version;
    const {p}=context;
    setLoading(true);
    notice('Vérification des installations et de la scène…');
    try {
      const [software,blender,catalog]=await Promise.all([tools.api.code.software(p.id,p.projectId,{action:'status'}),
        tools.api.code.blender(p.id,p.projectId,{action:'access'}),tools.api.chat.checks(p.id,p.projectId,true)]);
      if (ticket!==version || !dialog.open) return;
      if (!software.ok || !blender.ok || !catalog.ok) throw Error();
      notice();
      paint(software.items,blender,catalog);
      setLoading(false);
    } catch {
      if (ticket!==version) return;
      setLoading(false);
      apply.disabled=true;
      $('accessChoices').disabled=true;
      notice('Vérification impossible. Fermez puis rouvrez le panneau depuis le projet de l’équipe.');
    }
  }
  function open(options) {
    if (dialog.open || !options?.p?.projectId) return;
    context=options;
    const editing=!!options.squad;
    $('accessViews').hidden=!editing;
    switchView(false);
    draft=editing?current(options.squad):options.draft || empty();
    $('accessContext').textContent=options.p.name+' · '+options.dir;
    $('accessScope').textContent=options.locked?'Pendant le travail, vous pouvez retirer les accords du fil. Une commande déjà lancée peut se terminer.':
      'Les choix s’appliquent à tous les membres du fil. '+(editing?'Vérifiez le récapitulatif Windows avant de confirmer.':'Vous confirmerez les choix à la création de l’équipe.')+
      ' Les options non cochées restent sur demande.';
    hooks.checked=checks.checked=attachments.checked=false;
    $('accessStudio').checked=$('accessProject').checked=$('accessKeep').checked=false;
    $('accessSaved').hidden=true;
    $('accessScene').textContent='';
    list.replaceChildren();
    apply.textContent=editing?'Appliquer au fil':'Garder ces choix';
    apply.hidden=!!options.locked;
    reset.textContent=editing?'Tout révoquer':'Tout remettre sur demande';
    dialog.showModal();
    reload();
  }
  async function submit(value) {
    if (!context || loading) return;
    const ticket=version;
    setLoading(true);
    try {
      const error=await context.submit(value);
      if (ticket!==version) return;
      if (!error) dialog.close();
      else notice(error);
    } catch {notice('Enregistrement impossible. Vérifiez les autorisations du fil.');}
    finally {if (ticket===version) setLoading(false);}
  }
  function switchView(fine) {
    openedFromOverview=null;
    dirty=false;
    $('accessOverview').setAttribute('aria-pressed',String(!fine));
    $('accessFine').setAttribute('aria-pressed',String(fine));
    $('teamDetail').hidden=!fine;
    $('accessChoices').hidden=$('accessScope').hidden=fine;
    $('accessApply').hidden=fine || !!context?.locked;
    $('accessClose').textContent=fine?'Fermer':'Annuler';
    $('accessBody').scrollTop=0;
    $('accessFineStatus').textContent='Les changements individuels sont appliqués dès leur validation.';
    notice();
  }
  $('accessChoices').onchange=()=>{dirty=true;reflect();};
  $('accessFine').onclick=()=>{
    if (!$('teamDetail').hidden || dirty && !window.confirm('Abandonner les changements non appliqués de la vue d’ensemble ?')) return;
    switchView(true);
  };
  $('accessOverview').onclick=()=>{
    if ($('teamDetail').hidden || !context.latest?.()) return;
    context.squad=context.latest();
    draft=current(context.squad);
    switchView(false);
    reload();
  };
  $('accessStudio').onchange=()=>{if ($('accessStudio').checked) $('accessKeep').checked=false;};
  $('accessKeep').onchange=()=>{if ($('accessKeep').checked) $('accessStudio').checked=false;};
  $('accessClose').onclick=()=>dialog.close();
  apply.onclick=()=>submit(read());
  reset.onclick=()=>{
    if (context.squad) {
      if (window.confirm('Retirer tous les accords du fil, y compris les pièces jointes, hooks et vérifications ? Les opérations en cours peuvent se terminer.')) submit(false);
    } else {
      draft=empty();
      reload();
    }
  };
  $('accessCatalog').onclick=()=>{
    draft=read();
    tools.open({p:context.p,dir:context.dir,onSaved:context.catalogChanged});
    if ($('softwareDialog').open) openedFromOverview=$('softwareDialog');
  };
  $('accessConnect').onclick=()=>{
    draft=read();
    tools.showStudio(context.p,context.dir);
    if ($('blendDialog').open) openedFromOverview=$('blendDialog');
  };
  for (const id of ['softwareDialog','blendDialog']) $(id).addEventListener('close',event=>{
    // Un close issu des réglages individuels peut arriver pendant l’enregistrement
    // de la vue d’ensemble. Seul le panneau ouvert depuis cette vue doit la relire.
    if (event.target!==openedFromOverview || event.target.open) return;
    openedFromOverview=null;
    if (context && dialog.open && !loading && $('teamDetail').hidden) reload();
  });
  dialog.oncancel=e=>{if (loading) e.preventDefault();};
  dialog.onclose=()=>{
    // Une réouverture peut précéder la livraison du close précédent.
    if (dialog.open) return;
    version++;
    openedFromOverview=null;
    context=draft=scene=null;
    list.replaceChildren();
    $('teamDetail').hidden=true;
  };
  OVCR.teamAccess={open,empty,summary,current,bind:value=>{tools=value;}};
})();
