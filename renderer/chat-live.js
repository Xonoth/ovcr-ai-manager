(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const el=(tag,text='',cls='')=>{
    const node=document.createElement(tag);
    node.textContent=text;
    node.className=cls;
    return node;
  };
  function observed(actions) {
    const labels={read:'Lecture',list:'Inventaire',search:'Recherche',write:'Écriture',edit:'Modification',delete:'Suppression',
      command:'Commande',mcp:'Outil MCP',web:'Recherche Web',agent:'Sous-agent',compact:'Résumé'};
    return (actions || []).filter(a=>Object.hasOwn(labels,a.kind)).map(a=>({
      text:labels[a.kind]+(a.file?' · '+a.file:''),state:a.state
    }));
  }
  function render(box,m) {
    const plan=!!m.tasks?.length;
    const rows=plan?m.tasks:observed(m.actions),directions=m.directions || [];
    const key=JSON.stringify([m.pending,rows,directions,m.live,plan]);
    if (box.liveKey===key) return;
    box.liveKey=key;
    const old=box.querySelector('details');
    box.replaceChildren();
    if (plan || rows.length>1) {
      const completed=rows.filter(t=>t.state==='done').length;
      const panel=el('details','','live-tasks');
      panel.open=old?old.open:plan && (!!m.pending || completed!==rows.length);
      const title=el('summary',plan?'Plan de travail':'Opérations observées');
      const meter=el('progress');
      meter.max=rows.length;
      meter.value=completed;
      meter.setAttribute('aria-label','Tâches terminées');
      title.append(meter,el('span',completed+' / '+rows.length));
      const list=el('ol');
      for (const row of rows) {
        const li=el('li');
        li.dataset.state=row.state;
        const label={done:'Terminé',active:m.pending?'En cours':'À vérifier',pending:'À faire',error:'Échec',unknown:'Fin non signalée'};
        li.append(el('b',row.state==='done'?'✓':row.state==='active'?'◉':row.state==='error'?'!':'○'),el('span',row.text),el('small',label[row.state]));
        list.append(li);
      }
      panel.append(title,list);
      box.append(panel);
    }
    for (const row of directions) {
      const item=el('div','','live-direction');
      item.append(el('small',row.state==='received'?'Consigne reçue en direct':row.state==='sending'?'Transmission…':'Réception non confirmée'),el('div',row.text));
      box.append(item);
    }
  }

  function init({chat,where,notice}) {
    const panel=$('chatPermission'),alerts=$('chatAlerts');
    function reset() {
      panel.hidden=true;
      panel.replaceChildren();
      delete panel.dataset.request;
      $('chatSteer').hidden=true;
    }
    function permission(items) {
      const item=items?.[0];
      if (!item) {
        if (!panel.hidden) reset();
        return;
      }
      if (panel.dataset.request===item.id) return;
      const args=where();
      panel.dataset.request=item.id;
      const head=el('div','','live-ask-head');
      head.append(el('strong',item.kind==='command'?'Autoriser cette commande ?':'Autoriser cette modification ?'),
        el('small',(items.length>1?items.length+' demandes · ':'')+'Refus automatique à '+new Date(item.expires).toLocaleTimeString('fr-FR')));
      const actions=el('div','','live-ask-actions');
      const deny=el('button','Refuser','btn-sm'),allow=el('button','Autoriser une fois','btn btn--primary');
      async function choose(value) {
        deny.disabled=allow.disabled=true;
        const ok=await chat.decide(...args,item.id,value).catch(()=>false);
        if (!ok && panel.dataset.request===item.id) {
          deny.disabled=allow.disabled=false;
          notice('Cette demande est indisponible ou a expiré. Vérifiez le tour en cours.');
        }
      }
      deny.type=allow.type='button';
      deny.onclick=()=>choose(false);
      allow.onclick=()=>choose(true);
      const note=el('small',item.kind==='command'?'La commande peut agir hors du projet.':'Vérifiez le contenu avant de confirmer.');
      actions.append(note,deny,allow);
      const preview=el('pre',item.detail);
      preview.tabIndex=0;
      panel.replaceChildren(head,el('div',item.cwd,'live-dir'),...(item.reason?[el('div',item.reason,'live-reason')]:[]),preview,actions);
      panel.hidden=false;
      panel.scrollIntoView({block:'start',container:'nearest'});
    }
    async function configure(value) {
      alerts.disabled=true;
      const result=await chat.alerts(value).catch(()=>null);
      alerts.disabled=false;
      alerts.setAttribute('aria-pressed',String(!!result?.enabled));
      alerts.classList.toggle('active',!!result?.enabled);
      alerts.textContent=result?.enabled?'Alertes ✓':'Alertes';
      if (result?.failed || !result) notice('Notifications Windows indisponibles. Vérifiez les paramètres de notification du système.');
      else if (value!==undefined && value===result.enabled) notice(value?'Notifications activées pour les travaux en arrière-plan.':'Notifications désactivées.');
    }
    alerts.onclick=()=>configure(alerts.getAttribute('aria-pressed')!=='true');
    configure();
    return {permission,reset};
  }
  OVCR.chatLive={init,render};
})();
