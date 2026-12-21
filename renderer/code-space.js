// Espace Code — le renderer manipule uniquement des identifiants locaux.
// Aucun transfert d'une session web vers un CLI ou entre deux profils.
(function () {
  'use strict';

  const tools = { codex: 'Codex', claude: 'Claude Code' };
  const states = {
    unchecked: 'Connexion à vérifier', signedOut: 'Déconnecté', subscription: 'Compte connecté',
    unknown: 'Connexion indéterminée', other: 'Autre mode de connexion'
  };
  const errors = {
    model: 'Modèle indisponible sur ce profil. Vérifiez le choix dans le Duo.',
    effort: 'Niveau de raisonnement indisponible pour le modèle de ce profil.',
    restored: 'L’état de l’Espace Code était illisible. La copie de secours a été reprise et le fichier abîmé conservé. Vérifiez les profils, les projets et les Duos. Les autorisations d’équipe et les tâches planifiées sont à réactiver.',
    unreadable: 'Données de l’Espace Code illisibles. Le fichier d’origine est conservé.',
    storage: 'Accès aux données locales impossible. Vérifiez le dossier de l’application.',
    key: 'Le chiffrement Windows n’est pas encore prêt. Réessayez dans quelques secondes.',
    invalid: 'Vérifiez le nom du profil et le projet choisi.',
    duplicate: 'Ce nom est déjà utilisé pour cet outil. Vérifiez aussi les archives.',
    limit: 'Capacité de stockage atteinte. Retirez les projets devenus inutiles.',
    folder: 'Dossier indisponible ou non autorisé. Choisissez un dossier de projet local.',
    missing: 'Outil introuvable. Vérifiez son installation puis cliquez sur Actualiser.',
    busy: 'Ce profil ou ce dossier est déjà utilisé. Pour partager un projet, démarrez un Duo avant de lancer les agents.',
    duoLocked: 'Projet réservé. Terminez la comparaison depuis « Comparer les copies » ou « Duo actif » sur le profil concerné.',
    duoBusy: 'Attendez la fin des réponses et fermez les terminaux concernés avant de continuer.',
    duoWorktree: 'Git Worktrees indisponible. Vérifiez Git, la racine du dépôt, le premier commit et les conflits ou utilisez des copies simples.',
    duoLimit: 'Copie trop volumineuse. Limites de 8 000 fichiers, 4 Gio au total, 1 Gio par ressource 3D ou média pris en charge et 32 Mio par autre fichier.',
    projectDisk:'Espace disque insuffisant pour les copies et la sauvegarde. Ouvrez le diagnostic du projet.',
    duoLink: 'Lien, nom ambigu ou chemin non pris en charge. Vérifiez les jonctions, les liens et la casse des fichiers.',
    duoStale: 'Un fichier ou la sélection a changé. Actualisez la comparaison avant de recommencer.',
    duoIo: 'Lecture ou écriture impossible. Vérifiez les droits sur le projet et son dossier parent, les copies et l’espace disque.',
    duoPartial: 'Restauration incomplète. Vérifiez les fichiers et la sauvegarde avant de poursuivre.',
    launch: 'Ouverture du terminal impossible. Vérifiez l’installation de l’outil et la disponibilité de Windows ConPTY.',
    ended: 'Le programme s’est arrêté au démarrage. Consultez le détail dans le profil.',
    signedOut: 'Connectez ce profil dans l’outil officiel avant d’ouvrir le projet.',
    connected: 'Ce profil est déjà connecté. Vérifiez le compte dans le terminal.',
    unknown: 'Connexion non vérifiable. Mettez à jour le CLI et vérifiez le profil.',
    other: 'Ce profil utilise une autre méthode de facturation. Reconnectez-vous par abonnement.',
    date: 'Terminal lancé. La date de démarrage n’a pas pu être enregistrée.'
  };
  const tip = 'Un profil par compte. L’historique des discussions est chiffré sur cet appareil.';
  const causes = {
    socket: 'Le chemin du serveur local dépasse la limite Windows. Mettez Codex à jour pour utiliser son mode sans serveur partagé.',
    daemon: 'Le serveur partagé de Codex est indisponible. Mettez Codex à jour puis cliquez sur Actualiser.',
    terminal: 'Le terminal Windows a rencontré une erreur de communication. Fermez puis rouvrez cette session.',
    access: 'Accès refusé. Vérifiez les droits sur le projet et le dossier de configuration du profil.',
    config: 'La configuration de l’outil est invalide. Vérifiez les réglages du profil ou du projet.',
    auth: 'La connexion a expiré ou a échoué. Vérifiez le compte avant de vous reconnecter.',
    empty: 'Aucune session à reprendre pour ce projet. Choisissez Nouvelle session.'
  };
  const icon = name => '<span class="ic" aria-hidden="true" data-icon="' + name + '"></span>';
  const disabled = condition => condition ? ' disabled' : '';
  const base = dir => dir.split(/[\\/]/).pop();

  function init({ api, editor }) {
    const { escapeHtml: esc } = OVCR;
    const client = api.code;
    const dialog = document.getElementById('codeSpace');
    const side = document.getElementById('codeProfiles');
    const panel = document.getElementById('codePanel');
    const chatPane = document.getElementById('codeChat');
    const history = document.getElementById('chatHistory');
    let chatMode = true;
    const message = document.getElementById('codeMessage');
    const drafts = new Map();
    const sessions = new Map();
    const failures = new Map();
    const deck = document.getElementById('codeDeck');
    const placeholder = document.getElementById('codePlaceholder');
    const splitButton = dialog.querySelector('[data-code="split"]');
    const sideButton = dialog.querySelector('[data-code="profiles"]');
    let split = false, explicitLayout = false, settings = false, peer, slot = 0;
    let data, selected, editing, showConflicts, pending = false;
    const profile = () => data?.profiles.find(x => x.id === selected);
    const project = p => data.projects.find(x => x.id === p.projectId);
    const noteKey = p => p.id + '/' + p.projectId;
    const requests=new Map(),inbox=document.getElementById('chatPending');
    let focusRequest;
    function deferNavigation(request) {
      // Une fin de réponse peut relire les profils pendant le clic. Conserver
      // la dernière destination sans changer le propriétaire de l'envoi en cours.
      focusRequest=request;
      chatPane.classList.toggle('is-switching',request.id!==selected);
    }
    function focusChat(id,thread,source) {
      if (pending) {deferNavigation({id,thread,source});return;}
      if (!dialog.open) dialog.showModal();
      chatMode=true;
      editing=null;
      settings=false;
      selected=id;
      chat.target(id,thread,source);
      tell();
      transaction(()=>refresh());
    }
    inbox.onclick=()=>{
      const request=requests.values().next().value;
      if (request) focusChat(request.id,request.thread,request.source);
    };
    const crew=OVCR.crew.init({api,profile,focusChat,refresh:()=>transaction(()=>refresh(false,true))});
    const chat = OVCR.codeChat.init({
      api, crew, transaction, refresh, describe: error => errors[error],
      selectProject: (id, projectId) => transaction(() => change('project', [id, projectId])),
      onState(id, update) {
        if (update.type==='focusChat') return focusChat(id,update.thread,update.source);
        if (update.type==='requests') {
          if (update.count) requests.set(id,{id,...update});
          else requests.delete(id);
          inbox.hidden=!requests.size;
          inbox.textContent='Validation · '+[...requests.values()].reduce((n,r)=>n+r.count,0);
          return;
        }
        if (update.type==='done' || update.type==='step') work.changed(id);
        if (!dialog.open || update.type === 'start') return;
        if (update.conflicts && selected===id && chatMode) showConflicts=id;
        if (update.error && id === selected) tell('La réponse n’a pas pu être enregistrée localement.', true);
        if (pending) reload = true;
        else transaction(() => refresh(false, true));
      }
    });

    const work=OVCR.workbench.init({client,chat,dialog,sideButton,notice:text=>tell(text,true)});
    const duo = OVCR.codeDuo.init({client,chat:api.chat,transaction,describe:code=>errors[code] || errors.storage,
      async changed(ids,text) {
        for (const id of ids) { chat.resetProject(id); failures.delete(id); }
        await refresh();
        tell(text);
      }});
    // L'avertissement de reprise reste le message par défaut jusqu'à la fermeture.
    function tell(text, error = false) {
      const warn = text === undefined && !!data?.restored;
      message.textContent = text ?? (warn ? errors.restored : tip);
      message.classList.toggle('code-error', error || warn);
    }

    function select(id, configure = false) {
      if (id !== selected) {
        if (id === peer) { peer = selected; slot = 1 - slot; }
        else if (sessions.has(selected) && !sessions.has(peer)) { peer = selected; slot = 1; }
      }
      selected = id;
      settings = configure;
      editing = null;
      render();
    }

    function activate(id) {
      if (selected === id || !panel.hidden || pending || id !== peer) return;
      const previous = selected;
      selected = id;
      peer = previous;
      slot = 1 - slot;
      duo.update(profile(),editing);
      for (const [key, view] of sessions) view.pane.classList.toggle('is-current', key === id);
      renderProfiles();
    }

    function syncSessions() {
      for (const [id, view] of sessions) {
        if (data.profiles.some(p => p.id === id && p.sessionId === view.token)) continue;
        view.dispose();
        sessions.delete(id);
      }
      for (const p of data.profiles) {
        if (!p.sessionId || sessions.has(p.id)) continue;
        const view = OVCR.codeTerminal.create({
          client, profile: p, label: tools[p.tool], directory: project(p).dir, deck, activate, tell,
          settings: id => { if (!pending) select(id, true); }
        });
        sessions.set(p.id, view);
        view.attach();
        if (sessions.size === 2 && !explicitLayout) split = true;
      }
      const count = sessions.size + data.profiles.filter(p => p.running === 'chat').length;
      document.getElementById('codeCount').textContent = count + (count > 1 ? ' sessions actives' : ' session active');
      document.getElementById('btnCodeSpace').dataset.count = count || '';
    }

    function layout() {
      const p = profile();
      duo.update(p,editing);
      const chatting = !!(chatMode && !editing && p && !p.archived);
      work.scope(chatting && p.projectId ? {id:p.id,projectId:p.projectId,dir:project(p)?.dir,running:!!p.running} : null);
      dialog.classList.toggle('is-chat', chatting);
      dialog.querySelector('[data-code="chat-view"]').setAttribute('aria-pressed',String(chatMode));
      dialog.querySelector('[data-code="terminal-view"]').setAttribute('aria-pressed',String(!chatMode));
      chatPane.hidden = history.hidden = !chatting;
      deck.hidden = splitButton.hidden = chatting;
      chat.show(chatting ? p : null, data.projects, tools[p?.tool], data.tools[p?.tool]);
      if (chatting) { panel.hidden = true; return; }
      const live = !editing && !settings && sessions.get(selected);
      if (!sessions.has(peer) || peer === selected) peer = [...sessions.keys()].find(id => id !== selected);
      const twin = split && (live || peer);
      splitButton.setAttribute('aria-pressed', String(split));
      deck.classList.toggle('is-split', !!twin);
      panel.hidden = !!live;
      panel.style.order = String(slot);
      placeholder.hidden = !twin || !!peer;
      placeholder.style.order = String(1 - slot);
      for (const [id, view] of sessions) {
        const current = live && id === selected;
        view.pane.hidden = !current && !(twin && id === peer);
        view.pane.classList.toggle('is-current', !!current);
        view.pane.style.order = String(current ? slot : 1 - slot);
      }
      if (live && dialog.open && !live.pane.contains(document.activeElement)) live.focus();
    }

    client.onOutput((id, token, text) => {
      const view = sessions.get(id);
      if (view?.token === token) view.write(text);
    });
    dialog.addEventListener('cancel', event => {
      if (document.activeElement?.closest('.code-session')) event.preventDefault();
    });
    dialog.addEventListener('close', () => {
      focusRequest=null;
      chatPane.classList.remove('is-switching');
      client.focus(false);
      document.getElementById('chatApiKey').value = '';
    });
    window.addEventListener('beforeunload', event => {
      if (sessions.size || data?.profiles.some(p => p.running === 'chat' || p.queued)) { event.preventDefault(); event.returnValue = true; }
    });

    function renderProfiles() {
      const row = p => {
        const label = p.running === 'chat' ? 'Réponse en cours…' : p.queued ? p.queued+' en attente' : p.sessionId ? 'Terminal ouvert · ' + base(project(p).dir)
          : p.running==='crew' ? 'Agent en mission…' : p.running==='review' ? 'Revue croisée…' : p.running==='suggest' ? 'Proposition de fusion…' :
            p.running ? 'Connexion en cours…' : p.team?.conflicts ? 'Conflits à résoudre' :
            p.team ? 'Copies à comparer' : (p.archived ? tools[p.tool] : (project(p) ? base(project(p).dir) : 'Aucun projet'));
        return `<button class="code-item" data-profile="${esc(p.id)}" aria-pressed="${selected === p.id && editing !== 'add'}">
          <span>${esc(p.name)}</span><small${p.running ? ' class="code-ok"' : ''}>${p.duo ? 'Duo · ' : ''}${esc(label)}</small></button>`;
      };
      side.innerHTML = Object.entries(tools).map(([id, name]) => {
        const list = data.profiles.filter(x => x.tool === id && !x.archived);
        return `<section class="code-group"><h4><span class="code-dot ${id}"></span>${name}
          <small class="${data.tools[id] ? 'code-ok' : ''}">${data.tools[id] ? 'Détecté' : 'Absent'}</small></h4>
          ${list.map(row).join('')}<button class="code-empty" data-code="add" data-tool="${id}">+ Ajouter un profil</button></section>`;
      }).join('');
      const archived = data.profiles.filter(x => x.archived);
      if (archived.length) side.innerHTML += `<details class="code-group"${profile()?.archived ? ' open' : ''}>
        <summary>Archives (${archived.length})</summary>${archived.map(row).join('')}</details>`;
    }

    function form(tool) {
      const rename = editing === 'rename';
      const p = profile();
      panel.innerHTML = `<form id="codeForm">
        <h3>${rename ? 'Renommer le profil' : (data.profiles.length ? 'Nouveau profil' : 'Créez votre premier profil')}</h3>
        <p>${data.profiles.length ? 'Un profil possède son propre dossier de configuration. L’outil officiel vous demandera de vous connecter séparément.'
          : 'Un profil correspond à un compte. AI Manager vous guide ensuite pour installer l’outil officiel, vous connecter et choisir un projet.'}</p>
        <fieldset ${disabled(rename)}><legend>Outil</legend><div class="code-choice">
        ${Object.entries(tools).map(([id, name]) => `<label><input type="radio" name="tool" value="${id}"${tool === id ? ' checked' : ''}>
          <span class="code-dot ${id}"></span><span>${name}<small>${data.tools[id] ? 'Détecté sur ce PC' : 'À installer'}</small></span></label>`).join('')}</div></fieldset>
        <label for="codeName">Nom du profil</label>
        <input id="codeName" class="form-input" maxlength="60" autocomplete="off" placeholder="Par exemple, Perso ou Studio" required>
        <div class="code-actions"><button type="submit" class="btn btn--primary">${rename ? 'Enregistrer' : 'Créer le profil'}</button>
          ${p ? '<button type="button" class="btn" data-code="cancel">Annuler</button>' : ''}</div>
        </form>`;
      const field = panel.querySelector('#codeName');
      if (rename) field.value = p.name;
      else if (!data.profiles.length) field.value = 'Perso';
      field.focus();
      field.select();
    }

    function failurePanel(p) {
      const failure = failures.get(p.id);
      if (!failure || p.running || (failure.projectId && failure.projectId !== p.projectId)) return '';
      const label = { login: 'Connexion non terminée', logout: 'Déconnexion non terminée',
        start: 'Session interrompue', resume: 'Reprise interrompue' }[failure.action] || 'Session interrompue';
      const code = Number.isInteger(failure.code) ? ' · code de sortie ' + failure.code : '';
      const advice = causes[failure.reason] || (failure.projectId
        ? 'Vérifiez la connexion et le dossier du projet. Si le problème persiste, contrôlez la version de l’outil.'
        : 'Vérifiez l’état du compte avant de relancer la procédure dans la fenêtre officielle.');
      return `<section class="code-failure" id="codeFailure" role="alert">
        <div class="code-row"><strong>${label}${code}</strong><button class="tb" data-code="dismiss">Masquer</button></div>
        <p>${advice}</p>
        ${failure.detail ? '<details><summary>Détail de l’erreur</summary><pre>' + esc(failure.detail) + '</pre></details>' : ''}
      </section>`;
    }

    function details(p) {
      const dir = project(p);
      const installed = data.tools[p.tool];
      const active = !!p.running;
      const noCli = disabled(!installed || active);
      const noLaunch = disabled(!dir || !installed || active);
      const auth = p.running === 'chat' ? 'Réponse en cours…' : p.running==='crew' ? 'Agent en mission…' :
        p.sessionId ? 'Session active' : active ? 'Connexion en cours…' : (installed ? states[p.auth] : 'Outil non détecté');
      const login = p.auth === 'subscription' || p.auth === 'other'
        ? '<button class="btn-sm" data-code="logout"' + noCli + '>Se déconnecter</button>'
        : '<button class="btn-sm" data-code="login"' + noCli + '>Se connecter</button>';
      const hint = p.tool === 'codex' ? 'Installez Codex CLI ou l’application officielle du Microsoft Store.' : 'Installez Claude Code avec la commande officielle, winget ou npm.';
      panel.innerHTML = `<div class="code-row">
        <div class="code-identity"><span class="code-muted">${tools[p.tool]}</span><h3>${esc(p.name)}</h3></div>
        <div class="code-actions"><button class="tb" data-code="rename"${disabled(active)}>${icon('pen')}Renommer</button>
        <button class="tb" data-code="archive"${disabled(active)}>${p.archived ? 'Restaurer' : 'Archiver'}</button></div>
      </div>`;
      if (p.archived) {
        panel.innerHTML += '<p>Profil archivé. Le dossier, la connexion éventuelle et les notes sont conservés. Restaurez le profil pour y accéder.</p>';
        return;
      }
      panel.innerHTML += `${failurePanel(p)}<div class="code-row code-auth">
          <span class="${active || p.auth === 'subscription' ? 'code-ok' : ''}">${auth}</span>
          <div class="code-actions"><button class="btn-sm" data-code="check"${noCli}>Vérifier</button>${login}</div>
        </div>
        ${!installed ? '<p class="code-warning">' + hint + ' La détection reprend à votre retour. <button class="tb" data-code="install-page">Page officielle</button></p>' : ''}
        ${p.running === 'chat' ? '<p>Une réponse est en cours. Revenez dans Chat pour la suivre ou l’arrêter.</p>' :
          p.running==='crew' ? '<p>Ouvrez Agents pour suivre la mission ou l’arrêter.</p>' :
          active && !p.sessionId ? '<p>Terminez la procédure dans la fenêtre de l’outil officiel.</p>' : ''}
        <div class="code-block">
          <div class="code-row"><label for="codeProject">Projet local</label>
          ${dir ? '<button class="tb" data-code="forget"' + disabled(active) + '>Oublier le projet</button>' : ''}</div>
          <div class="code-actions">
            <select id="codeProject" class="form-input"${disabled(active || !data.projects.length)}>
              ${!dir ? '<option value="" selected disabled>Choisir un projet…</option>' : ''}
              ${data.projects.map(x => `<option value="${esc(x.id)}"${dir === x ? ' selected' : ''}>${esc(data.projects.some(y => x !== y && base(x.dir) === base(y.dir)) ? x.dir : base(x.dir))}</option>`).join('')}
            </select>
            <button class="btn" data-code="choose"${disabled(active)}>${icon('folder-open')}Parcourir…</button>
          </div>
          ${dir ? `<p class="code-path">${esc(dir.dir)}</p>` : ''}
          <div class="code-actions code-launch">
            ${p.sessionId ? '<button class="btn btn--primary" data-code="back">Retour à la session</button>' : `
            <button class="btn btn--primary" data-code="start"${noLaunch}>${icon('terminal')}Nouvelle session</button>
            <button class="btn" data-code="resume" title="Ouvrir le sélecteur de sessions de l’outil"${noLaunch}>Reprendre…</button>`}
            <button class="btn" data-code="editor"${disabled(!dir)}>${icon('code')}Éditeur</button>
          </div>
          ${p.lastRun ? '<p>Dernier lancement le ' + esc(new Date(p.lastRun).toLocaleString('fr-FR')) + '</p>' : ''}
        </div>
        ${dir ? `<div class="code-block">
          <div class="code-row"><label for="codeNote">Note de reprise</label><span class="code-muted">Privée · profil et projet actuels</span></div>
          <textarea id="codeNote" maxlength="4000" class="form-input" placeholder="Ce qui est fait, les fichiers utiles, la prochaine étape…"></textarea>
          <div class="code-row"><span class="code-muted" id="codeDraft"></span><button class="btn-sm" data-code="note">Enregistrer la note</button></div>
        </div>` : '<p>Choisissez un dossier de confiance. L’outil pourra modifier ses fichiers et envoyer du contexte au fournisseur.</p>'}`;
      if (p.team) {
        for (const control of panel.querySelectorAll('#codeProject,[data-code="archive"],[data-code="forget"],[data-code="choose"],[data-code="editor"],[data-code="start"],[data-code="resume"]')) control.disabled = true;
      }
      if (p.duo) {
        for (const control of panel.querySelectorAll('#codeProject,[data-code="archive"],[data-code="forget"],[data-code="choose"]')) control.disabled = true;
        panel.querySelector('#codeNote').closest('.code-block').remove();
      } else if (dir) {
        panel.querySelector('#codeNote').value = drafts.get(noteKey(p)) ?? p.notes.find(n => n.projectId === p.projectId)?.text ?? '';
        if (drafts.has(noteKey(p))) panel.querySelector('#codeDraft').textContent = 'Brouillon non enregistré';
      }
    }

    function render(tool) {
      const p = profile();
      if (!p) editing = 'add';
      renderProfiles();
      layout();
      if (panel.hidden) { panel.replaceChildren(); return; }
      if (editing) form(tool || (editing === 'rename' ? p.tool : (data.tools.codex ? 'codex' : 'claude')));
      else details(p);
      hydrateIcons(panel);
    }

    async function refresh(detect = false, preserve = false) {
      const result = await client.list(detect);
      if (!result.ok) {
        data = null;
        work.scope(null);
        chat.show(null);
        chatPane.hidden = history.hidden = true;
        deck.hidden = panel.hidden = false;
        side.replaceChildren();
        panel.textContent = 'Chargement impossible. Réessayez avec Actualiser.';
        tell(errors[result.error] || errors.storage, true);
        return;
      }
      const recovered = result.restored && !data?.restored;
      data = result;
      if (recovered) tell();
      crew.count(data);
      syncSessions();
      if (!profile()) selected = data.profiles.find(p => !p.archived)?.id || data.profiles[0]?.id;
      if (preserve && editing && panel.querySelector('form')) { renderProfiles(); layout(); return; }
      const note = panel.querySelector('#codeNote');
      const caret = note && document.activeElement === note ? [note.selectionStart, note.selectionEnd] : null;
      render();
      const next = panel.querySelector('#codeNote');
      if (caret && next) { next.focus(); next.setSelectionRange(...caret); }
    }

    // Après une connexion ou une déconnexion, lire l'état du compte sans
    // demander un clic sur « Vérifier ».
    const unchecked = new Set();
    async function sync() {
      for (const id of [...unchecked]) {
        unchecked.delete(id);
        await client.check(id);
      }
      return refresh(false, true);
    }
    let reload = false;
    async function transaction(fn) {
      if (pending) return;
      pending = true;
      dialog.setAttribute('aria-busy', 'true');
      try { await fn(); }
      catch { tell(errors.storage, true); }
      finally {
        pending = false;
        dialog.removeAttribute('aria-busy');
        chatPane.classList.remove('is-switching');
        if (focusRequest?.profileOnly) {
          const {id}=focusRequest;
          focusRequest=null;
          if (dialog.open && data?.profiles.some(p=>p.id===id && !p.archived)) select(id);
        }
        if (focusRequest) {
          const {id,thread,source}=focusRequest;
          focusRequest=null;
          reload=false;
          focusChat(id,thread,source);
        } else if (reload && dialog.open) { reload = false; transaction(sync); }
        else if (showConflicts) {
          const owner=showConflicts;
          showConflicts=null;
          if (dialog.open && !editing && owner===selected && profile()?.team?.conflicts && !profile().running &&
              !document.querySelector('dialog[open]:not(#codeSpace)')) duo.open(profile(),data);
        }
      }
    }

    async function change(method, args, success) {
      if (method === 'run') failures.delete(args[0]);
      const result = await client[method](...args);
      if (!result.ok) {
        if (method === 'run' || method === 'project') await refresh();
        if (result.error === 'cancelled') tell();
        else if (result.error === 'connected') tell('Ce compte est déjà connecté.');
        else tell(errors[result.error] || errors.storage, true);
        return;
      }
      if (method === 'editor') {
        dialog.close();
        if (document.getElementById('idePanel').classList.contains('collapsed')) toggleIdePanel();
        if (document.getElementById('fileExplorer').classList.contains('collapsed')) toggleExplorer();
        await editor.showFolder(result.dir);
        return;
      }
      if (result.id) { selected = result.id; settings = false; }
      if (method === 'run') settings = false;
      if (method === 'note' && drafts.get(noteKey(profile())) === args[2]) drafts.delete(noteKey(profile()));
      if (method === 'forget') {
        for (const k of drafts.keys()) if (k.endsWith('/' + args[0])) drafts.delete(k);
        for (const [id, f] of failures) if (f.projectId === args[0]) failures.delete(id);
      }
      if (method === 'project' || method === 'archive') failures.delete(args[0]);
      editing = null;
      tell(success);
      await refresh();
      if (method === 'check' && data) tell(states[profile().auth] + '. ' + tip);
    }

    dialog.addEventListener('submit', event => {
      event.preventDefault();
      if (event.target.id !== 'codeForm') return;
      const name = panel.querySelector('#codeName').value.trim();
      const tool = panel.querySelector('input:checked').value;
      tell('Enregistrement chiffré du profil…');
      transaction(() => editing === 'rename' ? change('rename', [selected, name], 'Profil renommé.')
        : change('add', [tool, name], 'Profil créé. Utilisez un profil distinct par compte.'));
    });
    dialog.addEventListener('change', event => {
      if (event.target.id === 'codeProject') transaction(() => change('project', [selected, event.target.value]));
    });
    dialog.addEventListener('input', event => {
      if (event.target.id === 'codeNote') {
        drafts.set(noteKey(profile()), event.target.value);
        panel.querySelector('#codeDraft').textContent = 'Brouillon non enregistré';
      }
    });
    dialog.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button || button.disabled) return;
      const cmd = button.dataset.code;
      if (cmd === 'close') { dialog.close(); return; }
      if (button.dataset.sessionAction || (!cmd && !button.dataset.profile)) return;
      if (pending) {
        if (button.dataset.profile && dialog.classList.contains('is-chat') && side.contains(button)) {
          deferNavigation({id:button.dataset.profile,profileOnly:true});
        }
        return;
      }
      tell();
      if (cmd === 'profiles') {
        const hidden = dialog.classList.toggle('hide-profiles');
        sideButton.setAttribute('aria-pressed', String(!hidden));
        return;
      }
      if (cmd === 'split') { split = !split; explicitLayout = true; layout(); return; }
      if (cmd === 'refresh') { detect(true); return; }
      if (!data) return;
      if (cmd === 'chat-view' || cmd === 'terminal-view') {
        work.close();
        chatMode = cmd === 'chat-view';
        if (profile()) { editing = null; render(); }
        else {
          dialog.querySelector('[data-code="chat-view"]').setAttribute('aria-pressed',String(chatMode));
          dialog.querySelector('[data-code="terminal-view"]').setAttribute('aria-pressed',String(!chatMode));
        }
        return;
      }
      if (button.dataset.profile) { select(button.dataset.profile); return; }
      if (cmd === 'back') { select(selected); return; }
      if (cmd === 'dismiss') { failures.delete(selected); render(); return; }
      if (cmd === 'add' || cmd === 'rename' || cmd === 'cancel') {
        editing = cmd === 'cancel' ? null : cmd;
        render(button.dataset.tool);
        return;
      }
      const p = profile();
      if (!p || !cmd) return;
      if (cmd === 'duo') { duo.open(p,data); return; }
      transaction(async () => {
        const pair = [p.id, p.projectId];
        switch (cmd) {
          case 'chat-folder': return change('project', [p.id, null]);
          case 'chat-auth':
            return p.auth === 'signedOut' ? change('run', [...pair, 'login'], 'Terminez la connexion dans l’outil officiel.')
              : change('check', [p.id]);
          case 'install-page': return client.installHelp(p.tool);
          case 'archive': return change('archive', [p.id, !p.archived]);
          case 'choose': return change('project', [p.id, null]);
          case 'forget':
            if (window.confirm('Oublier ce projet, ses tâches planifiées et ses notes pour tous les profils ? Les fichiers resteront sur le disque.')) {
              return change('forget', [p.projectId], 'Projet oublié.');
            }
            break;
          case 'editor': return change('editor', pair);
          case 'note': return change('note', [...pair, panel.querySelector('#codeNote').value], 'Note enregistrée localement.');
          case 'check':
            tell('Vérification de la connexion…');
            return change('check', [p.id]);
          case 'start': case 'resume': case 'login': case 'logout':
            tell('Préparation du terminal…');
            return change('run', [...pair, cmd], 'Terminal ouvert. Les commandes et les autorisations restent dans l’outil officiel.');
        }
      });
    });

    client.onClosed((id, success, token, failure) => {
      const view = sessions.get(id);
      if (token && view && view.token !== token) return;
      if (!success && failure) failures.set(id, failure);
      else failures.delete(id);
      if (token && view) { view.dispose(); sessions.delete(id); }
      document.getElementById('btnCodeSpace').dataset.count = sessions.size || '';
      if (!dialog.open) return;
      const closed = data?.profiles.find(x => x.id === id);
      if (closed) {
        const message = token ? 'Terminal fermé.' : closed.running === 'logout' ? 'Déconnexion terminée.' : 'Connexion terminée.';
        tell(tools[closed.tool] + ' · ' + closed.name + ' — ' + (success ? message : 'Arrêt inattendu. Consultez le détail dans ce profil.'), !success);
      }
      if (!token && success) unchecked.add(id);
      if (pending) reload = true;
      else transaction(sync);
    });

    // Retour d'une installation : l'outil manquant est recherché sans clic.
    let searched = 0;
    function detect(asked) {
      transaction(async () => {
        await refresh(true, true);
        const p = profile();
        if (asked && data && p && !p.archived && !data.tools[p.tool]) {
          tell(tools[p.tool] + ' n’est pas encore détecté. Vérifiez que l’installation est terminée, puis réessayez.', true);
        }
      });
    }
    window.addEventListener('focus', () => {
      const p = profile();
      if (!dialog.open || pending || !p || p.archived || data.tools[p.tool] || Date.now() - searched < 3000) return;
      searched = Date.now();
      detect(false);
    });
    return {
      current: () => selected,
      openThread:focusChat,
      open() {
        if (dialog.open) return;
        dialog.showModal();
        tell(data ? undefined : 'Recherche de Codex et Claude Code…');
        transaction(async () => {
          await refresh();
          if (data) tell();
        });
      }
    };
  }
  OVCR.codeSpace = { init };
})();
