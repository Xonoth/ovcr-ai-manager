// Éditeur de l’Espace Code. Les modèles et les vues Web appartiennent
// uniquement à la paire profil/projet visible.
(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const el=(tag,cls='',text='')=>{
    const n=document.createElement(tag);
    n.className=cls;n.textContent=text;
    return n;
  };
  function button(text,title,fn) {
    const b=el('button','tb',text);
    b.title=title;b.type='button';b.onclick=fn;
    return b;
  }
  const base=name=>name.split(/[\\/]/).pop();
  const messages={
    folder:'Projet indisponible. Vérifiez le dossier du profil.',busy:'Projet occupé. Attendez la fin du travail pour enregistrer.',
    missing:'Fichier introuvable. Actualisez l’explorateur.',invalid:'Nom, taille ou format de fichier non pris en charge.',
    large:'Fichier trop volumineux pour cet éditeur (2 Mio).',binary:'Ce fichier ne contient pas de texte UTF-8 lisible.',
    access:'Accès impossible. Vérifiez le dossier, les droits et les liens.',preview:'Aperçu indisponible.',
    address:'Indiquez un chemin HTML du projet ou un serveur http://localhost:port.',
    changed:'Version sur disque différente. Brouillon conservé. Vérifiez le fichier avant de le relire.',
    cancelled:'Opération annulée.',serverScript:'Script npm indisponible ou modifié. Actualisez les scripts.',
    pick:'Élément inaccessible ou champ sensible. Choisissez un autre élément.'
  };
  const problem=r=>messages[r?.error] || 'Opération impossible. Vérifiez les fichiers du projet.';
  const request=(client,s,action,options={})=>client.workbench(s.id,s.projectId,{action,...options}).catch(()=>null);
  function init({client,chat,dialog,sideButton,notice}) {
    const root=$('workbench'),toggle=$('workToggle'),tree=$('workTree'),tabs=$('workTabs'),
      fallback=$('workFallback'),host=$('workMonaco'),address=$('workAddress'),page=$('workPage');
    const caches=new Map();
    const tools=OVCR.previewTools.init({request:(s,action,options)=>request(client,s,action,options),
      chat,status,problem,openWeb,reveal:()=>{expand(false);$('chatPrompt').focus();}});
    let context,session,api,editor,loading=false,sideHidden=false,serial=0,web,webVersion=0,changing=false;
    const current=()=>session?.tabs.get(session.current);
    const dirty=file=>file.hash===null || file.text!==file.original;
    const buffers=()=>[...caches.values()].flatMap(c=>[...c.tabs.values()]);
    const pressed=(id,value)=>$(id).setAttribute('aria-pressed',String(value));
    function status(text='',error=false) {
      $('workStatus').textContent=text;
      $('workStatus').title=text;
      $('workStatus').classList.toggle('code-error',error);
    }
    function indicator() {
      const file=current();
      $('workSave').disabled=!file || file.mixed || file.saving || !dirty(file) || context?.running;
      $('workReload').disabled=!file || file.saving || file.hash===null;
      $('workAsk').disabled=!file;
      if (!file || !$('workPreview').hidden) return;
      if (file.mixed) status('Fins de lignes mixtes · lecture seule');
      else if (file.saving) status('Enregistrement…');
      else if (file.stale) status(messages.changed,true);
      else if (dirty(file)) status(context?.running?'Brouillon local · enregistrement après la réponse':'Modifications non enregistrées · Ctrl + S');
      else status((file.bom?'UTF-8 BOM':'UTF-8')+' · '+(file.original.includes('\r\n')?'CRLF':'LF')+' · '+(editor?'Monaco':'Texte'));
    }
    function drawTabs() {
      tabs.replaceChildren();
      if (!session) return;
      for (const [name,file] of session.tabs) {
        const tab=el('div','work-tab');
        tab.classList.toggle('active',name===session.current);
        tab.append(button((dirty(file)?'● ':'')+base(name),name,()=>activate(name)),
          button('×','Fermer '+name,()=>closeTab(name)));
        tabs.append(tab);
      }
      tabs.querySelector('.active')?.scrollIntoView({block:'nearest',inline:'nearest'});
      for (const row of tree.querySelectorAll('button[data-file]')) row.classList.toggle('active',row.dataset.file===session.current);
    }
    function updateText() {
      const file=current();
      if (changing || !file || file.mixed) return;
      const before=dirty(file);
      const value=editor?editor.getValue():fallback.value;
      file.text=file.original.includes('\r\n')?value.replace(/\r?\n/g,'\r\n'):value;
      if (before!==dirty(file)) drawTabs();
      indicator();
    }
    async function initEditor() {
      if (editor || api===null) return;
      api=await OVCR.editor.load();
      if (editor || !api) return;
      editor=api.editor.create(host,{model:null,theme:'vs-dark',automaticLayout:true,readOnly:true,
        minimap:{enabled:false},fontSize:13,lineHeight:21,scrollBeyondLastLine:false,wordWrap:'on',
        padding:{top:10},renderLineHighlight:'line',links:false,contextmenu:false,stickyScroll:{enabled:false}});
      editor.onDidChangeModelContent(updateText);
      editor.onDidChangeCursorPosition(e=>{$('workCursor').textContent='Ln '+e.position.lineNumber+' · Col '+e.position.column;});
      editor.addCommand(api.KeyMod.CtrlCmd | api.KeyCode.KeyS,save);
    }
    fallback.oninput=updateText;
    fallback.onkeydown=e=>{
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==='s') {e.preventDefault();save();}
    };
    function remember() {
      const file=current();
      if (file?.model && editor?.getModel()===file.model) file.view=editor.saveViewState();
    }
    function activate(name) {
      if (!session) return;
      remember();
      session.current=name;
      const file=current();
      changing=true;
      $('workActions').hidden=!file;
      $('workEmpty').hidden=!!file;
      host.hidden=!file || !editor;
      fallback.hidden=!file || !!editor;
      $('workCursor').textContent='';
      $('workPath').textContent=$('workPath').title=name || '';
      if (editor) {
        if (file && !file.model) {
          file.model=api.editor.createModel(file.text,undefined,api.Uri.from({scheme:'inmemory',path:'/'+session.key+'/'+name}));
          if (file.original.includes('\r\n')) file.model.setEOL(api.editor.EndOfLineSequence.CRLF);
        }
        editor.setModel(file?.model || null);
        editor.updateOptions({readOnly:!!file?.mixed});
        if (file?.view) editor.restoreViewState(file.view);
        editor.layout();
      } else {
        fallback.value=file?.text || '';
        fallback.readOnly=!!file?.mixed;
      }
      changing=false;
      drawTabs();
      if (file) indicator();
      else status('Choisissez un fichier texte du projet.');
    }
    function closeTab(name) {
      const file=session.tabs.get(name);
      if (!file || file.saving || dirty(file) && !window.confirm('Fermer '+name+' et abandonner les modifications non enregistrées ?')) return;
      session.tabs.delete(name);
      if (name===session.current) activate([...session.tabs.keys()].at(-1));
      else drawTabs();
      file.model?.dispose();
    }
    function showFiles(value) {
      $('workSide').hidden=!value;
      pressed('workFiles',value);
    }
    function expand(value) {
      dialog.classList.toggle('work-wide',value);
      $('workExpand').textContent=value?'Voir le chat':'Agrandir';
      if (value) hideProfiles(true);
    }
    function hideProfiles(hide) {
      dialog.classList.toggle('hide-profiles',hide);
      sideButton.setAttribute('aria-pressed',String(!hide));
    }
    async function openFile(name,create=false) {
      const s=session;
      if (!s) return;
      if (!s.tabs.has(name)) {
        if (s.tabs.size>=12 || buffers().length>=32) return status('Fermez un onglet avant d’ouvrir un autre fichier.',true);
        const file=create?{ok:true,text:'',hash:null}:await request(client,s,'read',{name});
        if (s!==session) return;
        if (!file?.ok) return status(problem(file),true);
        if (!s.tabs.has(name)) s.tabs.set(name,{...file,original:file.text,name});
      }
      mode(false);
      activate(name);
      if (root.clientWidth<540) showFiles(false);
    }
    async function reload(file,manual=false) {
      const s=session;
      if (!file || file.saving || file.hash===null) return;
      if (manual && dirty(file) && !window.confirm('Relire '+file.name+' et abandonner ce brouillon ?')) return;
      const previous=file.text;
      const result=await request(client,s,'read',{name:file.name});
      if (s!==session || s.tabs.get(file.name)!==file || file.saving || previous!==file.text) return;
      if (!result?.ok || !manual && dirty(file)) {
        file.stale=!result?.ok || result.hash!==file.hash;
        if (current()===file) indicator();
        return;
      }
      if (!manual && file.hash===result.hash) return;
      Object.assign(file,result,{original:result.text,stale:false});
      changing=true;
      try {
        if (file.model) {
          file.model.setValue(result.text);
          file.model.setEOL(result.text.includes('\r\n')?api.editor.EndOfLineSequence.CRLF:api.editor.EndOfLineSequence.LF);
        } else if (current()===file) fallback.value=result.text;
      } finally {changing=false;}
      if (current()===file) {
        editor?.updateOptions({readOnly:file.mixed});
        fallback.readOnly=file.mixed;
        indicator();
      }
      drawTabs();
    }
    async function save() {
      const s=session,file=current();
      if (!file || $('workSave').disabled) return;
      file.saving=true;
      indicator();
      const result=await request(client,s,'save',{name:file.name,text:file.text,expected:file.hash});
      file.saving=false;
      if (result?.ok) {
        file.original=result.text;
        file.hash=result.hash;
        file.stale=false;
      } else if (result?.error==='changed') file.stale=true;
      if (s!==session) return;
      indicator();
      drawTabs();
      if (!result?.ok) return status(problem(result),true);
      status('Enregistré · '+file.name);
      refreshTree();
      if (web && web.staticPage) refreshWeb();
    }

    function drawTree() {
      if (!session) return;
      const filter=$('workFilter').value.toLowerCase().trim();
      const s=session;
      const fragment=document.createDocumentFragment();
      function draw(folder,depth) {
        const data=s.folders.get(folder);
        if (!data) return;
        for (const entry of data.items) {
          const name=folder?folder+'/'+entry.name:entry.name;
          if (!filter || name.toLowerCase().includes(filter) || entry.dir) {
            const row=button('',name,async()=>{
              if (!entry.dir) return openFile(name);
              if (s.expanded.has(name)) s.expanded.delete(name);
              else {
                if (!s.folders.has(name)) {
                  const result=await request(client,s,'list',{name});
                  if (s!==session) return;
                  if (!result?.ok) return status(problem(result),true);
                  s.folders.set(name,result);
                }
                s.expanded.add(name);
              }
              drawTree();
            });
            row.style.paddingLeft=(8+Math.min(10,depth)*12)+'px';
            if (entry.dir) row.setAttribute('aria-expanded',String(s.expanded.has(name)));
            else row.dataset.file=name;
            const glyph=entry.dir?(s.expanded.has(name)?'⌄':'›'):/\.html?$/i.test(name)?'<>':/\.css$/i.test(name)?'#':/\.([jt]sx?)$/i.test(name)?'JS':'·';
            row.append(el('b',entry.dir?'folder':'',glyph),el('span','',entry.name));
            row.classList.toggle('active',s.current===name);
            fragment.append(row);
          }
          if (entry.dir && s.expanded.has(name)) draw(name,depth+1);
        }
        if (data.partial) fragment.append(el('small','','Liste limitée à 1 500 entrées'));
      }
      draw('',0);
      tree.replaceChildren(fragment);
    }
    async function refreshTree() {
      const s=session;
      if (!s) return;
      const version=++s.version;
      for (const name of ['',...s.expanded]) {
        const result=await request(client,s,'list',{name});
        if (session!==s || version!==s.version) return;
        if (result?.ok) s.folders.set(name,result);
        else if (!name) return status(problem(result),true);
        else {s.expanded.delete(name);s.folders.delete(name);}
      }
      drawTree();
    }
    async function changed(id) {
      const s=session;
      if (!s || id && id!==s.id) return;
      await refreshTree();
      for (const file of s.tabs.values()) {
        if (s!==session) return;
        await reload(file);
      }
      if (s===session && web?.staticPage) refreshWeb();
    }
    function stopWeb() {
      tools.page(null);
      webVersion++;
      web=null;
      page.replaceChildren();
      $('workMessages').textContent=$('workCount').textContent='';
      $('workRepaint').disabled=$('workStop').disabled=true;
    }
    function refreshWeb() {
      if (!web) return;
      try {web.reloadIgnoringCache();} catch {status('Aperçu en cours d’ouverture…');}
    }
    function size() {
      const width=Number($('workSize').value);
      tools.clearPick();
      $('workStage').classList.toggle('adaptive',!width);
      page.style.width=width?width+'px':'100%';
    }
    async function openWeb() {
      if (!session) return;
      const target=address.value.trim(),s=session;
      if (web && s.address!==target) stopWeb();
      const ticket=++webVersion;
      if (!target) return status(messages.address,true);
      const local=/^https?:/i.test(target);
      status('Ouverture de l’aperçu…');
      const r=await request(client,s,'preview',local?{url:target}:{name:target});
      if (s!==session || webVersion!==ticket) return;
      if (!r?.ok) return status(problem(r),true);
      stopWeb();
      const view=document.createElement('webview');
      web=view;
      $('workStop').disabled=false;
      s.address=target;
      view.staticPage=!local;
      const description=local?'Serveur local · '+target:'Aperçu du fichier enregistré · '+target;
      view.description=description;
      const logs=[];
      view.setAttribute('partition',r.partition);
      view.setAttribute('src',r.src);
      view.addEventListener('console-message',event=>{
        if (view!==web) return;
        logs.push(String(event.message).slice(0,800));
        if (logs.length>80) logs.shift();
        $('workMessages').textContent=logs.join('\n');
        $('workCount').textContent='· '+logs.length;
      });
      view.addEventListener('dom-ready',()=>{
        if (web!==view) return;
        $('workRepaint').disabled=false;
        if (!view.failed) tools.page(r.partition);
        if ($('workPreview').hidden) return;
        status(view.description,view.failed);
      });
      view.addEventListener('did-start-loading',()=>{view.failed=false;view.description=description;});
      view.addEventListener('did-fail-load',e=>{
        if (web!==view || !e.isMainFrame || e.errorCode===-3) return;
        view.failed=true;
        tools.page(null);
        $('workRepaint').disabled=false;
        view.description='Chargement impossible. Vérifiez la page ou le serveur local.';
        if (!$('workPreview').hidden) status(view.description,true);
      });
      page.replaceChildren(view);
      size();
    }
    function mode(preview) {
      $('workPreview').hidden=!preview;
      $('workSource').hidden=preview;
      $('workCursor').hidden=preview;
      pressed('workWeb',preview);
      pressed('workCode',!preview);
      if (!preview) {webVersion++;tools.clearPick();indicator();return;}
      const name=current()?.name;
      const entry=session.folders.get('')?.items.find(i=>!i.dir && /^index\.html?$/i.test(i.name));
      const target=/\.html?$/i.test(name || '')?name:session.address || entry?.name || '';
      address.value=target;
      if (web && session.address===target) return status(web.description,web.failed);
      if (/\.html?$/i.test(target) && !/^http:/i.test(target)) openWeb();
      else {status('Ouvrez une page du projet ou un serveur local.');address.focus();}
    }
    function close() {
      serial++;
      tools.close();
      stopWeb();
      if (!session) return;
      remember();
      const s=session;
      session=null;
      s.address='';
      s.folders.clear();
      changing=true;
      if (editor) editor.setModel(null);
      fallback.value='';
      for (const file of s.tabs.values()) {file.model?.dispose();file.model=null;}
      changing=false;
      for (const [name,file] of s.tabs) if (!dirty(file) && !file.saving) s.tabs.delete(name);
      if (!s.tabs.size) caches.delete(s.key);
      tabs.replaceChildren();
      tree.replaceChildren();
      address.value=$('workName').value=$('workFilter').value='';
      $('workName').hidden=true;
      root.hidden=true;
      dialog.classList.remove('work-open','work-wide');
      hideProfiles(sideHidden);
      pressed('workToggle',false);
    }
    function scope(next) {
      if (!next || next.id!==context?.id || next.projectId!==context?.projectId) close();
      context=next;
      toggle.disabled=!next;
      if (session) indicator();
    }
    async function open() {
      if (loading || !context || !dialog.open) return;
      if (session) return close();
      const s=context,ticket=++serial;
      loading=true;
      const access=await request(client,s,'open');
      loading=false;
      if (ticket!==serial || !dialog.open) return;
      if (!access?.ok) return notice(problem(access));
      const key=s.id+'/'+s.projectId;
      session=caches.get(key) || {key,id:s.id,projectId:s.projectId,folders:new Map(),expanded:new Set(),tabs:new Map(),version:0};
      caches.set(key,session);
      tools.start(session);
      sideHidden=dialog.classList.contains('hide-profiles');
      hideProfiles(true);
      expand(false);
      showFiles(true);
      pressed('workToggle',true);
      root.hidden=false;
      dialog.classList.add('work-open');
      $('workProject').textContent=base(s.dir);
      $('workProject').title=s.dir;
      status('Chargement de l’éditeur…');
      mode(false);
      await initEditor();
      if (ticket!==serial) return;
      activate(session.tabs.has(session.current)?session.current:[...session.tabs.keys()].at(-1));
      await changed();
    }
    $('workFiles').onclick=()=>showFiles($('workSide').hidden);
    $('workExpand').onclick=()=>expand(!dialog.classList.contains('work-wide'));
    $('workSave').onclick=save;
    $('workReload').onclick=()=>reload(current(),true);
    $('workFilter').oninput=drawTree;
    $('workNew').onclick=()=>{
      const name=$('workName');
      name.hidden=!name.hidden;
      if (!name.hidden) name.focus();
    };
    $('workName').onkeydown=async event=>{
      if (event.key==='Escape') {event.preventDefault();$('workName').hidden=true;return;}
      if (event.key!=='Enter') return;
      event.preventDefault();
      const name=event.target.value.trim();
      if (!name || name.split('/').some(part=>!part || part.startsWith('.') || /[\\:*?"<>|]/.test(part))) return status(messages.invalid,true);
      const s=session;
      const found=await request(client,s,'read',{name});
      if (s!==session) return;
      if (found?.ok || s.tabs.has(name)) return status('Ce fichier existe déjà.',true);
      if (found?.error!=='missing') return status(problem(found),true);
      event.target.hidden=true;
      event.target.value='';
      openFile(name,true);
    };
    $('workAsk').onclick=()=>{
      const file=current();
      if (!file) return;
      const sel=editor?.getSelection();
      const text=sel?editor.getModel().getValueInRange(sel):fallback.value.slice(fallback.selectionStart,fallback.selectionEnd);
      if (!text || text.length>12000) return status('Sélectionnez entre 1 et 12 000 caractères dans l’éditeur.',true);
      const lines=sel?' · lignes '+sel.startLineNumber+'–'+sel.endLineNumber:'';
      const note='Extrait de '+file.name+lines+'\n\n'+text+'\n\n';
      if (!chat.insertCode(session.id,session.projectId,note)) return status('Vérifiez le projet, la discussion et la taille du brouillon.',true);
      expand(false);
      $('chatPrompt').focus();
    };
    $('workCode').onclick=()=>mode(false);
    $('workWeb').onclick=()=>mode(true);
    $('workLoad').onclick=openWeb;
    $('workRepaint').onclick=refreshWeb;
    $('workStop').onclick=()=>{stopWeb();status('Aperçu fermé.');};
    $('workSize').onchange=size;
    address.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();openWeb();}};
    $('workRefresh').onclick=()=>changed();
    toggle.onclick=open;
    $('workClose').onclick=close;
    dialog.addEventListener('close',close);
    for (const id of ['revisionDialog','projectDialog']) $(id).addEventListener('close',()=>changed());
    window.addEventListener('beforeunload',event=>{
      if (buffers().some(dirty)) {event.preventDefault();event.returnValue=true;}
    });
    scope(null);
    return {scope,changed,close};
  }
  OVCR.workbench={init};
})();
