// ===== [OVCR] AI Manager — interface (renderer) =====
//
// Script de la page hôte (index.html). Depuis la phase 1 de sécurisation, la
// page tourne SANS Node.js : nodeIntegration: false, contextIsolation: true,
// sandbox. Tout accès au disque ou au stockage des comptes passe par l'API
// minimale exposée par app-preload.js sous window.ovcr, validée côté
// processus principal. Script externe (et non inline) pour que la CSP de
// index.html puisse interdire tout script inline.
//
// Depuis la phase 3 (P6), ce fichier ne contient plus que l'enchaînement du
// démarrage, la délégation des clics et le tick des cooldowns. Le reste est
// dans des scripts CLASSIQUES chargés avant lui par index.html, qui partagent
// l'espace de noms window.OVCR et ne font rien tant qu'app.js ne les appelle
// pas (sauf core.js, qui installe les diagnostics dès son chargement) :
//   core.js           OVCR, état partagé (OVCR.state), escapeHtml, toasts,
//                     diagnostics, écran d'échec du démarrage ;
//   diagnostics-ui.js aide « Comprendre les IA » et section Diagnostic ;
//   editor.js         éditeur de fichiers (Monaco à la demande, secours) ;
//   layout.js         préférences d'affichage, replis, colonnes ;
//   storage-ui.js     stockage des comptes, mode protégé, récupération ;
//   transfer-ui.js    export / import des comptes (fenêtres, choix des conflits) ;
//   accounts-ui.js    liste des comptes, cooldowns, palette, fenêtres ;
//   cooldown-rules-ui.js  règles de cooldown par service, échéance saisie (1.12.0) ;
//   panes.js          panneaux de service (webviews, erreurs, vue scindée).
// Fonctions pures testées sous Node : cooldowns.js, pane-errors.js.

// Socle de l'interface (renderer/core.js, chargé juste avant ce script) :
// espace de noms window.OVCR (état partagé, escapeHtml, showToast,
// diagnostics, écran d'échec du démarrage). Absent (installation abîmée) :
// message explicite plutôt qu'une interface muette.
if (typeof OVCR === 'undefined') {
  document.body.innerHTML = '<div style="margin:auto; padding:32px; color:#ff4d6a; font-family:sans-serif;">Erreur interne : le fichier renderer/core.js n\'est pas chargé. Réinstallez l\'application.</div>';
  throw new Error('renderer/core.js non chargé');
}

// === Démarrage ===
// L'application démarre IMMÉDIATEMENT et NE DÉPEND PAS de Monaco : l'éditeur
// est chargé à la demande, et reste optionnel (renderer/editor.js).
initApp().catch(err => {
  console.error('[app] démarrage :', err);
  OVCR.showStartupError(err);
});

