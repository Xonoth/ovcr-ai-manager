(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  function el(tag,cls,text='') {
    const node=document.createElement(tag);
    node.className=cls;
    node.textContent=text;
    return node;
  }
  function init({api,problem,notice,where}) {
    const showStudio=OVCR.blenderStudio.init(api.code,problem);
    $('softwareBlender').onclick=()=>showStudio(target,$('softwareProject').textContent);
    $('teamBlender').onclick=()=>{
      const {p,dir}=where();
      if (p && dir) showStudio(p,dir);
    };
    const dialog=$('softwareDialog'),list=$('softwareList'),save=$('softwareSave'),info=$('softwareInfo');
    let target,items=[],ticket=0,onSaved;
    function summarize() {
      const active=items.filter(i=>i.enabled);
      $('softwareCount').textContent=active.length+' activés · '+active.filter(i=>i.shared).length+' partagés';
      save.disabled=active.length>12;
      info.textContent=save.disabled?'12 logiciels maximum par projet.':!items.length?'Aucun logiciel détecté. Ajoutez un exécutable.':
        'Blender fonctionne en arrière-plan avec un script Python ou une scène .blend. Les rendus et les journaux apparaissent dans le chat.';
    }
    function draw() {
      list.replaceChildren();
      for (const item of items) {
        const row=el('div','software-row');
        const label=el('label','software-label'),check=el('input','');
        check.type='checkbox';
        check.checked=item.enabled;
        const description=el('span','');
        description.append(el('strong','',item.label),el('small','',item.file));
        label.append(check,description);
        const sharing=el('label','software-sharing'),shared=el('input','');
        shared.type='checkbox';
        shared.checked=item.shared;
        shared.setAttribute('aria-label','Partager '+item.label+' avec les agents');
        sharing.append(shared,'Partager avec les agents');
        check.onchange=()=>{
          item.enabled=check.checked;
          if (!check.checked) shared.checked=item.shared=false;
          summarize();
        };
        shared.onchange=()=>{
          item.shared=shared.checked;
          if (shared.checked) check.checked=item.enabled=true;
          summarize();
        };
        row.append(label,sharing);
        list.append(row);
      }
      summarize();
    }
    async function request(change) {
      const seq=++ticket;
      dialog.inert=true;
      info.textContent=change.action==='save'?'Vérification des exécutables…':'Recherche des logiciels…';
      try {
        const result=await api.code.software(target.id,target.projectId,change);
        if (!dialog.open || ticket!==seq) return;
        if (!result.ok) {
          info.textContent=result.error==='cancelled'?'Opération annulée.':problem(result.error);
          return;
        }
        if (change.action==='save') {
          onSaved?.();
          dialog.close();
          return;
        }
        const previous=new Map(items.map(item=>[item.file,item]));
        items=result.items.map(item=>{
          const old=previous.get(item.file);
          return old?{...item,enabled:old.enabled,shared:old.shared}:item;
        });
        draw();
        if (change.action==='browse') list.scrollTop=list.scrollHeight;
      } catch { info.textContent='Impossible de charger les logiciels du projet.'; }
      finally {if (ticket===seq) dialog.inert=false;}
    }
    function open(context=where()) {
      if (dialog.open) return;
      if (!context?.p?.projectId || !context.dir) return notice('Choisissez un projet avant de configurer les logiciels.');
      target=context.p;
      onSaved=context.onSaved;
      $('softwareProject').textContent=context.dir;
      items=[];
      list.replaceChildren();
      save.disabled=true;
      dialog.showModal();
      request({action:'scan'});
    }
    $('studioSoftware').onclick=()=>open();
    $('softwareClose').onclick=()=>dialog.close();
    $('softwareScan').onclick=()=>request({action:'scan'});
    $('softwareAdd').onclick=()=>request({action:'browse'});
    save.onclick=()=>request({action:'save',items:items.filter(i=>i.enabled).map(({token,shared})=>({token,shared}))});
    dialog.oncancel=e=>{if (dialog.inert) e.preventDefault();};
    dialog.onclose=()=>{ticket++;items=[];target=onSaved=null;list.replaceChildren();$('softwareProject').textContent='';};
    function render(area,runs=[]) {
      const stamp=JSON.stringify(runs.map(r=>[r.actor,r.label,r.state,r.image,r.ms,r.error]));
      if (!area || area.dataset.stamp===stamp) return;
      area.dataset.stamp=stamp;
      area.replaceChildren();
      for (const run of runs) {
        const card=el('article','software-run');
        const state=run.state==='running'?'En cours…':run.state==='done'?'Terminé':'Échec';
        const header=el('div','code-row');
        header.append(el('strong','',run.label),el('span','',run.actor),el('small',run.state,state));
        card.append(header);
        if (run.scriptApproved) card.append(el('div','software-files',run.scriptApproved==='script'?'Ce script autorisé pour le fil':'Tous les scripts autorisés pour ce logiciel dans le fil'));
        else if (run.conversationApproved) card.append(el('div','software-files','Autorisé pour cette conversation'));
        else if (run.missionApproved) card.append(el('div','software-files','Accord unique de la mission'));
        const files=[run.file,run.model,run.image].filter(Boolean).join('  ·  ');
        if (files) card.append(el('div','software-files',files));
        if (run.thumb) {
          const preview=el('button','software-picture');
          preview.type='button';
          const img=el('img','');
          img.src=run.thumb;
          img.alt=run.image;
          preview.title='Agrandir le rendu';
          preview.append(img);
          preview.onclick=()=>{
            $('chatImageTitle').textContent=run.image;
            $('chatImageView').replaceChildren(img.cloneNode());
            $('chatImageDialog').showModal();
          };
          card.append(preview);
        }
        if (run.error) card.append(el('p','code-error',run.error));
        if (run.log) {
          const details=el('details','');
          details.append(el('summary','','Sortie du programme'),el('pre','',run.log));
          card.append(details);
        }
        area.append(card);
      }
    }
    OVCR.teamAccess.bind({api,open,showStudio});
    return {open,render};
  }
  OVCR.localSoftware={init};
})();
