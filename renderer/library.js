// Une seule destination à la fois. Aucun rapprochement automatique sur
// la base du nom, de l'adresse du compte ou du titre d'un fil.
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const el = (tag,cls,value) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (value !== undefined) node.textContent = value;
    return node;
  };
  const names = {claude:'Claude Code',codex:'Codex'};
  const webNames = {claude:'Claude.ai',chatgpt:'ChatGPT'};
  const searchKey = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase();
  const day = ms => new Date(ms).toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  function init({api,codeSpace}) {
    const lib = api.library, modal = $('library'), account = $('libraryAccount'), list = $('libraryList');
    const settings = $('librarySettings'), links = $('libraryLinks'), search = $('librarySearch');
    const tabs = [...$('libraryTabs').querySelectorAll('button')];
    let serial = 0, filter = 'all', rows = [], owners = [], profiles = [], groups = [];
    let loading = false;
    const group = () => groups.find(g => g.key === account.value);
    const ownerOf = id => owners.find(a => a.links.includes(id));
    const webLabel = a => a.name + ' · ' + a.profile;
    const label = p => names[p.tool] + ' · ' + p.name;
    function message(text = '') {
      $('libraryMessage').hidden = !text;
      $('libraryMessage').textContent = text;
    }
    function expanded(open) {
      links.hidden = !open;
      settings.setAttribute('aria-expanded',String(open));
    }
    function clean() {
      list.replaceChildren();
      rows = [];
      search.value = '';
      filter = 'all';
      $('libraryTotal').textContent = '';
      message();
      expanded(false);
    }
    function busy(value) {
      loading = value;
      settings.disabled = $('libraryRefresh').disabled = value;
      $('libraryState').textContent = value ? 'Synchronisation…' : 'Les liens Web s’ouvrent dans leur compte d’origine.';
    }
    OVCR.library.visit = result => {
      const a = OVCR.state.accounts.find(x => x.id === result.id && x.profile === result.profile);
      if (!a) return false;
      if (modal.open) modal.close();
      if ($('codeSpace').open) $('codeSpace').close();
      window.openService(a.id,result.service,result.url);
      return true;
    };
    async function act(row,action) {
      const current = serial;
      const key = account.value;
      const result = await (row.live ? lib.action(row.owner,row.id,action) : api.chat.favorite(row.profile,row.id)).catch(() => null);
      if (current !== serial || !modal.open || key !== account.value) return;
      if (!result?.ok) return message('Cette conversation est indisponible ou occupée. Actualisez l’historique.');
      if (action === 'open') {
        if (!OVCR.library.visit(result)) message('Ce compte a changé. Actualisez la liste.');
      } else {
        if (action === 'forget') rows = rows.filter(r => r !== row);
        else row.favorite = !row.favorite;
        render();
      }
    }
    function render() {
      for (const tab of tabs) tab.setAttribute('aria-pressed',String(tab.dataset.tab === filter));
      const q = searchKey(search.value.trim());
      const shown = rows.filter(row => (filter === 'all' || (filter === 'favorites' ? row.favorite : row.type === filter))
        && searchKey(row.title + ' ' + row.label).includes(q));
      $('libraryTotal').textContent = shown.length + (shown.length === 1 ? ' discussion' : ' discussions');
      const doc = document.createDocumentFragment();
      let previous;
      const today = new Date(), yesterday = new Date();
      yesterday.setDate(today.getDate()-1);
      const now = day(today), before = day(yesterday);
      for (const row of shown) {
        const date = row.updated <= 1 ? 'Date inconnue' : day(row.updated);
        if (previous !== date) {
          doc.append(el('h3','',date === now ? 'Aujourd’hui' : date === before ? 'Hier' : date));
          previous = date;
        }
        const item = el('div','library-item');
        const open = el('button','library-open');
        const info = el('span','library-info');
        info.append(el('strong','',row.title),el('small','',row.label));
        const when = row.updated <= 1 ? '' : new Date(row.updated).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
        const symbol = row.live ? '↗' : row.tool === 'claude' ? '✳' : '>_';
        open.append(el('span','library-symbol ' + row.tool,symbol),info,el('small','library-date',when));
        open.title = row.live ? 'Ouvrir sur ' + row.label : 'Afficher dans le chat local';
        open.onclick = () => {
          if (row.live) return act(row,'open');
          modal.close();
          codeSpace.openThread(row.profile,row.id);
        };
        const star = el('button','tb library-fav',row.favorite ? '★' : '☆');
        star.title = row.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris';
        star.setAttribute('aria-label',star.title);
        star.setAttribute('aria-pressed',String(!!row.favorite));
        star.onclick = () => act(row,'favorite');
        item.append(open,star);
        if (row.live) {
          const remove = el('button','tb library-forget','×');
          remove.title = 'Oublier ce lien sur cet appareil';
          remove.setAttribute('aria-label',remove.title);
          remove.onclick = () => {
            if (window.confirm('Retirer ce lien de l’historique local ? La conversation sur le site reste intacte.')) act(row,'forget');
          };
          item.append(remove);
        }
        doc.append(item);
      }
      if (!shown.length) doc.append(el('p','library-empty',q || filter !== 'all' ? 'Aucune discussion pour ce filtre.'
        : !groups.length ? 'Ajoutez un compte Web ou un profil dans Espace Code pour commencer.'
        : 'Les discussions ouvertes dans AI Manager apparaîtront ici. Associez un profil pour inclure ses échanges de code.'));
      list.replaceChildren(doc);
    }

    async function bind(web,p,old) {
      if (loading) return;
      const current = group();
      if (web && old && old.id !== web.id && !window.confirm('Associer « ' + label(p) + ' » à « ' + webLabel(web)
          + ' » ? Il sera retiré de « ' + webLabel(old) + ' ».')) { choices(); return; }
      const serialBefore = ++serial;
      busy(true);
      const result = await lib.link(web?.id ?? null,p.id).catch(() => null);
      if (serial !== serialBefore) return;
      if (!result?.ok) {
        busy(false);
        choices();
        return message('Association impossible. Vérifiez le compte et le profil sélectionnés.');
      }
      await reload(web ? 'web/'+web.id : current.key);
    }
    function choices() {
      const current = group();
      const area = $('libraryChoices');
      area.replaceChildren();
      settings.hidden = !current || !owners.length || !profiles.length;
      if (settings.hidden) return;
      if (current.web) {
        for (const tool of ['claude','codex']) {
          const eligible = profiles.filter(p => p.tool === tool);
          if (!eligible.length) continue;
          const linked = current.profiles.find(p => p.tool === tool);
          const box = el('label','',names[tool]);
          const select = el('select','form-input');
          select.add(new Option('Aucun profil',''));
          for (const p of eligible) {
            const old = ownerOf(p.id);
            select.add(new Option(p.name + (old && old !== current.web ? ' · ' + old.name : ''),p.id));
          }
          select.value = linked?.id || '';
          select.onchange = () => {
            const next = eligible.find(p => p.id === select.value);
            if (next || linked) bind(next ? current.web : null,next || linked,ownerOf(next?.id));
          };
          box.append(select);
          area.append(box);
        }
      } else {
        const box = el('label','','Compte Web');
        const select = el('select','form-input');
        select.add(new Option('Choisir un compte',''));
        for (const web of owners) select.add(new Option(webLabel(web),web.id));
        select.onchange = () => {
          const web = owners.find(a => a.id === select.value);
          if (!web) return;
          const p = current.profiles[0];
          const old = profiles.find(x => web.links.includes(x.id) && x.tool === p.tool);
          if (old && !window.confirm('Remplacer « ' + old.name + ' » par « ' + p.name + ' » pour ce compte ?')) return choices();
          bind(web,p);
        };
        box.append(select);
        area.append(box);
      }
    }
    async function load(keep = false) {
      const ticket = ++serial, current = group();
      if (!keep) clean();
      choices();
      if (!current) { busy(false); render(); return; }
      busy(true);
      const next = [], errors = [];
      if (current.web) {
        const result = await lib.history(current.web.id).catch(() => null);
        if (ticket !== serial) return;
        if (!result?.ok) errors.push('Historique Web indisponible.');
        else for (const row of result.rows) next.push({...row,type:'web',live:true,owner:current.web.id,
          tool:row.service === 'chatgpt' ? 'codex' : 'claude',label:webNames[row.service]});
      }
      for (const p of current.profiles) {
        const result = await api.chat.history(p.id).catch(() => null);
        if (ticket !== serial) return;
        if (!result?.ok || result.blocked) {
          errors.push(label(p) + ' · Vérifiez la connexion dans Espace Code.');
          continue;
        }
        if (result.syncError) errors.push(label(p) + ' · Synchronisation partielle.');
        for (const row of result.threads) {
          const web = row.origin === 'web';
          next.push({...row,type:web ? 'web' : 'code',profile:p.id,tool:p.tool,
            label:web ? (p.tool === 'claude' ? 'Claude.ai' : 'ChatGPT') + ' · Copie locale' :
              label(p) + (row.origin === 'pc' ? ' · Copie locale' : '')});
        }
      }
      next.sort((a,b) => b.updated-a.updated);
      const changed = !keep || JSON.stringify(rows) !== JSON.stringify(next);
      busy(false);
      if (changed) {
        rows = next;
        render();
      }
      message(errors.join(' '));
      if (!keep) list.scrollTop = 0;
    }
    async function reload(preferred,codeId) {
      const ticket = ++serial;
      clean();
      busy(true);
      account.disabled = true;
      const [web,code] = await Promise.all([lib.catalog().catch(() => null),api.code.list().catch(() => null)]);
      if (ticket !== serial) return;
      owners = web?.accounts || [];
      profiles = code?.profiles.filter(p => !p.archived) || [];
      groups = owners.map(a => ({key:'web/'+a.id,web:a,name:webLabel(a),profiles:profiles.filter(p => a.links.includes(p.id))}));
      for (const p of profiles) if (!ownerOf(p.id)) groups.push({key:'code/'+p.id,name:label(p),profiles:[p]});
      account.replaceChildren();
      for (const g of groups) account.add(new Option(g.name,g.key));
      if (!groups.length) account.add(new Option('Aucun compte',''));
      account.disabled = !groups.length;
      const selected = codeId ? groups.find(g => g.profiles.some(p => p.id === codeId)) : groups.find(g => g.key === preferred);
      if (selected) account.value = selected.key;
      await load();
      if (!web?.ok || !code?.ok) message('Une partie de l’historique est indisponible. Vérifiez le stockage local.');
    }
    function open(fromCode) {
      if (modal.open) return;
      modal.showModal();
      search.focus();
      reload('web/'+OVCR.state.activeAccountId,fromCode && codeSpace.current());
    }
    $('btnLibrary').onclick = () => open(false);
    $('codeLibrary').onclick = () => open(true);
    $('libraryClose').onclick = () => modal.close();
    $('libraryRefresh').onclick = () => reload(account.value);
    modal.onclose = () => { serial++; clean(); account.replaceChildren(); $('libraryChoices').replaceChildren(); };
    account.onchange = () => load();
    settings.onclick = () => expanded(links.hidden);
    search.oninput = render;
    for (const b of tabs) b.onclick = () => { filter = b.dataset.tab; render(); list.scrollTop = 0; };
    setInterval(() => {
      if (modal.open && !document.hidden && !loading && links.hidden) load(true);
    },30000);
  }
  OVCR.library = { init };
})();