async function initApp() {
  const { showToast } = OVCR;
  // État partagé (renderer/core.js) : comptes, mode protégé, panneaux…
  const state = OVCR.state;

  // Pont vers le processus principal (app-preload.js). S'il manque, l'app ne
  // peut ni lire ni enregistrer les comptes : on le dit au lieu d'échouer en
  // silence (et surtout sans rien écraser).
  const api = window.ovcr;
  if (!api) {
    document.body.innerHTML = '<div style="margin:auto; padding:32px; color:#ff4d6a; font-family:sans-serif;">Erreur interne : le pont sécurisé (preload) n\'est pas chargé. Réinstallez l\'application.</div>';
    return;
  }
  // Toasts accessibles aux gestionnaires d'erreurs globaux (définis hors initApp).
  window.__ovcrToast = (msg, type) => showToast(msg, type);

  // Modules locaux chargés par index.html avant ce script. Absents (fichier
  // manquant dans une installation abîmée) : écran d'erreur de démarrage.
  const CD = window.OVCRCooldowns;
  if (!CD) throw new Error('module renderer/cooldowns.js non chargé');

  // shortName (facultatif) : libellé là où la place manque. Depuis la 1.13.0,
  // l'en-tête d'un panneau (le nom complet reste dans son infobulle) ; la
  // liste des comptes, la palette et l'aide affichent le nom complet.
  const SERVICES = [
    { id: 'claude', name: 'Claude', url: 'https://claude.ai/new', cssClass: 'svc-claude' },
    { id: 'chatgpt', name: 'ChatGPT', url: 'https://chatgpt.com/', cssClass: 'svc-chatgpt' },
    { id: 'gemini', name: 'Gemini', url: 'https://gemini.google.com/app', cssClass: 'svc-gemini' },
    { id: 'zeta', name: 'Z.ai', url: 'https://chat.z.ai/', cssClass: 'svc-zeta' },
    { id: 'perplexity', name: 'Perplexity', url: 'https://www.perplexity.ai/', cssClass: 'svc-perplexity' },
    { id: 'grok', name: 'Grok', url: 'https://grok.com/', cssClass: 'svc-grok' },
    { id: 'leonardo', name: 'Leonardo AI', url: 'https://app.leonardo.ai/', cssClass: 'svc-leonardo' },
    { id: 'suno', name: 'Suno', url: 'https://suno.com/create', cssClass: 'svc-suno' },
    { id: 'meshy', name: 'Meshy AI', url: 'https://www.meshy.ai/workspace', cssClass: 'svc-meshy' },
    { id: 'aistudio', name: 'Google AI Studio', shortName: 'AI Studio', url: 'https://aistudio.google.com/', cssClass: 'svc-aistudio' },
    { id: 'qwen', name: 'Qwen', url: 'https://chat.qwen.ai/', cssClass: 'svc-qwen' },
    { id: 'deepseek', name: 'DeepSeek', url: 'https://chat.deepseek.com/', cssClass: 'svc-deepseek' },
    { id: 'ideogram', name: 'Ideogram', url: 'https://ideogram.ai/create', cssClass: 'svc-ideogram' },
    { id: 'elevenlabs', name: 'ElevenLabs', url: 'https://elevenlabs.io/app', cssClass: 'svc-elevenlabs' }
  ];

  // Icônes statiques du HTML (chantier D) : on remplit les <span class="ic">.
  hydrateIcons(document);

  // Stockage des comptes (renderer/storage-ui.js) : enregistrement, mode
  // protégé et bandeaux (dont profil 1.0.4 jamais migré), chargement initial,
  // réparation des comptes, récupération d'une liste illisible. renderAccounts n'existe qu'un peu plus bas : passé par
  // une fonction, appelée seulement après le démarrage (comme avant).
  const storage = OVCR.storageUi.init({ api, SERVICES, renderAccounts: () => renderAccounts() });
  const { saveAccounts, ensureWritable, migrateOldAccounts, showRecoveryUI } = storage;

  // Chargement initial tolérant : ne plante jamais (mode protégé au besoin).
  await storage.loadInitial();

  // Règles de cooldown remplacées par l'utilisateur (1.12.0, fichier à part
  // tenu par le main). Illisibles ou absentes : règles par défaut des services.
  const rulesRes = await api.cooldownRules.load().catch(e => ({ status: 'error', rules: {}, error: e && e.message }));
  state.cooldownRules = (rulesRes && rulesRes.rules) || {};
  state.cooldownRulesStatus = rulesRes && rulesRes.status;
  if (state.cooldownRulesStatus === 'error') console.warn('[cooldowns] règles illisibles, règles par défaut :', rulesRes.error);

  // Préférences d'affichage (renderer/layout.js) : largeurs des colonnes et
  // repli des cartes, dans le localStorage, versionnées.
  const prefs = OVCR.layout.createPrefs();

  // Liste des comptes (renderer/accounts-ui.js) : cartes et repli, statistiques,
  // cooldowns, palette Ctrl+K, fenêtres d'ajout / modification / suppression.
  // Définit les fonctions window.* correspondantes (boutons, délégation).
  // Services affichés (1.13.0, renderer/services-ui.js) : favoris et services
  // masqués, préférences d'affichage seulement.
  const display = OVCR.servicesUi.createDisplay({ prefs, SERVICES });
  const accountsUi = OVCR.accountsUi.init({ SERVICES, CD, prefs, saveAccounts, ensureWritable, display });
  const { renderAccounts, saveCollapsed, refreshCooldownLabels, cdInfo, setCooldownEnd, pillFor, onRender, pillButtonHtml } = accountsUi;

  migrateOldAccounts();

  // Premier lancement d'une version ≥ 1.12.0 (aucun fichier de règles) : les
  // cooldowns en cours ont TOUS été marqués pour 24 h par une version plus
  // ancienne -> moment du marquage = échéance − 24 h (exact), enregistré pour
  // l'affichage. Les échéances ne changent pas. Ensuite le fichier de règles
  // existe et ce n'est plus refait : après un retour à une version plus
  // ancienne (qui efface ces moments), un marquage fait par elle n'a pas
  // d'heure connue, et l'app le dit au lieu de la deviner.
  if (state.cooldownRulesStatus === 'missing') {
    const now = Date.now();
    let filled = 0;
    state.accounts.forEach(acc => Object.entries(acc.cooldowns || {}).forEach(([sid, end]) => {
      const s = CD.state(end, now);
      if ((s !== 'active' && s !== 'ended') || CD.validMark(acc.cooldownStarts && acc.cooldownStarts[sid], end) !== null) return;
      acc.cooldownStarts = acc.cooldownStarts || {};
      acc.cooldownStarts[sid] = CD.markedAt(end);
      filled++;
    }));
    // Mode protégé : rien n'est écrit, la reprise se fera au prochain lancement.
    if (!filled || saveAccounts(state.accounts)) {
      if (filled) console.log(`[cooldowns] ${filled} cooldown(s) en cours repris de la version précédente (échéances inchangées)`);
      api.cooldownRules.save({}).then(r => { if (r && r.ok) state.cooldownRulesStatus = 'ok'; }).catch(() => { /* réessayé au prochain lancement */ });
    }
  }

  // Règles de cooldown par service et échéance saisie à la main
  // (renderer/cooldown-rules-ui.js) : définit openCooldownRules et openCooldownEnd.
  OVCR.cooldownRulesUi.init({ api, SERVICES, CD, renderAccounts, cdInfo, setCooldownEnd });

  // Éditeur de fichiers (renderer/editor.js) : Monaco chargé à la demande,
  // éditeur de secours, ouverture d'un dossier et des fichiers, Ctrl+S.
  // Définit selectLocalFolder et loadFileInEditor (appelées par les boutons).
  const editor = OVCR.editor.init({ api });
  const codeSpace = OVCR.codeSpace.init({ api, editor });

  // Panneaux de service (renderer/panes.js) : vue simple / scindée, ouverture
  // d'un service, webview et écrans d'erreur, bandeau « hors ligne »,
  // fermeture. Définit setLayout, openService et closePane2.
  // Depuis la 1.13.0, chaque panneau a un en-tête dont la pastille de
  // cooldown suit la liste des comptes (pillFor, onRender).
  OVCR.panes.init({ api, SERVICES, renderAccounts, saveCollapsed, pillFor, onAccountsRender: onRender });
  OVCR.library.init({ api, codeSpace });

  // Onglets Comptes / Services de la barre latérale, vue « Services » et
  // fenêtre « Services affichés… » (renderer/services-ui.js, 1.13.0).
  const servicesUi = OVCR.servicesUi.init({ SERVICES, CD, prefs, display, cdInfo, pillButtonHtml, onAccountsRender: onRender, renderAccounts });

  // Palette Ctrl+K (renderer/palette.js, 1.13.0) : services, comptes et
  // actions, flèches, Entrée, Ctrl+Entrée. Raccourcis clavier
  // (renderer/shortcuts.js) et leur liste (F1).
  const isFree = (acc, sid) => CD.isAvailable(acc.cooldowns[sid], Date.now(), cdInfo(acc, sid));
  OVCR.palette.init({ SERVICES, CD, display, pillFor, cdInfo, sortedAccounts: servicesUi.sortedAccounts });
  const shortcuts = OVCR.shortcuts.init({ isFree });
  // Commandes du menu de l'application (1.13.0, app-menu.js) : liste fermée,
  // sens unique (le preload rejette tout autre nom).
  if (api.ui && typeof api.ui.onCommand === 'function') api.ui.onCommand(name => shortcuts.run(name));

  // Mise en page (renderer/layout.js) : définit toggleDashboard, toggleExplorer
  // et toggleIdePanel (boutons), et le redimensionnement des colonnes.
  const layout = OVCR.layout.init({ prefs });

  // Aide « Comprendre les IA disponibles » et section Diagnostic
  // (renderer/diagnostics-ui.js) : définit openHelpModal, closeHelpModal,
  // showDiagnostic, copyDiagnostic, openLogsFolder, resetSitePermissions.
  OVCR.diagnosticsUi.init({ api, SERVICES });

  // Export / import des comptes (renderer/transfer-ui.js) : définit
  // exportAccounts et importAccounts (boutons de l'en-tête des comptes).
  OVCR.transferUi.init({ api, renderAccounts, ensureWritable, migrateOldAccounts });

  layout.setupResizers();

  // --- Délégation d'événements (chantier A) ---
  // Les listes rendues dynamiquement (comptes, palette, fichiers) n'ont plus
  // d'attributs onclick. On écoute UN seul clic sur chaque conteneur STABLE et
  // on lit l'action + les identifiants dans les data-*. Le vecteur d'injection
  // (valeur utilisateur interpolée dans un onclick) disparaît complètement.
  // Liste des comptes et vue « Services » (1.13.0) : mêmes actions.
  for (const listId of ['accountsList', 'servicesList']) {
    const list = document.getElementById(listId);
    list.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const accId = btn.getAttribute('data-acc');
      const svcId = btn.getAttribute('data-svc');
      switch (btn.getAttribute('data-action')) {
        case 'add':             openModal(); break;
        case 'open-service':    openService(accId, svcId); break;
        case 'toggle-cooldown': toggleCooldown(accId, svcId); break;
        case 'edit':            openModal(accId); break;
        case 'delete':          openDeleteModal(accId); break;
        case 'toggle-collapse': toggleCardCollapse(accId); break;
        // 1.13.0 : favoris, groupe « Autres services », service déplié (vue Services)
        case 'toggle-fav':      display.toggleFav(svcId); break;
        case 'toggle-others':   display.toggleOthers(); break;
        case 'toggle-service':  toggleServiceGroup(svcId); break;
      }
    });
    // En-tête d'un compte ou d'un service au clavier (1.13.0) : Entrée ou
    // Espace le déplie / replie (le focus est conservé par le rendu).
    list.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const head = e.target.closest('[data-action="toggle-collapse"], [data-action="toggle-service"]');
      if (!head || head !== e.target) return;
      e.preventDefault();
      if (head.getAttribute('data-action') === 'toggle-service') toggleServiceGroup(head.getAttribute('data-svc'));
      else toggleCardCollapse(head.getAttribute('data-acc'));
    });
    // Clic droit sur un bouton de cooldown (ou touche Menu) : saisir l'échéance
    // indiquée par le service (1.12.0).
    list.addEventListener('contextmenu', (e) => {
      const btn = e.target.closest('[data-action="toggle-cooldown"]');
      if (!btn) return;
      e.preventDefault();
      openCooldownEnd(btn.getAttribute('data-acc'), btn.getAttribute('data-svc'));
    });
  }

  document.getElementById('fileList').addEventListener('click', (e) => {
    const item = e.target.closest('.file-item');
    if (!item) return;
    loadFileInEditor(item.getAttribute('data-path'), item.getAttribute('data-name'), item);
  });

  // Boutons STATIQUES de index.html : plus aucun attribut onclick/oninput (la
  // CSP interdit tout script inline). Chacun porte data-cmd, lu ici.
  const COMMANDS = {
    'open-code':        () => codeSpace.open(),
    'toggle-dashboard': () => toggleDashboard(),
    'toggle-all-cards': () => toggleAllCards(),
    'add-account':      () => openModal(),
    'toggle-explorer':  () => toggleExplorer(),
    'toggle-ide':       () => toggleIdePanel(),
    'open-help':        () => openHelpModal(),
    'open-version':     () => document.getElementById('versionDialog').showModal(),
    'close-help':       () => closeHelpModal(),
    'close-pane2':      () => closePane2(),
    'layout':           (el) => setLayout(Number(el.getAttribute('data-layout')) === 2 ? 2 : 1, el),
    'select-folder':    () => selectLocalFolder(),
    'close-modal':      () => closeModal(),
    'save-account':     () => saveAccount(),
    'close-delete':     () => closeDeleteModal(),
    'confirm-delete':   () => confirmDelete(),
    'reset-permissions': () => resetSitePermissions(),
    'show-diagnostic':  () => showDiagnostic(),
    'copy-diagnostic':  () => copyDiagnostic(),
    'open-logs':        () => openLogsFolder(),
    'export-accounts':  () => exportAccounts(),
    'import-accounts':  () => importAccounts(),
    'cooldown-rules':   () => openCooldownRules(),
    // 1.13.0 : barre du haut et menu « … »
    'open-palette':     () => openPalette(),
    'toggle-menu':      () => toggleMoreMenu(),
    'open-diagnostic':  () => { openHelpModal(); showDiagnostic(); },
    'sidebar-view':     (el) => setSidebarView(el.getAttribute('data-view')),
    'manage-services':  () => openServicesDisplay(),
    'close-services-modal': () => closeServicesDisplay(),
    'open-shortcuts':   () => openShortcuts(),
    'close-shortcuts':  () => closeShortcuts()
  };
  // Même table pour la palette Ctrl+K (1.13.0, renderer/palette.js).
  OVCR.runCommand = (name, el) => { const cmd = COMMANDS[name]; if (cmd) cmd(el); };
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-cmd]');
    if (!el) return;
    const cmd = COMMANDS[el.getAttribute('data-cmd')];
    if (cmd) cmd(el);
  });

  // Tick cooldowns (1 s). Les échéances ne sont plus remises à 0 à
  // l'expiration : un cooldown fini reste « terminé à HH:MM » pendant 24 h
  // (information utile), puis redevient « non suivi » — sans écriture disque.
  //   - un ÉTAT change (actif -> terminé = réactivation automatique, terminé ->
  //     non suivi) : rendu complet (réactive le bouton de service), lag ≤ 1 s ;
  //   - sinon, au changement de minute : libellés seuls (textContent), bien
  //     moins cher qu'un rendu complet.
  // Coût d'un tick sans changement : calcul de la signature des états (µs).
  let lastCdMinute = Math.floor(Date.now() / 60000);
  let lastCdSignature = CD.signature(state.accounts, Date.now(), cdInfo);
  setInterval(() => {
    const now = Date.now();
    const sig = CD.signature(state.accounts, now, cdInfo);
    const minute = Math.floor(now / 60000);
    if (sig !== lastCdSignature) renderAccounts();
    else if (minute !== lastCdMinute) refreshCooldownLabels();
    lastCdSignature = sig;
    lastCdMinute = minute;
  }, 1000);

  renderAccounts();

  // Vérification au démarrage : échéances incohérentes (horloge changée ou
  // donnée invalide) signalées dans le journal ; l'utilisateur les voit sur
  // les boutons (« ⚠ Échéance incohérente ») et peut les réinitialiser.
  (() => {
    const now = Date.now();
    let inconsistent = 0, active = 0;
    state.accounts.forEach(acc => Object.entries(acc.cooldowns || {}).forEach(([sid, end]) => {
      const s = CD.state(end, now, cdInfo(acc, sid));
      if (s === 'inconsistent') inconsistent++;
      else if (s === 'active') active++;
    }));
    if (inconsistent) console.warn(`[cooldowns] ${inconsistent} échéance(s) incohérente(s) au démarrage (horloge de l'ordinateur modifiée ?)`);
    else if (active) console.log(`[cooldowns] ${active} cooldown(s) actif(s) au démarrage`);
  })();

  // Récupération des données (chantier C) : si ai_accounts était illisible au
  // démarrage, on propose de restaurer la sauvegarde plutôt que de perdre en
  // silence les comptes de l'utilisateur.
  if (state.dataCorrupt) showRecoveryUI();
}
