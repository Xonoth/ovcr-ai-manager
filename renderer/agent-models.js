// Chaque catalogue vient du CLI du profil concerné, en mode abonnement.
(function(){
  'use strict';
  const levels={none:'Aucun',minimal:'Minimal',low:'Faible',medium:'Moyen',high:'Élevé',xhigh:'Très élevé',max:'Maximal'};
  const describe=choice=>'Modèle · '+(choice.modelLabel || choice.model || 'Auto')+
    '  /  Raisonnement · '+(levels[choice.effort] || 'Auto');
  function picker(chat,profile,initial={}) {
    const row=document.createElement('div'),model=document.createElement('select'),effort=document.createElement('select');
    row.className='agent-models';
    row.dataset.owner=profile.id;
    row.append(model,effort);
    for (const [select,name] of [[model,'Modèle'],[effort,'Raisonnement']]) {
      select.setAttribute('aria-label',name+' de '+profile.name);
      select.add(new Option(name+' · Auto',''));
      select.disabled=true;
      select.title='Chargement des modèles…';
    }
    const value=()=>({model:model.value,effort:effort.value});
    chat.models(profile.id,'subscription').then(result=>{
      if (!row.isConnected) return;
      const options=result?.ok?result.options:[];
      for (const item of options) model.add(new Option(item.label,item.id));
      if (options.some(m=>m.id===initial.model)) model.value=initial.model;
      model.disabled=!options.length;
      function refresh(requested) {
        const selected=options.find(m=>m.id===model.value);
        const choices=(selected?selected.efforts:result?.autoEfforts) || [];
        effort.replaceChildren(new Option('Raisonnement · Auto',''));
        for (const level of choices) effort.add(new Option('Raisonnement · '+levels[level],level));
        if (choices.includes(requested)) effort.value=requested;
        effort.disabled=!choices.length;
        model.title=selected?.label || (options.length?'Modèle par défaut du profil':'Catalogue indisponible. Modèle automatique.');
        effort.title=choices.length?effort.selectedOptions[0].textContent:'Aucun niveau réglable annoncé pour ce modèle.';
      }
      refresh(model.value===(initial.model || '')?initial.effort:'');
      model.onchange=()=>refresh(effort.value);
      effort.onchange=()=>{effort.title=effort.selectedOptions[0].textContent;};
    }).catch(()=>{model.title=effort.title='Catalogue indisponible. Sélection automatique.';});
    return {row,value};
  }
  OVCR.agentModels={picker,levels,describe};
})();
