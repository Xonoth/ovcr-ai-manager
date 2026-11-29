// ===== [OVCR] AI Manager — raccourcis clavier (renderer/shortcuts.js) =====
//
// 1.13.0 (refonte de l'interface). Raccourcis de l'interface, et fenêtre
// « Raccourcis clavier » qui les liste (même table : une seule source).
//
// Les touches sont lues par leur POSITION (e.code) : Ctrl+1 marche sur un
// clavier AZERTY sans Maj, Ctrl+B partout. Ils agissent quand le clavier est
// dans l'interface (liste, barre, palette) ; quand il est DANS le site d'un
// panneau, la page du site reçoit les touches (voir le menu de l'application,
// lot 6, pour les raccourcis qui doivent marcher aussi là).
// Ignorés pendant une saisie (champ de texte, éditeur Monaco) et quand une
// fenêtre est ouverte, pour ne jamais voler une touche à ce qu'on tape.
//
// Ne fait rien au chargement : app.js appelle OVCR.shortcuts.init().

(function () {
  'use strict';

  // [touches affichées, description] — la fenêtre « Raccourcis clavier ».
  const LIST = [
    ['Ctrl K', 'Rechercher un service, un compte ou une action (palette)'],
    ['↑ ↓  Entrée', 'Dans la palette : choisir, puis ouvrir'],
    ['Ctrl Entrée', 'Dans la palette : ouvrir dans l\'autre panneau'],
    ['Ctrl 1 / Ctrl 2', 'Barre des comptes : par compte / par service'],
    ['Ctrl B', 'Afficher ou masquer la barre des comptes'],
    ['Ctrl Maj S', 'Vue simple / vue scindée'],
    ['Ctrl Tab', 'Vue scindée : changer le panneau qui recevra le prochain service'],
    ['Alt ↓ / Alt ↑', 'Même service, compte suivant / précédent (hors cooldown d\'abord)'],
    ['Entrée / Espace', 'Sur un compte ou un service de la barre : déplier ou replier'],
    ['Échap', 'Fermer la palette, le menu ou la fenêtre ouverte'],
    ['F1', 'Cette liste']
  ];

  // ctx.isFree(acc, sid) : service hors cooldown pour ce compte (accounts-ui.js).
  function init({ isFree }) {
    const { escapeHtml } = OVCR;
    const state = OVCR.state;

    // Cible d'une saisie (élément seulement : la cible peut être le document).
    const typing = el => !!el && el.nodeType === 1
      && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || !!el.closest('.monaco-editor'));
    const modalOpen = () => !!document.querySelector('.modal-overlay.open, .palette-overlay.open');
    const showSidebar = () => { if (document.getElementById('dashboard').classList.contains('collapsed')) toggleDashboard(); };

    document.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.repeat && e.code !== 'ArrowDown' && e.code !== 'ArrowUp') return;
      if (modalOpen() || typing(e.target)) return;
      const ctrl = e.ctrlKey || e.metaKey;
      const only = (c, s, a) => ctrl === c && e.shiftKey === s && e.altKey === a;
      let done = true;
      if (only(true, false, false) && e.code === 'Digit1') { showSidebar(); setSidebarView('accounts'); }
      else if (only(true, false, false) && e.code === 'Digit2') { showSidebar(); setSidebarView('services'); }
      else if (only(true, false, false) && e.code === 'KeyB') toggleDashboard();
      else if (only(true, true, false) && e.code === 'KeyS') setLayout(state.layoutMode === 2 ? 1 : 2);
      else if (only(true, false, false) && e.code === 'Tab') done = OVCR.panes.switchTarget();
      else if (only(false, false, true) && e.code === 'ArrowDown') done = OVCR.panes.switchAccount(1, isFree);
      else if (only(false, false, true) && e.code === 'ArrowUp') done = OVCR.panes.switchAccount(-1, isFree);
      else if (only(false, false, false) && e.code === 'F1') openShortcuts();
      else done = false;
      if (done) e.preventDefault();
    });

    window.openShortcuts = function () {
      document.getElementById('shortcutsList').innerHTML = LIST.map(([keys, label]) =>
        `<div class="sc-row"><span class="sc-keys">${keys.split('  ').map(k => `<kbd class="kbd">${escapeHtml(k)}</kbd>`).join(' ')}</span><span>${escapeHtml(label)}</span></div>`).join('');
      document.getElementById('shortcutsModal').classList.add('open');
    };
    window.closeShortcuts = function () { document.getElementById('shortcutsModal').classList.remove('open'); };
  }

  OVCR.shortcuts = { init, LIST };
})();
