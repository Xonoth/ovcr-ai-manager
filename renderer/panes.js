// ===== [OVCR] AI Manager — panneaux de service (renderer/panes.js) =====
//
// Phase 3, P6 lot 4 : code déplacé tel quel depuis renderer/app.js.
// Vue simple ou scindée, ouverture d'un service dans un panneau (webview
// sur la partition persist:<profil> du compte), écran de chargement et
// écrans d'erreur (renderer/pane-errors.js), bandeau « hors ligne »,
// fermeture d'un panneau.
//
// Ne fait rien au chargement : app.js appelle OVCR.panes.init() au
// démarrage, au même moment qu'auparavant. setLayout, openService et
// closePane2 restent des fonctions window.* appelées par les boutons, la
// palette et la liste des comptes (délégation dans app.js).

(function () {
  'use strict';

  // ctx.api : pont window.ovcr ; ctx.SERVICES : liste des services ;
  // ctx.renderAccounts, ctx.saveCollapsed : liste des comptes (app.js).
  // ctx.pillFor, ctx.onAccountsRender : pastille de cooldown et abonnement au
  // rendu de la liste des comptes (renderer/accounts-ui.js, 1.13.0).
  function init({ api, SERVICES, renderAccounts, saveCollapsed, pillFor, onAccountsRender }) {
    const { escapeHtml, showToast } = OVCR;
    const state = OVCR.state;

    // Layout. Les webviews ne sont jamais déplacées ni recréées : le
    // panneau 2 est seulement caché (classe active) en vue simple.
    window.setLayout = function(mode, btn) {
      state.layoutMode = mode;
      // Boutons de la barre du haut seulement (la palette a aussi des data-cmd="layout").
      document.querySelectorAll('.workspace-header [data-cmd="layout"]').forEach(b => {
        const on = Number(b.getAttribute('data-layout')) === mode;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', String(on));
      });
      const pane2 = document.getElementById('pane2');
      const resizerPane = document.getElementById('resizerPane');
      const pane1 = document.getElementById('pane1');
      if (mode === 2) {
        pane2.classList.add('active');
        if (resizerPane) resizerPane.style.display = 'block';
      } else {
        pane2.classList.remove('active');
        state.activePaneId = 1;
        if (resizerPane) resizerPane.style.display = 'none';
        if (pane1) pane1.style.flex = '1'; // on rend toute la largeur au panneau unique
      }
      state.targetChosen = false;
      updateClosePane2Btn();
      updateTarget();
      renderAccounts(); // surlignage des services ouverts (le panneau 2 apparaît ou disparaît)
    }

    // Panneau qui recevra le prochain service. Vue scindée : un panneau VIDE
    // est servi en priorité (cas typique : panneau 2 fermé -> le prochain
    // service le remplit au lieu d'écraser le panneau 1), sauf si
    // l'utilisateur a choisi un panneau d'un clic (1.13.0). Quand les deux
    // panneaux sont occupés, l'alternance habituelle continue.
    function nextPaneId() {
      if (state.layoutMode !== 2) return 1;
      if (!state.targetChosen) {
        const p1Full = !!document.querySelector('#pane1 webview');
        const p2Full = !!document.querySelector('#pane2 webview');
        if (p1Full && !p2Full) return 2;
        if (!p1Full && p2Full) return 1;
      }
      return state.activePaneId === 2 ? 2 : 1;
    }

    // Surligne (en vue scindée) le panneau qui recevra le prochain service.
    function updateTarget() {
      const target = state.layoutMode === 2 ? nextPaneId() : 0;
      [1, 2].forEach(n => {
        const el = document.getElementById('pane' + n);
        if (el) el.classList.toggle('is-target', n === target);
      });
    }

    window.openService = function(accId, svcId, destination) {
      const acc = state.accounts.find(a => a.id === accId);
      const svc = SERVICES.find(s => s.id === svcId);
      if (!acc || !svc) return;

      state.activeAccountId = accId;
      // Ouvrir un service (carte OU palette Ctrl+K) déplie la carte concernée :
      // confirmation visuelle du compte utilisé même si elle était repliée.
      if (!state.expandedAccounts.has(accId)) { state.expandedAccounts.add(accId); saveCollapsed(); }

      state.activePaneId = nextPaneId();
      state.targetChosen = false;
      const pane = document.getElementById(`pane${state.activePaneId}`);
      mountService(pane, acc, svc, destination);
      state.lastPaneId = state.activePaneId; // panneau « actif » : le dernier utilisé (raccourcis)
      renderAccounts(); // après le montage : la ligne du service ouvert est surlignée

      if (state.layoutMode === 2) {
        state.activePaneId = state.activePaneId === 1 ? 2 : 1;
      }
      updateClosePane2Btn();
      updateTarget();
      showToast(`${svc.name} ouvert avec ${acc.name}`);
    }

    // Vue scindée : un clic sur un panneau (en-tête, ou panneau vide) le
    // désigne pour le prochain service. Les clics DANS une webview restent au
    // site (ils n'arrivent pas jusqu'ici).
    document.getElementById('webviewArea').addEventListener('click', (e) => {
      if (state.layoutMode !== 2 || e.target.closest('button')) return;
      const wrapper = e.target.closest('.pane-wrapper');
      if (!wrapper) return;
      state.activePaneId = wrapper.id === 'pane2' ? 2 : 1;
      state.targetChosen = true;
      updateTarget();
    });

    // En-tête d'un panneau (1.13.0) : service, compte, pastille de cooldown,
    // recharger, ouvrir dans le navigateur, fermer. Recréé avec la webview
    // (mountService) ; sa pastille suit la liste des comptes (refreshHeads).
    function buildHead(pane, acc, svc, actions) {
      const head = document.createElement('div');
      head.className = 'pane-head';
      head.title = '';
      const dot = document.createElement('span');
      dot.className = 'pane-head__dot';
      dot.style.setProperty('--c', `var(--${svc.id})`); // svc.id vient de SERVICES (valeurs sûres)
      const name = document.createElement('span');
      name.className = 'pane-head__svc';
      name.textContent = svc.shortName || svc.name;
      if (svc.shortName) name.title = svc.name;
      const sep = document.createElement('span');
      sep.className = 'pane-head__sep';
      sep.textContent = '·';
      const accName = document.createElement('span');
      accName.className = 'pane-head__acc';
      accName.textContent = acc.name;
      const mail = document.createElement('span');
      mail.className = 'pane-head__mail';
      mail.textContent = acc.email;
      const pill = document.createElement('button');
      pill.className = 'cd-pill pane-head__cd';
      pill.addEventListener('click', () => toggleCooldown(acc.id, svc.id));
      pill.addEventListener('contextmenu', (e) => { e.preventDefault(); openCooldownEnd(acc.id, svc.id); });
      const fill = document.createElement('span');
      fill.className = 'pane-head__fill';
      head.append(dot, name, sep, accName, mail, pill, fill);
      for (const [icon, label, fn] of actions) {
        const b = document.createElement('button');
        b.className = 'pane-head__btn';
        b.title = label;
        b.setAttribute('aria-label', label);
        b.innerHTML = `<span class="ic" data-icon="${icon}"></span>`;
        b.addEventListener('click', fn);
        head.appendChild(b);
      }
      hydrateIcons(head);
      refreshHead(pane, head);
      return head;
    }

    // Pastille de l'en-tête : même état que la liste des comptes.
    function refreshHead(pane, head) {
      const pill = head && head.querySelector('.pane-head__cd');
      const acc = state.accounts.find(a => a.id === pane.dataset.acc);
      if (!pill) return;
      if (!acc || !acc.cooldowns) { pill.hidden = true; return; }
      const p = pillFor(acc, pane.dataset.svc);
      pill.hidden = false;
      pill.textContent = p.text;
      pill.title = p.title;
      pill.setAttribute('data-cd-state', p.state);
      pill.classList.toggle('confirming', p.pending);
      // Nom ou e-mail modifiés entre-temps : l'en-tête suit.
      head.querySelector('.pane-head__acc').textContent = acc.name;
      head.querySelector('.pane-head__mail').textContent = acc.email;
    }
    function refreshHeads() {
      ['pane1', 'pane2'].forEach(id => {
        const pane = document.getElementById(id);
        if (pane) refreshHead(pane, pane.querySelector(':scope > .pane-head'));
      });
    }
    onAccountsRender(refreshHeads);

    // === Panneau de service : webview + chargement + écran d'erreur (lot 4) ===
    // Tout est recréé à chaque montage : pane.innerHTML='' détruit l'ancienne
    // <webview> (le processus invité Chromium est libéré) et, avec elle, ses
    // écouteurs. Un remontage (« Recharger le service ») recrée la webview sur
    // la MÊME partition persist:<profil> : la session de connexion est conservée.
    const PE = window.OVCRPaneErrors;
    function mountService(pane, acc, svc, destination) {
      pane.innerHTML = '';
      pane.dataset.acc = acc.id;
      pane.dataset.svc = svc.id;
      const paneNo = pane.id === 'pane2' ? 2 : 1;

      // En-tête (1.13.0), puis corps : chargement, webview et écrans d'erreur
      // sont dans le corps, sous l'en-tête qui reste toujours visible.
      // Les actions sont définies plus bas (même fonctions que l'écran d'erreur).
      const head = buildHead(pane, acc, svc, [
        ['rotate', 'Recharger ce panneau', () => reload()],
        ['external', 'Ouvrir dans le navigateur (sans la session de ce compte)', () => openInBrowser()],
        ['xmark', `Fermer le panneau ${paneNo} (libère la mémoire)`, () => close()]
      ]);
      const body = document.createElement('div');
      body.className = 'pane-body';
      pane.append(head, body);

      // Feedback de chargement : spinner + nom du service/compte le temps que la
      // page charge. L'animation CSS ne vit que tant que l'overlay est visible.
      const loading = document.createElement('div');
      loading.className = 'pane-loading';
      loading.innerHTML = `<div class="pane-spinner"></div><span>Connexion à ${escapeHtml(svc.name)} — ${escapeHtml(acc.name)}…</span>`;
      body.appendChild(loading);

      const webview = document.createElement('webview');
      webview.setAttribute('partition', `persist:${acc.profile}`);
      const start = destination || svc.url;
      webview.setAttribute('src', start);
      webview.setAttribute('allowpopups', '');
      webview.style.width = '100%';
      webview.style.height = '100%';
      webview.style.flex = '1 1 0'; // laisse la place au bandeau « hors ligne » éventuel
      webview.style.minHeight = '0';
      body.appendChild(webview);

      let failed = false;          // un échec est affiché pour la navigation en cours
      let errorBox = null;
      let lastFailure = null;      // { kind, code, description, host, at }
      const showLoading = () => { loading.hidden = false; };
      const hideLoading = () => { loading.hidden = true; };
      // Filet de 10 s si aucun événement ne vient (webview morte) : on ne
      // masque jamais le panneau indéfiniment.
      const safety = setTimeout(hideLoading, 10000);

      function hideError() {
        if (errorBox) { errorBox.remove(); errorBox = null; }
      }

      function showError(info, actions) {
        hideLoading();
        hideError();
        lastFailure = { ...info, service: svc.id, account: acc.id, at: new Date().toLocaleTimeString() };
        console.warn('[panneau]', info.kind, info.code !== undefined ? 'code ' + info.code : '', info.host || '', 'service', svc.id, 'compte', acc.id);
        errorBox = document.createElement('div');
        errorBox.className = 'pane-error';
        errorBox.setAttribute('role', 'alert');
        const icon = document.createElement('span');
        icon.className = 'ic pane-error__icon';
        icon.setAttribute('data-icon', 'triangle-exclamation');
        const title = document.createElement('div');
        title.className = 'pane-error__title';
        title.textContent = info.title;
        const detail = document.createElement('div');
        detail.className = 'pane-error__detail';
        detail.textContent = info.detail;
        const meta = document.createElement('div');
        meta.className = 'pane-error__meta';
        meta.textContent = `${svc.name} — ${acc.name}`;
        const bar = document.createElement('div');
        bar.className = 'pane-error__actions';
        const diagBox = document.createElement('pre');
        diagBox.className = 'pane-error__diag';
        diagBox.hidden = true;
        const all = [...actions, ['Informations de diagnostic', () => {
          diagBox.textContent = [
            `Problème : ${lastFailure.kind}`,
            lastFailure.code !== undefined ? `Code : ${lastFailure.code}${lastFailure.description ? ' (' + lastFailure.description + ')' : ''}` : null,
            lastFailure.host ? `Site : ${lastFailure.host}` : null,
            `Service : ${svc.id} · panneau ${paneNo}`,
            `Connexion Internet : ${navigator.onLine ? 'oui' : 'non'}`,
            `Heure : ${lastFailure.at}`
          ].filter(Boolean).join('\n');
          diagBox.hidden = !diagBox.hidden;
        }]];
        all.forEach(([label, fn], i) => {
          const b = document.createElement('button');
          b.className = i === 0 ? 'btn btn--primary' : 'btn';
          b.textContent = label;
          b.addEventListener('click', fn);
          bar.appendChild(b);
        });
        errorBox.append(icon, title, detail, meta, bar, diagBox);
        hydrateIcons(errorBox);
        body.appendChild(errorBox);
      }

      const retry = (url) => {
        failed = false;
        hideError();
        showLoading();
        webview.loadURL(url || start).catch(() => console.warn('[panneau] échec du nouvel essai'));
      };
      const remount = () => mountService(pane, acc, svc, destination);
      pane.ovcrReload = () => reload(); // F5 / Ctrl+R (menu de l'application, 1.13.0)
      // « Recharger » de l'en-tête : la page du site est rechargée dans la MÊME
      // webview (rien n'est recréé) ; après un plantage, la webview est recréée.
      const reload = () => {
        if (failed) return remount();
        try { webview.reload(); }
        catch (e) { console.warn('[panneau] rechargement :', e && e.message); remount(); }
      };
      const openInBrowser = () => api.services.openInBrowser(svc.url).then(ok => {
        if (ok) showToast(`${svc.name} ouvert dans votre navigateur (hors de l'application, sans la session de ce compte)`, 'warning');
        else showToast('Ouverture dans le navigateur impossible', 'error');
      }).catch(e => { console.error('[panneau] navigateur :', e && e.message); showToast('Ouverture dans le navigateur impossible', 'error'); });
      const close = () => closePane(paneNo);

      webview.addEventListener('did-start-loading', () => { if (!failed) showLoading(); });
      webview.addEventListener('dom-ready', () => { clearTimeout(safety); hideLoading(); });
      if (svc.id === 'claude' || svc.id === 'chatgpt') {
        webview.addEventListener('dom-ready', () => {
          if (!webview.isConnected) return;
          api.library.attach(acc.id,svc.id,webview.getWebContentsId()).catch(() => {});
        });
      }
      webview.addEventListener('did-stop-loading', hideLoading);

      webview.addEventListener('did-fail-load', (e) => {
        if (!PE || !PE.isRelevantFailure(e.errorCode, e.isMainFrame)) return;
        failed = true;
        const info = PE.classifyLoadError(e.errorCode, navigator.onLine);
        const url = e.validatedURL;
        showError({ ...info, code: e.errorCode, description: e.errorDescription, host: PE.hostOf(url) }, [
          ['Réessayer', () => retry(url)],
          ['Recharger le service', remount],
          ['Ouvrir dans le navigateur', openInBrowser],
          ['Fermer le panneau', close]
        ]);
      });

      webview.addEventListener('render-process-gone', (e) => {
        const d = e.details || e;
        if (d.reason === 'clean-exit') return;
        failed = true;
        showError({ ...(PE ? PE.classifyCrash(d.reason) : { kind: 'crashed', title: 'Le panneau s\'est arrêté', detail: '' }), code: d.exitCode, description: d.reason }, [
          ['Recharger le service', remount],
          ['Ouvrir dans le navigateur', openInBrowser],
          ['Fermer le panneau', close]
        ]);
      });

      webview.addEventListener('unresponsive', () => {
        showError(PE ? PE.unresponsive() : { kind: 'unresponsive', title: 'Le service ne répond plus', detail: '' }, [
          ['Attendre', hideError],
          ['Recharger le service', remount],
          ['Fermer le panneau', close]
        ]);
      });
      webview.addEventListener('responsive', () => {
        if (errorBox && lastFailure && lastFailure.kind === 'unresponsive') hideError();
      });

      updateOfflineStrip(pane);
    }

    // Bandeau discret « hors ligne » en haut des panneaux ouverts : une page déjà
    // chargée peut rester utilisable un moment, on ne la masque donc pas.
    function updateOfflineStrip(pane) {
      let strip = pane.querySelector('.pane-offline');
      const show = !navigator.onLine && !!pane.querySelector('webview');
      if (show && !strip) {
        strip = document.createElement('div');
        strip.className = 'pane-offline';
        strip.textContent = 'Hors ligne : ce panneau ne peut plus joindre le service. Il se mettra à jour au retour de la connexion (ou rechargez-le).';
        const head = pane.querySelector(':scope > .pane-head');
        if (head) head.after(strip); else pane.prepend(strip);
      } else if (!show && strip) {
        strip.remove();
      }
    }
    const updateAllOfflineStrips = () => ['pane1', 'pane2'].forEach(id => updateOfflineStrip(document.getElementById(id)));
    window.addEventListener('offline', () => { console.warn('[réseau] connexion perdue'); updateAllOfflineStrips(); });
    window.addEventListener('online', () => { console.log('[réseau] connexion rétablie'); updateAllOfflineStrips(); });

    // Ferme un panneau (bouton « Fermer le panneau 2 » ou écran d'erreur).
    function closePane(n) {
      const pane = document.getElementById(`pane${n}`);
      if (!pane || !pane.querySelector('webview')) return false;
      // innerHTML='' détruit la <webview> -> Electron tue le process invité
      // Chromium et libère sa mémoire. On restaure le placeholder d'origine.
      pane.innerHTML = emptyPaneHtml(n);
      delete pane.ovcrReload;
      delete pane.dataset.acc;
      delete pane.dataset.svc;
      hydrateIcons(pane);
      // (openService re-ciblera de lui-même un panneau vide en vue scindée.)
      updateClosePane2Btn();
      updateTarget();
      renderAccounts(); // retire le surlignage de la ligne du service fermé
      return true;
    }

    // Panneau vide (même texte qu'index.html, plus l'indication du panneau cible).
    function emptyPaneHtml(n) {
      return `<div class="pane-empty"><span class="ic" data-icon="robot"></span><span>Panneau ${n} vide</span><span class="pane-empty__hint">Le prochain service s'ouvrira ici</span></div>`;
    }

    // Bouton « Fermer le panneau 2 » de la barre du haut : affiché seulement
    // si une webview vit dans le panneau 2 alors qu'il est CACHÉ (vue simple) :
    // c'est le cas où elle consomme de la RAM sans être visible. En vue
    // scindée, la croix de l'en-tête du panneau 2 fait la même chose (1.13.0).
    function updateClosePane2Btn() {
      const btn = document.getElementById('btnClosePane2');
      if (btn) btn.style.display = state.layoutMode !== 2 && document.querySelector('#pane2 webview') ? '' : 'none';
    }

    window.closePane2 = function() {
      if (closePane(2)) showToast('Panneau 2 fermé (mémoire libérée)');
    }

    // Service ouvert dans un panneau VISIBLE (surlignage de sa ligne).
    // === 1.13.0 : palette (Ctrl+Entrée) et raccourcis clavier ===
    // Ouvre un service dans l'AUTRE panneau que la cible surlignée ; en vue
    // simple, passe d'abord en vue scindée (le panneau 2 n'est jamais déplacé).
    window.openServiceInOtherPane = function(accId, svcId) {
      // Vue simple : l'autre panneau est le 2 (caché jusque-là).
      if (state.layoutMode !== 2) { setLayout(2); state.activePaneId = 2; }
      else state.activePaneId = nextPaneId() === 1 ? 2 : 1;
      state.targetChosen = true;
      openService(accId, svcId);
    };

    // Vue scindée : l'autre panneau devient la cible du prochain service.
    OVCR.panes.switchTarget = function() {
      if (state.layoutMode !== 2) return false;
      state.activePaneId = nextPaneId() === 1 ? 2 : 1;
      state.targetChosen = true;
      updateTarget();
      return true;
    };

    // Même service, compte précédent / suivant (dir = -1 / +1), dans le
    // panneau actif (le dernier utilisé). Les comptes hors cooldown pour ce
    // service passent d'abord ; à défaut, le suivant dans la liste.
    OVCR.panes.switchAccount = function(dir, isFree) {
      const n = state.layoutMode === 2 ? (state.lastPaneId === 2 ? 2 : 1) : 1;
      const pane = document.getElementById('pane' + n);
      if (!pane || !pane.querySelector('webview')) return false;
      const svcId = pane.dataset.svc;
      const list = state.accounts.filter(a => a.services.includes(svcId));
      const i = list.findIndex(a => a.id === pane.dataset.acc);
      if (list.length < 2 || i < 0) return false;
      const step = k => list[(i + dir * k + list.length * 2) % list.length];
      let next = null;
      for (let k = 1; k < list.length && !next; k++) if (isFree(step(k), svcId)) next = step(k);
      next = next || step(1);
      state.activePaneId = n;
      state.targetChosen = true;
      openService(next.id, svcId);
      return true;
    };

    // Recharge le panneau actif (le dernier utilisé ; le 1 en vue simple).
    OVCR.panes.reloadActive = function() {
      const n = state.layoutMode === 2 ? (state.lastPaneId === 2 ? 2 : 1) : 1;
      const pane = document.getElementById('pane' + n);
      if (!pane || typeof pane.ovcrReload !== 'function') return false;
      pane.ovcrReload();
      return true;
    };

    OVCR.panes.isOpen = function(accId, svcId) {
      return [1, 2].some(n => {
        if (n === 2 && state.layoutMode !== 2) return false;
        const pane = document.getElementById('pane' + n);
        return !!pane && pane.dataset.acc === accId && pane.dataset.svc === svcId && !!pane.querySelector('webview');
      });
    };

    updateTarget();
    return { refreshHeads };
  }

  OVCR.panes = { init };
})();
