# Contexte du projet — [OVCR] AI Manager

> Document de passation destiné à une autre IA. Il décrit l'état **actuel** de l'application pour que tu puisses aider à écrire des fonctionnalités, corriger des bugs ou proposer des améliorations. Aucune connaissance préalable n'est supposée.

## 1. Résumé

**[OVCR] AI Manager** est une application **desktop Windows (Electron)** qui sert de « poste de travail » multi-comptes pour plusieurs services d'IA web (Claude, ChatGPT, Gemini, Perplexity, Z.ai, Grok, Leonardo AI, Suno, Meshy AI, Google AI Studio, Qwen, DeepSeek, Ideogram, ElevenLabs ; 14 depuis la 1.11.0). Elle permet de :

- Gérer plusieurs **comptes** (ex. plusieurs adresses Gmail), chacun avec une **session de connexion isolée** (cookies séparés) grâce aux `partition` d'Electron.
- Ouvrir chaque service IA dans un **panneau `<webview>`** intégré, en restant connecté au bon compte.
- Suivre un **cooldown** par service et par compte (pastille « libre » de chaque service depuis la 1.13.0 ; bouton « Épuiser (…) » jusqu'en 1.12.0) : un rappel posé à la main, selon une **règle par service** réglable depuis la 1.12.0 (5 h, 24 h, chaque samedi, le 1er du mois…).
- Éditer des fichiers locaux via un **éditeur de code intégré (Monaco)** avec un explorateur de fichiers.
- Afficher **1 ou 2 panneaux IA** côte à côte (vue simple / vue scindée), avec **colonnes redimensionnables** à la souris.
- **Exporter / importer** la liste des comptes (fichier JSON en clair, sans cookies ni sessions), avec choix explicite pour les comptes en conflit (depuis la 1.8.0).
- Consulter une **page d'aide** (« Comprendre les IA disponibles », bouton « Aide » de la barre du haut) décrivant chaque service et son cas d'usage.
- Depuis la **1.13.0** (refonte de l'interface, §13) : répondre en 1 ou 2 clics à « quel compte a encore Claude ? » — barre des comptes compacte à deux onglets (**par compte** / **par service**, hors cooldown d'abord), favoris et services masqués, en-tête sur chaque panneau, palette Ctrl+K par service / compte / action, raccourcis clavier, menu de l'application (barre masquée).

C'est un outil **personnel / communautaire** (communauté « OverCreep »), au thème visuel **violet / rose**.

## 2. Stack technique

- **Electron** `45.3.2`, version figée (app desktop, un process principal + un renderer ; Chromium 156.0.8078.100, Node 24.22.2). Depuis la 1.3.0, voir §13 « Phase 3 ».
- **HTML/CSS/JS vanilla** — pas de framework (pas de React/Vue). Le front = `index.html` (HTML + CSS + CSP) + `renderer/*.js` (la logique, en scripts classiques : un socle `core.js`, un module par zone de l'interface, et `app.js` qui enchaîne le démarrage ; découpage de la 1.7.0, §13 « Phase 3 — P6 ») + `assets/icons.js` (icônes). Le JS a été sorti d'`index.html` en phase 1 sécurité pour que la CSP interdise les scripts inline.
- **Monaco Editor** `^0.45.0` (l'éditeur de VS Code), chargé en local depuis `node_modules`.
- **Espace Code** utilise `@xterm/xterm` 6.0.0 et `@xterm/addon-fit` 0.11.0 dans la page locale. Le module natif `node-pty` 1.1.0 relie chaque session à Windows ConPTY dans un processus utilitaire Electron distinct. Il doit rester dans `app.asar.unpacked` avec son worker et ses binaires x64. La connexion initiale et la déconnexion utilisent les outils installés par l’utilisateur, dans une fenêtre externe. Les tests de terminaux locaux se lancent avec `$env:OVCR_ONLY='code-terminal'` puis `npm run test:electron`. Supprimer le filtre avec `Remove-Item Env:OVCR_ONLY` avant la suite complète.
- **Polices & icônes 100% LOCALES** (plus aucun CDN externe) : polices Google Fonts en `.woff2` sous `assets/fonts/`, icônes ex-Font Awesome converties en **SVG inline** dans `assets/icons.js`. L'app s'affiche donc identiquement hors-ligne.
- **Packaging** : `@electron/packager` (génère un dossier + `.exe`). `electron-builder` a été **retiré des devDependencies** (septembre 2026) : il **ne fonctionne pas sur cette machine** (il exige des droits admin/Mode développeur pour créer des liens symboliques) et traînait 11 alertes `npm audit` dont une critique. Le bloc `build` de `package.json` (config electron-builder) est **conservé** : il ne coûte rien et servira tel quel si on réinstalle l'outil un jour.
- **Première utilisation**. `code-locate.js` cherche Codex et Claude Code (installateurs officiels, winget, npm, PATH), `code-tools.js` ajoute l’application du Store. `renderer/chat-setup.js` affiche les étapes outil, compte et projet tant que l’une d’elles manque. `renderer/code-space.js` relance la recherche au retour dans la fenêtre et vérifie le compte après une connexion.
- **Confirmations**. `chat-consent.js` rédige le texte des accords d’envoi et de terminal, une information par ligne. Les mentions de sécurité sont couvertes par `test/unit/chat-consent.test.js`.
- **Verrou de l’Espace Code**. `operation()` dans `code-space.js` sérialise les lectures et écritures de `code-space.dat`. Ne jamais attendre l’utilisateur dans une opération lancée par un agent : utiliser `decision()` pour poser la question hors du verrou, puis une seconde opération qui contrôle tout à nouveau. L’option `background` évite le refus « occupé » pour la suite d’un travail déjà lancé.
- **Images du chat**. `renderer/chat-images.js` gère les brouillons par profil, source et fil ainsi que le réencodage local. `chat-images.js` vérifie les pièces et limite les miniatures. `chat-runner.js` transmet les images par fichiers temporaires hors projet pour Codex et par entrée JSONL pour Claude Code. Les tests Electron `chat-images` utilisent des captures synthétiques et des processus locaux.
- **Modifications du chat**. `chat-revisions.js` compare le projet avant et après chaque message. `chat-coverage.js` fait l’inventaire et décide de ce qui est restaurable, signalé ou non suivi. `chat-points.js` enregistre un fichier chiffré par point, l’archive du chat n’en garde que l’index. `line-diff.js` calcule les différences affichées par `renderer/chat-revisions.js`. Les restaurations passent par le contrôle du projet et des empreintes de `code-duo.js`. Le scénario Electron `chat-revisions` utilise un projet temporaire sans Git.
- **File du chat**. `chat-queue.js` chiffre les files d’abonnement sur disque et les restaure en pause. La file API reste en mémoire. `code-chat.js` lance la demande suivante après sauvegarde, via le même chemin que les envois directs. `renderer/chat-queue.js` gère la liste, la pause et l’édition. Le scénario Electron `chat-queue` pilote les réponses de deux profils pour vérifier la reprise et l’isolation.
- **Branches du chat**. `chat-branches.js` crée un brouillon avec contexte limité au point choisi. `chat-runner.js` prend en charge les sessions dérivées des CLI. `renderer/chat-branches.js` gère les boutons de reprise, la navigation et la comparaison de réponses. Le test Electron `chat-branches` ne contacte aucun fournisseur.
- **Outils de projet** — `renderer/chat-project.js` affiche les onglets Mémoire, Contexte et Git. `project-memory.js` gère les consignes communes du projet sur activation. `chat-summary.js` prépare un résumé extractif local par conversation. `code-chat.js` reprend dans une nouvelle session en conservant le décalage d’historique pour la synchronisation.
- **Git** — `project-git.js` utilise Git installé via `execFile` et vérifie l’état du dépôt avant écriture. `git-remote.js` prépare l’association à origin, le Push de la seule branche courante et le Pull par récupération ciblée puis avance rapide. Les transferts demandent une confirmation native. Scénario Electron dans `test/integration/chat-project.js`.
- **Conflits Git** — `git-conflicts.js` lit les entrées non fusionnées de l’index et vérifie l’empreinte du fichier avant de valider la résolution. `renderer/git-conflicts.js` gère les blocs avec ou sans ancêtre, les choix de fichier entier et l’édition manuelle. La fusion locale est distincte du Pull et du Push.
- **Vérifications** — `project-tests.js` détecte et exécute les commandes autorisées. `chat-checks.js` pilote les relances, les corrections et la revue en session indépendante. `renderer/chat-checks.js` affiche les options et les rapports. `renderer/merge-blocks.js` partage l’analyse des blocs Git entre le processus principal et l’éditeur pour proposer des changements limités aux conflits.
- **Missions autonomes** — `chat-mission.js` gère les limites et les états de l’agent. `code-chat.js` garde la réservation du projet pour toutes les étapes et vérifie le profil avant chaque relance. `chat-checkpoints.js` conserve le point préalable chiffré jusqu’à l’enregistrement du tour. `chat-revisions.js` agrège les versions compatibles et valide chaque restauration. Scénario Electron dans `test/integration/chat-revisions.js`.
- **Chat en direct** — `chat-runner.js` ouvre un processus par tour. `chat-live-codex.js` adapte Codex App Server, `chat-live.js` gère les échanges Claude Code et les autorisations ponctuelles. `chat-activity.js` sépare les extraits temporaires du suivi conservé. `chat-notifications.js` gère les alertes de la fenêtre Windows. Scénario de test dans `test/integration/chat-live.js` avec deux programmes locaux simulés.
- **Collecte des réponses** — Après un envoi accepté, conserver `profileId`, `source`, `threadId` (le champ `id` renvoyé) et `turnId`. `ovcr.chat.collect(requêtes)` accepte de 1 à 5 entrées et renvoie `results` dans le même ordre. Vérifier `ok` sur le lot puis sur chaque résultat. Un tour en cours indique `pending: true`. Une réponse terminée fournit `answer`. La fenêtre vérifie les tours en attente toutes les cinq secondes quand l’Espace Code est visible. Une notification perdue ne nécessite aucun nouvel envoi. Tests dans `test/unit/code-chat.test.js` et `test/integration/code-chat.js`.
- **Éditeur de projet** — `renderer/workbench.js` monte Monaco à côté du chat et conserve les brouillons par profil/projet. `project-workbench.js` vérifie les accès via `code:workbench`. `project-preview.js` gère les partitions Web éphémères. `line-blocks.js` recompose les blocs de `chat-revisions.js` à partir de `line-diff.js`. Scénario Electron dans `test/integration/workbench.js`.
- **Travail parallèle** — `duo-blocks.js` calcule les groupes de lignes des copies du Duo et des sous-agents. `duo-worktrees.js` prépare les branches Git sur demande. `code-duo.js` conserve le contrôle des empreintes et de l’intégration. Les tests de fusion et d’isolation Git sont dans `test/unit/code-duo.test.js`.
- **Serveurs et pilotage Web** — `project-server.js` lance les scripts npm autorisés. `renderer/preview-tools.js` gère les contrôles du serveur et le ciblage. `project-preview.js` vérifie la partition et le propriétaire. `preview-pilot.js` expose les actions bornées via le relais local de `studio-mcp.js`. Les deux CLI utilisent ce relais pour un seul tour. Scénario dans `test/integration/workbench.js`.
- `studio-rules.js` valide les Skills globales et locales et les Hooks de projet dans `code-space.dat`. L’éditeur `renderer/studio-rules.js` communique par `ovcr.chat.rules`. Le catalogue filtré du chat expose les versions des commandes. Leur expansion est vérifiée dans `code-chat.js`, y compris au départ de la file. Les Hooks utilisent le lanceur de `project-tests.js` après validation de la demande ou du commit dans `project-git.js`. Les profils des CLI restent inchangés. Scénario Electron `studio-rules`.
- Orchestration multi-comptes dans `chat-crew.js` et `renderer/crew.js`. Les demandes suivent `chat.send` avec `crew`, `autoTeam` et `copies`, nouveau fil d’abonnement et consentement par mission. Réservations et contrôles de profil dans `code-chat.js`. Une note en lecture seule par participant avant les écritures. Les rôles `agent1` à `agent4` appartiennent aux équipes multi-comptes. Le moteur de fusion de `code-duo.js` conserve les conflits. Journal attaché au premier tour du coordinateur. Scénario Electron `chat-crew`.
- En mission ponctuelle, **Corriger et tester** utilise `checks` avec une commande détectée, zéro à deux corrections et le champ `reviewer` vide. Après la fusion, `auto.verify` lance les hooks de changement et les vérifications avant la synthèse. Le mode persistant conserve son chemin de vérification habituel. Les compteurs `merge.contributions` mesurent les fichiers modifiés dans chaque copie. Ils peuvent différer du nombre intégré en cas de doublon, conflit ou fichier écarté. Les journaux des essais restent dans `turn.checks`.
- `chat-crew.js` partage chaque proposition nettoyée en entier avec les participants puis avec le coordinateur. La taille JSON UTF-8 est vérifiée avant transmission. `crew-review.js` définit le schéma du bilan de **Corriger et tester** et croise les déclarations du coordinateur avec la fusion et le dernier essai. `turn.checks.verdict` est indépendant du code de sortie. L’état `reviewNeeded` indique une revue incomplète ou une exigence en échec malgré des tests réussis. Le bilan conserve la session du coordinateur sans appel supplémentaire. Les anciens journaux sans verdict restent lisibles. `checks.runs[].changed` liste les fichiers qu’une réparation a réellement modifiés, comparés avant et après par `chat-revisions.observe`. `merge.removed` et `cumulative` évitent de demander la relecture d’un fichier supprimé. Un fichier de test supprimé interdit l’état `verified`.
- Les missions ponctuelles avec tests peuvent autoriser `options.returns` de 0 à 2. Après un essai réussi et une revue incomplète ou négative, `crew-review.assignments` vérifie les rôles et les références aux critères corrigeables. Un renvoi réserve de nouvelles copies avec un nouvel identifiant de groupe et le même identifiant de tour. Le budget `checks.retries` couvre tous les échecs de la mission. Les tours passés figurent dans `turn.crew.rounds`, avec bilans, preuves, consignes, résultats et sauvegardes. La dernière fusion et ses tests restent dans `turn.merge` et `turn.checks`. Les chemins sont cumulés pour la relecture. Le mode en direct reste limité au tour initial. Tests dans `test/unit/crew-review.test.js`, `test/unit/code-chat.test.js` et `test/integration/chat-crew.js`.
- Pour les missions avec tests, `crew-mechanics.js` repère le domaine mécanique dans la question originale. La répartition, les propositions, le travail et la revue appliquent les mêmes critères physiques. Le schéma de `crew-review.js` exige les quatre contrôles à chaque bilan mécanique. Les défauts locaux référencés à une source relue passent avant les renvois généraux. La reprise garde les preuves et les cibles par rôle dans `feedback.corrections`. Une cible absente de la dernière fusion demeure ouverte, même si elle figure parmi les fichiers cumulés. Le contrôle porte sur les déclarations et les chemins intégrés, les mesures physiques dépendent du projet. Les plafonds, droits et conditions d'arrêt existants s'appliquent. Le champ `regression` permet de confier un contrôle associé à un agent en parallèle du correctif de production. `chat-checks.js` rappelle aussi les contraintes physiques lors des réparations techniques, notamment quand un délai de test contredit les courses et les vitesses d’origine. La limite affichée avant autorisation passe à cinq minutes par essai pour les seules missions mécaniques ponctuelles coordonnées. Les autres essais conservent les deux minutes habituelles.
- `crew-live.js` ouvre un relais MCP local par participant en écriture quand `options.adaptive` est actif. Les messages et les révisions sont rattachés à `turn.crew.live`. Les réexamens du coordinateur sont sérialisés et limités à deux, avec une seule reprise de chaque copie pour les messages tardifs. Le chemin classique reste disponible.
- Pas de TypeScript, pas de bundler (Webpack/Vite).
- **Tests automatisés** (phase 2) : `node:test` intégré à Node (aucune dépendance) pour les tests unitaires, Electron lui-même pour les tests d'intégration. **ESLint** (`eslint`, `@eslint/js`, `globals`, versions figées) en dépendance de **développement** uniquement — jamais dans le `.exe`. Voir §4.

## 3. Structure des fichiers

```
ai-manager/
├── index.html          # Interface : HTML + CSP (<meta>). Plus aucun script inline ni onclick ; CSS dans assets/app.css depuis la 1.13.0.
├── renderer/           # Interface, SANS accès Node (passe par window.ovcr). Scripts classiques chargés dans cet ordre par index.html :
│   ├── cooldowns.js    # (phase 2) Règles par service (1.12.0), états et libellés des cooldowns, fonctions pures (window.OVCRCooldowns, testable sous Node, aussi chargé par le main pour valider les règles).
│   ├── pane-errors.js  # (phase 2) Classification des erreurs des panneaux IA, fonctions pures (window.OVCRPaneErrors).
│   ├── core.js         # (1.7.0) Espace de noms window.OVCR, état partagé OVCR.state, escapeHtml, toasts, diagnostics, écran d'échec du démarrage.
│   ├── diagnostics-ui.js # (1.7.0) Aide « Comprendre les IA disponibles » (SERVICE_INFO) et section Diagnostic.
│   ├── editor.js       # (1.7.0) Éditeur : Monaco à la demande, éditeur de secours, dossier et fichiers, Ctrl+S.
│   ├── layout.js       # (1.7.0) Préférences d'affichage (prefs), replis du tableau de bord / explorateur / éditeur, colonnes redimensionnables.
│   ├── storage-ui.js   # (1.7.0) Comptes côté interface : saveAccounts, mode protégé et bandeaux (dont profil 1.0.4 jamais migré, 1.10.0), chargement, récupération.
│   ├── transfer-ui.js  # (1.8.0) Export / import des comptes : avertissement « en clair », résumé de l'import, choix unique pour les conflits.
│   ├── services-ui.js  # (1.13.0) Services affichés (favoris, masqués : createDisplay), onglets Comptes / Services, vue « par service », fenêtre « Services affichés… ».
│   ├── accounts-ui.js  # (1.7.0) Liste des comptes : une ligne par compte, services du compte déplié (1.13.0), pastilles de cooldown, statistiques, fenêtres d'ajout / modification / suppression.
│   ├── cooldown-rules-ui.js # (1.12.0) Fenêtres « Durées de cooldown » (règle de chaque service) et « Échéance du cooldown » (clic droit).
│   ├── palette.js      # (1.13.0) Palette Ctrl+K : services, comptes, actions ; flèches, Entrée, Ctrl+Entrée.
│   ├── shortcuts.js    # (1.13.0) Raccourcis de l'interface, commandes du menu de l'application (run), fenêtre « Raccourcis clavier ».
│   ├── panes.js        # (1.7.0) Panneaux de service : vue simple / scindée, webviews, écrans d'erreur, hors ligne, fermeture.
│   └── app.js          # Démarrage (initApp : appelle les modules dans l'ordre), SERVICES, délégation des clics, COMMANDS, tick des cooldowns.
├── app-preload.js      # Preload de la fenêtre hôte : expose window.ovcr (liste fermée de méthodes, contextBridge).
├── main.js             # Process principal Electron. Instance unique, interface servie en app://ovcr, fenêtre sécurisée + IPC validés (expéditeur vérifié) + durcissement navigation/popups/webviews + résilience (plantages, popups en échec).
├── app-protocol.js     # (1.9.0) Protocole app://ovcr de l'interface, fonctions PURES : liste des fichiers servis (ALLOWED), types, refus, gestionnaire protocol.handle.
├── app-menu.js         # (1.13.0) Menu de l'application, PUR : modèle du menu, liste fermée UI_COMMANDS, envoi ui:command (sens unique) à la fenêtre principale.
├── legacy-trace.js     # (1.10.0) Repère, en LECTURE SEULE, un profil 1.0.4 jamais migré (nom de clé ai_accounts dans Local Storage/leveldb). (Le pont file:// de la 1.9.0, legacy-storage.js, est retiré.)
├── security-policy.js  # (phase 2) Règles de sécurité PURES extraites de main.js (liste blanche, partitions, expéditeur IPC) — testées.
├── atomic-file.js      # (phase 2) Écriture atomique (tmp + fsync + renommage, nouvelles tentatives si fichier verrouillé).
├── diagnostics.js      # (phase 2) Journal local expurgé (userData/logs), erreurs non interceptées, rapports de l'interface.
├── file-access.js      # Fichiers de l'explorateur/éditeur : racines autorisées, chemins résolus, limites (voir SECURITY.md §4).
├── accounts-store.js   # Comptes : stockage chiffré safeStorage, sauvegardes, versionnement du schéma + migrations, récupération, application d'un import, garde-fou 1.0.4 (legacy_pending).
├── accounts-transfer.js # (1.8.0) Export / import, fonctions PURES : format du fichier exporté, lecture et validation d'un import, collisions et fusion.
├── cooldown-rules-store.js # (1.12.0) Règles de cooldown remplacées par l'utilisateur : cooldown-rules.json (+ .bak), en clair, validé par le main ; copie dans backups/ avant un import.
├── eslint.config.js    # (phase 2) ESLint — développement uniquement, exclu du .exe.
├── test/               # (phase 2) unit/ (node:test), integration/ (Electron réel, userData temporaire), fixtures/, helpers/ — exclu du .exe.
├── TESTS-MANUELS.md    # (phase 2) Ce qui ne peut PAS être testé automatiquement (services IA réels, OAuth, vraie coupure réseau…).
├── PHASE-3.md          # Préparation de la phase 3 (chantiers, décisions, pièges) — exclu du .exe.
├── SECURITY.md         # Modèle de sécurité, CSP, stockage, limites restantes, pistes.
├── browser-identity.js # Identité navigateur des webviews/popups : Firefox sur Google, Chrome ailleurs ; FedCM désactivé — connexion Google.
├── browser-identity-preload.js # Preload de session : aligne navigator sur Firefox sur les pages Google.
├── site-permissions.js # Autorisations des sites (position, micro, caméra, notifs…) : question + mémorisation par site.
├── scripts/
│   ├── dist.js          # (phase 3, P8) `npm run dist` : lit la version dans package.json, lance electron-packager (API JS, motifs d'exclusion IGNORE), puis fuses.js, prune-locales.js et sign.js (STEPS)
│   ├── prune-locales.js # Post-build : supprime les locales Chromium inutiles (garde fr/en-US/en-GB), lancé par `npm run dist`
│   ├── fuses.js         # (phase 3, P2) Post-build : applique et relit les fuses Electron du .exe (jeu WANTED), vérifie l'empreinte d'app.asar
│   └── sign.js          # (phase 3, P4) Dernière étape : signature Authenticode si un certificat est configuré (variables OVCR_SIGN_*), sinon rien ; --check relit les signatures
├── assets/
│   ├── app.css         # (1.13.0) Styles de l'interface (sortis d'index.html) : variables du thème, échelles (--sp-*, --r-*, --h-*), composants
│   ├── icons.js        # 35 icônes SVG inline (21 de Font Awesome ; 14 dessinées pour le projet, dont 12 en 1.13.0, « r: 1 » = evenodd) + hydrateIcons()
│   └── fonts/          # 6 .woff2 (Space Grotesk, Inter, JetBrains Mono ; sous-ensembles latin + latin-ext)
├── package.json        # Scripts, dépendances, config de build.
├── package-lock.json
├── README.md           # Documentation publique GitHub (fonctionnalités, installation, sécurité, contribution)
├── LICENSE             # MIT
├── THIRD-PARTY-NOTICES.md # Attributions : polices OFL, icônes Font Awesome CC BY 4.0, Monaco/Electron MIT
├── DISTRIBUTION-LISEZ-MOI.txt # Notice utilisateur jointe au zip distribué à la communauté
├── .gitignore          # Exclut node_modules/, dist/, harnais de test, .env
├── .github/workflows/ci.yml # (phase 3, P9) Intégration continue GitHub Actions (Windows) — exclu du .exe.
├── node_modules/
│   └── monaco-editor/  # embarqué dans l'app
└── dist/               # sorties de build (généré par `npm run dist`) + OVCR-AI-Manager-<version>.zip (à distribuer) — NON versionné
```

- **Code de l'interface** (depuis la 1.7.0) : `renderer/app.js` ne contient plus que `async initApp()` (asynchrone : les comptes sont chargés depuis le processus principal), qui appelle les modules dans l'ordre d'avant le découpage. Chaque module est une IIFE en mode strict qui s'enregistre dans `window.OVCR` (`OVCR.editor`, `OVCR.panes`…), ne fait **rien à son chargement** (sauf `core.js`, qui installe les diagnostics) et expose `init(ctx)` : ses dépendances arrivent par `ctx` (`api`, `SERVICES`, fonctions d'autres modules). L'état partagé (comptes, mode protégé, vue, panneau actif, cartes repliées) est dans `OVCR.state`. Les fonctions appelées par les boutons restent sur `window` (`openModal`, `setLayout`…), avec les mêmes noms. Un module manquant (installation abîmée) donne l'écran « l'application n'a pas pu démarrer » ; `core.js` manquant, un message dédié.
- `assets/icons.js` est chargé avant l'app (`<script src>` dans le `<head>`) et expose `window.OVCR_ICONS` + `window.hydrateIcons(root)`.
- `main.js` : enregistre le schéma `app://` (avant `ready`) et sert l'interface en `app://ovcr/index.html` (depuis la 1.9.0, `app-protocol.js`), crée la fenêtre, fixe le dossier de données, **durcit la navigation/les popups/les webviews** (voir §10), et enregistre les canaux IPC (`files:*`, `accounts:*` dont l'export / import depuis la 1.8.0, `accounts:skip-legacy` depuis la 1.10.0, `site-permissions:reset` ; plus de `storage:*` ni de pont `file://` depuis la 1.10.0), tous protégés par `isTrustedSender`.

## 4. Comment lancer / construire

- **Lancer en dev** : `npm start` (= `electron .`)
- **Tests** (phase 2) — à lancer avant tout build :
  - `npm test` : tests **unitaires** (`node --test`, Electron simulé par `test/helpers/fake-electron.js`) : stockage, écritures interrompues, migrations, cooldowns (fuseau Europe/Paris, changements d'heure), règles de sécurité, accès fichiers, autorisations, diagnostics, classification des erreurs.
  - `npm run test:electron` : tests d'**intégration** — un vrai Electron par scénario, dossier de données **temporaire** (le vrai profil n'est jamais touché), **aucun accès réseau** (les pages de service sont factices, servies localement). Couvre démarrage, isolation/CSP/IPC, récupération après corruption, pannes de stockage, profil 1.0.4 jamais migré (mode protégé, « continuer sans eux »), trace 1.0.4 dans le vrai LevelDB (`legacy-trace.js`), profil 1.8.0 sans passage par la 1.9.0, schéma futur, compatibilité du chiffrement avec la 1.2.0, arrêt brutal juste après le premier enregistrement (profil neuf), diagnostics, erreurs de panneau (plantage réel, échec de chargement), popups de connexion (fermées avec leur panneau, échec de chargement et sa boîte de dialogue, liens externes limités), identité navigateur (marque GREASE comparée à celle de Chromium, FedCM, Chrome/Firefox), cooldowns, parcours de l'interface (palette, vue scindée, repli, fenêtres de compte, largeurs mémorisées : `ui-basics.js`), éditeur (Monaco à la demande, Ctrl+S vérifié sur le disque, fichiers refusés, éditeur de secours : `ui-editor.js`), option `--revert-storage-migration` ignorée (`storage-revert.js`), instance unique. Les fenêtres de test ne prennent **jamais le focus** (harnais : créées cachées puis `showInactive()`, `show()`/`focus()` neutralisés, popups comprises, sans modifier `main.js`) et s'ouvrent sur l'**écran secondaire** s'il y en a un (`OVCR_TEST_DISPLAY=primary` pour l'écran principal). Les scénarios d'interface tapent au vrai clavier (`sendInputEvent`, sans voler le focus) et ne touchent jamais au presse-papiers réel, à l'Explorateur ni aux boîtes de dialogue natives (simulés). Chaque scénario échoue aussi si l'app appelle une **API Electron dépréciée**. `run.js` crée et supprime lui-même un dossier temporaire par scénario, et y copie un `Local State` avec clé : chaque scénario démarre comme un profil déjà utilisé (`freshProfile: true` pour un profil neuf).
  - `npm run test:perf` : mesures (mémoire, fuites de webviews/processus/tas JS sur 30 ouvertures).
  - `npm run test:fuses` : (phase 3) comportement des fuses sur une app **jetable** construite dans le dossier temporaire avec le même Electron (témoin sans fuses, puis avec) ; depuis la 1.10.0, un binaire témoin au fuse `GrantFileProtocolExtraPrivileges` actif écrit un vrai profil 1.0.4 en `file://`, que le binaire aux vrais fuses repère ; ~1 min, ne lance jamais le vrai `.exe`.
  - `npm run test:cookies` : (phase 3, P3) chiffrement des cookies sur deux apps **jetables** (jeu de fuses de la 1.4.0, puis celui de `scripts/fuses.js`) partageant un profil temporaire : mise à jour sans perte, nouveaux cookies chiffrés, reconnexion, retour arrière ; lit la base SQLite de Chromium (`node:sqlite`) et ses octets bruts.
  - `npm run test:sign` : (phase 3, P4) signature d'une app **jetable** aux vrais fuses avec un certificat **auto-signé** créé puis retiré du magasin Windows par le test (aucun vrai certificat) ; ~30 s, aucun réseau.
  - `npm run lint` : ESLint.
  - Les **tests manuels** (vrais services IA, OAuth, vraie coupure réseau…) sont listés dans `TESTS-MANUELS.md`.
  - **Intégration continue** (phase 3, P9) : GitHub Actions relance lint, `npm test`, `test:electron`, `test:fuses`, `test:cookies` et `test:sign` (depuis P4) sur une machine Windows de GitHub à chaque push (toutes branches) et sur chaque PR vers `main` (`.github/workflows/ci.yml`, ~2 min). Résultats : onglet « Actions » du dépôt, ou `gh run list`. `test:perf` reste manuel.
- **Construire le .exe** : `npm run dist` (= `node scripts/dist.js` ; la version vient **uniquement** du champ `"version"` de `package.json` depuis la 1.6.0)
  → produit `dist/[OVCR] AI Manager-win32-x64/` contenant `[OVCR] AI Manager.exe` (dossier complet requis, l'exe seul ne suffit pas).
  → pour partager : zipper ce dossier. Un zip prêt à distribuer existe déjà : `dist/OVCR-AI-Manager-<version>.zip` (dernier livré : 1.13.0, 142,4 Mo, dossier complet — 128 fichiers — à la racine, publié en release GitHub `v1.13.0` ; zip 1.12.0 gardé, pour les tests de retour arrière). Le nom du zip porte la version depuis la 1.0.1, pour qu'un membre sache ce qu'il a téléchargé.
  → `scripts/dist.js` enchaîne automatiquement `node scripts/fuses.js` (fuses appliqués puis relus : le build **échoue** si l'état diffère ou si l'empreinte d'`app.asar` manque), puis `node scripts/prune-locales.js` (purge des locales Chromium hors fr/en-US/en-GB : −44,9 Mo) et exclut les traductions Monaco `editor.main.nls.<langue>.js` (Monaco tourne avec ses libellés anglais de base, seul `editor.main.nls.js` est gardé).
  → en dernier, `node scripts/sign.js` (phase 3, P4) : signe le `.exe` et les DLL **si** un certificat est désigné par les variables `OVCR_SIGN_*` (PHASE-3.md §3 P4), sinon ne fait rien et l'écrit.
- Le **.exe n'est pas signé** → Windows SmartScreen affiche un avertissement aux utilisateurs (normal). La mécanique de signature est prête depuis P4 ; il manque le certificat.

> ℹ️ Après toute modification de l'app (`index.html`, `renderer/`, `assets/`, `main.js` ou un module du main), relancer `npm run dist` **puis** recréer le zip (voir ci-dessous).

> **Recréer le zip** (PowerShell, à cause des crochets `[ ]` dans le nom de dossier qui cassent l'expansion `-Path`) :
> ```powershell
> $version = (Get-Content -Raw -LiteralPath 'package.json' | ConvertFrom-Json).version
> $dossier = 'dist\[OVCR] AI Manager-win32-x64'
> Copy-Item -LiteralPath 'DISTRIBUTION-LISEZ-MOI.txt', 'THIRD-PARTY-NOTICES.md' -Destination $dossier
> Compress-Archive -LiteralPath $dossier -DestinationPath "dist\OVCR-AI-Manager-$version.zip" -CompressionLevel Optimal
> Get-FileHash -LiteralPath "dist\OVCR-AI-Manager-$version.zip" -Algorithm SHA256
> ```

## 5. Données & stockage

Deux endroits distincts, à ne pas confondre :

1. **Métadonnées des comptes** → tenues par le **processus principal** (`accounts-store.js`), depuis la phase 1 sécurité.
   - `%APPDATA%\ai-manager\accounts.json` : tableau JSON de comptes, dans une enveloppe `{format:"ovcr-accounts", version:1, schema:1, encryption:"safeStorage"|"none", payload}` ; charge utile **chiffrée `safeStorage`** (DPAPI), par l'**API asynchrone** depuis la 1.3.0 (`encryptStringAsync` / `decryptStringAsync` ; même format `v10` et même clé, rangée dans `%APPDATA%\ai-manager\Local State`, que l'API synchrone de la 1.2.0 : un retour arrière relit les comptes). `"none"` seulement si le chiffrement est indisponible (rechiffré au lancement suivant).
   - `accounts.json.bak` : **génération précédente** (copiée de façon **atomique** avant chaque écrasement si elle est valide) — remplace `ai_accounts_backup`.
   - `backups/` (rien n'y est jamais supprimé par l'app) :
     - `pre-migration-<date>.json` : état `localStorage` d'origine (1.0.4), chiffré, fait avant la migration (versions 1.1.0 à 1.9.0) ;
     - `pre-schema-v<n>-v<m>-<date>.json` : copie exacte du fichier avant une migration de schéma ;
     - `bak-preserved-<raison>-<date>.json` : copie de `.bak` mise à l'abri quand le fichier principal est illisible ou absent (sinon deux enregistrements pouvaient écraser la seule sauvegarde valide — audit phase 2, C1) ;
     - `pre-import-<date>.json` (1.8.0) : copie exacte (chiffrée) du fichier principal avant chaque import appliqué.
   - Fichier illisible → jamais supprimé : renommé (ou copié) `accounts.unreadable-<date>.json`.
   - Le renderer n'écrit jamais ces fichiers : `saveAccounts()` envoie un instantané par `window.ovcr.accounts.save()`, le main **valide** (types, tailles, couleur `#hex`, profil non vide sans caractère de contrôle) puis écrit de façon **atomique** (`atomic-file.js` : temporaire + `fsync` + renommage, nouvelles tentatives si un antivirus verrouille brièvement le fichier), une écriture à la fois, et retarde la fermeture de l'app (5 s max) tant qu'une écriture est en cours.
   - **Statuts de lecture** (`load()`) : `ok`, `empty` (vrai premier lancement), `missing` (principal absent mais `.bak` lisible → restauration proposée), `corrupt` (y compris JSON valide qui n'est pas un tableau), `undecryptable`, `newer` (schéma/conteneur plus récent → **lecture seule**), `migration_failed` (données d'origine intactes → **lecture seule**), `legacy_pending` (1.10.0 : aucun fichier de comptes mais trace d'une 1.0.4 jamais migrée → **aucune écriture**, ni par l'interface ni par le main, jusqu'au choix « Continuer sans eux », `accounts:skip-legacy`, valable pour ce lancement).
   - **Mode protégé du renderer** : si l'état du stockage est inconnu (erreur IPC) ou `newer`/`migration_failed`/`legacy_pending`, les écritures sont **bloquées** (bandeau persistant, `ensureWritable()`), pour ne jamais écraser les vrais comptes par une liste vide ou incomplète. Un enregistrement en échec laisse un **bandeau persistant** avec « Réessayer ».
   - **Versionnement** : `schema` dans l'enveloppe (absent = 1). La charge utile reste **un tableau** à tous les schémas → une version antérieure (1.1.0) relit toujours tous les comptes. Migrations dans `MIGRATIONS` (`accounts-store.js`), fonctions pures et idempotentes, avec sauvegarde préalable, validation (aucun compte perdu, ids et profils inchangés), écriture atomique puis relecture ; interrompue → refaite au lancement suivant. Schéma courant : **1** (aucune migration réelle n'a encore été nécessaire ; le mécanisme est testé avec des migrations factices).
   - **Profils 1.0.4** : migrés par les versions 1.1.0 à 1.9.0 seulement (clés `localStorage` `ai_accounts` / `ai_accounts_backup` reprises, vérifiées, effacées). Depuis la 1.10.0, plus de migration directe ni de retour arrière `--revert-storage-migration` (option ignorée, avec un message) : passer par la 1.9.0 (SECURITY.md §5).
   - **Chargement résilient** : donnée corrompue, indéchiffrable ou fichier principal introuvable → modale proposant la sauvegarde ; « Continuer sans restaurer » garde une copie de la sauvegarde dans `backups/`.
   - **Export / import** (1.8.0, §13 « Phase 3 — P7 ») : fichier choisi par l'utilisateur dans les boîtes du main, **en clair** (`{format:"ovcr-accounts-export", version:1, schema, app, exportedAt, accounts}`), jamais de cookies ; l'import est validé strictement, appliqué par le main dans la même file d'écriture que les enregistrements, après une copie dans `backups/`.
   - **Réparation au chargement** (`migrateOldAccounts()`, renderer) : services/cooldowns manquants complétés ; **profil vide ou invalide** (accepté par la 1.0.4) remplacé par le premier `profil_N` libre, avec un message — sans cela, le main refusait d'enregistrer TOUTE la liste (bug réel, trouvé en phase 2).
2. **Préférences d'affichage** → `localStorage` du renderer (non sensibles, en clair), via l'objet `prefs` (`OVCR.layout.createPrefs()`, `renderer/layout.js`), créé au démarrage après le chargement des comptes. Celles d'une version <= 1.8.0 (origine `file://`) ne sont reprises que par la 1.9.0 :
   - Clé `prefs_schema` (absente = 1) : préférences d'une version plus récente → lues, jamais réécrites.
   - Clés `ide_w`, `explorer_w` : largeurs mémorisées des colonnes (`<nombre>px`, valeur invalide ignorée).
   - Clé `expanded_accounts` (1.13.0) : tableau JSON des ids de comptes **dépliés** (services visibles) ; les autres sont repliés, **défaut = tout replié** (liste compacte). Purgé des ids de comptes supprimés à chaque écriture (`saveCollapsed()`). L'ancienne clé `collapsed_accounts` (≤ 1.12.0 : ids des cartes repliées, défaut tout déplié) n'est **plus lue ni écrite** : une 1.12.0 relancée retrouve son propre état.
   - Clés de la 1.13.0 (`renderer/services-ui.js`, ids de `SERVICES` seulement, valeurs inconnues ignorées) : `fav_services` (favoris, dans l'ordre), `hidden_services` (services masqués ; un service masqué n'est jamais favori), `others_collapsed` (`"1"` : groupe « Autres services » replié), `sidebar_view` (`accounts` / `services`), `selected_service` (service déplié dans la vue « par service »). Aucune n'est dans les comptes : un retour en 1.12.0 les ignore.
   - Un échec d'écriture est journalisé (console → journal de diagnostic), jamais bloquant.
2 bis. **Autorisations des sites** → `site-permissions.json` : écriture atomique ; clé réservée `"$schema"` (ignorée par la 1.1.0) ; fichier illisible **mis de côté** (`site-permissions.unreadable-<date>.json`) au lieu d'être écrasé ; entrées mal formées ignorées.
2 ter. **Journal de diagnostic** → `%APPDATA%\ai-manager\logs\ovcr.log` (+ `.1`, `.2`, 1 Mo chacun) — voir §13 « Phase 2 ».

3. **Sessions de connexion IA (cookies/tokens)** → dossier de données Electron.
   - Chemin : `%APPDATA%\ai-manager\Partitions\profil_X\` (un dossier par profil).
   - **Fixé en dur** dans `main.js` via `app.setPath('userData', ...'ai-manager')` pour que la version packagée réutilise le même profil quel que soit le nom du produit.
   - Cookies **chiffrés** depuis la 1.5.0 (fuse `EnableCookieEncryption`, `.exe` packagé seulement : `npm start` et les tests restent en clair). Ceux écrits avant restent en clair tant qu'ils ne sont pas réécrits. ⚠️ **Irréversible** : une version sans ce fuse efface toutes les sessions (SECURITY.md §5). L'app ne lit ni n'exporte jamais ces cookies.

### Schéma d'un compte (`ai_accounts`)
```json
{
  "id": "acc_1784230841031",
  "name": "Compte Démo",
  "email": "exemple@email.test",
  "profile": "profil_1",           // -> partition Electron persist:profil_1
  "color": "#ffb347",              // couleur de la pastille d'avatar
  "services": ["claude","chatgpt","gemini","perplexity","zeta","grok","leonardo","suno","meshy","aistudio","qwen","deepseek","ideogram","elevenlabs"],
  "cooldowns": { "claude":0, "chatgpt":0, /* … un par service … */ "elevenlabs":0 },
  // cooldown = échéance en ms depuis l'époque Unix (UTC) ; 0 = rien de marqué
  "cooldownStarts": { "claude": 1795000000000 }
  // (1.12.0, facultatif) moment du marquage, même unité ; supprimé par une 1.11.0 qui réécrit
}
```
Une fonction `migrateOldAccounts()` répare/complète automatiquement les anciens comptes (ajoute services/cooldowns manquants, remplace un profil vide/invalide).

**Cooldowns (phase 2, `renderer/cooldowns.js` ; règles par service depuis la 1.12.0)** — toujours marqués **à la main** ; l'app ne détecte pas (et ne prétend pas détecter) un quota réellement épuisé. Chaque service a une **règle** (`SERVICE_DEFAULTS`, avec la règle publiée par le service, relevée le 28/11/2026, « non publié » sinon) : `duration` (N minutes après le marquage ; 5 h Claude et Gemini, 24 h ailleurs), ou heure fixe `daily` / `weekly` / `monthly` dans un fuseau `UTC`, `America/Los_Angeles` ou `local` (Ideogram : samedi 00:00 UTC ; Meshy : 1er du mois 00:00 UTC). L'utilisateur peut la remplacer (« Durées de cooldown », `cooldown-rules-store.js`) ; seules les règles remplacées sont enregistrées. Le marquage enregistre l'échéance (`cooldowns`) et son moment (`cooldownStarts`) ; un clic droit permet de saisir l'échéance affichée par le service. États :
- **non suivi** (`unknown`) : 0, ou terminé depuis plus de 24 h → pastille « libre » (1.13.0 ; l'infobulle donne la règle : « rappel dans 5 h », « chaque samedi à 00:00 UTC »… ; jusqu'en 1.12.0, bouton « Épuiser (5h) ») ;
- **actif** (`active`) : échéance à venir → « ⏳ 5h 07m », service atténué ; annuler demande **deux clics** (« Confirmer ? », 5 s) ;
- **terminé** (`ended`) : échéance passée depuis < 24 h → « ✓ 14:05 » (« ✓ Fini 14:05 » jusqu'en 1.12.0, texte complet toujours dans l'infobulle), service réactivé automatiquement (l'échéance n'est plus remise à 0) ;
- **incohérent** (`inconsistent`) : moment du marquage dans le futur (horloge reculée) ; ou, sans moment connu, échéance plus lointaine que `max(24 h, durée maximale de la règle)` → « ⚠ Incohérent » (« ⚠ Échéance incohérente » jusqu'en 1.12.0), compté épuisé, réinitialisation avec confirmation ; signalé dans le journal au démarrage.
Changements d'heure été/hiver sans effet sur une durée (timestamps UTC, vraies heures) ; une heure fixe est calculée dans son fuseau (`nextReset`, testé sur les changements d'heure de Paris et de Los Angeles). Compatibilité : **pas de nouveau schéma** ; une 1.11.0 garde les échéances, efface `cooldownStarts` en réécrivant, et affiche « échéance incohérente » pour un cooldown de plus de 24 h. Premier lancement de la 1.12.0 (pas de `cooldown-rules.json`) : `cooldownStarts = échéance − 24 h` pour les cooldowns en cours (exact : la 1.11.0 marquait pour 24 h). Ensuite un moment absent reste « non enregistré », jamais deviné. Statistique renommée **« Hors cooldown »** (au lieu de « IA disponibles », qui prétendait savoir).

## 6. Services IA (liste en dur dans `initApp`)

```js
const SERVICES = [
  { id:'claude',     name:'Claude',     url:'https://claude.ai/new',            cssClass:'svc-claude' },
  { id:'chatgpt',    name:'ChatGPT',    url:'https://chatgpt.com/',             cssClass:'svc-chatgpt' },
  { id:'gemini',     name:'Gemini',     url:'https://gemini.google.com/app',    cssClass:'svc-gemini' },
  { id:'zeta',       name:'Z.ai',       url:'https://chat.z.ai/',               cssClass:'svc-zeta' },
  { id:'perplexity', name:'Perplexity', url:'https://www.perplexity.ai/',       cssClass:'svc-perplexity' },
  { id:'grok',       name:'Grok',       url:'https://grok.com/',                cssClass:'svc-grok' },
  { id:'leonardo',   name:'Leonardo AI', url:'https://app.leonardo.ai/',        cssClass:'svc-leonardo' },
  { id:'suno',       name:'Suno',       url:'https://suno.com/create',          cssClass:'svc-suno' },
  { id:'meshy',      name:'Meshy AI',   url:'https://www.meshy.ai/workspace',   cssClass:'svc-meshy' },
  // 1.11.0
  { id:'aistudio',   name:'Google AI Studio', shortName:'AI Studio', url:'https://aistudio.google.com/', cssClass:'svc-aistudio' },
  { id:'qwen',       name:'Qwen',       url:'https://chat.qwen.ai/',            cssClass:'svc-qwen' },
  { id:'deepseek',   name:'DeepSeek',   url:'https://chat.deepseek.com/',       cssClass:'svc-deepseek' },
  { id:'ideogram',   name:'Ideogram',   url:'https://ideogram.ai/create',       cssClass:'svc-ideogram' },
  { id:'elevenlabs', name:'ElevenLabs', url:'https://elevenlabs.io/app',        cssClass:'svc-elevenlabs' }
];
```
Ajouter un service = ajouter une entrée ici (dans `renderer/app.js` ; `shortName` facultatif = libellé du bouton de carte quand le nom ne tient pas, le nom complet restant dans l'infobulle, la palette, l'aide et les panneaux) + une classe CSS `.svc-<id>` + variables de couleur `--<id>` / `--<id>-dim` (`assets/app.css`) + sa fiche dans `SERVICE_INFO` (page d'aide, voir §7 ; champ `privacy` facultatif, une phrase factuelle datée) + son domaine dans `ALLOWED_POPUP_HOSTS` de **`security-policy.js`** (obligatoire : sinon la webview est refusée), plus ceux de ses popups de connexion, chacun vérifié, justifié dans SECURITY.md §3 et testé dans `test/unit/security-policy.test.js`. La migration l'attache ensuite à tous les comptes. Penser aux textes et tests qui comptent les services (`SERVICE_COUNT` de `test/integration/ui-basics.js`, `cooldowns.js`, `diagnostics.js`, `services-1.11.js`).

URLs retenues en 1.11.0 : AI Studio → racine (déconnecté : page /welcome ; connecté : l'atelier) ; Qwen → `chat.qwen.ai` (`qwen.ai` est la vitrine) ; DeepSeek → `chat.deepseek.com` (déconnecté : /sign_in) ; Ideogram → `/create` (l'app elle-même : la racine affiche la vitrine marketing à une première visite) ; ElevenLabs → `/app` (déconnecté : /app/sign-in, puis retour sur /app).

URLs d'app retenues pour Suno et Meshy : Suno → `/create` (page de création ; déconnecté, redirige vers le sign-in puis revient sur `/create`) ; Meshy → `/workspace` (l'app elle-même, plutôt que la landing marketing `meshy.ai/fr/`).

**Depuis la 1.13.0**, un compte est une **ligne de 40 px** (avatar, nom, e-mail • profil, pastilles des favoris, résumé « N/14 ») ; déplié, il montre une **ligne de 28 px par service** (pastille de couleur, nom complet, étoile, pastille de cooldown), favoris d'abord. Avec 12 comptes repliés, la liste tient dans 600 px de haut. (Jusqu'à la 1.12.0 : une carte de ~550 px, 14 boutons de service et 14 boutons de cooldown dans une grille `.services-grid`.) `shortName` ne sert plus qu'à l'en-tête d'un panneau.

## 7. Fonctionnalités & fonctions clés (`renderer/*.js`)

Où vit quoi (1.7.0, mis à jour en 1.13.0) : liste des comptes, pastilles de cooldown et fenêtres de compte → `accounts-ui.js` ; vue « par service », favoris, services masqués → `services-ui.js` ; palette → `palette.js` ; raccourcis et commandes du menu → `shortcuts.js` (le menu lui-même : `app-menu.js`, processus principal) ; `openService`, `mountService`, `setLayout`, `closePane2`, en-têtes de panneau → `panes.js` ; éditeur et fichiers → `editor.js` ; replis des colonnes, redimensionnement, menu « … » → `layout.js` ; aide et diagnostic → `diagnostics-ui.js` ; `saveAccounts`, `ensureWritable`, `showRecoveryUI` → `storage-ui.js` ; export / import (`exportAccounts`, `importAccounts`) → `transfer-ui.js` (1.8.0) ; `escapeHtml`, `showToast` → `core.js` ; délégation, `COMMANDS` et `OVCR.runCommand` → `app.js`.

- `renderAccounts()` — rend la liste des comptes (une ligne par compte, services du compte déplié, pastilles de cooldown). **Toutes les données de compte sont échappées** (`escapeHtml`) et rien n'a d'`onclick` inline : les actions passent par des `data-*` lus par la délégation d'événements (voir plus bas). Le focus clavier est conservé à travers le rendu (même `data-action` / compte / service). Abonnés au rendu (`onRender`) : en-têtes de panneau et vue « par service ». Quand la liste est **vide**, affiche « Créer mon premier compte ».
- **Dépliage des comptes** (1.13.0) : clic, Entrée ou Espace sur l'en-tête d'un compte (`data-action="toggle-collapse"`, `role="button"`, `aria-expanded`) ; « Tout déplier / Tout replier » (`#btnToggleAllCards`, libellé selon l'état). Fonctions `toggleCardCollapse(accId)`, `toggleAllCards()`, `saveCollapsed()` ; état dans `state.expandedAccounts` et `localStorage.expanded_accounts` (§5) ; un compte ajouté est déplié ; `openService` **déplie** le compte utilisé. Classes `.account-card` / `.collapsed`, `.svc-btn`, `.cooldown-btn` (avec `data-cd-state`) et `.svc-summary` gardées de la 1.12.0 (délégation et tests). Animation CSS pure (`grid-template-rows: 1fr → 0fr`), contenu replié en `visibility: hidden` (rien de focusable).
- **Pastille de cooldown** (1.13.0) : `pillFor(acc, sid)` (état, libellé court `CD.shortText` : « libre », « ⏳ 5h 07m », « ✓ 14:05 », « ⚠ Incohérent », « Confirmer ? » ; infobulle complète de `CD.view`, avec la règle, ex. « rappel dans 5 h ») et `pillButtonHtml()`, partagés par la liste, la vue « par service », la palette et les en-têtes de panneau.
- **Vue « par service »** (`services-ui.js`) : onglets `#tabAccounts` / `#tabServices` (`setSidebarView`) ; `#servicesList` : un groupe par service affiché, favoris d'abord, « comptes hors cooldown / comptes » et une barre ; déplié (`toggleServiceGroup`), ses comptes triés par `sortedAccounts(sid)` : non suivi, terminé, puis en cooldown par échéance, incohérents à la fin. Mêmes actions que la liste (délégation commune dans `app.js`).
- **Favoris et services masqués** : `OVCR.servicesUi.createDisplay()` (`isFav`, `toggleFav`, `setHidden`, `order(ids)` : favoris puis les autres, sans les masqués). Étoile `data-action="toggle-fav"` sur chaque ligne ; groupe « Autres services » repliable (`toggle-others`) ; fenêtre « Services affichés… » (`#servicesModal`, `openServicesDisplay`). Les services masqués sortent des listes, des statistiques et de la palette (sauf si on tape leur nom) ; rien n'est supprimé.
- `openService(accId, svcId)` — choisit le panneau, déplie la carte du compte, puis `mountService(pane, acc, svc)` crée le `<webview partition="persist:<profil>" src="<url>">` avec son cycle de vie (phase 2) : spinner de chargement, **écran d'erreur** sur `did-fail-load` (cadre principal, sauf -3), `render-process-gone` et `unresponsive`, avec les actions **Réessayer**, **Recharger le service** (recrée la webview, même partition → session conservée), **Ouvrir dans le navigateur** (`window.ovcr.services.openInBrowser`, adresse https du service vérifiée par le main), **Fermer le panneau** (`closePane(n)`), **Informations de diagnostic** (code, hôte seul, service). Messages dans `renderer/pane-errors.js` ; jamais présentés comme un quota. Bandeau « Hors ligne » discret en haut des panneaux ouverts (`offline`/`online`). Les popups OAuth en échec affichent une boîte native (Réessayer / navigateur / Fermer) côté main.
- **Diagnostic** (menu « … » → « Diagnostic », ou Aide → « Diagnostic ») : versions, état du stockage, écriture possible ou bloquée, mémoire par type de processus, panneaux ouverts, derniers événements du journal ; boutons « Copier le diagnostic » et « Ouvrir le dossier des journaux ». Tout est expurgé (aucun e-mail, URL réduite à l'hôte).
- **Ajouter un compte** : « + Compte » de l'en-tête de la barre (`data-cmd="add-account"`), « Créer mon premier compte » de l'état vide (`data-action="add"`), palette et menu Comptes → `openModal()` en mode ajout.
- `openModal()` / `saveAccount()` / `openDeleteModal()` / `confirmDelete()` — CRUD des comptes.
- `toggleCooldown(accId, svcId)` — marque un service épuisé selon la règle du service, ou annule un cooldown actif/incohérent après confirmation (deux clics). Clic droit (`contextmenu`, délégation dans `app.js`, et pastille d'en-tête de panneau) → `openCooldownEnd(accId, svcId)` : échéance saisie ou annulation. Menu « … » (`#btnCooldownRules`) → `openCooldownRules()`. Voir « Cooldowns » au §5.
- Modifier le **profil** d'un compte existant affiche un avertissement dans la fenêtre (`#profileWarning`) : c'est changer de session de connexion.
- `setLayout(mode)` — vue 1 ou 2 panneaux ; gère la poignée de redimensionnement entre panneaux IA. Repasser en vue simple **ne détruit pas** la webview du panneau 2 (session conservée, mais RAM occupée ~100-250 Mo).
- **En-tête de panneau** (1.13.0, `buildHead` dans `panes.js`) : pastille de couleur, service (`shortName` si défini), compte, e-mail, pastille de cooldown (suit la liste par `onRender`), Recharger (`webview.reload()` : même webview ; recréée seulement après un échec), Ouvrir dans le navigateur, Fermer (`closePane(n)`). Le corps `.pane-body` contient chargement, webview et écrans d'erreur ; l'en-tête reste visible. Une webview n'est jamais déplacée ni recréée par un changement d'affichage.
- **Panneau cible** (vue scindée) : `nextPaneId()` (panneau vide d'abord, sauf choix explicite `state.targetChosen`), surligné (`.is-target`, « Le prochain service s'ouvrira ici ») ; un clic sur l'en-tête ou le panneau vide le choisit ; `state.lastPaneId` = dernier panneau utilisé (raccourcis). `openServiceInOtherPane` (palette Ctrl+Entrée ; en vue simple, passe en vue scindée et ouvre dans le 2), `OVCR.panes.switchTarget`, `switchAccount(dir, isFree)` (même service, compte suivant / précédent hors cooldown), `reloadActive`, `isOpen`.
- **Bouton « Fermer le panneau 2 »** (`#btnClosePane2`, barre du haut) : visible **uniquement** en vue simple quand une webview vit dans le panneau 2 caché (`updateClosePane2Btn()`) ; en vue scindée, la croix de l'en-tête du panneau 2 fait la même chose. `closePane2()` détruit la webview (`innerHTML` → process invité tué, RAM libérée) et restaure « Panneau 2 vide ».
- `toggleDashboard()` / `toggleExplorer()` / `toggleIdePanel()` — replier/déplier les panneaux.
- **Éditeur** : Monaco est chargé **PARESSEUSEMENT** (audit perf) : `ensureMonacoLoaded()` n'appelle `loadMonaco()` qu'à la **première ouverture du panneau éditeur** (`toggleIdePanel`), plus au démarrage — un placeholder « Chargement de l'éditeur… » s'affiche ~0,3-0,7 s. Économie au démarrage : ~4 Mo de JS non parsés, ~12 Mo de heap. `loadMonaco()` injecte le loader AMD et calcule une URL ABSOLUE depuis l'emplacement d'`index.html` (crucial pour le .exe packagé). Si Monaco échoue, `__initFallbackEditor()` crée un éditeur de secours (`<textarea>`) fonctionnel avec Ctrl+S. Accès unifié via `getEditorValue()` / `setEditorContent(content, lang, readOnly)`. Les refus du main (fichier hors dossier, binaire, trop gros…) s'affichent en toast via `FILE_ERRORS` ; un fichier non UTF-8 s'ouvre en lecture seule (`currentFileReadOnly`).
- **Redimensionnement** : `setupResizers()` + `makeResizer()` — colonnes ajustables à la souris (éditeur, explorateur, entre panneaux IA), via `flex-basis` (pas `width`) pour contourner un piège de flexbox avec Monaco ; largeurs mémorisées dans `localStorage`.
- **Palette** (1.13.0, `palette.js`) : `Ctrl+K` (interface) ou `Ctrl+Maj+K` (menu, aussi depuis un site), ou la recherche de la barre du haut. Mots sans accents ni majuscules ; un mot qui désigne un service → groupe par service (comptes hors cooldown d'abord) ; sinon groupe par compte (services favoris d'abord) ; chaque mot doit se trouver dans « service compte e-mail ». Actions (`ACTIONS`, attribut `data-pcmd` → `OVCR.runCommand`, jamais `data-cmd` : pas de collision avec les boutons). ↑ ↓ Page préc./suiv., survol, Entrée, Ctrl+Entrée (autre panneau), `role="combobox"` / `listbox` et `aria-activedescendant`. Recherche vide : tous les services de tous les comptes.
- **Menu « … »** (barre du haut, `#moreMenu`, `toggleMoreMenu` dans `layout.js`) : durées de cooldown, services affichés, export, import, diagnostic, raccourcis, autorisations des sites ; flèches, Échap, clic ailleurs.
- **Raccourcis et menu de l'application** (1.13.0) : voir §13 « Refonte de l'interface ». `shortcuts.js` : touches propres à l'interface (`e.code` : Ctrl+1 / 2, Ctrl+B), `run(nom)` pour les commandes du menu (`ui:command`) avec garde-fous (saisie dans un champ visible ou Monaco, fenêtre ouverte), fenêtre « Raccourcis clavier » (F1, liste `LIST` unique).
- **Page d'aide « Comprendre les IA disponibles »** : bouton « Aide » de la barre du haut (toujours visible, même barre des comptes repliée) → `openHelpModal()` remplit `#helpList` depuis `SERVICES` + **`SERVICE_INFO`** (objet statique indexé par id : `{ what, when }` — descriptions grand public, aucune requête réseau) et ouvre la modale `#helpModal` (`.modal--help` : hauteur bornée à la fenêtre, seule la liste défile). Fermeture : bouton, Échap, clic sur le fond. Un service sans fiche affiche « Description à venir ». Lecture seule.
- **Sécurité / robustesse (lot de durcissement A/B/C/D)** :
  - `escapeHtml(str)` — échappe `& < > " '`. À utiliser **partout** où une donnée utilisateur (nom/email/profil de compte, nom de fichier) est injectée en `innerHTML`. (Le renderer n'a plus Node et la CSP bloque les scripts inline, mais on garde les deux barrières.)
  - **Délégation d'événements** : un seul listener `click` par conteneur stable (`#accountsList`, `#servicesList`, `#paletteResults`, `#fileList`) lit `data-action`/`data-acc`/`data-svc`/`data-path`. Plus aucune donnée n'est injectée dans un attribut `onclick` généré.
  - `saveAccounts(list)` / `showRecoveryUI()` — stockage résilient (désormais côté main, voir §5). (Les anciennes fondations `exportAccountsJSON()` / `importAccountsJSON()`, jamais branchées, sont remplacées en 1.8.0 par `transfer-ui.js`.) Le main ne recopie l'ancienne génération dans `accounts.json.bak` que si elle est **valide** (ne détruit jamais un bon backup).
- **Icônes** : `hydrateIcons(root)` (dans `assets/icons.js`) remplace chaque `<span class="ic" data-icon="NOM">` par son SVG. Appelé au démarrage (HTML statique) et après chaque `innerHTML` dynamique. Ajouter une icône = ajouter une entrée `{vb, p}` dans `window.OVCR_ICONS` (viewBox + path ; `r: 1` = règle evenodd pour une forme évidée).

## 8. UI / Thème (communauté OverCreep, violet / rose)

- Défini par des variables CSS dans `:root` (fichier `assets/app.css` depuis la 1.13.0). Échelles 1.13.0 : surfaces opaques `--surface`, `--surface-2/3`, `--line`, `--line-2` ; états `--ok` (hors cooldown) et `--cd` (en cooldown) ; espacements `--sp-1…6` (multiples de 4 px), rayons `--r-1…3`, `--r-pill` ; hauteurs `--h-bar` (40), `--h-pane` (34), `--h-row` (40), `--h-srow` (28) ; polices `--f-display`, `--f-text`, `--f-mono` ; focus clavier `--focus` (`:focus-visible`). Style **sobre et dense** depuis la 1.13.0 : plus de flou, de logo pulsant ni de cartes qui se soulèvent ; `prefers-reduced-motion` respecté.
- Accent principal : **`--accent: #8b5cf6`** (violet officiel OverCreep). Rose : `--rose: #f230aa`. Halo : `--accent-glow: rgba(139,92,246,.35)`.
- Fonds sombres légèrement violacés (`--bg: #0b0817`, relevé sur overcreep.ovh), bordures teintées violet. Le fond « aurora » (dégradés radiaux) ne reste, depuis la 1.13.0, que derrière les panneaux vides (`.webviews-panel`).
- Logo (`.side-head__logo`, 22 px) : dégradé **rose → violet** (`var(--rose)` → `var(--accent)`).
- Statistiques : pied de la barre des comptes (`#sideStats`, `#statActive`, `#statAvailable`) : comptes ayant un service hors cooldown, services hors cooldown (services masqués exclus).
- Couleurs des services : une **touche** (pastille `.svc-dot`, `--c: var(--<id>)` posé par la classe `.svc-<id>`) ; le texte reste lisible en `--fg`.
- Éléments ajoutés en phase 2, sur les **mêmes variables** du thème : bandeau d'alerte persistant `.app-banner`, écran d'erreur de panneau `.pane-error*`, bandeau `.pane-offline`, états de cooldown `.cooldown-btn.ended/.inconsistent/.confirming` (avertissement = `--warning`), avertissement de formulaire `.form-warning`, diagnostic `.diag-*`.
- Les couleurs de marque des IA (Claude/ChatGPT/Gemini/Perplexity/Grok) sont **conservées** pour la reconnaissance ; Z.ai est violet et s'intègre au thème ; Leonardo AI est magenta (`--leonardo: #d946ef`), distinct du violet Z.ai et du rose du thème. Suno est **orange-rouge** (`--suno: #f8441b` — sa marque officielle est noir/blanc, on reprend le pôle orange du dégradé signature rose→orange de son app, le rose étant trop proche de Leonardo) ; Meshy AI est **vert lime** (`--meshy: #c5f955`, couleur dominante relevée sur meshy.ai). Ajouts 1.11.0 : AI Studio **jaune Google** (`--aistudio: #fbbc04`, le bleu étant celui de Gemini) ; DeepSeek **bleu de sa marque éclairci** (`--deepseek: #7c8dfd`, sa marque `#4d6bfe` étant trop sombre sur fond sombre et proche de Gemini) ; Qwen, Ideogram et ElevenLabs ont des marques violettes ou noir/blanc déjà prises : teintes libres, **vert menthe** (`--qwen: #4ade80`), **corail** (`--ideogram: #fb7185`), **blanc chaud** (`--elevenlabs: #f5f0e6`).
- Polices et icônes **100% locales** (`assets/fonts/` + `assets/icons.js`). Monaco est local. Les `@font-face` sont dans `assets/app.css` avec des chemins **relatifs à la feuille** (`fonts/…`, valables en dev ET en `.exe`).

## 9. Comportements par défaut importants

- L'éditeur de code et l'explorateur de fichiers démarrent **repliés** (classe `collapsed` sur `#idePanel` et `#fileExplorer`) → toute la largeur va aux panneaux IA au lancement.
- Les webviews sont **persistantes** : une fois connecté à un service dans un profil, la session est mémorisée (cookies dans `Partitions/`).

## 10. Architecture Electron & points de sécurité (état actuel)

> Référence détaillée : **`SECURITY.md`**. Résumé :

- **Fenêtre hôte** : `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`, `webSecurity: true`, `webviewTag: true`, preload `app-preload.js`. `app.enableSandbox()` sandboxe tous les processus de rendu. La page n'a **ni `require` ni `process`** ; elle n'a que `window.ovcr` :
  - `files` : `selectFolder()`, `listDirectory(dir)`, `readFile(path)` → `{ok, content, readOnly}` / `{ok:false, error}`, `saveFile(path, content)` → `{ok}` / `{ok:false, error}` ;
  - `accounts` : `load()`, `save(list)`, `restoreBackup()`, `skipLegacy()` (1.10.0), `exportToFile()`, `importPick()`, `importApply(jeton, mode)`, `importCancel()` ; `sitePermissions` : `reset()` (plus de `storage` depuis la 1.10.0) ;
  - `ui` (1.13.0) : `onCommand(callback)` — commandes du menu de l'application, **sens unique** main → interface (canal `ui:command`), liste fermée `UI_COMMANDS` (`app-menu.js`, recopiée dans le preload), un seul abonné, seul le nom est transmis ;
  - `services` : `openInBrowser(url)` (https + liste blanche, sinon refus) ; `diag` : `report({level, message, stack})` (validé, borné, 60/min), `get()`, `openLogs()` (chemin fixe).
  Chaque canal IPC passe par `handle()` dans `main.js`, qui vérifie l'**expéditeur** (`isTrustedSender` : cadre principal de la fenêtre hôte, URL = exactement `app://ovcr/index.html` depuis la 1.9.0 ; l'ancienne adresse `file://…/index.html` est refusée). Pour ajouter une opération : un canal dédié dans `main.js` + une méthode dans `app-preload.js` + la validation des paramètres **dans le main**. Jamais de canal générique.
- **CSP** (`<meta>` dans `index.html`) : `script-src 'self'` (aucun inline, aucun `eval`), `style-src 'self' 'unsafe-inline'` (Monaco + attributs `style`), `connect-src 'self'`, `worker-src 'self'`, `frame-src`/`object-src 'none'`. Ne s'applique qu'à l'interface, pas aux sites des webviews. Conséquence : **aucun `onclick`/`oninput` dans le HTML** — les boutons statiques portent `data-cmd="…"`, traité par la table `COMMANDS` de `renderer/app.js`.
- **Monaco** charge en **mode navigateur** : `loadMonaco()` injecte `loader.js` à la première ouverture de l'éditeur, avec une URL absolue calculée par `new URL(…, location.href)` (`app://ovcr/node_modules/monaco-editor/min/vs` ; le gestionnaire `app://` lit les fichiers dans `app.asar.unpacked` via le fs d'Electron). Plus de bascule `window.require`/`nodeRequire`. Les web workers fonctionnent (`worker-src 'self'`) ; leur `fetch` des textes de Monaco exige `supportFetchAPI` sur le schéma (`connect-src 'self'`).
- **Protocole `app://`** (1.9.0, `app-protocol.js`) : schéma `standard` + `secure` + `supportFetchAPI`, gestionnaire sur la **session par défaut** seulement (les webviews ne le voient pas), méthode GET, fichiers de la liste `ALLOWED` uniquement (`index.html`, `renderer/*.js`, `assets/icons.js`, `assets/app.css` (1.13.0), `assets/fonts/*.woff2`, Monaco `min/vs`) : le code du main, les preloads, `package.json`, l'ancien pont répondent 404. ⚠️ Un nouveau fichier chargé par l'interface doit y être ajouté (avec `test/unit/app-protocol.test.js`).
- **Webviews** (`will-attach-webview`) : préférences imposées (sans Node, isolées, sandbox, preload de page supprimé — seul le preload de session d'identité tourne) ; refusées si l'URL n'est pas `https://` vers `ALLOWED_POPUP_HOSTS` ou si la partition n'est pas `persist:<profil>`. ⚠️ Un nouveau service doit donc figurer dans `ALLOWED_POPUP_HOSTS`.
- **Navigation / popups (lot B, conservé)** : l'hôte ne navigue que vers `app://ovcr/index.html` et n'ouvre aucune fenêtre ; popups des webviews **et des popups** filtrées par `ALLOWED_POPUP_HOSTS` (autorisée → fenêtre sandboxée, même session ; lien web hors liste → navigateur système, 5 par minute et par page au plus depuis la 1.6.0 ; popup fermée avec sa page d'origine ; autre schéma → refusé). Aucune webview ne peut en imbriquer une autre.
- **Fichiers** (`file-access.js`) : racines = dossiers choisis dans la boîte de dialogue ; chemins normalisés + `realpath` + confinement ; lecture 20 Mo max, binaires refusés, non-UTF-8 en lecture seule ; écriture seulement d'un fichier déjà ouvert.
- **Autorisations** : l'interface locale (`app://ovcr` depuis la 1.9.0) n'a plus « tout » : seulement `clipboard-read`, `clipboard-sanitized-write`, `fullscreen` (`APP_UI_ALLOW` dans `site-permissions.js`). Une page `file://` n'a rien (aucune n'est chargée depuis la 1.10.0) ; une origine opaque non plus.
- **Échappement HTML (lot A, conservé)** : toujours obligatoire — défense en profondeur avec la CSP.
- **Reste en clair** : `site-permissions.json`, préférences d'affichage, et les cookies de session écrits avant la 1.5.0 et pas encore renouvelés (`Partitions/`). Voir SECURITY.md §6 pour toutes les limites.

## 11. Limites connues / dettes

- ~~`renderer/app.js` reste un gros fichier (une fonction `initApp`).~~ **Découpé en 1.7.0** (§13 « Phase 3 — P6 ») : 8 scripts de 140 à 381 lignes. Reste : les modules ne sont testés que par l'intégration (pas sous Node, hormis `cooldowns.js` et `pane-errors.js`), et les fonctions des boutons restent des globales `window.*`.
- Petits écrans : sur un écran de 1024 px de large (constaté sur la machine de CI de GitHub), l'éditeur ouvert à sa largeur par défaut (500 px) dépasse déjà la borne de son séparateur (zone de travail − 320 px) et la zone des panneaux IA devient étroite. Non corrigé (cas rare) ; le test `ui-basics.js` dézoome l'interface dans ce cas.
- Tests : unitaires + intégration (voir §4), relancés par la CI à chaque push depuis P9 ; les services IA réels, l'OAuth, une vraie coupure réseau et l'écran « ne répond plus » restent **manuels** (`TESTS-MANUELS.md`).
- `npm audit` : alertes restantes uniquement dans les outils de développement (packager, ESLint) ; `npm audit --omit=dev` ne voit pas Electron, qui est pourtant embarqué (voir SECURITY.md §6).
- ~~Icônes/polices dépendent d'Internet (CDN).~~ **Corrigé** : tout est local (`assets/`).
- `.exe` non signé (avertissement SmartScreen). Fuses appliqués depuis la 1.4.0, mais l'intégrité ne couvre ni `app.asar.unpacked` ni le `.exe` lui-même (SECURITY.md §6).
- ~~Fuse `GrantFileProtocolExtraPrivileges` encore actif~~ : **coupé en 1.10.0** (§13 « Phase 3 — P5 bis »). L'ancienne copie `file://` des préférences reste sur le disque (non sensible, plus lisible par l'app ; une 1.8.0 la retrouverait). Un profil 1.0.4 doit passer par la 1.9.0.
- `electron-builder` inutilisable ici (droits symlinks) → on ne peut pas produire un vrai portable mono-fichier ni un installateur sans activer le Mode développeur Windows ou lancer en admin. Il n'est donc plus installé (voir §2) ; seule sa config `build` reste dans `package.json`.

## 12. Idées d'évolutions possibles (non demandées, à titre indicatif)

- Réorganiser les comptes (ordre choisi) ; regrouper par « équipe ». (Renommer : déjà possible, bouton « Modifier ».)
- Bouton « déconnexion » d'un profil, et effacement de la session quand on supprime un compte (aujourd'hui elle reste sur le disque, dans `Partitions/`).
- ~~Rafraîchir/recharger un webview.~~ **Fait en 1.13.0** (« Recharger » dans l'en-tête de panneau, F5 / Ctrl+R).
- ~~Import/export de la liste de comptes (JSON).~~ **Fait en 1.8.0** (§13 « Phase 3 — P7 »).
- Thèmes multiples / réglages.
- ~~Raccourcis clavier pour basculer entre comptes.~~ **Fait en 1.13.0** (Alt+↓ / Alt+↑ : même service, compte suivant / précédent hors cooldown ; palette Ctrl+K).
- Signaler la fin d'un cooldown (l'app ne le fait pas). Une notification Windows demande un raccourci dans le menu Démarrer avec un identifiant d'application (doc d'Electron), que le zip ne crée pas ; un clignotement du bouton dans la barre des tâches (`flashFrame`, sans prendre le focus) n'en demande pas.

## 13. Historique des évolutions (du plus ancien au plus récent)

> Chaque entrée décrit l'état **à sa date** : un bouton, un nombre de services ou une limite cités ici ont pu changer depuis. L'état actuel est décrit aux §1 à §12 ; la dernière entrée est en bas.

### Lot de durcissement A/B/C/D et bouton d'ajout de compte (juillet 2026, avant la publication initiale)

Réalisé en vue du partage du `.exe` à la communauté OverCreep :

- **A — Échappement HTML + délégation d'événements** : `escapeHtml()` sur toutes les données utilisateur rendues en HTML ; suppression des `onclick` dynamiques au profit de `data-*` + listeners délégués (§7). Ferme le risque d'injection/RCE via un nom de compte.
- **B — Durcissement navigation/popups** (`main.js`) : `will-navigate` + `setWindowOpenHandler` sur l'hôte, filtrage des popups des webviews par liste blanche (§10).
- **C — Résilience des données** : chargement de `ai_accounts` tolérant à la corruption + backup automatique `ai_accounts_backup` + modale de récupération (§5, §7).
- **D — Polices & icônes locales** : plus aucun CDN ; `.woff2` locaux + icônes SVG inline (§2, §8).
- **UI** : ajout du **bouton « Ajouter un compte »** (`+` en tête de liste) et de l'état vide **« Créer mon premier compte »** — auparavant *aucun* moyen de créer un compte depuis l'interface.
- **Build** : `dist/` régénéré, ancien build « AI Agentic Workbench » supprimé, zip de distribution `dist/OVCR-AI-Manager.zip` à jour (§4).

Explicitement **hors périmètre** de ce lot : CSP, migration `contextIsolation`/`preload`, chiffrement au repos, découpage de `index.html` — **réalisés depuis en phase 1** (voir plus bas), sauf le chiffrement des cookies de session.

### Correctifs post-audit (pré-partage)

Suite à un audit complet du code :

- **Unicité du `profile`** (`saveAccount` / `openModal`) : deux comptes ne peuvent plus partager le même `profile` (sinon **partition Electron commune → sessions/cookies mêlés**). Le profil suggéré par défaut évite désormais toute collision (le `profil_N` basé sur `length+1` pouvait re-proposer un profil déjà pris après suppression).
- **Garde taille fichier** (`read-file` dans `main.js`) : refus au-delà de **20 Mo** (`MAX_EDITABLE_FILE_BYTES`, initialement 5 Mo — relevé après retour bêta) — évite de figer l'app en ouvrant un gros fichier ; le renderer affiche un toast indiquant la taille du fichier et la limite.
- **Robustesse** : `hydrateIcons` a un stub no-op si `assets/icons.js` échoue (l'app ne meurt plus) ; gardes `if (!acc) return` sur `toggleCooldown`/`saveAccount` ; logs de sécurité tronqués au host (pas de token OAuth en clair dans la console).
- **UX** : le compte à rebours des cooldowns se rafraîchit à chaque changement de minute — depuis l'audit perf via `refreshCooldownLabels()` (mise à jour `textContent` ciblée, ~110× moins chère qu'un re-render complet ; le re-render complet ne reste déclenché que par une expiration).
- **Build allégé** : le script `dist` exclut `monaco-editor/{dev,esm,min-maps}` (inutilisés — l'app ne charge que `min/`). L'`app.asar.unpacked` passe de **89 Mo → 13 Mo** ; zip **~155 → ~141 Mo**. *(Le `.exe` ~225 Mo = Electron/Chromium lui-même, incompressible sans changer d'approche de packaging.)*

**Reste recommandé avant diffusion (non-code)** *(dépassé : la règle « un compte Windows par personne » est dans le README, les cookies sont chiffrés depuis la 1.5.0, et les connexions réelles aux 14 services sont dans TESTS-MANUELS.md §2)* : tester une connexion neuve sur les **9 services** — dont Leonardo AI, Suno et Meshy AI, ajoutés récemment (liste blanche : `leonardo.ai` couvre `app./auth.leonardo.ai` ; `suno.com` couvre `clerk.suno.com` (auth Clerk : Google/Apple/Microsoft/Discord/téléphone, d'où l'ajout de `discord.com`) ; `meshy.ai` + Google pour Meshy — les flows réels n'ont pas encore été testés) — (valider la liste blanche des popups `ALLOWED_POPUP_HOSTS`), et documenter dans le README « un compte Windows par personne » (les cookies de session restent en clair sous `%APPDATA%` — `safeStorage` ne les protègerait pas).

### Ajout Suno + Meshy AI et page d'aide (juillet 2026)

- **2 nouveaux services** (7 → 9) : Suno (`suno`, musique) et Meshy AI (`meshy`, 3D), ajoutés selon le pattern data-driven de §6 (entrée `SERVICES` + `--suno`/`--meshy` + `.svc-suno`/`.svc-meshy` + hosts popup dans `main.js`). `migrateOldAccounts()` (générique) les attache automatiquement aux comptes existants, cooldowns à 0, sans toucher aux cooldowns en cours. Grille : toujours 3 colonnes dans la sidebar → 3×3, vérifié sans troncature ni désalignement.
- **Page d'aide** : bouton `?` + modale « Comprendre les IA disponibles » (§7), contenu dans `SERVICE_INFO`, nouvelle icône `circle-question` dans `assets/icons.js`.
- Build `dist/` et zip régénérés après ces ajouts.

### Audit performance (juillet 2026)

Mesures faites dans un harnais navigateur (stub Electron, 15 comptes × 9 services, HTTP local) — chiffres médians :

- **Monaco paresseux** : chargé au 1er clic sur l'éditeur (voir §7). Avant : ~4 Mo de JS parsés + ~12 Mo de heap au démarrage pour tous ; après : 0 au démarrage, ~650 ms au 1er clic (placeholder affiché). L'éditeur démarrant replié, la plupart des membres ne paieront jamais ce coût.
- **Cooldowns** : re-render complet 1×/min remplacé par `refreshCooldownLabels()` (`textContent` seul) au changement de minute : 0,08 ms vs 9,5 ms (render+layout, 15 comptes). Tick 1 s conservé (corps mesuré à ~1,5 µs). `renderAccounts()` complet reste déclenché par interaction ou expiration — coût mesuré 0,9-2,9 ms à 15 comptes : le re-render intégral systématique est **assumé** (pas de rendering incrémental, complexité inutile à ce coût).
- **Feedback de connexion** (confort, coût ~nul) : overlay `.pane-loading` (spinner + « Connexion à X — compte… ») affiché par `openService()`, retiré à `dom-ready` de la webview (filet 10 s si l'événement ne vient jamais). L'animation ne vit que pendant le chargement.
- **Build** : purge locales Chromium (55 → 3 : −44,9 Mo) + exclusion nls Monaco (−1,7 Mo). Dossier : 359,8 → 313,3 Mo ; zip : 140,7 → **129,2 Mo**.
- **Vérifié sans changement nécessaire** : écritures `localStorage` uniquement sur action utilisateur (aucun debounce requis) ; `hydrateIcons` 0,6 ms/120 icônes ; `openService` détruit bien l'ancienne webview (`innerHTML=''`) avant d'en créer une nouvelle.
- **Arbitrages tranchés (décision utilisateur)** : la webview du panneau 2 reste en vie par défaut quand on repasse en vue simple (session préservée), mais un bouton **« Fermer le panneau 2 »** permet de la détruire explicitement pour libérer la RAM (voir §7) ; `backdrop-filter` (flou) et animation `logoGlow` **conservés tels quels** — pas de sacrifice visuel préventif ; correctif d'une ligne en réserve si un membre signale un scroll saccadé après diffusion : retirer `backdrop-filter` des `.account-card`.

---

### Connexion Google bloquée en webview (septembre 2026)

Symptôme : à l'ajout d'un compte, la popup « Continuer avec Google » (Claude,
Meshy, Suno…) affiche **« Impossible de vous connecter — Ce navigateur ou cette
application ne sont peut-être pas sécurisés »**.

- **Cause** : Google refuse les connexions faites depuis un navigateur embarqué
  (`disallowed_useragent`). L'UA par défaut d'Electron contenait le jeton
  `Electron/43.1.1`, alors que les client hints (`Sec-CH-UA`) annonçaient
  « Chromium » tout court : signature à la fois embarquée **et** incohérente.
- **Correctif** (`main.js`, tout en haut) : `app.userAgentFallback` est forcé sur
  un UA Chrome de bureau standard — `Chrome/<major>.0.0.0`, version majeure du
  Chromium réellement embarqué, UA « réduit » comme le fait Chrome depuis la
  v110. S'applique à l'hôte, à toutes les `<webview>` et aux popups OAuth.
- **Vérifié** : flux réel Claude → « Continuer avec Google » dans une `<webview>`
  avec popup ; la page d'identification Google s'affiche normalement.
- **Récidive (novembre 2026) → identité Chrome complète, 1.0.2** (`chrome-identity.js`,
  installé en tête de `main.js`) : l’UA seul ne suffisait plus. Diagnostic sur
  Electron 43.7.1 : `navigator.userAgentData.brands` = `["Not;A=Brand",
  "Chromium"]` (pas de « Google Chrome ») et **aucun en-tête `Sec-CH-UA`**
  envoyé, alors qu’un vrai Chrome en envoie toujours sur HTTPS. Le module :
  1. garde `app.userAgentFallback` (UA Chrome réduit) comme filet ;
  2. sur chaque `<webview>` et chaque popup (`web-contents-created`), attache
     le `debugger` et appelle `Emulation.setUserAgentOverride` avec des
     `userAgentMetadata` complètes (marques GREASE + Chromium + Google Chrome
     dans l’ordre calculé par Chromium, fullVersionList, platformVersion…) →
     `navigator.userAgentData` identique à Chrome ; réappliqué à la fermeture
     des DevTools d’un panneau ;
  3. via `session-created` → `webRequest`, ajoute `Sec-CH-UA`,
     `-Mobile`, `-Platform` à toute requête HTTPS, plus les hints haute
     entropie aux origines qui les demandent par `Accept-CH`.
  Vérifié (harnais Electron + httpbin) dans une webview **et** sa popup. Seul
  `webRequest.onBeforeSendHeaders/onHeadersReceived` par session : ne pas
  en enregistrer un autre ailleurs sans fusionner (Electron n’en garde qu’un).
  Livré en **version 1.0.2** (`package.json` + `--app-version`), zip
  `dist/OVCR-AI-Manager-1.0.2.zip` (135,7 Mo) ; `.exe` packagé vérifié
  (FileVersion 1.0.2, `chrome-identity.js` présent dans `app.asar`, démarrage OK).
- **1.0.2 insuffisante → identité Firefox sur Google, 1.0.3** (`browser-identity.js`
  + `browser-identity-preload.js`, ex-`chrome-identity.js`). Reproduit avec
  une adresse fictive (redirection `/v3/signin/rejected`) : l’identité Chrome,
  même complète, était rejetée à chaque essai ; Google vérifie en JS des
  détails propres au vrai Chrome (`window.chrome`, etc.) qu’Electron n’a pas.
  Une identité **Firefox** passe (Firefox = autre moteur, Google n’y attend
  aucun de ces détails). Le module :
  1. choisit l’identité par page principale : **Firefox sur `google.com` et
     sous-domaines**, **Chrome partout ailleurs** (Cloudflare de Claude/ChatGPT
     repérerait un Chromium qui se dit Firefox) ; bascule sur
     `did-start-navigation`/`did-redirect-navigation` via
     `Emulation.setUserAgentOverride` ;
  2. côté réseau (`webRequest`) : requêtes vers une page Google -> UA Firefox
     et **aucun** `Sec-CH-UA` ; ailleurs -> UA Chrome + client hints ;
  3. preload enregistré **sur la session** (`ses.registerPreloadScript`, pas
     `will-attach-webview` : les popups OAuth n’héritent pas du preload de la
     webview) : sur les pages Google, supprime `navigator.userAgentData` et
     `window.chrome`, et aligne `vendor`/`productSub`/`appVersion`/`oscpu`/
     `buildID` sur Firefox, via `contextBridge.executeInMainWorld` (le
     preload tourne dans un monde isolé) ;
  4. **FedCM désactivé** (`--disable-features=FedCm`) : le bouton « Continuer
     avec Google » des sites tiers (Google Identity Services, ex. Perplexity)
     passait par FedCM, qu’Electron expose sans en avoir l’interface ni les
     comptes -> échec silencieux (`[GSI_LOGGER]: FedCM get() rejects…`), clic
     sans effet. Sans FedCM, GIS retombe sur la redirection OAuth classique.
  Version de Firefox annoncée calculée d’après la date (une version / 4
  semaines depuis Firefox 134 le 07/01/2025) pour ne pas vieillir.
  **Attention aux tests** : des essais répétés avec des adresses fictives font
  signaler l’IP par Google (CAPTCHA, rejets même pour un vrai navigateur) —
  tester avec parcimonie, idéalement avec un vrai compte. Validé par
  l’utilisateur (connexion Google + Perplexity OK). Livré en **version 1.0.3**,
  zip `dist/OVCR-AI-Manager-1.0.3.zip`.
- **Limite** : le blocage de Google est **basé sur le risque**, pas seulement sur
  l'UA (IP, nombre de comptes enchaînés sur la même machine, protection avancée
  du compte…). Si le message revient malgré tout sur un compte donné, le
  contournement fiable est de se connecter au service **par e-mail + code**
  plutôt que par « Continuer avec Google ».

Dans la foulée (même lot, sans rapport avec le bug) :

- **Electron `43.1.1` → `43.7.1`** (Chromium 150.0.7871.250) : patchs de sécurité
  Chromium uniquement, aucune rupture. Démarrage dev + `.exe` packagé vérifiés.
- **`electron-builder` retiré** des devDependencies (inutilisable ici, cf. §2) et
  **`@electron/packager` `20.0.3` → `20.3.0`** + `npm audit fix` : on passe de
  **12 alertes (11 hautes + 1 critique) à 0**. Toutes venaient d'outils de build
  (`tar`, `js-yaml`, `undici`, `brace-expansion`) — rien n'était embarqué dans
  l'app livrée, mais autant ne pas laisser de bruit dans l'audit.
- **Build régénéré** : dossier `dist/[OVCR] AI Manager-win32-x64` = **327 Mo**
  (contre ~313 Mo, Electron 43.7.1 étant un peu plus gros), purge des locales
  toujours active (52 supprimées, 44,9 Mo).
- **Zip de distribution régénéré** : `dist/OVCR-AI-Manager-1.0.1.zip`, **135,7 Mo**
  (contre ~129 Mo). Vérifié en conditions réelles : dézippé dans un dossier
  neuf, 130 fichiers extraits (= le compte exact du dossier source), `.exe`
  lancé depuis l'extraction, l'app démarre sans erreur.
- **Piège repéré au passage** : le chemin interne le plus long du zip fait
  142 caractères (`…/monaco-editor/min/vs/basic-languages/restructuredtext/`).
  Dézippé dans un dossier déjà profond, Windows refuse silencieusement une
  partie des fichiers (limite MAX_PATH 260). Avertissement ajouté au
  `DISTRIBUTION-LISEZ-MOI.txt` : extraire dans un chemin court.
- **Version 1.0.0 → 1.0.1** (`package.json` + `--app-version` du script `dist`) :
  le zip déjà diffusé à la communauté portait 1.0.0 **sans** le correctif Google.
  Sans bump, deux binaires différents auraient circulé sous le même numéro ; là,
  un membre ouvre les propriétés du `.exe` et sait tout de suite ce qu'il a.
  Publié en **release GitHub `v1.0.1`** avec le zip en pièce jointe — c'est
  désormais le canal de téléchargement de référence.

### Autorisations des sites (novembre 2026)

Constat : Electron **accorde d'office** toute autorisation demandée par une page.
Perplexity recevait ainsi la position de l'utilisateur sans question
(`locationMetadata.permissionState: "granted"` dans son `localStorage`).

- **`site-permissions.js`** (installé dans `main.js` juste après
  `browser-identity`) pose, pour chaque session (`session-created`), un
  `setPermissionRequestHandler` et un `setPermissionCheckHandler` :
  - **question** (`dialog.showMessageBox` sur la fenêtre hôte, « Autoriser /
    Refuser » + case « Se souvenir de ce choix pour ce site » cochée par défaut) :
    `geolocation`, `notifications`, `clipboard-read`, `display-capture`,
    `media` (micro et caméra décidés séparément), `openExternal` (par protocole) ;
  - **accordé sans question** : `clipboard-sanitized-write`, `fullscreen`,
    `mediaKeySystem`, `speaker-selection`, `storage-access`,
    `top-level-storage-access` (iframes de connexion) ;
  - **refusé** : tout le reste (USB, HID, série, MIDI, idle-detection,
    window-management, verrouillages clavier/souris, fileSystem…) ;
  - l'interface locale (`file://`) a tout.
- Choix mémorisés **par origine, tous comptes confondus**, dans
  `%APPDATA%\ai-manager\site-permissions.json`. Bouton « Réinitialiser les
  autorisations des sites » dans la page d'aide → IPC `reset-site-permissions`.
- **Subtilité du check handler** (synchrone, oui/non seulement, pas de
  « à demander ») : sans choix mémorisé, il répond **oui** pour position, micro,
  caméra, presse-papiers et écran — le site tente alors l'accès, ce qui passe par
  la question ; répondre non ferait renoncer le site sans jamais demander. Pour
  les **notifications**, il répond **non** tant qu'elles ne sont pas autorisées :
  un site qui lit `Notification.permission === "granted"` les affiche sans rien
  demander. `Notification.requestPermission()` passe quand même par la question.
- Vérifié par un harnais (boîte de dialogue simulée) : question au premier accès,
  refus mémorisé sans redemande, « autoriser une fois » non mémorisé, USB refusé
  sans question, réinitialisation. Validé à la main par l’utilisateur ; livré en
  **version 1.0.4** (zip `dist/OVCR-AI-Manager-1.0.4.zip`).

### Phase 1 — Sécurité et fondations (novembre 2026)

- **Renderer sans Node** : `nodeIntegration:false`, `contextIsolation:true`, `sandbox:true` + `app.enableSandbox()`. Le JS d'`index.html` est sorti dans `renderer/app.js` ; tous les `require`/`ipcRenderer` remplacés par `window.ovcr` (`app-preload.js`).
- **IPC** : canaux dédiés (`files:*`, `accounts:*`, `storage:*`, `site-permissions:reset`), expéditeur vérifié, paramètres validés dans le main. Les anciens canaux (`select-folder`, `read-directory`, `read-file`, `save-file`, `reset-site-permissions`) n'existent plus.
- **CSP** stricte sur l'interface ; `onclick` statiques → `data-cmd`.
- **Fichiers** : `file-access.js` (confinement au dossier choisi, binaires/encodage, écriture limitée aux fichiers ouverts).
- **Comptes chiffrés** : `accounts-store.js` (safeStorage), migration auto depuis `localStorage` avec sauvegarde préalable, retour arrière `--revert-storage-migration`.
- **Webviews** : préférences imposées, URL et partition validées ; popups de popups filtrées ; autorisations de l'interface locale réduites.
- **Vérifié** (harnais Electron, userData isolé) : isolation (`require`/`process` absents), migration chiffrée sans fuite en clair, persistance, validation des saves, CSP (inline/`eval` bloqués), navigation hôte bloquée, Monaco + worker + Ctrl+S, 14 cas d'accès fichier refusés (traversée, absolu, périphérique, type, écriture non ouverte…), webview Gemini (identité Firefox intacte, sandbox, partition), 4 webviews illégitimes refusées, popup Google autorisée (même session, sandbox), popups hors liste → navigateur système, IPC d'une autre fenêtre refusé, récupération corrompu/indéchiffrable, fermeture pendant écriture, **retour arrière relu par la vraie 1.0.4**, puis re-migration. Build packagé de test (asar) vérifié, y compris depuis un chemin avec `[ ]`, espaces et accents.
- **Validé à la main par l'utilisateur** sur son vrai profil (migration réelle réussie, comptes, sessions, services OK). Livré en **version 1.1.0** (zip `dist/OVCR-AI-Manager-1.1.0.zip`).

### Phase 2 — Fiabilité et robustesse (novembre 2026)

Audit puis 8 lots, chacun testé avant le suivant. Version **1.2.0**, avec **Electron 43.7.1 → 43.8.10** (corrige les alertes de sécurité d'Electron, dont une « high » ; même Chromium 150.0.7871.250, donc identité Google inchangée). **Validé à la main par l'utilisateur** avec le `.exe` 1.2.0 (`TESTS-MANUELS.md`), puis livré : zip `dist/OVCR-AI-Manager-1.2.0.zip`.

- **Lot 0 — banc de tests** : `security-policy.js` (règles pures extraites de `main.js`, logique inchangée), `test/` (unitaires `node:test` + intégration Electron), scripts `npm test` / `npm run test:electron`.
- **Lot 1 — stockage** : `atomic-file.js` (rotation `.bak` atomique, nouvelles tentatives EPERM/EBUSY/EACCES, pas de `.tmp` orphelin) ; sauvegarde mise à l'abri avant rotation quand le principal est illisible/absent (**C1**, bug réel reproduit : 2 enregistrements après « Ignorer » détruisaient la seule sauvegarde) ; mode protégé du renderer si la lecture échoue (**C2**) ; principal absent + `.bak` valide → restauration proposée (**E1**) ; restauration sans instant sans fichier ; **instance unique** (**E2**) ; charge utile non tableau = corrompue (**M1**) ; `site-permissions.json` atomique, illisible mis de côté (**M4**) ; bandeau persistant d'échec d'enregistrement (**M5**) ; fermeture attendue 5 s max (**M7**).
- **Lot 2 — versionnement** : `schema` dans l'enveloppe, registre de migrations, sauvegarde/validation/relecture, lecture seule si plus récent (**E4**), versions des préférences et des autorisations. Correctif trouvé par les tests : un profil vide hérité de la 1.0.4 bloquait **tout** enregistrement → profil libre attribué.
- **Lot 3 — diagnostics** : `diagnostics.js` (journal tournant expurgé), erreurs non interceptées main/interface, plantage de l'interface → « Recharger », erreurs IPC journalisées (réponse générique), écran d'erreur de démarrage, section « Diagnostic », plus aucun `catch` silencieux non justifié.
- **Lot 4 — panneaux IA** : écran d'erreur par panneau + actions, popups OAuth en échec, bandeau hors ligne, canal `services:open-in-browser`.
- **Lot 5 — cooldowns** : états non suivi / actif / terminé / incohérent, confirmation avant annulation, réactivation automatique, vérification au démarrage, aucun changement de format (compatible 1.1.0) ; avertissement au changement de profil (**M8**).
- **Lot 6 — qualité** : ESLint (dev), 0 signalement ; globales voulues de l'interface listées dans `eslint.config.js`.
- **Lot 7 — performance** (`npm run test:perf`, pages factices) : 1 panneau ≈ +200 Mo, panneau 2 caché ≈ +170 Mo (page factice : un vrai service pèse plus), libérés par « Fermer le panneau 2 » ; 30 remplacements de panneau : aucune webview orpheline, processus/tas JS/DOM stables, ~0,6 s par ouverture locale ; tick des cooldowns ≈ 1 µs. **Pas de suspension automatique** des webviews : la seule webview inactive possible est le panneau 2 caché, déjà libérable par un bouton (arbitrage utilisateur antérieur), et une suspension ferait perdre l'état des pages (saisie en cours).
- **Tests** : 99 tests unitaires, 111 vérifications d'intégration, mesures de perf — tous verts au moment de la livraison. Manuels : `TESTS-MANUELS.md`.

### Phase 3 — P1 : Electron 43 → 45 (novembre 2026, version 1.3.0)

Electron ne maintient que les 3 dernières versions majeures : la 43 n'aura plus de correctifs à la sortie de la 46 (la doc d'Electron annonce la fin de vie de la 43 pour **janvier 2027** ; 46 encore en alpha au 28/11/2026). Version **1.3.0**, **Electron 43.8.10 → 45.3.2** (Chromium 150 → **156.0.8078.100**, Node 24.22.2), en version **figée** dans `package.json` (ce n'était plus le cas : `^43.8.10`). 45.3.2 = dernière 45.x publiée depuis au moins deux semaines au 28/11. **Validé à la main par l'utilisateur** le 28/11/2026 avec le `.exe` 1.3.0 (`TESTS-MANUELS.md` §0 ter : vrai profil, sessions conservées, connexion Google, retour à la 1.2.0 puis retour à la 1.3.0), puis livré : zip `dist/OVCR-AI-Manager-1.3.0.zip` (142,3 Mo, 128 fichiers — deux de moins qu'en 1.2.0 : Electron 45 lie ANGLE statiquement, plus de `libEGL.dll`/`libGLESv2.dll`).

- **Lot 1.0 — filets avant la montée** (sur la 43) : scénario `test/integration/browser-identity.js` (marque GREASE comparée à celle que Chromium calcule **lui-même** dans une fenêtre sans override ; `disable-features=FedCm` doit masquer `IdentityCredential` ; identité Chrome dans une webview de service, Firefox sur une page Google, telles que les voient les scripts) ; tests unitaires `test/unit/browser-identity.test.js` des en-têtes (`Sec-CH-UA`, haute entropie sur `Accept-CH`, `User-Agent` Firefox, bascule par webContents) — **non vérifiables en intégration** : le faux serveur (`protocol.handle`) reçoit la requête avant les modifications de `webRequest` ; tests `display-capture` (Electron 45 le sépare de `media`). Correctif d'un test instable (cooldowns : la fenêtre de test n'est jamais au premier plan, Chromium y aligne les minuteries sur la seconde).
- **Lot 1.1 — Electron 45.3.2** : aucune modification de code nécessaire. Relu dans les « breaking changes » 44 et 45 : preloads sandboxés (nos preloads n'utilisent que `contextBridge`/`ipcRenderer`), `clipboard` retiré du renderer (on utilise `navigator.clipboard`), `window.open` des fenêtres non sandboxées (tout est sandboxé), descripteurs ASAR, `display-capture` (déjà dans `site-permissions.js`). Marque GREASE pour Chromium 156 : `"Not:A-Brand"` v8 — `brandList()` la calcule déjà correctement. Mesures : **≈ +50 Mo par panneau ouvert** (+235 Mo contre +183 Mo en 43, stable sur 3 mesures), ouverture d'un panneau ≈ 45 % plus rapide (~0,3 s contre ~0,57 s).
- **Lot 1.2 — `safeStorage` asynchrone** : l'API synchrone est dépréciée en 45 et **supprimée en 46**. `accounts-store.js` passe à `isAsyncEncryptionAvailable` / `encryptStringAsync` / `decryptStringAsync` (après `app.whenReady()`). `shouldReEncrypt` : tracé, **sans réécriture** du fichier (une ancienne version pourrait ignorer la nouvelle clé) ; le prochain enregistrement normal utilise la clé courante. Réponse de déchiffrement inattendue = indéchiffrable, jamais « vide ». **Compatibilité vérifiée entre deux vrais binaires** (43.8.10 et 45.3.2, même profil, sortie normale) : format `v10` identique, lisible dans les deux sens, y compris un profil créé directement par la 45. Scénario `test/integration/storage-compat.js` (fichier écrit comme la 1.2.0 relu ; fichier écrit par la 1.3.0 relu par l'API synchrone ; `.bak` conservé) ; le faux `safeStorage` des tests unitaires n'a plus que l'API asynchrone ; **chaque scénario d'intégration échoue si une API Electron dépréciée est appelée** (`harness.js` relève les `console.warn("(electron) … deprecated")`).
- **Piège** : la clé de chiffrement vit dans `Local State`, écrit par Chromium surtout à la fermeture normale. Une sonde qui quitte par `app.exit()` ne l'écrit pas et ne relit donc rien au lancement suivant. Même dans l'app, un arrêt brutal juste après le tout premier chiffrement pourrait rendre le premier `accounts.json` indéchiffrable — **confirmé et corrigé en P8 (1.6.0)**, voir plus bas.
- **Tests** : 112 tests unitaires, 143 vérifications d'intégration, 8 contrôles de perf, ESLint 0 signalement — tous verts sur Electron 45.3.2.

### Phase 3 — P2 : fuses Electron (novembre 2026, version 1.4.0)

Durcissement du `.exe` packagé, sans changement de code applicatif. `@electron/fuses` **2.1.3** (29/06/2026, figée, développement uniquement). `scripts/fuses.js` contient le jeu `WANTED` (chaque fuse écrit explicitement, `strictlyRequireAllFuses`) ; `npm run dist` l'applique après electron-packager, relit le binaire et vérifie que la ressource `ELECTRONASAR` du `.exe` contient bien le SHA-256 de l'en-tête d'`app.asar` (electron-packager 20.3.0 l'écrit déjà sous Windows). Jeu appliqué : `RunAsNode`, `EnableNodeOptionsEnvironmentVariable`, `EnableNodeCliInspectArguments` **désactivés** ; `EnableEmbeddedAsarIntegrityValidation`, `OnlyLoadAppFromAsar` **activés** ; `GrantFileProtocolExtraPrivileges` laissé activé (interface en `file://`, P5) ; `EnableCookieEncryption` laissé désactivé (**P3, décision de l'utilisateur**) ; `LoadBrowserProcessSpecificV8Snapshot` et `WasmTrapHandlers` aux valeurs d'Electron. Détail : SECURITY.md §2.

- **Tests** : `test/unit/fuses.test.js` (8 tests, faux binaires : jeu complet et explicite, application puis relecture, fuse inconnu ou retiré, calcul et contrôle de l'empreinte d'`app.asar`) ; `npm run test:fuses` (`test/packaged/fuses.js`, 19 vérifications) : app jetable dans `%TEMP%` (copie de l'Electron du projet, `app.asar` avec un dossier dépaqueté, empreinte inscrite comme le fait le packager, puis le même `scripts/fuses.js`). Sans fuses, chaque contournement est **constaté** (mode Node, `NODE_OPTIONS`, `--inspect`, archive remplacée, fichier modifié dans l'archive, dossier `resources/app`) ; avec fuses, chacun est **refusé**, et une page de l'archive charge toujours un script dépaqueté (cas de Monaco).
- **Constats** : pour Electron, `ELECTRON_RUN_AS_NODE=''` (vide) compte comme **définie** : un test qui veut l'éviter doit **retirer** la variable de l'environnement. Electron refuse déjà `NODE_OPTIONS=--require` dans une app packagée (« Most NODE_OPTIONs are not supported in packaged apps ») ; le fuse ferme les options restantes.
- **Build** : `scripts/` est désormais exclu du `.exe` (`--ignore="^/scripts($|/)"` ; `prune-locales.js` y était embarqué jusqu'en 1.3.0). Les dossiers vides des dépendances de dev qui restent dans `app.asar` après `--prune` ne contiennent aucun fichier.
- **Tests** : 120 unitaires, 143 vérifications d'intégration, 8 contrôles de perf, 19 vérifications des fuses, ESLint 0 signalement.
- **Validé à la main par l'utilisateur** le 28/11/2026 avec le vrai `.exe` 1.4.0 et le vrai profil (`TESTS-MANUELS.md` §0 bis : démarrage, Monaco, sessions, popup Google, retour à la 1.3.0), puis livré : zip `dist/OVCR-AI-Manager-1.4.0.zip` (142,3 Mo, 128 fichiers).

### Phase 3 — P3 : cookies chiffrés (novembre 2026, version 1.5.0)

Décision de l'utilisateur (28/11/2026) : fuse `EnableCookieEncryption` **activé** dans `WANTED` (`scripts/fuses.js`), sans changement de code applicatif. Les cookies des partitions `persist:<profil>` sont chiffrés par Chromium (préfixe `v10`, AES-GCM, clé DPAPI dans `Local State` : la même que `safeStorage`). Détail : SECURITY.md §5 « Cookies chiffrés ».

- **Mesures** (Electron 45.3.2, app jetable) : passage clair → chiffré **sans perte** ; Chromium **ne rechiffre pas** les cookies existants (ils restent en clair jusqu'à leur réécriture par le service) ; un cookie réécrit ou supprimé disparaît des fichiers `Cookies` et `Cookies-journal` ; une version **sans** le fuse **vide toute la base** de chaque partition au démarrage, cookies en clair compris, et revenir ensuite à la version chiffrée ne les rend pas ; `safeStorage` (comptes) reste lisible dans les deux sens.
- **Cookies existants** : choix de l'utilisateur, **pas de rechiffrement automatique**. La doc explique comment protéger un compte tout de suite : se déconnecter du service puis s'y reconnecter. Deux voies ont été écartées. L'API `cookies` d'Electron (relire puis réécrire) perdrait la partition CHIPS, la priorité, la date de création et le port d'origine, avec un risque de déconnexion, Google surtout. Écrire directement dans la base SQLite est impossible proprement : Chromium chiffre `SHA-256(host_key) + valeur`, et `safeStorage` ne chiffre que des chaînes UTF-8.
- **Tests** : `test/unit/fuses.test.js` (jeu attendu avec cookies chiffrés) ; `npm run test:cookies` (`test/packaged/cookies.js`, 17 vérifications). Ce test **fige** aussi les deux comportements de Chromium décrits plus haut (cookies existants laissés en clair, perte totale au retour arrière) : s'il échoue après une montée d'Electron, revoir SECURITY.md et `DISTRIBUTION-LISEZ-MOI.txt`.
- **Distribution** : `DISTRIBUTION-LISEZ-MOI.txt` §4 explique la mise à jour, la reconnexion et le retour arrière (une copie du profil faite **avant** la 1.5.0 est la seule parade ; à supprimer ensuite, elle contient les cookies en clair).
- **Validé à la main par l'utilisateur** le 28/11/2026 avec le vrai `.exe` 1.5.0 et le vrai profil (`TESTS-MANUELS.md` §0), puis livré : zip `dist/OVCR-AI-Manager-1.5.0.zip` (142,3 Mo, 128 fichiers). Pas de release GitHub.

### Phase 3 — P8 : restes de l'audit phase 2 et dette technique (novembre 2026, version 1.6.0)

- **Arrêt brutal après le premier chiffrement (bug réel, mesuré)** : sur un profil **neuf**, Chromium crée la clé de `safeStorage` en mémoire au premier chiffrement, mais n'écrit `Local State` (qui la contient) qu'**environ 10 s plus tard**. Une sonde tuée net (TerminateProcess) juste après le premier enregistrement, et même 3 s après, relançait sur des comptes **indéchiffrables** (`undecryptable`) ; à 15 s, tout était relu. Concerne le tout premier lancement et la migration depuis la 1.0.4 (qui n'avait pas de clé) ; un profil déjà utilisé a sa clé sur le disque. Correctif dans `accounts-store.js` : tant que `Local State` ne contient pas `os_crypt.encrypted_key`, l'écriture se fait **provisoirement en clair** (comme quand le chiffrement est indisponible), puis le fichier principal, `.bak` et `backups/` sont rechiffrés dès que la clé est sur le disque (vérifié chaque seconde pendant 5 min, sinon au lancement suivant), sans rien changer d'autre dans l'enveloppe (date, schéma) et jamais pour un fichier d'une version plus récente. En plus, `main.js` crée la clé dès le démarrage (`prepareKey()`) : elle est en général sur le disque avant le premier enregistrement. Contrôle limité à Windows (ailleurs, la clé n'est pas dans `Local State`).
- **F4** : liens hors liste ouverts dans le navigateur système par un site autorisé : au plus **5 par minute et par page** (webview ou popup), fenêtre glissante (`createRateLimiter` et `EXTERNAL_OPEN_LIMIT` dans `security-policy.js`). Au-delà, le lien est ignoré, avec **une** ligne de journal par rafale (hôtes seuls). Les ouvertures demandées par l'utilisateur (« Ouvrir dans le navigateur ») ne sont pas limitées.
- **F5** : une popup (connexion OAuth) est **fermée avec sa page d'origine** (panneau fermé, service changé, plantage du panneau), en cascade pour les popups ouvertes depuis une popup (`did-create-window` + `destroyed` dans `main.js`, `destroy()` pour qu'une page ne puisse pas la retenir).
- **F6** : `npm run dist` = `node scripts/dist.js`, qui lit la version dans `package.json` (refus si absente ou mal formée) ; l'`--app-version` en double a disparu. Mêmes options qu'avant, par l'API JavaScript d'electron-packager : liste des 244 entrées d'`app.asar` **identique** à celle de la 1.5.0, version 1.6.0 dans `package.json` embarqué et dans les propriétés du `.exe`.
- **Tests manquants automatisés** : boîte de dialogue d'une popup OAuth en échec (réponse simulée : Réessayer, Fermer, Ouvrir dans le navigateur) ; fermeture des popups ; limite des liens externes (le vrai navigateur n'est jamais ouvert : `shell.openExternal` remplacé, scénario arrêté si le remplacement ne prend pas). **Restent manuels** : la vraie coupure réseau, et l'écran « ne répond plus » — cinq façons de bloquer la page d'un panneau ont été essayées (clic ou touche envoyés à la webview, clic par la fenêtre principale, rechargement, écouteurs bloquants dans la page) : Chromium n'a jamais déclaré le panneau « ne répond plus » en 40 s.
- **Dossiers temporaires** : `npm run test:electron` laissait un `%TEMP%\ovcr-int-*` par scénario (Chromium garde ses fichiers ouverts jusqu'à la fin du processus, le scénario ne pouvait pas le supprimer lui-même). `run.js` les crée et les supprime désormais après chaque processus ; un scénario lancé seul (`npm run test:perf`) confie la suppression à un petit processus détaché. Les 239 dossiers laissés par les versions précédentes ne sont pas supprimés automatiquement.
- **Dépendances de dev** (règle des deux semaines, au 28/11/2026) : `undici` 7.29.1 → **7.30.2** (05/11/2026, dans la plage existante d'`@electron/get` : corrige l'alerte « high »). Restent 4 alertes « moderate » (`@electron/asar`, `glob`, `minimatch`, `eslint`) : leurs correctifs passent par **eslint 10.16.0** et **@electron/packager 20.3.1**, publiés le 27/11/2026, donc pas avant le **11/12/2026**. Aucune n'est embarquée dans le `.exe`.
- **Tests** : 131 unitaires, 170 vérifications d'intégration, 8 contrôles de perf, 19 vérifications des fuses, 17 du chiffrement des cookies, ESLint 0 signalement.
- **Validé à la main par l'utilisateur** le 28/11/2026 avec le vrai `.exe` 1.6.0 et le vrai profil (`TESTS-MANUELS.md`, section « Version 1.6.0 »), puis livré : zip `dist/OVCR-AI-Manager-1.6.0.zip` (142,3 Mo, 128 fichiers). Pas de release GitHub.

### Phase 3 — P6 : découpage de `renderer/app.js` (novembre 2026, version 1.7.0)

`renderer/app.js` (1 653 lignes, une fonction `initApp()` de 58 fonctions et méthodes `window.*`, état partagé par fermeture) est découpé en 8 scripts classiques, **sans changement de comportement**, sans bundler ni modules ES. Méthode : 8 lots (0 à 7), chacun testé en entier puis commité ; un lot de tests d'abord quand une zone n'était pas couverte ; chaque déplacement fait **par script** (code recopié, seule l'indentation change), puis **comparé ligne à ligne** au code retiré ; ESLint (`no-undef`) attrape tout nom oublié.

- **Organisation** : voir §3 et la fin de §3. `core.js` crée `window.OVCR` (propriété non remplaçable, objet extensible par les modules) et l'état partagé `OVCR.state` (`accounts`, `storageWritable`, `bannerKind`, `loadResult`, `dataCorrupt`, `activeAccountId`, `activePaneId`, `layoutMode`, `collapsedAccounts`). Chaque module : IIFE `'use strict'`, `init(ctx)` appelé par `app.js` **au même moment du démarrage qu'avant** (ordre des écouteurs et des effets conservé), dépendances par `ctx`. `OVCRCooldowns` et `OVCRPaneErrors` inchangés. Noms des fonctions `window.*` inchangés (liste des globales d'ESLint inchangée, plus `OVCR`).
- **Seuls écarts de forme** : le retour arrière et le chargement initial sortent du corps d'`initApp()` en `storage.handlePendingRevert()` (renvoie `true` si le démarrage doit s'arrêter) et `storage.loadInitial()` ; `toggleIdePanel` appelle `OVCR.editor.ensureMonacoLoaded()` ; `renderAccounts` est passé au stockage par une fonction (il est créé plus bas dans `initApp`, et n'est appelé qu'après le démarrage, comme avant). Ajout : message « renderer/core.js n'est pas chargé » si le socle manque.
- **Préférences** : laissées à leur place dans le démarrage (`OVCR.layout.createPrefs()` après le retour arrière) : elles ne doivent pas être écrites pendant un retour arrière vers la 1.0.4 (vérifié par `storage-revert.js`).
- **Tests ajoutés** (avant les déplacements correspondants) : `ui-editor.js` (35), `ui-basics.js` (59), `storage-revert.js` (2 modes, 15), contrôles de l'aide et du diagnostic dans `diagnostics.js` (copie, dossier des journaux, autorisations, fermeture), `core.js` manquant ; `dist.test.js` vérifie que les 7 nouveaux scripts sont embarqués ; option `waitForList: false` du banc d'essai. Un test du diagnostic appelle désormais `OVCR.showStartupError` (la fonction n'est plus globale).
- **Incidents pendant le chantier** : un premier essai du test de copie a écrit dans le **vrai** presse-papiers Windows (remplacé par une simulation dans la page) ; un échec isolé non reproduit (5 relances) dans `webview-errors` (cooldown « grok » marqué, bouton que le test ne peut pas cliquer : probablement un vrai clic dans la fenêtre de test, qui est visible à l'écran).
- **Tests** : 131 unitaires, 291 vérifications d'intégration, 8 contrôles de perf (tick des cooldowns ≈ 1 µs, inchangé), 19 vérifications des fuses, 17 du chiffrement des cookies, ESLint 0 signalement.
- **Build** : `app.asar` = les 244 entrées de la 1.6.0 + les 7 nouveaux scripts, aucun fichier interne, version 1.7.0 dans le `.exe`.
- **Validé à la main par l'utilisateur** le 28/11/2026 avec le vrai `.exe` 1.7.0 et le vrai profil (`TESTS-MANUELS.md`, section « Version 1.7.0 »), puis livré : zip `dist/OVCR-AI-Manager-1.7.0.zip` (142,3 Mo, 128 fichiers, mêmes chemins que la 1.6.0). Pas de release GitHub.

### Phase 3 — P7 : export / import des comptes (novembre 2026, version 1.8.0)

Décisions de l'utilisateur (28/11/2026) : export **en clair** avec avertissement (pas de version chiffrée : relisible seulement sur ce compte Windows, elle n'apportait rien de plus que `backups/`) ; pour les conflits, **un seul choix** appliqué à tous ; boutons dans l'**en-tête des comptes**.

- **Interface** (`renderer/transfer-ui.js`, boutons `btnExportAccounts` / `btnImportAccounts`, icônes `tray-export` / `tray-import` dessinées pour le projet) : avertissement avant l'export (noms, e-mails, profils, cooldowns **en clair** ; ni mot de passe, ni cookie, ni session) ; résumé de l'import (nouveaux, déjà présents, conflits nommés avec leurs profils) ; choix **Ignorer** (par défaut), **Remplacer** ou **Importer comme nouveaux comptes** ; import refusé en mode protégé (`ensureWritable`). Les noms lus dans un fichier sont affichés par `textContent` uniquement.
- **Main** : l'interface ne voit **jamais** un chemin. `accounts:export` (boîte « Enregistrer sous », nom proposé `ovcr-comptes-AAAA-MM-JJ.json`, écriture atomique de la liste **du disque**, qui fait foi) ; `accounts:import-pick` (boîte « Ouvrir », lecture, validation, résumé : les comptes lus restent dans le main, liés à un **jeton à usage unique**) ; `accounts:import-apply(jeton, mode)` ; `accounts:import-cancel`. Seul le **nom** du fichier choisi repart vers l'interface.
- **Fonctions pures** (`accounts-transfer.js`) : `buildExport`, `parseImport` (enveloppe `ovcr-accounts-export` ou tableau nu, 5 Mo, format ou schéma plus récent refusé, schéma plus ancien migré, validation **stricte** par `sanitizeList` : un compte invalide refuse tout le fichier ; doublons d'id ou de profil dans le fichier refusés), `planImport` (conflit = même id **ou** même profil ; strictement identique = « déjà présent », jamais un conflit), `applyImport`. « Remplacer » retire **tous** les comptes en conflit avec le compte importé (jamais deux comptes sur une session) ; « nouveaux comptes » donne un nouvel id et le premier `profil_N` libre, en sautant aussi les dossiers de `Partitions/` restés d'un compte supprimé (session vraiment vide ; seuls les **noms** des dossiers sont lus).
- **Application** (`accountsStore.importAccounts`) : dans la file d'écriture (`serial`), mêmes refus que `save()` (`newer_schema`, `migration_pending`), copie du fichier principal dans `backups/pre-import-<date>.json`, fusion, validation stricte, écriture par le même chemin qu'un enregistrement (rotation `.bak` comprise). `save()` et l'import partagent désormais `writeInner()` / `writeBlocked()`.
- **Défaut trouvé par les tests unitaires** avant toute intégration : avec deux comptes importés visant le même compte existant (l'un par l'id, l'autre par le profil), « Remplacer » désignait la cible par son id et retirait le compte qui venait d'être importé. Corrigé : cibles désignées par objet.
- **Tests** : 152 unitaires (dont 16 pour `accounts-transfer.js` et 5 pour l'import dans `accounts-store.test.js`), 344 vérifications d'intégration (nouveaux scénarios `accounts-transfer.js`, 25, par le pont `window.ovcr` ; `ui-transfer.js` en deux modes, 23 + 5, par les boutons, avec captures facultatives `OVCR_CAPTURE_DIR`), ESLint 0 signalement. Les boîtes de dialogue du main sont remplacées pendant les tests.
- **Build** : `app.asar` = les 251 entrées de la 1.7.0 + `accounts-transfer.js` et `renderer/transfer-ui.js`, aucun fichier interne, version 1.8.0 dans le `.exe` (fuses appliqués et relus par `npm run dist`, inchangés).
- **Validé à la main par l'utilisateur** le 28/11/2026 avec le vrai `.exe` 1.8.0 et le vrai profil (`TESTS-MANUELS.md`, section « Version 1.8.0 »), puis livré : zip `dist/OVCR-AI-Manager-1.8.0.zip` (142,3 Mo, 128 fichiers, mêmes chemins que la 1.7.0). Pas de release GitHub.

### Phase 3 — P5 : interface en `app://` (novembre 2026, version 1.9.0)

Décisions de l'utilisateur (28/11/2026) : faire P5 maintenant ; **pont `file://` caché** pour ne rien perdre de l'ancienne origine ; **en deux temps** (fuse `GrantFileProtocolExtraPrivileges` gardé en 1.9.0, coupure = P5 bis).

- **Constat qui a décidé du découpage** (app jetable, Electron 45.3.2) : fuse coupé, une page `file://` ne se charge plus depuis `app.asar` (`ERR_FILE_NOT_FOUND`) et, même hors archive, n'a plus de localStorage (`SecurityError`). Fuse actif : toutes les pages `file://` partagent bien le même localStorage (origine « `file://` »), et `app://` sert page, scripts, worker et localStorage propre.
- **Interface** : `app://ovcr/index.html` (`win.loadURL`, rechargement après plantage compris). Origine propre : `'self'` de la CSP ne couvre plus que les fichiers de l'app (en `file://`, il couvrait en pratique tout `file://`), localStorage à elle. CSP inchangée. `app-protocol.js` (pur, testé) décide quoi servir : liste `ALLOWED`, GET seulement, chemins décodés vérifiés (`..`, `\`, `:`, caractères de contrôle, segments vides), en-têtes `nosniff` et `no-store`, refus tracés (chemin tronqué). L'analyseur d'URL normalise lui-même `%2e%2e` : ces chemins arrivent déjà réduits (404 « hors liste »).
- **Confiance** : `isTrustedSender` / `isAppIndexUrl` (`security-policy.js`) n'acceptent que `app://ovcr/index.html` ; la même page en `file://` (même preload) est refusée (testé). `site-permissions.js` : droits de l'interface pour `app://ovcr` (Node ne connaît pas l'origine d'un schéma inconnu : reconstruite), rien pour `file://`, origine opaque refusée.
- **Pont** (`legacy-storage.js`) : fenêtre cachée sur `legacy-bridge/legacy-storage.html` (aucun script, CSP `default-src 'none'`, sans preload, sandbox), script court exécuté par le main (`executeJavaScript`, clés et valeurs passées par `JSON.stringify`), clés `ai_accounts`, `ai_accounts_backup`, `prefs_schema`, `ide_w`, `explorer_w`, `collapsed_accounts` seulement, 8 Mo par valeur, délai 10 s, une opération à la fois. Utilisé : (1) au chargement quand il n'y a **aucun compte** (`storage:legacy-accounts`), pour la migration 1.0.4 — le main efface l'ancienne copie en clair après une migration réussie ; (2) au premier lancement en `app://` (`prefs_schema` absent) pour reprendre une fois les préférences (`storage:legacy-prefs`, `OVCR.layout.importLegacyPrefs`) — l'ancienne copie est laissée ; (3) au retour arrière : c'est désormais le **main** qui réécrit les comptes au format 1.0.4, puis met les fichiers de côté seulement si l'écriture a réussi ; `pendingRevert()` ne renvoie plus que `{ ok }`. Pont en panne : démarrage normal, préférences par défaut, rien d'effacé (testé).
- **Tests** : 164 unitaires (`app-protocol.test.js` 10 ; `security-policy` et `site-permissions` adaptés), 396 vérifications d'intégration (nouveaux : `legacy-bridge.js`, `upgrade-1.8.js` en deux modes ; `smoke` : adresse et origine, fichiers refusés par `app://`, `fetch` hors app refusé, retour vers `file://` bloqué, IPC refusé depuis l'ancienne interface ; migration 1.0.4 et retour arrière lus et écrits dans l'origine `file://` comme la 1.0.4), `npm run test:fuses` 28 (trois lancements avec les vrais modules et les vrais fuses : la 1.8.0 écrit, la 1.9.0 sert l'interface avec worker et `fetch` depuis `app.asar.unpacked` et passe par le pont, un dernier lancement `file://` relit le retour arrière ; témoin fuse coupé), perf 8/8, ESLint 0 signalement. Le banc d'essai fournit `openOldFilePage()` (page `file://` jetable jouant l'ancienne interface).
- **Build** : `app.asar` = les 253 entrées de la 1.8.0 + `app-protocol.js`, `legacy-storage.js`, `legacy-bridge/` et sa page, aucun fichier interne, version 1.9.0, fuses appliqués et relus (inchangés).
- **Validé à la main par l'utilisateur** le 28/11/2026 avec le vrai `.exe` 1.9.0 et le vrai profil (`TESTS-MANUELS.md`, section « Version 1.9.0 »), puis livré : zip `dist/OVCR-AI-Manager-1.9.0.zip` (142,3 Mo, 128 fichiers, mêmes chemins que la 1.8.0). Pas de release GitHub.

### Phase 3 — P9 : intégration continue (novembre 2026, sans nouvelle version)

Décisions de l'utilisateur (28/11/2026) : la CI lance lint, unitaires, intégration, fuses et cookies (pas `test:perf`) ; pas de release GitHub pour l'instant ; pas de Dependabot.

- **Workflow** `.github/workflows/ci.yml` : un travail `windows-latest`, déclenché par tout push, toute PR vers `main` et à la demande (`workflow_dispatch`). `permissions: contents: read`, `persist-credentials: false`, aucun secret, pas de `pull_request_target`. Actions épinglées par empreinte de commit : `actions/checkout` v7.0.1 (`3d3c42e…`), `actions/setup-node` v7.1.0 (`949feb2…`, Node 24.x, cache npm). `timeout-minutes: 30` ; un nouveau push sur la même branche annule le passage en cours. `npm ci` télécharge Electron comme en local.
- **Ce que la CI a appris** : l'écran de la machine de GitHub fait 1024×720 (zone de travail), Windows réduit la fenêtre de 1400 px à 1008 px et l'éditeur ouvert est déjà à sa largeur maximale : « éditeur élargi de 60 px » échouait (500 → 308). `ui-basics.js` dézoome l'interface (`setZoomFactor`, les événements simulés sont en px CSS) quand la fenêtre fait moins de 1380 px, et l'écrit dans le journal ; `run.js` affiche désormais aussi les lignes d'information « · ». Le reste (DPAPI / `safeStorage`, webviews, instance unique, arrêt brutal, apps jetables des fuses et des cookies) passe tel quel.
- **Garde-fous** : `test/unit/ci.test.js` (4 tests) vérifie que les actions sont épinglées, que le jeton reste en lecture seule sans secret, que la machine est Windows avec une durée bornée, et que les étapes sont exactement celles décidées et existent dans `package.json`. `scripts/dist.js` exclut `/.github` (le packager ne retire que `/.git`), vérifié par `dist.test.js`.
- **Résultats** : 3 passages sur `phase3-p9` (le 1er en échec sur `ui-basics`, puis 2 verts en ~2 min 10 s) : 168 unitaires, 396 vérifications d'intégration, 28 fuses, 17 cookies. En local : idem, lint 0 signalement. L'app n'a pas changé : pas de nouvelle version ni de nouveau zip (la 1.9.0 reste la dernière livrée).

### Phase 3 — P5 bis : fuse `GrantFileProtocolExtraPrivileges` coupé (novembre 2026, version 1.10.0)

Décisions de l'utilisateur (28/11/2026) : la 1.9.0 a été lancée sur tous les profils qui comptent ; un profil 1.0.4 arrivé directement en 1.10.0 est **détecté et bloqué** (plutôt qu'un simple avertissement dans la doc) ; numéro **1.10.0**. Déroulé : branche `phase3-p5bis`, 4 lots, un commit local par lot.

- **Retiré** : le pont `legacy-storage.js` et sa page `legacy-bridge/`, les canaux `storage:legacy-accounts`, `storage:legacy-prefs`, `storage:pending-revert`, `storage:confirm-revert`, `accounts:migrate-legacy` (et `window.ovcr.storage`), la reprise des préférences `file://` (`importLegacyPrefs`), `migrateLegacy` / `pendingRevert` / `confirmRevert` d'`accounts-store.js`. `--revert-storage-migration` est **ignoré** : boîte d'information (au démarrage ou depuis une seconde instance), démarrage normal, rien de modifié, trace dans le journal.
- **Fuse** : `GrantFileProtocolExtraPrivileges: false` dans `WANTED`. Une page `file://` ne se charge plus depuis `app.asar` (`ERR_FILE_NOT_FOUND`) et, hors archive, n'a plus de localStorage (`SecurityError`). L'interface et Monaco (`app://`, worker et `fetch` depuis `app.asar.unpacked`) ne sont pas concernés. `site-permissions.js` refuse toujours tout à `file://` (défense en profondeur).
- **Garde-fou 1.0.4** (`legacy-trace.js`, pur, lecture seule) : cherche le nom de clé `ai_accounts` dans les fichiers `*.log` / `*.ldb` / `*.sst` de `Local Storage/leveldb` (32 Mo par fichier, 128 Mo au total au plus ; jamais d'exception). Mesuré avec Electron 45.3.2 : le nom reste lisible tel quel dans le journal comme dans les tables compressées (Snappy) après compactage, base ouverte par l'app. Appelé par `accounts-store.js` seulement si ni `accounts.json` ni `.bak` n'existent (une migration réussie en crée toujours un : la trace d'une clé effacée ne compte plus). Réponse `legacy_pending` ; `writeInner()` refuse alors toute écriture (`legacy_pending`, enregistrement comme import) tant que `skipLegacy()` n'a pas été appelé pendant ce lancement. Interface : bandeau « lancez d'abord la 1.9.0 », bouton « Continuer sans eux… » puis confirmation « Oui, continuer sans eux » / « Annuler » (`showStorageBanner` accepte un second bouton).
- **Tests** : unitaires `legacy-trace.test.js` (9), `accounts-store.test.js` (6 nouveaux, 6 retirés avec la migration et le retour arrière), `fuses.test.js` adapté ; intégration : nouveau `legacy-trace.js` (vrai LevelDB : sans trace, trace écrite par une page `file://`, après compactage, lecture seule), `storage-versions.js` (legacy) réécrit (bandeau, refus du main, confirmation, relance), `storage-revert.js` et `upgrade-1.8.js` réécrits, `legacy-bridge.js` retiré ; `npm run test:fuses` : un binaire témoin (fuse actif, comme jusqu'en 1.9.0) écrit un vrai profil 1.0.4, le binaire aux vrais fuses sert l'interface et le faux Monaco en `app://`, retrouve la trace, refuse les pages `file://`. Résultats : 176 unitaires, 367 vérifications d'intégration, 28 fuses, 17 cookies, ESLint 0 signalement.
- **Build** : `app.asar` = 255 entrées (celles de la 1.9.0 sans `legacy-storage.js` ni `legacy-bridge/`, plus `legacy-trace.js`), version 1.10.0, fuses appliqués et relus (`-GrantFileProtocolExtraPrivileges`).
- **Validé à la main par l'utilisateur** le 28/11/2026 avec le vrai `.exe` 1.10.0 et le vrai profil (`TESTS-MANUELS.md`, section « Version 1.10.0 » : interface, Monaco, sessions, option `--revert-storage-migration`), puis livré : zip `dist/OVCR-AI-Manager-1.10.0.zip` (142,3 Mo, 128 fichiers, mêmes chemins que la 1.9.0). Pas de release GitHub.

### Phase 3 — P4 : signature de l'exécutable, mécanique sans certificat (novembre 2026, sans nouvelle version)

Décision de l'utilisateur (28/11/2026) : préparer la signature sans certificat. Le choix du certificat est reporté, et les options sont relevées dans PHASE-3.md §3 P4. Branche `phase3-p4`, 3 lots, un commit local par lot.

- **`scripts/sign.js`**, 4e et dernière étape de `npm run dist` (`STEPS` dans `scripts/dist.js`). Elle vient après les fuses, qui réécrivent le `.exe` : c'est pourquoi l'option `windowsSign` du packager n'est pas utilisée (`dist.test.js` le vérifie).
- **Configuration** : uniquement des variables d'environnement. Soit `OVCR_SIGN_CERT_FILE` (`.pfx` / `.p12`) avec `OVCR_SIGN_CERT_PASSWORD` ; soit `OVCR_SIGN_CERT_SHA1`, l'empreinte d'un certificat du magasin « Personnel », pour une clé sur jeton ou dans le cloud. Les deux sont exclusifs. S'y ajoutent `OVCR_SIGN_TIMESTAMP_URL` (DigiCert par défaut), `OVCR_SIGN_SIGNTOOL` et `OVCR_SIGN_TEST=1`, réservé aux tests.
- **Refus** : une variable `OVCR_SIGN_*` inconnue, faute de frappe qui ferait partir le build non signé sans qu'on le voie, une configuration incomplète, un `.pfx` posé dans le dossier du projet. `.gitignore` exclut `*.pfx`, `*.p12`, `*.pem` et `*.key`.
- **Sans certificat**, rien n'est signé, et le journal l'écrit.
- **Signature** : `signtool.exe` fourni par `@electron/windows-sign` (dépendance du packager, signé par Microsoft), SHA-256 seulement, certificat toujours désigné (jamais `/a`). L'horodatage RFC 3161 est obligatoire, sauf en test. Le mot de passe est masqué dans le journal.
- **Fichiers visés** : les `.exe`, `.dll` et `.node` du dossier. Ceux qui portent une signature valable d'un autre éditeur sont laissés tels quels, c'est le cas de `d3dcompiler_47.dll` (Microsoft). Toute autre signature existante (cassée, non reconnue) arrête tout.
- **Après signature**, chaque fichier est relu par Windows (`Get-AuthenticodeSignature`). Il faut le statut `Valid`, un seul certificat (celui désigné), l'horodatage, et des signatures d'origine inchangées. Sinon le build échoue.
- **`node scripts/sign.js --check`** relit les signatures sans rien modifier.
- **Tests** : `test/unit/sign.test.js` (12 : configuration, arguments de signtool, masque du mot de passe, fichiers visés, décisions avant et après signature, aucun certificat suivi par git) et `dist.test.js` (ordre des étapes).
- **`npm run test:sign`** (`test/packaged/sign.js`, 23 vérifications, ~30 s) : app jetable avec les vrais fuses, certificat auto-signé créé puis retiré de tous les magasins de l'utilisateur. Le test vérifie que :
  - sans certificat, rien ne change ;
  - le `.exe` et les DLL sont signés, la DLL Microsoft reste intacte ;
  - les fuses et l'empreinte d'`app.asar` sont intacts, et l'app signée démarre ;
  - un second passage fonctionne ;
  - une DLL modifiée après signature est vue en `HashMismatch` et refusée ;
  - une signature de test est refusée pour un vrai build ;
  - un horodatage injoignable fait échouer le build ;
  - le mode empreinte fonctionne.
  Le test a été ajouté à la CI.
- **Build** : `npm run dist` sans certificat donne un dossier identique à la 1.10.0 livrée sur 126 fichiers sur 128. Les deux autres sont `app.asar`, où seul `package.json` change (script `test:sign`), et le `.exe`, qui porte l'empreinte de l'archive. L'app ne change pas : pas de nouvelle version ni de nouveau zip, la 1.10.0 reste la dernière livrée.
- **Reste** : obtenir un certificat, le brancher (PHASE-3.md §3 P4, « Brancher le certificat »), puis livrer une version signée et mettre à jour `DISTRIBUTION-LISEZ-MOI.txt`, le README et SECURITY §6-7.

### Cinq services de plus : AI Studio, Qwen, DeepSeek, Ideogram, ElevenLabs (novembre 2026, version 1.11.0)

- **Services** (9 → 14) : `aistudio`, `qwen`, `deepseek`, `ideogram`, `elevenlabs`, ajoutés selon le pattern du §6 (entrée `SERVICES`, couleurs et `.svc-<id>`, fiche `SERVICE_INFO`). `migrateOldAccounts()` les rattache aux comptes existants, à la fin de leur liste, cooldown à 0, sans toucher aux services ni aux cooldowns existants (vérifié par `test/integration/services-1.11.js`, y compris relancement sans doublon).
- **Nouveautés de structure, toutes deux facultatives** : `shortName` dans `SERVICES` (bouton de carte ; seul AI Studio en a un, « Google AI Studio » ne tenant pas dans sa colonne) ; `privacy` dans `SERVICE_INFO`, affiché « Confidentialité » dans l'aide (AI Studio, Qwen, DeepSeek), une phrase datée tirée des conditions ou de la politique du service.
- **Liste blanche** : `chat.qwen.ai`, `chat.deepseek.com`, `ideogram.ai`, `ideogram-prod.firebaseapp.com`, `elevenlabs.io` ; AI Studio est couvert par `google.com`. Justification domaine par domaine dans SECURITY.md §3 ; tests unitaires des domaines acceptés et des imitations refusées. Relevé sans se connecter : lecture des pages de connexion et de leur code (Firebase `authDomain`, `window.location.href` contre popup).
- **Identité navigateur** : AI Studio est sur `*.google.com`, donc présenté comme Firefox (comme Gemini). Vérifié : la page se charge (accueil `/welcome` déconnecté) ; la connexion réelle reste à tester à la main.
- **Vérifié dans la vraie app** (dossier de données jetable, 3 comptes de test au format 1.10.0, vrai réseau, aucune connexion) : les 5 sites se chargent dans un panneau, avec la partition du profil, sans webview refusée ni échec de chargement. Cartes à 14 services lisibles (5 rangées), carte repliée « 14/14 ».
- **Tests** : `services-1.11.js` (28 vérifications) ajouté à `test:electron` ; compteurs mis à jour (`ui-basics.js`, `cooldowns.js`, `diagnostics.js`). Manuel : `TESTS-MANUELS.md`, « Version 1.11.0 ».

### Cooldowns par service (novembre 2026, version 1.12.0)

- **Étude** (28/11/2026, pages officielles) : règles gratuites publiées par Claude (5 h depuis le premier message), Gemini (5 h + plafond hebdomadaire), Perplexity (3 Pro Search par jour), Leonardo (150 jetons / 24 h, heure propre au compte), Suno (50 crédits par jour, UTC), Meshy (1er du mois 00:00 UTC), Ideogram (samedi 00:00 UTC), ElevenLabs (mensuel) ; non publié ou sans durée pour ChatGPT (texte « illimité »), Z.ai, Grok, Qwen, DeepSeek, et pour l'interface d'AI Studio (l'API : minuit heure du Pacifique). **Lecture automatique du quota écartée** : contenu des pages ou adresses internes avec la session (fragile, conditions d'utilisation, contraire à SECURITY.md) ; seule API officielle : ElevenLabs, avec une clé (écartée).
- **Choix de l'utilisateur (option B)** : une règle par défaut par service, modifiable ; heures fixes là où elles sont publiées ; échéance saisie à la main ; libellés qui n'affirment jamais connaître le quota. Pas de nouveau schéma ; `cooldownStarts` à part (la 1.11.0 ne garde que des nombres dans `cooldowns`) ; règles dans `cooldown-rules.json`, fichier que la 1.11.0 ne touche pas.
- **Export / import** : `cooldownRules` facultatif dans l'export (ignoré par la 1.11.0), case « Reprendre les durées de cooldown du fichier » à l'import, copie `backups/pre-import-<date>.cooldown-rules.json`. **Correctif** : `sameAccount` ne comparait pas les objets imbriqués (liste de clés de `JSON.stringify` appliquée à toutes les profondeurs) ; un compte dont seuls les cooldowns différaient était dit « identique » et ignoré.
- **Tests** : `test/unit/cooldown-rules.test.js` (règles, fuseaux, changements d'heure, horloge, libellés), `cooldown-data.test.js` (stockage, fichier de règles, export / import, comportement de la 1.11.0 d'après des copies conformes de son code dans `test/fixtures/`), scénario `test/integration/cooldown-rules.js` (42 vérifications). Manuel : TESTS-MANUELS.md, « Version 1.12.0 ».

### Refonte de l'interface (novembre 2026, version 1.13.0)

Demande de l'utilisateur (29/11/2026) : interface plus moderne, plus « pro » et plus pratique, thème OverCreep gardé ; objectif « quel compte a encore Claude (ou autre) disponible ? » en 1 ou 2 clics. Trois directions maquettées (A deux vues, B matrice comptes × services, C rail et tiroir) ; **choix de l'utilisateur : A**. Option « menu complet » choisie pour la barre de menu (lot 6). Branche `refonte-interface`, 7 lots, un commit par lot, lint + `npm test` + `npm run test:electron` verts à chaque lot.

- **Lot 1** : CSS sorti d'`index.html` vers `assets/app.css` (ajouté à `ALLOWED` ; `app-protocol.test.js` suit maintenant les feuilles et leurs polices ; `smoke.js` vérifie la feuille et les 3 polices), échelles (`--sp-*`, `--r-*`, `--h-*`), focus clavier visible.
- **Lot 2** : barre du haut avec libellés (masqués quand la zone est étroite : requête de conteneur), menu « … » au clavier, en-tête de chaque panneau, panneau cible en vue scindée, notifications en bas à droite, icônes dessinées pour le projet.
- **Lot 3** : barre des comptes compacte (288 px au lieu de 380 ; une ligne par compte, repliée par défaut : clé `expanded_accounts`), pastilles de cooldown (`CD.shortText`), statistiques en pied de barre, style sobre.
- **Lot 4** : onglets Comptes / Services, vue « par service » (hors cooldown d'abord), favoris, services masqués, fenêtre « Services affichés… » (`renderer/services-ui.js`).
- **Lot 5** : palette par service / compte / action (`renderer/palette.js`), raccourcis (`renderer/shortcuts.js`, touches physiques `e.code` pour l'AZERTY).
- **Lot 6** : menu de l'application (`app-menu.js`), `autoHideMenuBar`, canal `ui:command` à sens unique (SECURITY.md §2). Le menu d'Electron par défaut est remplacé : son `Ctrl+R` rechargeait **toute** l'interface ; désormais `Ctrl+R` / `F5` rechargent le **panneau**, `Ctrl+Maj+R` l'interface. Raccourcis enregistrés dans le menu (actifs aussi quand le clavier est dans un site) : `Ctrl+Maj+K`, `Ctrl+1` / `Ctrl+2`, `Ctrl+Maj+S`, `Ctrl+Tab`, `Alt+↓` / `Alt+↑`, `F5`, `Ctrl+R`, `F1` ; `Ctrl+K` et `Ctrl+B` seulement **affichés** (`registerAccelerator: false`) et gérés par l'interface, pour ne pas les prendre aux sites (recherche de ChatGPT, gras).
- **Lot 7** : PROJECT_CONTEXT, README, SECURITY, TESTS-MANUELS, DISTRIBUTION-LISEZ-MOI, THIRD-PARTY-NOTICES ; version 1.13.0.
- **Compatibilité** : aucun changement des comptes ni des cooldowns (ni schéma, ni champ) ; nouvelles préférences d'affichage seulement (§5). Un retour en 1.12.0 garde comptes et cooldowns (ses cartes reprennent son ancien état `collapsed_accounts`, jamais réécrit par la 1.13.0). Sécurité inchangée (partitions, liste blanche, CSP) ; un seul canal IPC ajouté, du main vers l'interface.
- **Défauts trouvés par les tests en cours de route** : un élément de palette pris pour un bouton (`data-cmd` partagé : passage à `data-pcmd` + `OVCR.runCommand`) ; Ctrl+Entrée en vue simple ouvrait dans le panneau 1 ; le champ de la palette refermée gardait le focus et bloquait les commandes (un champ caché ne compte plus comme saisie, la palette rend le focus) ; `closest` appelé sur le document.
- **Limite des tests** : les raccourcis du menu ne sont traités par Windows que pour une fenêtre **active** ; les fenêtres de test ne le sont jamais (elles ne prennent pas le focus). `ui-menu.js` vérifie chaque entrée (clic) et chaque raccourci (modèle du menu) ; le déclenchement au vrai clavier, dans l'interface et dans un site, est dans TESTS-MANUELS.md (Version 1.13.0).
- **Livraison** (29/11/2026, à la demande de l'utilisateur) : branche fusionnée en avance rapide dans `main` et poussée (`7f42880`, CI verte) ; `npm run dist` : `app.asar` = 262 entrées (les 257 de la 1.12.0 + `app-menu.js`, `assets/app.css`, `renderer/services-ui.js`, `palette.js`, `shortcuts.js`), aucun fichier interne, version 1.13.0 dans le `.exe`, fuses relus conformes, non signé ; zip `dist/OVCR-AI-Manager-1.13.0.zip` (142,4 Mo, 128 fichiers, mêmes chemins que la 1.12.0) ; release GitHub `v1.13.0` (Latest) avec le zip. Les tests manuels de `TESTS-MANUELS.md` (« Version 1.13.0 ») n'étaient pas encore déroulés à la publication.
- **Tests** : 233 unitaires (dont `app-menu.test.js`, 8, et `CD.shortText`), 575 vérifications d'intégration (nouveaux scénarios `ui-services.js` 38, `ui-keyboard.js` 32, `ui-menu.js` 32 ; `ui-basics.js` étendu à 91 ; autres adaptés sans affaiblir : règle lue dans l'infobulle, couleur sur la pastille, défaut replié). `OVCR_ONLY=<nom>` lance un seul scénario (mise au point).

### Espace Code et Blender Studio (15 décembre 2026, version 1.14.0)

La bêta interne Windows x64 reprend Studio-Accords-Chat. Le commit `a97f200` conserve le travail avant renumérotation. Le tag `v1.14.0` identifie les sources de la bêta. La dernière version publique documentée reste la 1.13.0.

L’Espace Code couvre les profils Codex et Claude Code, les terminaux, les conversations, les équipes persistantes, les contrôles après fusion et le pilotage de Blender. Les files d’abonnement reviennent en pause après redémarrage. Les sauvegardes de conversations ne remplacent pas une sauvegarde des fichiers du projet.

Pour reconstruire la bêta dans une copie propre, partir du tag, exécuter `npm ci`, les tests du §4 et `npm run dist`, puis créer le ZIP avec les deux notices. Les bilans du dossier `audit/` décrivent le projet avant cette sauvegarde Git.

### Première utilisation, checkpoints et revue d’équipe (18 décembre 2026, version 1.15.0)

Bêta interne Windows x64 construite depuis `main`, au-dessus du tag `v1.14.0` :

- `6334ad1` : checkpoints stockés un fichier par point, fusion Duo, sauvegardes, Electron 45.6.1 ;
- `183525d` : bilan structuré de la revue d’équipe, renvois aux participants, verdict indépendant du code de sortie ;
- `1542f31` : détection élargie de Codex et Claude Code, carte **Préparer**, confirmations courtes, décisions posées hors du verrou de l’Espace Code.

L’installation et la connexion réelles sur un Windows sans Codex ni Claude Code restent à vérifier à la main (TESTS-MANUELS.md, « Version 1.15.0 »).

### Chat en direct et Markdown (21 décembre 2026, version 1.16.0)

- `chat-live-codex.js`, `chat-runner.js` et `chat-import.js` distinguent les annonces intermédiaires de la réponse finale de Codex ou Claude Code.
- `renderer/code-space.js` et `renderer/code-chat.js` gardent la dernière sélection de profil pendant un rechargement, masquent le fil précédent et respectent la position de lecture.
- `renderer/chat-markdown.js` construit le contenu à partir des jetons de Marked. `renderer/chat-highlight.js` charge les grammaires locales de Prism dans un worker. Les messages restent en Markdown dans l’historique.
- `test/integration/chat-feed.js` vérifie le flux, les changements de profil, le défilement et le rendu avec des réponses simulées. Un essai séparé du 21 décembre sur trois abonnements Codex et un Claude Pro a couvert 16 réponses, 60 changements de profil en direct et 12 comparaisons d’écran après redémarrage.

### Fermeture des panneaux de l’Espace Code (21 décembre 2026, version 1.16.1)

Le commit `253af53` règle trois problèmes liés à l’événement différé `close` des fenêtres de dialogue.

- `renderer/chat-project.js` lance la relecture du fil dès la fermeture du panneau après modification de la mémoire ou du résumé.
- `renderer/team-access.js` ignore la fermeture précédente si le panneau a déjà été rouvert.
- `renderer/crew.js` évite un second rechargement des profils quand le tableau des agents redirige vers le chat.

Les scénarios Electron `chat-project` et `local-software` couvrent la disponibilité de la saisie et la réouverture immédiate des autorisations.

### Numéro de version et nouveautés (21 décembre 2026, version 1.16.2)

Les comptes et l’Espace Code ouvrent la même fiche locale. Le canal `diag:version` renvoie le numéro de `package.json` sans lire le journal. Le module `renderer/diagnostics-ui.js` affiche les notes de `#versionDialog` uniquement si `data-release` correspond à la version lancée.

À chaque changement de version, actualiser aussi `data-release`, la date et le texte de la fiche dans `index.html`. Le scénario Electron `app-version` vérifie les trois emplacements du bouton, la fiche et sa fermeture. Le scénario `code-onboarding` attend la réponse Codex enregistrée avant de créer le profil Claude.

Dans `renderer/team-access.js`, seule la fermeture d’un panneau ouvert depuis la vue d’ensemble provoque sa relecture. Une fermeture différée depuis les réglages individuels pouvait invalider la validation en cours et afficher un ancien choix pour **Modifications du projet**. Le scénario `local-software` couvre les deux origines de la fermeture.

### Note pour l'IA qui reçoit ce contexte
Quand tu proposes une modification : précise **dans quel fichier** (le plus souvent un module de `renderer/` — voir §3 et §7 — ou `index.html`, parfois `main.js` / un module du main), rappelle que c'est du **JS vanilla en script classique** (pas de modules/build), respecte les **variables CSS du thème** existantes, et n'oublie pas que l'app tourne aussi **packagée en .exe** (chemins relatifs vs absolus — voir le chargement de Monaco).

Réflexes : **toute donnée utilisateur injectée en HTML doit passer par `escapeHtml()`** ; **aucun script ni gestionnaire inline** (la CSP les bloque) : `data-cmd`/`data-action` + délégation ; les **écritures de comptes passent par `saveAccounts()`** ; **le renderer n'a pas Node** : un besoin système = une méthode dédiée dans `app-preload.js` + un canal `handle()` dans `main.js` + validation côté main ; une **nouvelle icône** s'ajoute dans `window.OVCR_ICONS` (`assets/icons.js`) puis s'utilise via `<span class="ic" data-icon="…">` + `hydrateIcons()`.

Réflexes phase 2 : **toute écriture de fichier de données passe par `atomic-file.js`** ; un **changement de forme des comptes** = `SCHEMA` + une étape dans `MIGRATIONS` (pure, idempotente, charge utile toujours un tableau) + des tests dans `test/unit/migrations.test.js` ; une modification de comptes côté interface vérifie `ensureWritable()` ; **pas de `catch` vide** (journaliser, ou commenter pourquoi l'erreur est sans effet) ; les journaux ne contiennent **que des identifiants techniques** (id de compte, hôte, code), jamais un nom, un e-mail ou une URL complète ; une nouvelle fonction appelée depuis `COMMANDS`/la délégation et posée sur `window` doit être ajoutée aux globales de `eslint.config.js` ; lancer `npm test`, `npm run test:electron` et `npm run lint` avant tout build.

Réflexes phase 3 : un fuse se change **uniquement** dans `WANTED` (`scripts/fuses.js`), avec `test/unit/fuses.test.js`, `npm run test:fuses` et `npm run test:cookies` ; **ne jamais repasser `EnableCookieEncryption` à `false`** (toutes les sessions des utilisateurs seraient effacées) ; après une montée d'Electron, `npm run dist` échoue si un nouveau fuse apparaît : le décider explicitement. **Electron en version exacte** dans `package.json`, publiée depuis au moins deux semaines ; à chaque montée de version, relire les « breaking changes », puis s'appuyer sur `browser-identity.js` (scénario d'intégration : marque GREASE, FedCM) et sur le contrôle « aucune API Electron dépréciée » ; `safeStorage` uniquement par son **API asynchrone** ; toute évolution du chiffrement se vérifie aussi **entre deux vrais binaires** sur un même profil (l'ancien relit-il ce qu'écrit le nouveau ?), avec une sortie normale de l'app (sinon `Local State` n'est pas écrit). Les écritures de comptes passent par `writeEnvelope()` (jamais `encode()` + `writeAtomic()` à la main : le rechiffrement différé d'un profil neuf en dépend). La version se change **uniquement** dans `"version"` de `package.json` ; un nouveau motif d'exclusion du `.exe` va dans `IGNORE` (`scripts/dist.js`) avec `test/unit/dist.test.js`. Depuis la 1.9.0, l'interface est en `app://ovcr` : un **nouveau fichier chargé par l'interface** s'ajoute à `ALLOWED` (`app-protocol.js`) ; le localStorage de l'interface n'est plus celui de `file://`. Depuis la 1.10.0, le fuse `GrantFileProtocolExtraPrivileges` est coupé : **aucune page `file://`** ne doit être chargée (elle ne lirait rien dans `app.asar` et n'aurait pas de localStorage) ; l'ancien stockage `file://` n'est plus lisible (seule `legacy-trace.js` en repère la trace, en lecture seule). Depuis P4, `scripts/sign.js` est la **dernière** étape de `npm run dist` : plus rien ne doit modifier le `.exe` ou une DLL après lui (un nouveau post-traitement se place avant dans `STEPS`) ; aucun certificat ni mot de passe dans le dépôt (variables `OVCR_SIGN_*` seulement).

Réflexes P7 (1.8.0) : un fichier choisi par l'utilisateur s'ouvre **dans le main** (boîte de dialogue), jamais par un chemin venu de l'interface ; une donnée lue dans un fichier externe est validée par `sanitizeList(…, true)` et affichée par `textContent` ; toute écriture de comptes qui n'est pas un enregistrement ordinaire passe par `serial()`, fait d'abord sa copie dans `backups/` et réutilise `writeInner()`.

Réflexes 1.13.0 : les styles sont dans `assets/app.css` (variables du thème et échelles ; une règle nouvelle s'appuie sur `--sp-*`, `--r-*`, `--surface*`, `--line*`). Un **nouveau fichier chargé par l'interface** va dans `ALLOWED` (`app-protocol.js`) — les `renderer/*.js` y sont déjà — et dans la liste « gardés dans le .exe » de `test/unit/dist.test.js`. Une **webview n'est jamais déplacée ni recréée** par un changement d'affichage (seulement cachée). Une préférence d'affichage nouvelle va dans le localStorage par `prefs`, jamais dans les comptes. Une action de la palette = une entrée `ACTIONS` (`palette.js`) avec le nom d'une commande de `COMMANDS` (`app.js`), en `data-pcmd`. Une **commande de menu** nouvelle : son nom dans `UI_COMMANDS` (`app-menu.js`) **et** dans la copie du preload (`app-preload.js`, test d'égalité), son entrée dans `buildTemplate`, son action dans `ACTIONS` de `renderer/shortcuts.js`, sa ligne dans `LIST` (fenêtre F1) ; ne pas enregistrer un raccourci qu'utilisent les sites (Ctrl+K, Ctrl+B…) : `registerAccelerator: false`. Les tests d'interface visent des id et classes gardés (`#accountsList`, `.account-card`, `.svc-btn`, `.cooldown-btn`, `data-action`, `data-cd-state`) : les garder, ou adapter les tests dans le même commit.

Réflexes P6 (1.7.0) : un nouveau script de l'interface = IIFE `'use strict'` qui s'enregistre dans `OVCR` et **ne fait rien à son chargement** (`init(ctx)` appelé par `app.js`) ; son `<script>` va dans `index.html` **après `core.js` et avant `app.js`** ; il s'ajoute à la liste « gardés dans le .exe » de `test/unit/dist.test.js`. Pas de `const` de premier niveau hors IIFE (tous les scripts classiques partagent la même portée globale). L'état partagé passe par `OVCR.state`, jamais par une nouvelle globale. Un test qui appelle une fonction de l'interface doit passer par son nom `window.*` ou `OVCR.*` : chercher dans `test/` avant de déplacer ou renommer une fonction.
