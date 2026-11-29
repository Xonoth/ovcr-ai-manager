// ===== [OVCR] AI Manager — liste des comptes (renderer/accounts-ui.js) =====
//
// Phase 3, P6 lot 5 : code déplacé tel quel depuis renderer/app.js.
// Cartes des comptes (repli mémorisé), statistiques, boutons de cooldown
// (règle du service, confirmation en deux clics, échéance saisie à la main
// depuis la 1.12.0), palette Ctrl+K (et Échap pour fermer les
// fenêtres), fenêtres d'ajout, de modification et de suppression d'un compte.
// Les comptes eux-mêmes sont dans OVCR.state ; leur enregistrement passe par
// saveAccounts (fourni par app.js), qui respecte le mode protégé.
//
// Ne fait rien au chargement : app.js appelle OVCR.accountsUi.init() au
// démarrage, au même moment qu'auparavant ; init() renvoie renderAccounts,
// saveCollapsed, refreshCooldownLabels et cdInfo, utilisés par app.js,
// panes.js et cooldown-rules-ui.js.

(function () {
  'use strict';

  const COLORS = ['#8b5cf6','#f230aa','#c4b5fd','#a855f7','#5865f2','#ec4899','#38bdf8','#f97316'];

  // ctx.SERVICES : liste des services ; ctx.CD : renderer/cooldowns.js ;
  // ctx.prefs : préférences d'affichage ; ctx.saveAccounts, ctx.ensureWritable :
  // enregistrement des comptes et contrôle du mode protégé (app.js).
  // ctx.display : services affichés (favoris, masqués ; services-ui.js, 1.13.0).
  function init({ SERVICES, CD, prefs, saveAccounts, ensureWritable, display }) {
    const { escapeHtml, showToast } = OVCR;
    const state = OVCR.state;

    // Règle et moment du marquage d'un cooldown (renderer/cooldowns.js) :
    // { rule, markedAt, maxSpan }. La règle est celle d'AUJOURD'HUI (le
    // marquage n'enregistre que ses moments, pas la règle appliquée).
    function cdInfo(acc, sid) {
      const rule = CD.ruleFor(sid, state.cooldownRules);
      const starts = acc && acc.cooldownStarts;
      return { rule, markedAt: starts ? starts[sid] : undefined, maxSpan: CD.maxSpanOf(rule) };
    }

    // Pastille de cooldown (1.13.0) : état, libellé court, infobulle, et
    // confirmation d'annulation en cours. Même calcul partout (liste des
    // comptes, en-têtes de panneau) : ce qui est affiché reste cohérent.
    function pillFor(acc, sid) {
      const v = CD.view(acc.cooldowns[sid], Date.now(), cdInfo(acc, sid));
      const pending = isResetPending(acc.id, sid);
      return {
        state: v.state,
        pending,
        text: pending ? 'Confirmer ?' : CD.shortText(v),
        title: pending ? 'Cliquer de nouveau pour annuler ce cooldown (sinon rien ne change).' : v.title
      };
    }

    // Abonnés au rendu (1.13.0) : les en-têtes de panneau suivent la liste
    // des comptes (rendu complet et rafraîchissement des décomptes).
    const renderListeners = [];
    function onRender(fn) { renderListeners.push(fn); }
    function notifyRender() {
      for (const fn of renderListeners) {
        try { fn(); } catch (e) { console.error('[comptes] abonné au rendu :', e && e.message); }
      }
    }

    // Comptes dépliés (1.13.0) : la liste est COMPACTE par défaut, une ligne
    // par compte ; seuls les comptes dépliés montrent leurs services. Clé
    // `expanded_accounts` (ids). L'ancienne clé `collapsed_accounts` (≤ 1.12.0,
    // tout déplié par défaut) n'est ni lue ni effacée : un retour en 1.12.0
    // retrouve son propre état.
    const EXPANDED_KEY = 'expanded_accounts';
    try {
      const saved = JSON.parse(prefs.get(EXPANDED_KEY) || '[]');
      if (Array.isArray(saved)) state.expandedAccounts = new Set(saved.filter(x => typeof x === 'string'));
    } catch (e) { console.warn('[prefs] comptes dépliés ignorés :', e.message); }

    // Écrit l'état de dépliage en purgeant les ids de comptes supprimés
    // (la clé ne grossit pas indéfiniment au fil des suppressions).
    function saveCollapsed() {
      state.expandedAccounts = new Set([...state.expandedAccounts].filter(id => state.accounts.some(a => a.id === id)));
      prefs.set(EXPANDED_KEY, JSON.stringify([...state.expandedAccounts]));
    }

    window.toggleCardCollapse = function(accId) {
      if (!state.accounts.some(a => a.id === accId)) return; // garde : id obsolète
      if (state.expandedAccounts.has(accId)) state.expandedAccounts.delete(accId);
      else state.expandedAccounts.add(accId);
      saveCollapsed();
      renderAccounts();
    }

    // Bascule globale : s'il reste au moins un compte déplié on replie tout,
    // sinon on déplie tout. Idempotent sur les comptes déjà dans l'état cible.
    window.toggleAllCards = function() {
      if (state.accounts.length === 0) return;
      const anyExpanded = state.accounts.some(a => state.expandedAccounts.has(a.id));
      if (anyExpanded) state.expandedAccounts.clear();
      else state.accounts.forEach(a => state.expandedAccounts.add(a.id));
      saveCollapsed();
      renderAccounts();
    }

    // Bouton-pastille de cooldown (marquer, annuler en 2 clics, clic droit =
    // échéance). Classes et data-* gardés de la 1.12.0 (cooldown-btn,
    // data-action, data-cd-state) : délégation et tests inchangés. Partagé
    // avec la vue Services (services-ui.js).
    function pillButtonHtml(acc, sid, now) {
      const v = CD.view(acc.cooldowns[sid], now, cdInfo(acc, sid));
      const p = pillFor(acc, sid);
      const exhausted = v.state === 'active' || v.state === 'inconsistent';
      const cls = 'cooldown-btn cd-pill' + (exhausted ? ' active' : '') + (v.state === 'ended' ? ' ended' : '')
        + (v.state === 'inconsistent' ? ' inconsistent' : '') + (p.pending ? ' confirming' : '');
      return `<button class="${cls}" data-action="toggle-cooldown" data-acc="${escapeHtml(acc.id)}" data-svc="${escapeHtml(sid)}" data-cd-state="${v.state}" title="${escapeHtml(p.title)}">${escapeHtml(p.text)}</button>`;
    }

    // Ligne d'un service dans un compte déplié : nom (ouvre le service), étoile
    // (favori) et pastille de cooldown.
    function serviceRow(acc, id, svc, now) {
      const exhausted = !CD.isAvailable(acc.cooldowns[svc.id], now, cdInfo(acc, svc.id));
      const open = OVCR.panes && OVCR.panes.isOpen ? OVCR.panes.isOpen(acc.id, svc.id) : false;
      const fav = display.isFav(svc.id);
      // svc.id vient de SERVICES (valeurs sûres codées en dur). Les actions
      // passent par des data-* lus par la délégation d'événements (chantier A) :
      // plus aucune donnée n'est injectée dans un attribut onclick.
      return `
        <div class="svc-row${open ? ' is-open' : ''}">
          <button class="svc-btn ${svc.cssClass}${exhausted ? ' cooldown-active' : ''}" data-action="open-service" data-acc="${id}" data-svc="${svc.id}" title="Ouvrir ${escapeHtml(svc.name)} avec ${escapeHtml(acc.name)}"><span class="svc-dot"></span><span class="svc-btn__name">${escapeHtml(svc.name)}</span></button>
          <button class="star-btn${fav ? ' on' : ''}" data-action="toggle-fav" data-svc="${svc.id}" aria-pressed="${fav}" title="${fav ? 'Retirer des favoris' : 'Mettre en favori (en tête des listes)'}"><span class="ic" data-icon="star"></span></button>
          ${pillButtonHtml(acc, svc.id, now)}
        </div>`;
    }

    // Services affichés d'un compte, dans l'ordre (favoris d'abord, sans les
    // services masqués : services-ui.js, createDisplay).
    const visibleServices = (acc) => display.order(acc.services).map(sid => SERVICES.find(s => s.id === sid)).filter(Boolean);

    // Rendu
    function renderAccounts() {
      const container = document.getElementById('accountsList');
      const count = document.getElementById('accountsCount');
      if (count) count.textContent = state.accounts.length;
      if (state.accounts.length === 0) {
        // État vide : appel à l'action pour créer un premier compte. Le bouton
        // porte data-action="add" -> géré par la délégation (aucun onclick, aucune
        // donnée utilisateur ici de toute façon).
        container.innerHTML = `
          <div class="accounts-empty">
            <div>Aucun compte pour l'instant.</div>
            <button class="btn btn--primary" data-action="add"><span class="ic" data-icon="plus"></span> Créer mon premier compte</button>
          </div>`;
        hydrateIcons(container);
        updateStats(); // remet les stats à 0 (ex. après suppression du dernier compte)
        notifyRender();
        return;
      }

      // Focus clavier conservé à travers le rendu (le HTML est recréé) : même
      // action, même compte, même service.
      const focused = container.contains(document.activeElement) ? document.activeElement : null;
      const focusKey = focused && focused.getAttribute('data-action')
        ? [focused.getAttribute('data-action'), focused.getAttribute('data-acc'), focused.getAttribute('data-svc')] : null;

      const now = Date.now();
      const othersCollapsed = display.othersCollapsed();
      const hiddenCount = display.hiddenCount();
      container.innerHTML = state.accounts.map((acc, idx) => {
        // Toute donnée issue du compte (nom, email, profil, couleur) est saisie
        // par l'utilisateur -> échappée avant injection (chantier A).
        const initials = escapeHtml(String(acc.name).slice(0, 2).toUpperCase());
        const color = escapeHtml(acc.color || COLORS[idx % COLORS.length]);
        const id = escapeHtml(acc.id);
        const isActive = acc.id === state.activeAccountId;
        const isCollapsed = !state.expandedAccounts.has(acc.id);
        const services = visibleServices(acc);
        // Résumé « N/14 » (services affichés hors cooldown / services affichés) :
        // même test que updateStats (renderer/cooldowns.js).
        const availCount = services.filter(svc => CD.isAvailable(acc.cooldowns[svc.id], now, cdInfo(acc, svc.id))).length;
        const favs = services.filter(svc => display.isFav(svc.id));
        const others = services.filter(svc => !display.isFav(svc.id));
        // Favoris : une pastille par service, pleine = hors cooldown, vide = en cooldown.
        const dots = favs.slice(0, 8).map(svc => {
          const free = CD.isAvailable(acc.cooldowns[svc.id], now, cdInfo(acc, svc.id));
          return `<i class="${svc.cssClass}${free ? '' : ' off'}" title="${escapeHtml(svc.name)} : ${free ? 'hors cooldown' : 'en cooldown'}"></i>`;
        }).join('');
        const rows = favs.length
          ? `<div class="svc-sep">Favoris</div>${favs.map(svc => serviceRow(acc, id, svc, now)).join('')}`
            + (others.length ? `<button class="svc-sep svc-sep--btn" data-action="toggle-others" aria-expanded="${!othersCollapsed}" title="${othersCollapsed ? 'Afficher' : 'Masquer'} les autres services (tous les comptes)"><span class="ic collapse-chevron${othersCollapsed ? ' is-closed' : ''}" data-icon="chevron-down"></span>Autres services · ${others.length}</button>` : '')
            + (othersCollapsed ? '' : others.map(svc => serviceRow(acc, id, svc, now)).join(''))
          : others.map(svc => serviceRow(acc, id, svc, now)).join('');

        // L'en-tête entier bascule le dépliage (data-action="toggle-collapse").
        // Modifier / Supprimer sont dans la partie dépliée, avec des libellés.
        return `
          <div class="account-card ${isActive ? 'active' : ''} ${isCollapsed ? 'collapsed' : ''}">
            <div class="account-header" data-action="toggle-collapse" data-acc="${id}" role="button" tabindex="0" aria-expanded="${!isCollapsed}" title="${isCollapsed ? 'Afficher' : 'Masquer'} les services de ce compte">
              <span class="ic collapse-chevron" data-icon="chevron-down"></span>
              <div class="account-avatar" style="background:${color}">${initials}</div>
              <div class="account-info">
                <div class="account-name"><span class="account-name__text">${escapeHtml(acc.name)}</span>${isActive ? '<span class="active-dot" title="Compte du dernier service ouvert"></span>' : ''}</div>
                <div class="account-email">${escapeHtml(acc.email)} • ${escapeHtml(acc.profile)}</div>
              </div>
              ${dots ? `<span class="minidots">${dots}</span>` : ''}
              <span class="svc-summary ${availCount < services.length ? 'has-cd' : ''}" title="${availCount} service(s) hors cooldown sur ${services.length}">${availCount}/${services.length}</span>
            </div>
            <div class="services-wrap"><div class="services-inner">
              <div class="svc-list">${rows}</div>
              <div class="account-actions">
                <button class="link-btn" data-action="edit" data-acc="${id}"><span class="ic" data-icon="pen"></span> Modifier</button>
                <button class="link-btn link-btn--danger" data-action="delete" data-acc="${id}"><span class="ic" data-icon="trash"></span> Supprimer</button>
                <button class="link-btn" data-cmd="manage-services" title="Favoris et services masqués">${hiddenCount ? `${hiddenCount} masqué(s) · ` : ''}Services affichés…</button>
              </div>
            </div></div>
          </div>
        `;
      }).join('');
      hydrateIcons(container); // remplit les icônes SVG (chevrons, étoiles, modifier, supprimer)
      if (focusKey) {
        const [act, acc, svc] = focusKey;
        const again = [...container.querySelectorAll('[data-action]')].find(el => el.getAttribute('data-action') === act
          && el.getAttribute('data-acc') === acc && el.getAttribute('data-svc') === svc);
        if (again) again.focus({ preventScroll: true });
      }
      updateStats();
      notifyRender();
    }

    // Statistiques du pied de barre : comptes ayant au moins un service affiché
    // hors cooldown, et services affichés hors cooldown (les services masqués
    // ne comptent pas).
    function updateStats() {
      let activeAccounts = 0, availableIAs = 0;
      const now = Date.now();
      state.accounts.forEach(acc => {
        let hasAvailable = false;
        display.order(acc.services).forEach(sid => {
          if (CD.isAvailable(acc.cooldowns[sid], now, cdInfo(acc, sid))) { availableIAs++; hasAvailable = true; }
        });
        if (hasAvailable) activeAccounts++;
      });
      document.getElementById('statActive').textContent = activeAccounts;
      document.getElementById('statAvailable').textContent = availableIAs;
      // Libellé du bouton « Tout replier / déplier » selon l'état global
      // (appelé dans les deux branches de renderAccounts, y c. liste vide).
      const allBtn = document.getElementById('btnToggleAllCards');
      if (allBtn) {
        const allCollapsed = state.accounts.length > 0 && state.accounts.every(a => !state.expandedAccounts.has(a.id));
        allBtn.classList.toggle('all-collapsed', allCollapsed);
        allBtn.textContent = allCollapsed ? 'Tout déplier' : 'Tout replier';
        allBtn.hidden = state.accounts.length === 0;
      }
    }

    // Annulation d'un cooldown actif (ou incohérent) en DEUX clics : le 1er arme
    // une confirmation sur le bouton pendant 5 s, le 2e annule. Évite qu'un clic
    // accidentel efface l'information (audit phase 2, E5).
    const RESET_CONFIRM_MS = 5000;
    const pendingResets = new Map(); // "accId|svcId" -> échéance de la confirmation
    const isResetPending = (accId, svcId) => (pendingResets.get(accId + '|' + svcId) || 0) > Date.now();

    // Palette (Ctrl+K, ou la recherche de la barre du haut depuis la 1.13.0)
    window.openPalette = function() {
      document.getElementById('paletteOverlay').classList.add('open');
      document.getElementById('paletteInput').focus();
      filterPalette();
    }
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        openPalette();
      }
      if (e.key === 'Escape') {
        document.getElementById('paletteOverlay').classList.remove('open');
        document.getElementById('accountModal').classList.remove('open');
        document.getElementById('deleteModal').classList.remove('open');
        document.getElementById('helpModal').classList.remove('open');
        document.getElementById('servicesModal').classList.remove('open');
      }
      if (e.key === 'Enter' && document.getElementById('paletteOverlay').classList.contains('open')) {
        e.preventDefault();
        const sel = document.querySelector('.palette-item.selected');
        if (sel) sel.click();
      }
    });

    window.filterPalette = function() {
      const query = document.getElementById('paletteInput').value.toLowerCase();
      const results = document.getElementById('paletteResults');
      let items = [];
      state.accounts.forEach(acc => {
        if (acc.name.toLowerCase().includes(query) || acc.email.toLowerCase().includes(query)) {
          acc.services.forEach(sid => {
            const svc = SERVICES.find(s => s.id === sid);
            if (svc) items.push({ acc, svc });
          });
        }
      });
      results.innerHTML = items.map((item, idx) => `
        <div class="palette-item ${idx === 0 ? 'selected' : ''}" data-acc="${escapeHtml(item.acc.id)}" data-svc="${escapeHtml(item.svc.id)}">
          <div class="account-avatar" style="background:${escapeHtml(item.acc.color)}; width:24px; height:24px; font-size:10px;">${escapeHtml(String(item.acc.name).slice(0,2))}</div>
          <span>${escapeHtml(item.acc.name)} - ${escapeHtml(item.svc.name)}</span>
        </div>
      `).join('');
    }

    // Modals
    window.openModal = function(accId = null) {
      const modal = document.getElementById('accountModal');
      const title = document.getElementById('modalTitle');
      const profileInput = document.getElementById('inputProfile');
      const acc = accId ? state.accounts.find(a => a.id === accId) : null;
      if (accId && !acc) return; // garde : id obsolète
      if (acc) {
        title.textContent = "Modifier le compte";
        document.getElementById('editId').value = acc.id;
        document.getElementById('inputName').value = acc.name;
        document.getElementById('inputEmail').value = acc.email;
        profileInput.value = acc.profile;
        profileInput.dataset.original = acc.profile;
      } else {
        delete profileInput.dataset.original;
        title.textContent = "Ajouter un compte";
        document.getElementById('editId').value = '';
        document.getElementById('inputName').value = '';
        document.getElementById('inputEmail').value = '';
        // Suggère un profil NON collisionnant (`length+1` pouvait re-proposer un
        // profil déjà pris après une suppression -> sessions partagées).
        const used = new Set(state.accounts.map(a => a.profile));
        let n = state.accounts.length + 1;
        while (used.has('profil_' + n)) n++;
        document.getElementById('inputProfile').value = 'profil_' + n;
      }
      updateProfileWarning();
      modal.classList.add('open');
    }

    // Modifier le profil d'un compte EXISTANT change sa partition de cookies
    // (persist:<profil>) : sans avertissement, les sessions semblaient perdues
    // (audit phase 2, M8). Simple information, rien n'est bloqué.
    function updateProfileWarning() {
      const input = document.getElementById('inputProfile');
      const original = input.dataset.original;
      document.getElementById('profileWarning').hidden = original === undefined || input.value.trim() === original;
    }
    document.getElementById('inputProfile').addEventListener('input', updateProfileWarning);
    window.closeModal = function() { document.getElementById('accountModal').classList.remove('open'); }

    // Suppression de compte
    window.openDeleteModal = function(accId) {
      const acc = state.accounts.find(a => a.id === accId);
      if (!acc) return;
      document.getElementById('deleteId').value = accId;
      document.getElementById('deleteDesc').textContent =
        `Supprimer « ${acc.name} » (${acc.email}) ? La session restera stockée sur le disque, mais le compte disparaîtra de la liste.`;
      document.getElementById('deleteModal').classList.add('open');
    }
    window.closeDeleteModal = function() { document.getElementById('deleteModal').classList.remove('open'); }
    window.confirmDelete = function() {
      if (!ensureWritable()) return;
      const id = document.getElementById('deleteId').value;
      state.accounts = state.accounts.filter(a => a.id !== id);
      if (state.activeAccountId === id) state.activeAccountId = null;
      saveCollapsed();        // purge l'état de repli du compte supprimé
      saveAccounts(state.accounts); // écrit + backup de la génération précédente (chantier C)
      renderAccounts();
      closeDeleteModal();
      showToast('Compte supprimé');
    }

    window.saveAccount = function() {
      if (!ensureWritable()) return;
      const id = document.getElementById('editId').value;
      const name = document.getElementById('inputName').value.trim();
      const email = document.getElementById('inputEmail').value.trim();
      const profile = document.getElementById('inputProfile').value.trim();
      if (!name || !email || !profile) return showToast('Remplissez tous les champs', 'error');

      // Unicité du profil (chantier audit 3.1) : deux comptes partageant le même
      // `profile` utiliseraient la MÊME partition Electron (persist:<profile>) →
      // cookies/sessions mêlés entre comptes. On refuse la collision.
      if (state.accounts.some(a => a.id !== id && a.profile === profile)) {
        return showToast('Ce profil est déjà utilisé par un autre compte (les sessions seraient partagées).', 'error');
      }

      if (id) {
        const acc = state.accounts.find(a => a.id === id);
        if (!acc) return; // garde : id obsolète
        Object.assign(acc, { name, email, profile });
        showToast('Compte mis à jour');
      } else {
        const newId = 'acc_' + Date.now();
        state.accounts.push({
          id: newId, name, email, profile,
          color: COLORS[state.accounts.length % COLORS.length],
          services: SERVICES.map(s => s.id),
          cooldowns: Object.fromEntries(SERVICES.map(s => [s.id, 0]))
        });
        state.expandedAccounts.add(newId); // le nouveau compte s'affiche déplié
        saveCollapsed();
        showToast('Compte ajouté');
      }
      saveAccounts(state.accounts); // écrit + backup de la génération précédente (chantier C)
      renderAccounts();
      closeModal();
    }

    window.toggleCooldown = function(accId, svcId) {
      const acc = state.accounts.find(a => a.id === accId);
      if (!acc) return; // garde : id obsolète (chantier audit 3.7)
      if (!ensureWritable()) return;
      const now = Date.now();
      const key = accId + '|' + svcId;
      const v = CD.view(acc.cooldowns[svcId], now, cdInfo(acc, svcId));
      if (v.confirmToChange) {
        // Cooldown actif ou incohérent : 1er clic = demande de confirmation.
        if (!isResetPending(accId, svcId)) {
          pendingResets.set(key, now + RESET_CONFIRM_MS);
          renderAccounts();
          setTimeout(() => { if (!isResetPending(accId, svcId) && pendingResets.delete(key)) renderAccounts(); }, RESET_CONFIRM_MS + 50);
          return;
        }
        pendingResets.delete(key);
        acc.cooldowns[svcId] = 0; // annulé : de nouveau « non suivi »
        setMark(acc, svcId, null);
        console.log('[cooldowns] annulé', v.state === 'inconsistent' ? '(échéance incohérente)' : '', 'compte', accId, 'service', svcId);
      } else {
        // Non suivi ou terminé : marqué épuisé, échéance selon la règle du
        // service (durée, ou prochaine remise à zéro à heure fixe).
        acc.cooldowns[svcId] = CD.newEnd(now, CD.ruleFor(svcId, state.cooldownRules));
        setMark(acc, svcId, now);
      }
      saveAccounts(state.accounts); // écrit + backup de la génération précédente (chantier C)
      renderAccounts();
    }

    // Moment du marquage (null : effacé). L'objet disparaît quand il est vide.
    function setMark(acc, svcId, ts) {
      if (ts) {
        acc.cooldownStarts = acc.cooldownStarts || {};
        acc.cooldownStarts[svcId] = ts;
      } else if (acc.cooldownStarts) {
        delete acc.cooldownStarts[svcId];
        if (Object.keys(acc.cooldownStarts).length === 0) delete acc.cooldownStarts;
      }
    }

    // Échéance saisie à la main (heure indiquée par le service), ou annulation
    // (end = 0). Le moment du marquage reste celui d'origine s'il est
    // compatible avec la nouvelle échéance, sinon c'est maintenant.
    // Renvoie false si la saisie est refusée.
    function setCooldownEnd(accId, svcId, end) {
      const acc = state.accounts.find(a => a.id === accId);
      if (!acc || !ensureWritable()) return false;
      const now = Date.now();
      pendingResets.delete(accId + '|' + svcId);
      if (end === 0) {
        acc.cooldowns[svcId] = 0;
        setMark(acc, svcId, null);
      } else {
        if (!CD.isValidManualEnd(end, now)) return false;
        const info = cdInfo(acc, svcId);
        const s = CD.state(acc.cooldowns[svcId], now, info);
        const keep = s === 'active' ? CD.validMark(info.markedAt, end) : null;
        acc.cooldowns[svcId] = end;
        setMark(acc, svcId, keep !== null && keep <= now ? keep : now);
      }
      saveAccounts(state.accounts);
      renderAccounts();
      return true;
    }

    // Rafraîchit UNIQUEMENT le texte des compteurs « ⏳ Xh YYm » en cours, par
    // textContent (aucun innerHTML, aucune hydratation d'icônes) : bien moins
    // cher qu'un renderAccounts() complet (mesuré ~50x), pour un affichage
    // identique — le format du décompte est à la minute près.
    function refreshCooldownLabels() {
      const now = Date.now();
      document.querySelectorAll('#accountsList [data-action="toggle-cooldown"]').forEach(btn => {
        const accId = btn.getAttribute('data-acc'), svcId = btn.getAttribute('data-svc');
        const acc = state.accounts.find(a => a.id === accId);
        if (!acc || isResetPending(accId, svcId)) return;
        const v = CD.view(acc.cooldowns[svcId], now, cdInfo(acc, svcId));
        if (v.state !== btn.getAttribute('data-cd-state')) return; // changement d'état : rendu complet au tick
        btn.textContent = v.text;
        btn.title = v.title;
      });
      notifyRender();
    }

    return { renderAccounts, saveCollapsed, refreshCooldownLabels, cdInfo, setCooldownEnd, pillFor, onRender, pillButtonHtml };
  }

  OVCR.accountsUi = { init };
})();
