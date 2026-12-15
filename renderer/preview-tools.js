(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  function init({request,chat,status,problem,openWeb,reveal}) {
    const log=$('serverLog'),scripts=$('serverScript'),launch=$('serverStart'),stop=$('serverStop'),view=$('serverView');
    const panel=$('serverPanel'),layer=$('pickLayer'),frame=$('pickFrame'),pick=$('workPick'),pilot=$('workPilot');
    let session,partition,timer,epoch=0,url='',markTimer;
    function serverPanel(open) {
      panel.hidden=!open;
      $('serverToggle').setAttribute('aria-expanded',String(open));
    }
    function clearPick() {
      clearTimeout(markTimer);
      frame.hidden=layer.hidden=true;
      layer.classList.remove('marked');
      pick.setAttribute('aria-pressed','false');
    }
    function page(key) {
      clearPick();
      if (partition && partition!==key) chat.unbindBrowser(partition);
      partition=key;
      pick.disabled=pilot.disabled=!key;
    }
    async function server(action) {
      if (!session) return;
      clearTimeout(timer);
      const n=++epoch;
      if (action!=='serverStatus') launch.disabled=stop.disabled=true;
      const result=await request(session,action,{script:scripts.value});
      if (n!==epoch) return;
      if (!result?.ok) {
        log.textContent=problem(result);
        launch.disabled=!scripts.value;
        stop.disabled=!$('serverDot').classList.contains('running');
        if (action==='serverStatus') timer=setTimeout(()=>server('serverStatus'),1600);
        return;
      }
      if (result.scripts) {
        const previous=scripts.value;
        scripts.replaceChildren(...result.scripts.map(id=>new Option('npm run '+id,id)));
        if (!result.scripts.length) scripts.add(new Option('Aucun script',''));
        else if (result.scripts.includes(previous)) scripts.value=previous;
      }
      if (result.running && result.id) scripts.value=result.id;
      launch.disabled=scripts.disabled=!!result.running || !scripts.value;
      stop.disabled=!result.running || result.stopping;
      $('serverDot').classList.toggle('running',!!result.running);
      url=result.url || '';
      view.hidden=!url;
      view.title=url;
      const message=result.running?(result.stopping?'Arrêt…':url || 'Serveur en cours · saisissez son adresse si nécessaire.'):
        result.id?'Terminé · '+(result.code??'arrêté'):scripts.value?'Le script sera affiché avant le lancement.':
        'Installez Node et npm, puis ajoutez un script dev, start, serve ou preview au package.json du projet.';
      const value=message+(result.log?'\n'+result.log:'');
      if (log.textContent!==value) {log.textContent=value;log.scrollTop=log.scrollHeight;}
      if (result.running) timer=setTimeout(()=>server('serverStatus'),900);
    }
    function close() {
      if (session) request(session,'release');
      session=null;
      page(null);
      clearTimeout(timer);epoch++;
      serverPanel(false);
      log.textContent=url='';
      scripts.replaceChildren();
      $('serverDot').classList.remove('running');
      view.hidden=launch.disabled=stop.disabled=true;
    }
    $('serverToggle').onclick=()=>{
      serverPanel(panel.hidden);
      if (!panel.hidden) server('servers');
    };
    $('serverRefresh').onclick=()=>server('servers');
    stop.onclick=()=>server('serverStop');
    launch.onclick=()=>server('serverStart');
    view.onclick=()=>{
      if (!url) return;
      $('workAddress').value=url;
      openWeb();
    };
    pick.onclick=()=>{
      const active=pick.getAttribute('aria-pressed')==='true';
      clearPick();
      if (active) return status('Sélection annulée.');
      pick.setAttribute('aria-pressed','true');
      layer.hidden=false;
      status('Cliquez dans la page pour ajouter un élément au brouillon. Échap pour annuler.');
    };
    $('codeSpace').addEventListener('cancel',e=>{
      if (pick.getAttribute('aria-pressed')==='true') {e.preventDefault();clearPick();status('Sélection annulée.');}
    });
    layer.onclick=async event=>{
      const s=session, key=partition;
      if (!s || !key || layer.classList.contains('marked')) return;
      const rect=layer.getBoundingClientRect();
      const result=await request(s,'pick',{partition:key,x:(event.clientX-rect.x)/rect.width,y:(event.clientY-rect.y)/rect.height});
      if (session!==s || key!==partition || layer.hidden) return;
      clearPick();
      if (!result?.ok) return status(problem(result),true);
      const {element:el,path}=result;
      const note=['Élément ciblé dans l’aperçu · '+path,
        '<'+el.tag+'> '+(el.label?JSON.stringify(el.label):'')+(el.classes?' · classes '+JSON.stringify(el.classes):''),
        'Sélecteur CSS · '+el.selector,
        el.source?'Source indiquée par la page · '+JSON.stringify(el.source):'',
        'Modification souhaitée · '].filter(Boolean).join('\n');
      if (!chat.insertCode(s.id,s.projectId,note)) return status('Brouillon indisponible ou trop long.',true);
      reveal();
      const [x,y,w,h]=el.box;
      Object.assign(frame.style,{left:x*100+'%',top:y*100+'%',width:w*100+'%',height:h*100+'%'});
      layer.hidden=frame.hidden=false;
      layer.classList.add('marked');
      markTimer=setTimeout(clearPick,4500);
      status('Élément ajouté au brouillon · '+el.selector);
    };
    pilot.onclick=()=>{
      if (!session || !partition || !chat.bindBrowser(session.id,session.projectId,partition)) {
        return status('Ouvrez une discussion disponible en lecture ou modification, sans autre outil.',true);
      }
      reveal();
      status('Pilotage pour le prochain message. Chaque appel demandera votre accord.');
    };
    return {start(s){session=s;},close,page,clearPick};
  }
  OVCR.previewTools={init};
})();
