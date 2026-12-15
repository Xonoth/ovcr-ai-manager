(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const el=(tag,text='',cls='')=>{
    const n=document.createElement(tag);
    n.className=cls;
    n.textContent=text;
    return n;
  };
  const button=(label,fn)=>{
    const node=el('button',label,'btn-sm');
    node.type='button';
    node.onclick=fn;
    return node;
  };
  const size=n=>n===null?'Inconnu':n<1024?n+' o':n<1048576?Math.ceil(n/1024)+' Kio':n<1073741824?
    (n/1048576).toFixed(1)+' Mio':(n/1073741824).toFixed(2)+' Gio';
  function init({code,problem,openThread}) {
    const dialog=$('careDialog'),main=$('careContent'),notice=$('careMessage'),count=$('careCount');
    let ticket=0;
    $('careClose').onclick=()=>dialog.close();
    dialog.onclose=()=>{ticket++;main.replaceChildren();$('carePath').textContent='';};
    function section(title,...rows) {
      const box=el('section','','crew-box');
      box.append(el('h4',title),...rows.filter(Boolean).map(row=>typeof row==='string'?el('small',row):row));
      main.append(box);
      return box;
    }
    function inspect(result) {
      const {report:r,hints,programs,clients,tests,git}=result;
      notice.className=r.error?'code-error':r.sensitive.length?'crew-warning':'crew-available';
      notice.textContent=r.error?problem(r.error)+(r.current?' · '+r.current:''):r.sensitive.length?
        'Vérifiez les fichiers sensibles avant de partager ce projet.':'La copie du projet est possible selon les limites et l’espace connus.';
      const stats=el('div','','care-stats');
      for (const [label,value] of [['Fichiers',r.files],['Projet',size(r.bytes)],['Copies + sauvegarde',size(r.needed)],['Disque libre',size(r.available)]]) {
        const metric=el('div');
        metric.append(el('small',label),el('strong',value));
        stats.append(metric);
      }
      main.append(stats);
      if (r.error) main.append(el('small','Analyse incomplète en cas de fichier bloquant. Les limites de copie ne concernent pas le chat simple.'));
      if (r.sensitive.length) section('Noms potentiellement sensibles',r.sensitive.join(' · '),'Ces fichiers seraient copiés. Déplacez-les hors du projet si nécessaire. Détection par nom uniquement.');
      section('Fichiers et dépendances',r.largest?'Plus gros fichier · '+r.largest+' · '+size(r.biggest):'',
        r.large?r.large+' fichier(s) de plus de 32 Mio':'',
        r.excluded.length?'Exclusions · '+r.excluded.join(' · ')+(r.skipped>r.excluded.length?' … +'+(r.skipped-r.excluded.length):''):'',
        git?'Git détecté à la racine':'Aucun dossier Git à la racine',
        tests.length?'Tests disponibles · '+tests.join(' · '):'Aucune commande de test détectée',...hints);
      const status={subscription:'connecté',signedOut:'déconnecté',other:'autre connexion'};
      section('Comptes · dernier état connu',...clients.flatMap(c=>[
        el('div',(c.tool==='codex'?'Codex':'Claude Code')+' · '+(c.version || (c.installed?'détecté':'introuvable')),'care-client'),
        ...(c.profiles.length?c.profiles.map(p=>[p.name,status[p.status] || 'à vérifier',p.hint || 'identité non communiquée',
          ...(p.usage?.map(row=>row.name+' · '+row.percent+' %') || [])].join(' · ')):['Aucun profil'])]));
      section('Logiciels locaux',...(programs.length?programs.map(p=>p.name+(p.version?' '+p.version:'')+' · '+(!p.ok?'Introuvable ou modifié':p.shared?'Partagé avec les agents':'Profil seul')):
        ['Aucun logiciel configuré pour ce projet.']));
      main.append(el('small','Estimation pour les copies complètes et une sauvegarde. Prévoyez aussi de la place pour les fichiers générés et les Worktrees. Les quotas affichés proviennent des deux dernières minutes.'));
    }
    return function open({p,dir,copies,inspectOnly,backups}) {
      if (!p?.projectId || !dir || dialog.open) return;
      const owner=p.id,project=p.projectId;
      count.value=String(copies || 2);
      $('carePath').textContent=p.name+' · '+dir;
      $('careBackups').hidden=!!inspectOnly;
      dialog.showModal();
      function renderBackups(result) {
        const labels={auto:'Après le dernier enregistrement',manual:'Sauvegarde manuelle',beforeDelete:'Avant la dernière suppression'};
        notice.textContent='Sauvegardes locales chiffrées de cet abonnement et de ce projet. Chaque emplacement conserve sa dernière version. Les fichiers du projet, sessions et autorisations sont exclus.';
        if (result.failed) main.append(el('p','La dernière écriture de sauvegarde a échoué. Vérifiez l’espace disponible.','code-error'));
        const exists=result.backups.some(b=>b.slot==='manual');
        if (result.repair) main.append(el('p','Historique illisible. Vous pouvez reconstruire le profil depuis une discussion enregistrée.','crew-warning'));
        else main.append(button(exists?'Actualiser la sauvegarde manuelle':'Sauvegarder maintenant',e=>{
          if (exists && !e.target.dataset.ok) {e.target.dataset.ok='1';e.target.textContent='Confirmer le remplacement';return;}
          request('save');
        }));
        if (!result.backups.length) main.append(el('p','La première sauvegarde automatique sera créée à la fin du prochain tour.'));
        for (const b of result.backups) {
          const box=section(labels[b.slot],b.error?problem(b.error):new Date(b.at).toLocaleString('fr-FR')+' · '+b.threads.length+' discussion(s)');
          if (b.error) continue;
          const row=el('div','','code-row');
          const keys={id:b.id,slot:b.slot};
          if (b.threads.length) {
            const select=el('select');
            select.setAttribute('aria-label','Conversation à restaurer · '+labels[b.slot]);
            for (const thread of b.threads) select.add(new Option((thread.team?'Équipe · ':'')+thread.title+' · '+thread.count+' tour(s)',thread.id));
            row.append(select,button('Restaurer dans un nouveau fil',()=>request('recover',{...keys,thread:select.value,repair:result.repair})));
          }
          if (!result.repair) row.append(button('Supprimer',e=>{
            if (!e.target.dataset.ok) {e.target.dataset.ok='1';e.target.textContent='Confirmer la suppression';return;}
            request('remove',keys);
          }));
          box.append(row);
          if (b.note || b.memory) {
            const details=el('details');
            details.append(el('summary','Relire les notes et la mémoire du projet'));
            if (b.note) details.append(el('small','Notes privées'),el('p',b.note));
            if (b.memory) details.append(el('small','Mémoire du projet'),el('p',b.memory));
            box.append(details);
          }
        }
        main.append(el('small','La reprise recrée la discussion et son équipe avec un résumé local. Les notes et la mémoire du projet restent consultables sans remplacer les réglages actuels.'));
      }
      async function request(action,extra={}) {
        const current=++ticket,info=action==='inspect';
        $('careInfo').setAttribute('aria-pressed',String(info));
        $('careBackups').setAttribute('aria-pressed',String(!info));
        $('careControls').hidden=!info;
        main.replaceChildren();
        notice.className='';
        notice.textContent=info?'Analyse locale du projet…':'Vérification des sauvegardes…';
        const result=await code.care(owner,project,{action,copies:Number(count.value),...extra}).catch(()=>null);
        if (!dialog.open || ticket!==current) return;
        if (!result?.ok) {
          notice.className='code-error';
          notice.textContent=problem(result?.error || 'storage');
          return;
        }
        if (result.thread) {
          dialog.close();
          await openThread(result.thread);
        } else if (info) inspect(result);
        else renderBackups(result);
      }
      $('careInfo').onclick=$('careRefresh').onclick=count.onchange=()=>request('inspect');
      $('careBackups').onclick=()=>request('list');
      request(backups?'list':'inspect');
    };
  }
  OVCR.projectHealth={init};
})();
