(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const el=(name,text)=>{const n=document.createElement(name);n.textContent=text;return n;};
  function init(code,problem) {
    const dialog=$('blendDialog'),list=$('blendObjects'),shape=$('blendShape'),name=$('blendName');
    const inputs={};
    for (const [k,label] of [['position','Position'],['rotation','Angles (°)'],['scale','Échelle']]) {
      const row=el('label',label);
      inputs[k]=['X','Y','Z'].map(axis=>{
        const n=document.createElement('input');
        n.type='number';n.step='any';n.setAttribute('aria-label',label+' '+axis);
        n.placeholder=axis;
        row.append(n);
        return n;
      });
      $('blendXYZ').append(row);
    }
    let ticket=0,timer,objects=[],busy=false,call,monitor,last,watching=false,dirty=false;
    function state(text,error=false) {
      $('blendState').textContent=text;
      $('blendState').className=error?'code-error':'crew-available';
    }
    function fields() {
      dirty=false;
      const obj=shape.value?null:objects[list.selectedIndex];
      name.value=obj?.name || '';
      name.readOnly=!shape.value;
      $('blendUseColor').checked=false;
      $('blendDescription').textContent=obj?[obj.kind,obj.material,obj.vertices!==null?obj.vertices+' sommets':''].filter(Boolean).join(' · '):'';
      $('blendApply').textContent=shape.value?'Créer':'Appliquer';
      $('blendApply').disabled=!shape.value && !obj;
      for (const [key,vector] of Object.entries(inputs)) {
        vector.forEach((v,i)=>{
          v.value=obj?.[key]?.[i] ?? (key==='scale'?1:key==='rotation'?'':0);
          v.dataset.last=v.value;
        });
      }
    }
    list.onchange=()=>{shape.value='';fields();};
    shape.onchange=fields;
    $('blendXYZ').oninput=name.oninput=$('blendUseColor').oninput=()=>{dirty=true;};
    $('blendColor').oninput=()=>{dirty=true;$('blendUseColor').checked=true;};
    function scene(data) {
      last=data.id;
      const previous=list.value;
      objects=data.objects;
      list.replaceChildren(...objects.map(o=>new Option(o.name+' · '+o.kind,o.name)));
      if (objects.some(o=>o.name===data.object)) list.value=data.object;
      else if (objects.some(o=>o.name===previous)) list.value=previous;
      else list.selectedIndex=0;
      shape.value='';fields();
      state('Blender '+data.version+' · '+(data.file || data.scene)+' · '+data.count+' objet(s)'+
        (data.count>objects.length?' · 100 premiers affichés':'')+' · '+(data.camera?'Caméra '+data.camera:'Sans caméra')+
        (data.image?' · Rendu créé':data.model?' · Version créée':data.export?' · GLB vérifié':''));
    }
    async function versions(files,current) {
      const area=$('blendVersions');
      area.replaceChildren();
      for (const row of files) {
        const name=row.name;
        const item=el('div',new Date(row.at).toLocaleString('fr-FR')+' · '+name.slice(0,8)+'…'+name.slice(name.lastIndexOf('.'))+' · '+Math.ceil(row.size/1024)+' Kio');
        item.title=name;
        area.append(item);
      }
      if (!files.length) area.append(el('div','Aucune version pour ce profil et ce projet.'));
      const previews=files.filter(f=>f.name.endsWith('.png')).slice(0,2).reverse();
      const figures=[];
      for (const [i,row] of previews.entries()) {
        const result=await call({action:'preview',name:row.name});
        if (ticket!==current) return;
        if (!result?.thumb) continue;
        const figure=el('figure',''),img=el('img','');
        img.alt=i===previews.length-1?'Dernier rendu':'Rendu précédent';
        img.src=result.thumb;
        figure.append(img,el('figcaption',img.alt+' · '+new Date(row.at).toLocaleString('fr-FR')));
        figures.push(figure);
      }
      $('blendCompare').replaceChildren(...figures);
    }
    async function request(action,extra={}) {
      if (busy) return;
      clearTimeout(timer);
      busy=true;
      const current=ticket;
      dialog.setAttribute('aria-busy','true');
      for (const id of ['blendLink','blendTools','blendRefresh']) $(id).inert=true;
      try {
        state(action==='render'?'Rendu de la scène…':'Vérification de la liaison…');
        const result=await call({action,...extra});
        if (current!==ticket) return;
        if (!result.ok) {
          state(result.detail || (result.error==='cancelled'?'Action annulée.':problem(result.error)),true);
          return;
        }
        const status=action==='status'?result:await call({action:'status'});
        if (current!==ticket) return;
        if (!status.ok) return state(problem(status.error),true);
        $('blendLink').hidden=status.linked;
        $('blendConnected').hidden=!status.linked;
        $('blendGuide').hidden=!status.linked || status.connected || !(result.script || status.script);
        $('blendScript').value=result.script || status.script || '';
        $('blendScope').textContent=status.shared?'Profil et agents autorisés':'Profil seul';
        $('blendTools').hidden=!status.connected || status.uncertain;
        $('blendStart').disabled=$('blendAttach').disabled=!status.registered;
        if (status.uncertain) state(problem('studioUncertain'),true);
        else if (!status.linked) state(status.registered?'Prêt à connecter Blender.':'Activez puis enregistrez Blender dans les logiciels locaux de ce projet.',!status.registered);
        else if (!status.connected) {
          state('En attente de Blender…');
          timer=setTimeout(()=>request('status'),1600);
        } else {
          const info=result.objects?result:await call({action:'inspect'});
          if (current!==ticket) return;
          if (info.ok) scene(info);
          else state(info.detail || problem(info.error),true);
        }
        await versions(status.versions,current);
      } catch {if (ticket===current) state(problem('storage'),true);}
      finally {
        if (ticket===current) {
          busy=false;dialog.removeAttribute('aria-busy');
          for (const id of ['blendLink','blendTools','blendRefresh']) $(id).inert=false;
        }
      }
    }
    // Lecture du dernier résultat seulement. Le suivi ne réserve jamais la scène.
    async function watch() {
      const skip=()=>busy || dirty || shape.value || !dialog.open || document.hidden ||
        $('blendTools').hidden || !$('blendLive').checked || $('blendTools').contains(document.activeElement);
      if (watching || skip()) return;
      const current=ticket;
      watching=true;
      try {
        const status=await call({action:'latest',last});
        if (current!==ticket || skip() || !status.current) return;
        scene(status.current);
        await versions(status.versions,current);
      } catch {
        if (current===ticket) state('Suivi interrompu. Actualisez la liaison.',true);
      } finally {watching=false;}
    }
    $('blendScript').onclick=()=>$('blendScript').select();
    $('blendStart').onclick=()=>request('start',{scene:$('blendScene').value.trim().replace(/\\/g,'/'),shared:$('blendShared').checked});
    $('blendAttach').onclick=()=>request('attach',{shared:$('blendShared').checked});
    $('blendApply').onclick=()=>{
      const q={name:name.value.trim()};
      if (!q.name) return state('Donnez un nom à l’objet.',true);
      if (shape.value) q.shape=shape.value;
      if ($('blendUseColor').checked) q.color=$('blendColor').value;
      for (const [key,v] of Object.entries(inputs)) {
        if (!v.some(n=>n.value!==n.dataset.last)) continue;
        if (v.some(n=>n.value==='' && key!=='rotation')) return state('Complétez les trois coordonnées.',true);
        q[key]=v.map(n=>Number(n.value));
      }
      if (Object.keys(q).length===1) return state('Choisissez une transformation ou un matériau.',true);
      request(shape.value?'create':'update',q);
    };
    for (const action of ['render','save','export','folder','detach']) $('blend'+action[0].toUpperCase()+action.slice(1)).onclick=()=>request(action);
    $('blendRefresh').onclick=()=>request('status');
    $('blendClose').onclick=()=>dialog.close();
    dialog.onclose=()=>{
      ticket++;clearTimeout(timer);clearInterval(monitor);busy=false;objects=[];call=null;
      for (const id of ['blendObjects','blendCompare','blendVersions']) $(id).replaceChildren();
      $('blendScript').value=$('blendScene').value='';
      $('blendShared').checked=false;
    };
    return (p,dir)=>{
      if (!p?.projectId || dialog.open) return;
      const {id,projectId}=p;
      call=change=>code.blender(id,projectId,change);
      ticket++;
      $('blendProject').textContent=p.name+' · '+dir;
      for (const id of ['blendConnected','blendTools','blendLink','blendGuide']) $(id).hidden=true;
      dialog.showModal();
      monitor=setInterval(watch,2500);
      request('status');
    };
  }
  OVCR.blenderStudio={init};
})();
