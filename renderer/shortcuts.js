// ===== [OVCR] AI Manager — raccourcis clavier (renderer/shortcuts.js) =====
//
// 1.13.0 (refonte de l'interface). Deux sources de raccourcis :
//   - le MENU de l'application (app-menu.js, barre masquée, Alt l'affiche) :
//     ses raccourcis marchent partout, y compris quand le clavier est dans le
//     site d'un panneau ; il envoie le nom d'une commande (liste fermée) que
//     run() exécute ici ;
//   - l'interface elle-même, pour Ctrl+K (renderer/palette.js) et Ctrl+B :
//     ces touches restent aux sites quand le clavier y est (recherche de
//     ChatGPT, gras…). Ctrl+1 / Ctrl+2 sont dans les deux (sans effet double :
//     ils choisissent un onglet).
// Touches de l'interface lues par leur POSITION (e.code) : Ctrl+1 marche sur
// un clavier AZERTY sans Maj. Ignorées pendant une saisie (champ de texte,
// éditeur Monaco) et quand une fenêtre est ouverte.
//
// Ne fait rien au chargement : app.js appelle OVCR.shortcuts.init().

(function () {
  'use strict';

  // [touches affichées, description, où] — la fenêtre « Raccourcis clavier ».
  const LIST = [
    ['Ctrl Maj K', 'Rechercher un service, un compte ou une action (palette)', 'partout'],
    ['Ctrl K', 'Rechercher (palette)', 'interface'],
    ['↑ ↓  Entrée', 'Dans la palette : choisir, puis ouvrir', 'palette'],
    ['Ctrl Entrée', 'Dans la palette : ouvrir dans l\'autre panneau', 'palette'],
    ['Ctrl 1 / Ctrl 2', 'Barre des comptes : par compte / par service', 'partout'],
    ['Ctrl B', 'Afficher ou masquer la barre des comptes', 'interface'],
    ['Ctrl Maj S', 'Vue simple / vue scindée', 'partout'],
    ['Ctrl Tab', 'Vue scindée : changer le panneau qui recevra le prochain service', 'partout'],
    ['Alt ↓ / Alt ↑', 'Même service, compte suivant / précédent (hors cooldown d\'abord)', 'partout'],
    ['F5 / Ctrl R', 'Recharger le panneau (pas toute l\'application)', 'partout'],
    ['Entrée / Espace', 'Sur un compte ou un service de la barre : déplier ou replier', 'interface'],
    ['Échap', 'Fermer la palette, le menu ou la fenêtre ouverte', 'interface'],
    ['Alt', 'Afficher la barre de menu', 'partout'],
    ['F1', 'Cette liste', 'partout']
  ];
  const WHERE = { partout: 'partout, même dans un site', interface: 'hors des sites', palette: 'palette ouverte' };

  // ctx.isFree(acc, sid) : service hors cooldown pour ce compte (accounts-ui.js).
  function init({ isFree }) {
    const { escapeHtml } = OVCR;
    const state = OVCR.state;

    // Cible d'une saisie (élément seulement : la cible peut être le document ;
    // un champ caché, comme celui de la palette refermée, ne compte pas).
    const typing = el => !!el && el.nodeType === 1
      && el.getClientRects().length > 0
      && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || !!el.closest('.monaco-editor'));
    const modalOpen = () => !!document.querySelector('.modal-overlay.open, .palette-overlay.open');
    const showSidebar = () => { if (document.getElementById('dashboard').classList.contains('collapsed')) toggleDashboard(); };

    // Commandes (menu de l'application, et touches de l'interface). Les
    // commandes de navigation ne s'appliquent pas pendant une saisie dans
    // l'interface ou quand une fenêtre est ouverte : une touche ne doit
    // jamais faire autre chose que ce qu'on est en train de taper.
    const NAV = new Set(['view-accounts', 'view-services', 'toggle-sidebar', 'toggle-layout', 'switch-target', 'next-account', 'prev-account', 'reload-pane']);
    const ACTIONS = {
      'palette': () => openPalette(),
      'view-accounts': () => { showSidebar(); setSidebarView('accounts'); },
      'view-services': () => { showSidebar(); setSidebarView('services'); },
      'toggle-sidebar': () => toggleDashboard(),
      'toggle-layout': () => setLayout(state.layoutMode === 2 ? 1 : 2),
      'switch-target': () => OVCR.panes.switchTarget(),
      'next-account': () => OVCR.panes.switchAccount(1, isFree),
      'prev-account': () => OVCR.panes.switchAccount(-1, isFree),
      'reload-pane': () => OVCR.panes.reloadActive(),
      'add-account': () => openModal(),
      'cooldown-rules': () => openCooldownRules(),
      'manage-services': () => openServicesDisplay(),
      'export-accounts': () => exportAccounts(),
      'import-accounts': () => importAccounts(),
      'shortcuts': () => openShortcuts(),
      'help': () => openHelpModal(),
      'diagnostic': () => { openHelpModal(); showDiagnostic(); }
    };
    // Renvoie true si la commande a été exécutée.
    function run(name) {
      if (document.querySelector('#codeSpace[open], #versionDialog[open]')) return false;
      const fn = ACTIONS[name];
      if (!fn) return false;
      if (NAV.has(name) && (modalOpen() || typing(document.activeElement))) return false;
      if (name !== 'palette' && document.getElementById('paletteOverlay').classList.contains('open')) {
        document.getElementById('paletteOverlay').classList.remove('open');
      }
      return fn() !== false;
    }

    // Touches propres à l'interface (le menu ne les prend pas aux sites).
    document.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.repeat) return;
      if (modalOpen() || typing(e.target)) return;
      const ctrlOnly = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey;
      let name = null;
      if (ctrlOnly && e.code === 'Digit1') name = 'view-accounts';
      else if (ctrlOnly && e.code === 'Digit2') name = 'view-services';
      else if (ctrlOnly && e.code === 'KeyB') name = 'toggle-sidebar';
      if (name && run(name)) e.preventDefault();
    });

    window.openShortcuts = function () {
      document.getElementById('shortcutsList').innerHTML = LIST.map(([keys, label, where]) =>
        `<div class="sc-row"><span class="sc-keys">${keys.split('  ').map(k => `<kbd class="kbd">${escapeHtml(k)}</kbd>`).join(' ')}</span><span class="sc-label">${escapeHtml(label)}</span><span class="sc-where">${escapeHtml(WHERE[where])}</span></div>`).join('');
      document.getElementById('shortcutsModal').classList.add('open');
    };
    window.closeShortcuts = function () { document.getElementById('shortcutsModal').classList.remove('open'); };

    return { run };
  }

  OVCR.shortcuts = { init, LIST };
})();
