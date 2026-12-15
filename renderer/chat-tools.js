// Compteurs et aperçu des transferts. Les chemins et identifiants distants
// ne sont pas transmis à cette fenêtre.
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const el = (name, value) => {
    const node = document.createElement(name);
    if (value !== undefined) node.textContent = value;
    return node;
  };
  const time = ms => new Date(ms).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
  function init({chat,open,problem}) {
    const modal = $('chatImport'), scan = $('chatImportScan'), apply = $('chatImportApply');
    const status = $('chatImportStatus'), list = $('chatImportList'), filter = $('chatImportSearch');
    const sync = $('chatSync'), refresh = $('chatUsageRefresh'), watch = $('chatWatchAction');
    const options = [...modal.querySelectorAll('[data-origin]')];
    let profile, view, request = 0, batch, kind, pending = false, meterRequest = 0;
    let report;
    const checks = () => [...list.querySelectorAll('input:checked')];

    function meters() {
      const area = $('chatMeters');
      area.replaceChildren();
      const rows = report?.rows || [];
      const names = ['5 h','7 jours',...rows.map(r => r.name)];
      for (const name of new Set(names)) {
        const row = rows.find(r => r.name === name);
        const expired = row?.reset && row.reset <= Date.now();
        const value = row && !expired ? row.percent : null;
        const percent = value === null ? '—' : value.toLocaleString('fr-FR',{maximumFractionDigits:1}) + ' %';
        const reset = expired ? 'À actualiser' : row?.reset ? 'Réinit. ' +
          new Date(row.reset).toLocaleString('fr-FR',{weekday:'short',hour:'2-digit',minute:'2-digit'}) : '';
        const div = el('div'), head = el('label'), bar = el('progress');
        div.className = 'chat-gauge' + (value >= 100 ? ' full' : value >= 80 ? ' high' : '');
        div.title = name + ' · ' + (value === null ? 'Donnée indisponible' : percent + ' utilisés') + (reset ? ' · ' + reset : '');
        head.append(el('span',name),el('small',reset),el('strong',percent));
        bar.max = 100;
        bar.value = value ?? 0;
        bar.setAttribute('aria-label',name);
        bar.setAttribute('aria-valuetext',div.title);
        div.append(head,bar);
        area.append(div);
      }
    }
    async function loadUsage(force) {
      const serial = ++meterRequest;
      refresh.disabled = true;
      $('chatUsageTime').textContent = 'Lecture…';
      const result = await chat.usage(profile.id,force).catch(() => null);
      if (serial !== meterRequest) return;
      refresh.disabled = false;
      if (result?.ok && result.rows.length) report = result;
      const available = !!result?.rows?.length;
      $('chatUsageTime').textContent = report ? (available ? '' : 'Ancien · ') + time(report.at) : 'Indisponible';
      refresh.title = available ? 'Actualiser les limites du compte' : 'Rapport indisponible. Vérifiez la connexion et la version de l’outil.';
      meters();
    }
    refresh.onclick = () => loadUsage(true);
    setInterval(() => {
      if (profile && !$('chatUsage').hidden && $('codeSpace').open && !document.hidden) {
        meters();
        if (report && Date.now()-report.at > 300000 && !refresh.disabled) loadUsage(false);
      }
    },60000);

    function release() {
      if (batch) chat.applyImport(batch.owner,batch.ticket,[]).catch(() => {});
      batch = null;
      list.replaceChildren();
      filter.value = '';
      $('chatImportResults').hidden = true;
    }
    function loading(value) {
      pending = value;
      scan.disabled = value;
      watch.disabled = value;
      for (const b of options) b.disabled = value;
      $('chatImportClose').disabled = value;
      apply.disabled = value || !checks().length;
    }
    function select(source) {
      release();
      kind = source;
      status.textContent = '';
      for (const b of options) b.setAttribute('aria-pressed',String(b.dataset.origin === kind));
      const claude = profile.tool === 'claude';
      const note = '\nVérifiez le compte source avant de cocher les fils. Les copies restent locales et pourront être mises à jour en répétant l’import.';
      $('chatImportHelp').textContent = kind === 'profile'
        ? 'Les sessions de ce profil sont synchronisées automatiquement. Vous pouvez aussi rechercher les discussions retirées de l’historique pour ce projet.'
        : kind === 'pc' ? 'Pour choisir certains fils, ouvrez le dossier ' + (claude ? '.claude\\projects' : '.codex\\sessions') + ' ou un sous-dossier. Seules les conversations cochées seront suivies. Vérifiez le compte source avant l’import.'
        : (claude ? 'Dans Claude.ai, ouvrez Paramètres → Confidentialité et exportez les données.'
          : 'Dans ChatGPT, ouvrez Paramètres → Contrôles des données et exportez les données.')
          + '\nDécompressez l’archive et sélectionnez conversations.json ou les fichiers de conversations numérotés.' + note;
      scan.textContent = kind === 'web' ? 'Choisir les fichiers JSON' : kind === 'pc' ? 'Choisir le dossier' : 'Rechercher dans ce profil';
      $('chatFolderWatch').hidden = kind !== 'pc';
      $('chatFolderWatchInfo').textContent = view.watchDir ? 'Dossier suivi automatiquement\n' + view.watchDir :
        'Pour inclure aussi les futures discussions, associez un dossier réservé à ce seul compte.';
      watch.textContent = view.watchDir ? 'Arrêter le suivi du dossier' : 'Suivre un dossier dédié';
    }
    watch.onclick = async () => {
      if (pending || kind !== 'pc') return;
      const owner = profile.id;
      const token = ++request;
      loading(true);
      const result = await chat.watch(owner,!view.watchDir).catch(() => null);
      if (token !== request) return;
      loading(false);
      if (!result?.ok) {
        status.textContent = result?.error === 'linked' ? 'Ce dossier est déjà réservé à un autre compte.'
          : result?.error === 'cancelled' ? '' : problem(result?.error);
        return;
      }
      modal.close();
      await open(null);
    };
    function updateSelection() {
      const n = checks().length;
      apply.disabled = !n || pending;
      apply.textContent = n ? 'Importer (' + n + ')' : 'Importer';
      $('chatImportAll').textContent = list.querySelector('label:not([hidden]) input:not(:checked)') ? 'Tout cocher' : 'Tout décocher';
    }
    filter.oninput = () => {
      const q = filter.value.trim().toLocaleLowerCase();
      for (const label of list.children) label.hidden = !label.textContent.toLocaleLowerCase().includes(q);
      updateSelection();
    };
    list.onchange = updateSelection;
    $('chatImportAll').onclick = () => {
      const value = !!list.querySelector('label:not([hidden]) input:not(:checked)');
      for (const input of list.querySelectorAll('label:not([hidden]) input')) input.checked = value;
      updateSelection();
    };
    sync.onclick = () => {
      if (!profile || !view || pending) return;
      $('chatImportOwner').textContent = 'Destination · ' + profile.name + (view.hint ? ' · ' + view.hint : '');
      select('profile');
      modal.showModal();
    };
    for (const b of options) b.onclick = () => select(b.dataset.origin);
    $('chatImportClose').onclick = () => modal.close();
    modal.oncancel = e => { if (pending) e.preventDefault(); };
    modal.onclose = () => { request++; release(); loading(false); };
    scan.onclick = async () => {
      const serial = ++request;
      release();
      loading(true);
      status.textContent = 'Recherche des conversations…';
      const result = await chat.preview(profile.id,kind).catch(() => null);
      if (serial !== request) return;
      loading(false);
      if (!result?.ok) {
        status.textContent = result?.error === 'cancelled' ? '' : problem(result?.error);
        return;
      }
      batch = {...result,owner:profile.id};
      const {rows,unchanged,skipped,capped} = result;
      status.textContent = (rows.length ? rows.length + ' à sélectionner' : 'Aucune nouvelle conversation compatible')
        + (unchanged ? ' · ' + unchanged + ' déjà à jour' : '')
        + (skipped ? ' · ' + skipped + ' ignorées (format, taille ou conflit)' : '')
        + (capped ? '\nLecture partielle. Choisissez un dossier ou un export plus petit.' : '');
      const fragment = document.createDocumentFragment();
      for (const row of rows) {
        const label = el('label'), box = el('input'), name = el('span',row.title);
        box.type = 'checkbox';
        box.value = row.token;
        const date = row.updated > 1 ? new Date(row.updated).toLocaleDateString('fr-FR') + ' · ' : '';
        name.append(el('small',date + row.count + (row.count > 1 ? ' échanges' : ' échange') + (row.change ? ' · Mise à jour' : '')));
        label.append(box,name);
        fragment.append(label);
      }
      list.replaceChildren(fragment);
      $('chatImportResults').hidden = !rows.length;
      updateSelection();
    };
    apply.onclick = async () => {
      if (!batch || pending) return;
      const serial = ++request;
      loading(true);
      const result = await chat.applyImport(profile.id,batch.ticket,checks().map(c => c.value)).catch(() => null);
      if (serial !== request) return;
      loading(false);
      if (!result?.ok) {
        status.textContent = result?.error === 'limit' ? 'Espace insuffisant. Sélectionnez moins de fils ou libérez de la place dans l’historique.' : problem(result?.error);
        return;
      }
      batch = null;
      modal.close();
      await open(result.first);
    };
    function show(p,state,source) {
      meterRequest++;
      if (profile?.id !== p?.id || source !== 'subscription' || state?.blocked) {
        report = null;
        if (modal.open) modal.close();
      }
      profile = p;
      view = state;
      const hide = !p || !state || source !== 'subscription' || !!state.blocked;
      sync.hidden = $('chatUsage').hidden = hide;
      if (hide) return;
      sync.disabled = !!p.running || !!state.active;
      const measured = state.turns.filter(t => t.tokens);
      const tokens = measured.reduce((sum,t) => sum + t.tokens,0);
      const last = state.turns.at(-1)?.tokens;
      $('chatTokens').replaceChildren(el('small','Discussion'),el('strong',tokens ? tokens.toLocaleString('fr-FR') + ' jetons' : '—'));
      $('chatTokens').title = 'Entrées et sorties mesurées sur ' + measured.length + ' tour(s) sur ' + state.turns.length
        + (last ? ' · Dernier tour ' + last.toLocaleString('fr-FR') + ' jetons' : '');
      meters();
      if (p.running || state.active) {
        refresh.disabled = true;
        $('chatUsageTime').textContent = 'En cours…';
      } else loadUsage(false);
    }
    return { show };
  }
  OVCR.chatTools = {init};
})();
