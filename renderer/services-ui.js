// ===== [OVCR] AI Manager — vue « Services » et services affichés (renderer/services-ui.js) =====
//
// 1.13.0 (refonte de l'interface). Deux parties :
//   - createDisplay() : préférences d'affichage des services (favoris, services
//     masqués, groupe « Autres services » replié), dans le localStorage
//     (layout.js : createPrefs). Rien ne change dans les comptes ni dans les
//     cooldowns : un retour en 1.12.0 ignore simplement ces clés.
//   - init() : onglets Comptes / Services de la barre latérale, vue « Services »
//     (pour un service, tous les comptes, hors cooldown d'abord) et fenêtre
//     « Services affichés… ».
//
// Ne fait rien au chargement : app.js appelle createDisplay() puis init().
// Toute donnée de compte injectée en HTML passe par escapeHtml.

(function () {
  'use strict';

  // Clés du localStorage (préférences d'affichage, non sensibles).
  const FAV_KEY = 'fav_services';          // ids, dans l'ordre choisi
  const HIDDEN_KEY = 'hidden_services';    // ids
  const OTHERS_KEY = 'others_collapsed';   // '1' = groupe « Autres services » replié
  const VIEW_KEY = 'sidebar_view';         // 'accounts' | 'services'
  const SELECTED_KEY = 'selected_service'; // service déplié dans la vue Services

  function createDisplay({ prefs, SERVICES }) {
    const known = new Set(SERVICES.map(s => s.id));
    const readList = (key) => {
      try {
        const v = JSON.parse(prefs.get(key) || '[]');
        if (Array.isArray(v)) return [...new Set(v.filter(x => typeof x === 'string' && known.has(x)))];
        console.warn('[prefs] ' + key + ' ignorée (pas une liste)');
      } catch (e) { console.warn('[prefs] ' + key + ' ignorée :', e.message); }
      return [];
    };
    const hidden = new Set(readList(HIDDEN_KEY));
    let fav = readList(FAV_KEY).filter(id => !hidden.has(id)); // un service masqué n'est pas favori
    let othersCollapsed = prefs.get(OTHERS_KEY) === '1';
    const listeners = [];

    function changed() {
      prefs.set(FAV_KEY, JSON.stringify(fav));
      prefs.set(HIDDEN_KEY, JSON.stringify([...hidden]));
      prefs.set(OTHERS_KEY, othersCollapsed ? '1' : '0');
      for (const fn of listeners) {
        try { fn(); } catch (e) { console.error('[services] abonné :', e && e.message); }
      }
    }

    return {
      isFav: id => fav.includes(id),
      isHidden: id => hidden.has(id),
      favorites: () => fav.slice(),
      hiddenCount: () => hidden.size,
      othersCollapsed: () => othersCollapsed,
      // Favori : ajouté à la fin des favoris, et ré-affiché s'il était masqué.
      toggleFav(id) {
        if (!known.has(id)) return;
        if (fav.includes(id)) fav = fav.filter(x => x !== id);
        else { fav.push(id); hidden.delete(id); }
        changed();
      },
      // Masqué : retiré des listes, des statistiques et des favoris (rien
      // n'est supprimé : comptes, cooldowns et panneaux ouverts sont intacts).
      setHidden(id, on) {
        if (!known.has(id)) return;
        if (on) { hidden.add(id); fav = fav.filter(x => x !== id); } else hidden.delete(id);
        changed();
      },
      toggleOthers() { othersCollapsed = !othersCollapsed; changed(); },
      // Ordre d'affichage d'une liste d'ids : favoris (dans leur ordre), puis
      // les autres dans l'ordre reçu ; sans les services masqués.
      order(ids) {
        const visible = ids.filter(id => !hidden.has(id));
        return [...fav.filter(id => visible.includes(id)), ...visible.filter(id => !fav.includes(id))];
      },
      onChange(fn) { listeners.push(fn); }
    };
  }

  // ctx : SERVICES, CD (cooldowns.js), prefs, display (createDisplay),
  // cdInfo, pillButtonHtml, onAccountsRender, renderAccounts (accounts-ui.js).
  function init({ SERVICES, CD, prefs, display, cdInfo, pillButtonHtml, onAccountsRender, renderAccounts }) {
    const { escapeHtml } = OVCR;
    const state = OVCR.state;
    const byId = id => SERVICES.find(s => s.id === id);

    let view = prefs.get(VIEW_KEY) === 'services' ? 'services' : 'accounts';
    const savedSel = prefs.get(SELECTED_KEY);
    let selected = byId(savedSel) ? savedSel : null;

    // --- Onglets Comptes / Services ---
    function applyView() {
      const accounts = view === 'accounts';
      document.getElementById('accountsList').hidden = !accounts;
      document.getElementById('servicesList').hidden = accounts;
      document.querySelectorAll('[data-cmd="sidebar-view"]').forEach(t => {
        const on = t.getAttribute('data-view') === view;
        t.classList.toggle('active', on);
        t.setAttribute('aria-selected', String(on));
        t.tabIndex = on ? 0 : -1;
      });
      const all = document.getElementById('btnToggleAllCards');
      if (all) all.classList.toggle('is-off', !accounts);
    }
    window.setSidebarView = function (v) {
      view = v === 'services' ? 'services' : 'accounts';
      prefs.set(VIEW_KEY, view);
      applyView();
      render();
    };
    window.getSidebarView = () => view;

    // --- Vue « Services » ---
    window.toggleServiceGroup = function (sid) {
      if (!byId(sid)) return;
      selected = selected === sid ? null : sid;
      prefs.set(SELECTED_KEY, selected || '');
      render();
    };

    // Comptes d'un service : hors cooldown d'abord (non suivi, puis terminé),
    // puis en cooldown par échéance la plus proche, les incohérents à la fin.
    function sortedAccounts(sid, now) {
      const rank = (acc) => {
        const s = CD.state(acc.cooldowns[sid], now, cdInfo(acc, sid));
        if (s === 'unknown') return [0, 0];
        if (s === 'ended') return [1, 0];
        if (s === 'active') return [2, acc.cooldowns[sid]];
        return [3, 0];
      };
      return state.accounts
        .filter(acc => acc.services.includes(sid))
        .map((acc, i) => ({ acc, r: rank(acc), i }))
        .sort((a, b) => a.r[0] - b.r[0] || a.r[1] - b.r[1] || a.i - b.i)
        .map(x => x.acc);
    }

    function groupHtml(svc, now) {
      const accs = sortedAccounts(svc.id, now);
      const free = accs.filter(acc => CD.isAvailable(acc.cooldowns[svc.id], now, cdInfo(acc, svc.id))).length;
      const open = selected === svc.id;
      const fav = display.isFav(svc.id);
      const pct = accs.length ? Math.round(100 * free / accs.length) : 0;
      const rows = !open ? '' : accs.map(acc => {
        const id = escapeHtml(acc.id);
        const isOpen = OVCR.panes && OVCR.panes.isOpen ? OVCR.panes.isOpen(acc.id, svc.id) : false;
        const exhausted = !CD.isAvailable(acc.cooldowns[svc.id], now, cdInfo(acc, svc.id));
        return `
          <div class="svc-row svc-row--acc${isOpen ? ' is-open' : ''}">
            <button class="svc-btn ${svc.cssClass}${exhausted ? ' cooldown-active' : ''}" data-action="open-service" data-acc="${id}" data-svc="${svc.id}" title="Ouvrir ${escapeHtml(svc.name)} avec ${escapeHtml(acc.name)}">
              <span class="account-avatar account-avatar--sm" style="background:${escapeHtml(acc.color || '#8b5cf6')}">${escapeHtml(String(acc.name).slice(0, 2).toUpperCase())}</span>
              <span class="svc-btn__name">${escapeHtml(acc.name)}</span><span class="svc-btn__mail">${escapeHtml(acc.email)}</span>
            </button>
            ${pillButtonHtml(acc, svc.id, now)}
          </div>`;
      }).join('');
      // svc.id et svc.cssClass viennent de SERVICES (valeurs sûres codées en dur).
      return `
        <div class="svc-group${open ? ' open' : ''}">
          <div class="svc-group__head" data-action="toggle-service" data-svc="${svc.id}" role="button" tabindex="0" aria-expanded="${open}" title="${open ? 'Masquer' : 'Afficher'} les comptes pour ${escapeHtml(svc.name)}">
            <span class="ic collapse-chevron" data-icon="chevron-down"></span>
            <span class="svc-dot ${svc.cssClass}"></span>
            <span class="svc-group__name">${escapeHtml(svc.name)}</span>
            <button class="star-btn${fav ? ' on' : ''}" data-action="toggle-fav" data-svc="${svc.id}" aria-pressed="${fav}" title="${fav ? 'Retirer des favoris' : 'Mettre en favori (en tête des listes)'}"><span class="ic" data-icon="star"></span></button>
            <span class="avail-bar" aria-hidden="true"><i style="width:${pct}%"></i></span>
            <span class="svc-summary${free < accs.length ? ' has-cd' : ''}" title="${free} compte(s) hors cooldown sur ${accs.length}">${free}/${accs.length}</span>
          </div>
          ${open ? `<div class="svc-group__list">${rows || '<div class="svc-empty">Aucun compte n\'a ce service.</div>'}</div>` : ''}
        </div>`;
    }

    function render() {
      const count = document.getElementById('servicesCount');
      const ids = display.order(SERVICES.map(s => s.id));
      if (count) count.textContent = ids.length;
      if (view !== 'services') return;
      const el = document.getElementById('servicesList');
      const focused = el.contains(document.activeElement) ? document.activeElement : null;
      const focusKey = focused && focused.getAttribute('data-action')
        ? [focused.getAttribute('data-action'), focused.getAttribute('data-acc'), focused.getAttribute('data-svc')] : null;

      if (state.accounts.length === 0) {
        el.innerHTML = `<div class="accounts-empty"><div>Aucun compte pour l'instant.</div>
          <button class="btn btn--primary" data-action="add"><span class="ic" data-icon="plus"></span> Créer mon premier compte</button></div>`;
      } else if (ids.length === 0) {
        el.innerHTML = `<div class="accounts-empty"><div>Tous les services sont masqués.</div>
          <button class="btn" data-cmd="manage-services">Services affichés…</button></div>`;
      } else {
        const now = Date.now();
        const favs = ids.filter(id => display.isFav(id));
        const others = ids.filter(id => !display.isFav(id));
        el.innerHTML = (favs.length ? `<div class="svc-sep">Favoris</div>${favs.map(id => groupHtml(byId(id), now)).join('')}<div class="svc-sep">Autres services</div>` : '')
          + others.map(id => groupHtml(byId(id), now)).join('')
          + (display.hiddenCount() ? `<button class="link-btn svc-hidden-link" data-cmd="manage-services">${display.hiddenCount()} service(s) masqué(s) · Services affichés…</button>` : '');
      }
      hydrateIcons(el);
      if (focusKey) {
        const [act, acc, svc] = focusKey;
        const again = [...el.querySelectorAll('[data-action]')].find(x => x.getAttribute('data-action') === act
          && x.getAttribute('data-acc') === acc && x.getAttribute('data-svc') === svc);
        if (again) again.focus({ preventScroll: true });
      }
    }
    // La vue suit la liste des comptes (cooldowns, ajouts, décomptes).
    onAccountsRender(render);
    display.onChange(() => renderAccounts());

    // --- Fenêtre « Services affichés… » ---
    // Une ligne par service : affiché (case) et favori (étoile). Appliqué tout
    // de suite (préférences d'affichage seulement).
    window.openServicesDisplay = function () {
      const list = document.getElementById('servicesModalList');
      list.innerHTML = SERVICES.map(svc => {
        const fav = display.isFav(svc.id), shown = !display.isHidden(svc.id);
        return `
          <div class="sd-row" data-svc="${svc.id}">
            <label class="sd-show"><input type="checkbox" id="sdShow_${svc.id}" data-sd="show" ${shown ? 'checked' : ''}>
              <span class="svc-dot ${svc.cssClass}"></span><span>${escapeHtml(svc.name)}</span></label>
            <button class="star-btn${fav ? ' on' : ''}" data-sd="fav" aria-pressed="${fav}" title="${fav ? 'Retirer des favoris' : 'Mettre en favori'}"><span class="ic" data-icon="star"></span></button>
          </div>`;
      }).join('');
      hydrateIcons(list);
      document.getElementById('servicesModal').classList.add('open');
      const first = list.querySelector('input');
      if (first) first.focus();
    };
    window.closeServicesDisplay = function () { document.getElementById('servicesModal').classList.remove('open'); };
    document.getElementById('servicesModalList').addEventListener('change', (e) => {
      const input = e.target.closest('[data-sd="show"]');
      if (!input) return;
      display.setHidden(input.closest('.sd-row').getAttribute('data-svc'), !input.checked);
      openServicesDisplay(); // étoiles à jour (un service masqué n'est plus favori)
      const again = document.getElementById(input.id);
      if (again) again.focus();
    });
    document.getElementById('servicesModalList').addEventListener('click', (e) => {
      const star = e.target.closest('[data-sd="fav"]');
      if (!star) return;
      const sid = star.closest('.sd-row').getAttribute('data-svc');
      display.toggleFav(sid);
      openServicesDisplay();
      const again = document.querySelector(`#servicesModalList .sd-row[data-svc="${sid}"] [data-sd="fav"]`);
      if (again) again.focus();
    });

    applyView();
    render();
    return { render, sortedAccounts };
  }

  OVCR.servicesUi = { createDisplay, init };
})();
