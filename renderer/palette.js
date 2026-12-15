// ===== [OVCR] AI Manager — palette Ctrl+K (renderer/palette.js) =====
//
// 1.13.0 (refonte de l'interface) : la palette, jusqu'ici dans
// accounts-ui.js et limitée au nom ou à l'e-mail d'un compte, cherche aussi
// par SERVICE et par ACTION, se parcourt aux flèches et s'ouvre avec Entrée.
//
//   - « claude »      : tous les comptes qui ont Claude, hors cooldown d'abord ;
//   - « perso »       : les services du compte Perso, favoris d'abord ;
//   - « claude perso » : chaque mot doit se trouver dans le service ou le compte ;
//   - « scindée »     : les actions (vue scindée, export, aide…).
// Accents et majuscules ignorés. Entrée ouvre l'élément choisi ;
// Ctrl+Entrée ouvre un service dans l'AUTRE panneau (vue scindée).
//
// Ne fait rien au chargement : app.js appelle OVCR.palette.init().
// Toute donnée de compte injectée en HTML passe par escapeHtml.

(function () {
  'use strict';

  // Actions proposées par la palette : commande data-cmd existante (table
  // COMMANDS d'app.js), libellé, mots-clés en plus, raccourci affiché.
  const ACTIONS = [
    { cmd: 'layout', layout: '1', icon: 'square', label: 'Vue simple', keys: 'un panneau', kbd: 'Ctrl Maj S' },
    { cmd: 'layout', layout: '2', icon: 'columns', label: 'Vue scindée', keys: 'deux panneaux', kbd: 'Ctrl Maj S' },
    { cmd: 'add-account', icon: 'plus', label: 'Ajouter un compte', keys: 'nouveau créer' },
    { cmd: 'sidebar-view', view: 'accounts', icon: 'users', label: 'Afficher par compte', keys: 'onglet comptes', kbd: 'Ctrl 1' },
    { cmd: 'sidebar-view', view: 'services', icon: 'grid', label: 'Afficher par service', keys: 'onglet services', kbd: 'Ctrl 2' },
    { cmd: 'toggle-dashboard', icon: 'chevron-left', label: 'Afficher / masquer la barre des comptes', keys: 'replier', kbd: 'Ctrl B' },
    { cmd: 'cooldown-rules', icon: 'clock', label: 'Durées de cooldown…', keys: 'règles rappel' },
    { cmd: 'manage-services', icon: 'sliders', label: 'Services affichés…', keys: 'favoris masquer' },
    { cmd: 'export-accounts', icon: 'tray-export', label: 'Exporter les comptes…', keys: 'sauvegarde fichier' },
    { cmd: 'import-accounts', icon: 'tray-import', label: 'Importer des comptes…', keys: 'fichier' },
    { cmd: 'open-code', icon: 'terminal', label: 'Espace Code', keys: 'codex terminal projet' },
    { cmd: 'toggle-ide', icon: 'code', label: 'Éditeur de code', keys: 'monaco fichier' },
    { cmd: 'toggle-explorer', icon: 'folder-tree', label: 'Explorateur de fichiers', keys: 'dossier' },
    { cmd: 'open-help', icon: 'circle-question', label: 'Comprendre les IA disponibles', keys: 'aide' },
    { cmd: 'open-diagnostic', icon: 'info', label: 'Diagnostic', keys: 'journal version' },
    { cmd: 'open-shortcuts', icon: 'keyboard', label: 'Raccourcis clavier', keys: 'touches clavier', kbd: 'F1' }
  ];

  // Texte comparable : sans accents ni majuscules.
  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  // ctx : SERVICES, CD (cooldowns.js), display (services affichés),
  // pillFor, cdInfo (accounts-ui.js), sortedAccounts (services-ui.js).
  function init({ SERVICES, CD, display, pillFor, cdInfo, sortedAccounts }) {
    const { escapeHtml } = OVCR;
    const state = OVCR.state;
    const overlay = document.getElementById('paletteOverlay');
    const input = document.getElementById('paletteInput');
    const results = document.getElementById('paletteResults');

    // Éléments trouvés pour une recherche : [{ group } | { acc, svc } | { action }].
    function search(query) {
      const tokens = norm(query).split(/\s+/).filter(Boolean);
      const out = [];
      const matchesAll = text => tokens.every(t => text.includes(t));
      // Un mot qui désigne un service (« cl », « deepseek ») : on regroupe par service.
      const svcWords = tokens.filter(t => SERVICES.some(s => norm(s.name).includes(t)));
      // Services cherchés : affichés, ou masqués mais nommés explicitement.
      const svcVisible = svc => !display.isHidden(svc.id) || svcWords.some(t => norm(svc.name).includes(t));

      if (svcWords.length) {
        const now = Date.now();
        for (const svc of SERVICES.filter(s => svcVisible(s) && svcWords.some(t => norm(s.name).includes(t)))) {
          const accs = sortedAccounts(svc.id, now).filter(acc => matchesAll(norm(svc.name + ' ' + acc.name + ' ' + acc.email)));
          if (!accs.length) continue;
          out.push({ group: `${svc.name}${display.isHidden(svc.id) ? ' (masqué)' : ''} · hors cooldown d'abord` });
          accs.forEach(acc => out.push({ acc, svc }));
        }
      } else {
        for (const acc of state.accounts) {
          const ids = display.order(acc.services);
          const svcs = ids.map(id => SERVICES.find(s => s.id === id)).filter(Boolean)
            .filter(svc => matchesAll(norm(svc.name + ' ' + acc.name + ' ' + acc.email)));
          if (!svcs.length) continue;
          out.push({ group: acc.name, email: acc.email });
          svcs.forEach(svc => out.push({ acc, svc }));
        }
      }
      if (tokens.length) {
        const acts = ACTIONS.filter(a => matchesAll(norm(a.label + ' ' + a.keys)));
        if (acts.length) {
          out.push({ group: 'Actions' });
          acts.forEach(action => out.push({ action }));
        }
      }
      return out;
    }

    function itemHtml(it, idx, now) {
      const sel = idx === 0 ? ' selected' : '';
      if (it.action) {
        const a = it.action;
        return `<div class="palette-item palette-item--cmd${sel}" role="option" id="palItem${idx}" aria-selected="${idx === 0}" data-pcmd="${a.cmd}"${a.layout ? ` data-layout="${a.layout}"` : ''}${a.view ? ` data-view="${a.view}"` : ''}>
          <span class="ic" data-icon="${a.icon}"></span><span class="palette-item__main">${escapeHtml(a.label)}</span>${a.kbd ? `<kbd class="kbd">${escapeHtml(a.kbd)}</kbd>` : ''}</div>`;
      }
      const { acc, svc } = it;
      const p = pillFor(acc, svc.id);
      const free = CD.isAvailable(acc.cooldowns[svc.id], now, cdInfo(acc, svc.id));
      // svc.id et svc.cssClass viennent de SERVICES (valeurs sûres codées en dur).
      return `<div class="palette-item${sel}${free ? '' : ' is-cd'}" role="option" id="palItem${idx}" aria-selected="${idx === 0}" data-acc="${escapeHtml(acc.id)}" data-svc="${svc.id}">
          <span class="svc-dot ${svc.cssClass}"></span>
          <span class="palette-item__main">${escapeHtml(svc.name)} · ${escapeHtml(acc.name)}</span>
          <span class="palette-item__sub">${escapeHtml(acc.email)}</span>
          <span class="cd-pill" data-cd-state="${p.state}" title="${escapeHtml(p.title)}">${escapeHtml(p.text)}</span></div>`;
    }

    window.filterPalette = function () {
      const found = search(input.value);
      const now = Date.now();
      let idx = 0;
      results.innerHTML = found.map(it => it.group
        ? `<div class="palette-group" role="presentation">${escapeHtml(it.group)}${it.email ? ` <small>${escapeHtml(it.email)}</small>` : ''}</div>`
        : itemHtml(it, idx++, now)).join('')
        || '<div class="palette-empty">Aucun résultat. Essayez le nom d\'un service, d\'un compte ou d\'une action.</div>';
      hydrateIcons(results);
      syncActive();
    };

    // Élément choisi (flèches) : une seule classe « selected », annoncée aux
    // lecteurs d'écran (aria-activedescendant), visible dans la liste.
    function items() { return [...results.querySelectorAll('.palette-item')]; }
    function select(i) {
      const list = items();
      if (!list.length) return;
      const n = (i + list.length) % list.length;
      list.forEach((el, k) => { el.classList.toggle('selected', k === n); el.setAttribute('aria-selected', String(k === n)); });
      list[n].scrollIntoView({ block: 'nearest' });
      syncActive();
    }
    function syncActive() {
      const sel = results.querySelector('.palette-item.selected');
      if (sel) input.setAttribute('aria-activedescendant', sel.id); else input.removeAttribute('aria-activedescendant');
    }
    const current = () => items().findIndex(el => el.classList.contains('selected'));

    window.openPalette = function () {
      overlay.classList.add('open');
      input.focus();
      input.select();
      filterPalette();
    };
    // Fermée : le champ caché rend le focus (sinon il garderait les touches).
    const closePalette = () => {
      overlay.classList.remove('open');
      if (document.activeElement === input) input.blur();
    };

    // Choix d'un élément : service (Entrée = panneau cible, Ctrl+Entrée =
    // l'autre panneau) ou action (commande data-cmd, exécutée par app.js).
    function choose(el, otherPane) {
      if (!el) return;
      closePalette();
      if (el.hasAttribute('data-acc')) {
        if (otherPane) openServiceInOtherPane(el.getAttribute('data-acc'), el.getAttribute('data-svc'));
        else openService(el.getAttribute('data-acc'), el.getAttribute('data-svc'));
      }
      // Action : commande de la table COMMANDS d'app.js (même code que les
      // boutons). Attribut à part (data-pcmd) : un élément de la palette n'est
      // jamais pris pour un bouton de l'interface.
      else if (el.hasAttribute('data-pcmd')) OVCR.runCommand(el.getAttribute('data-pcmd'), el);
    }

    results.addEventListener('click', (e) => {
      const el = e.target.closest('.palette-item');
      if (el) choose(el, e.ctrlKey);
    });
    results.addEventListener('mousemove', (e) => {
      const el = e.target.closest('.palette-item');
      if (el && !el.classList.contains('selected')) select(items().indexOf(el));
    });
    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) closePalette(); });
    input.addEventListener('input', () => filterPalette());

    document.addEventListener('keydown', (e) => {
      if (document.getElementById('codeSpace').open) return;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        if (overlay.classList.contains('open')) closePalette(); else openPalette();
        return;
      }
      if (!overlay.classList.contains('open')) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); select(current() + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); select(current() - 1); }
      else if (e.key === 'PageDown') { e.preventDefault(); select(Math.min(items().length - 1, current() + 8)); }
      else if (e.key === 'PageUp') { e.preventDefault(); select(Math.max(0, current() - 8)); }
      else if (e.key === 'Enter') {
        e.preventDefault();
        const sel = results.querySelector('.palette-item.selected');
        if (!sel) return;
        choose(sel, e.ctrlKey || e.metaKey);
      }
    });
  }

  OVCR.palette = { init, ACTIONS };
})();
