# Phase 3 — Préparation (document de reprise)

> **État au 30/11/2026 : phase 3 terminée**, sauf P4 (il manque un certificat de signature ; la mécanique est prête). Ce fichier est désormais une **archive** : les chiffres et consignes du §0 et du §1 datent de la version 1.2.0. L'état actuel de l'app est dans PROJECT_CONTEXT.md (dernière version : 1.13.0).

> Rédigé le 28 novembre 2026, à la fin de la phase 2 (version **1.2.0**).
> Destiné à la **prochaine session** (humaine ou IA) qui démarre la phase 3 :
> tout ce qu'il faut savoir pour repartir sans refaire l'enquête.
> Ce fichier n'est pas embarqué dans le `.exe`.

> **Avancement (28 novembre 2026)** — **P1 fait** en version **1.3.0** (Electron 45.3.2, Chromium 156, `safeStorage` asynchrone), tous les tests automatiques verts (112 unitaires, 143 vérifications d'intégration, perf, lint) ; détail dans PROJECT_CONTEXT §13 « Phase 3 ». **Validée à la main par l'utilisateur** (`TESTS-MANUELS.md` §0 ter), zip `dist/OVCR-AI-Manager-1.3.0.zip` créé. Pas de release GitHub. Corrections des faits datés ci-dessous : la fin de vie de la 43 est annoncée pour **janvier 2027** (et non mi-décembre) ; 43.8.13 existe ; `package.json` est désormais en version figée. Décisions P2 à P9 (§4) : **pas encore prises**. Nouveau point pour P8 : vérifier qu'un arrêt brutal juste après le tout premier chiffrement ne rend pas `accounts.json` illisible (la clé vit dans `Local State`, écrit surtout à la fermeture).
>
> **P2 fait** en version **1.4.0** (28/11/2026) : fuses appliqués par `npm run dist` (`scripts/fuses.js`), vérifiés par `npm run test:fuses` sur une app jetable (19/19) ; `EnableEmbeddedAsarIntegrityValidation` fonctionne sous Windows avec electron-packager 20.3.0 (empreinte `ELECTRONASAR` déjà écrite) ; Monaco (`app.asar.unpacked`) reste chargeable. `EnableCookieEncryption` **non activé** (P3 en attente de décision), `GrantFileProtocolExtraPrivileges` laissé activé (P5). Détail : PROJECT_CONTEXT §13 « Phase 3 — P2 ». **Validée à la main par l'utilisateur** (`TESTS-MANUELS.md` §0 bis), zip `dist/OVCR-AI-Manager-1.4.0.zip` créé. Pas de release GitHub. Prochaine décision : P3 (cookies chiffrés).
>
> **P3 fait** en version **1.5.0** (28/11/2026, décision de l'utilisateur) : `EnableCookieEncryption` activé dans `scripts/fuses.js`. **Correction du §3 P3** : le passage ne chiffre **pas** les cookies existants. Ils restent lisibles, mais en clair, jusqu'à ce que le service les réécrive. L'utilisateur a choisi de ne pas les rechiffrer automatiquement : la doc indique de se déconnecter puis se reconnecter pour protéger un compte tout de suite. Le retour arrière est pire que prévu : une version sans le fuse efface **tous** les cookies, y compris ceux restés en clair. Vérifié par `npm run test:cookies` (17/17). Détail : PROJECT_CONTEXT §13 « Phase 3 — P3 », SECURITY.md §5. **Validée à la main par l'utilisateur** (`TESTS-MANUELS.md` §0), zip `dist/OVCR-AI-Manager-1.5.0.zip` créé. Pas de release GitHub. Ensuite, ordre conseillé : P8 → P6 → P7 → P5 → P9.
>
> **P8 fait** en version **1.6.0** (28/11/2026), **validé à la main par l'utilisateur** (`TESTS-MANUELS.md`, section « Version 1.6.0 »), zip `dist/OVCR-AI-Manager-1.6.0.zip` créé. Pas de release GitHub. Le risque noté après P1 était réel : sur un profil neuf, un arrêt brutal dans les ~10 s qui suivent le premier chiffrement rendait les comptes indéchiffrables. Corrigé : écriture provisoire en clair tant que la clé n'est pas dans `Local State`, puis rechiffrement automatique, et clé créée dès le démarrage. Également faits : F4 (5 liens externes par minute et par page), F5 (popups fermées avec leur page d'origine), F6 (`scripts/dist.js`, version lue dans `package.json`), tests automatisés de la boîte d'échec d'une popup et de la fermeture des popups, ménage des dossiers temporaires des tests, `undici` 7.30.2. **Reportés** : l'écran « ne répond plus » et la vraie coupure réseau restent manuels (aucun moyen fiable trouvé) ; `eslint` 10.16.0 et `@electron/packager` 20.3.1 (publiés le 27/11) pas avant le **11/12/2026**. Détail : PROJECT_CONTEXT §13 « Phase 3 — P8 ». Ensuite : P6 → P7 → P5 → P9.
>
> **P6 fait** en version **1.7.0** (28/11/2026), **validé à la main par l'utilisateur** (`TESTS-MANUELS.md`, section « Version 1.7.0 »), zip `dist/OVCR-AI-Manager-1.7.0.zip` créé, pas de release GitHub. Déroulé (branche `phase3-p6`, décisions de l'utilisateur le 28/11/2026) : 8 lots, un commit local par lot, une seule version **1.7.0** à la fin. Les noms `window.*` appelés par les boutons ne changent pas ; `OVCRCooldowns` et `OVCRPaneErrors` restent tels quels ; `exportAccountsJSON` et `importAccountsJSON` seront déplacés sans modification. **Lot 0 fait** (tests seulement, aucun code de l'app touché) : scénarios `ui-editor.js` (Monaco chargé à la demande, dossier choisi, saisie clavier, Ctrl+S vérifié sur le disque, refus non UTF-8 / trop gros / binaire, éditeur de secours avec `loader.js` bloqué) et `ui-basics.js` (palette, vue scindée, repli, ajout / modification / suppression, largeurs mémorisées) ; intégration : 264 vérifications. **Lot 1 fait** : `renderer/core.js` (chargé juste avant `app.js`) crée `window.OVCR` (non remplaçable, extensible par les modules) avec l'état partagé `OVCR.state` (`accounts`, `storageWritable`, `bannerKind`, `loadResult`, `dataCorrupt`, `activeAccountId`, `activePaneId`, `layoutMode`, `collapsedAccounts`), `escapeHtml`, `showToast`, `diag`, `showStartupError` ; `app.js` affiche un message si `core.js` manque (testé) ; le test de l'écran d'échec appelle désormais `OVCR.showStartupError`. Intégration : 265. **Lot 2 fait** : `renderer/diagnostics-ui.js` (`OVCR.diagnosticsUi.init({ api, SERVICES })`) reçoit tel quel l'aide (`SERVICE_INFO` compris) et le diagnostic ; tests ajoutés d'abord dans `diagnostics.js` : copie (presse-papiers simulé **dans la page**, jamais le vrai), dossier des journaux (`shell.openPath` simulé, l'Explorateur n'est pas lancé), réinitialisation des autorisations, fermeture de l'aide. Intégration : 276. **Lot 3 fait** : `renderer/editor.js` (`OVCR.editor.init({ api })`, `OVCR.editor.ensureMonacoLoaded()` appelé par `toggleIdePanel`) reçoit tel quel le chargeur de Monaco, l'éditeur de secours, `FILE_ERRORS`, l'enregistrement et les fichiers ; les variables de l'éditeur y restent privées. `dist.test.js` vérifie que les nouveaux scripts sont embarqués. **Lot 4 fait** : `renderer/panes.js` (`OVCR.panes.init({ api, SERVICES, renderAccounts, saveCollapsed })`) reçoit tel quel `setLayout`, `openService`, `mountService` et ses écrans d'erreur, le bandeau « hors ligne », `closePane`, `closePane2` ; `toggleDashboard` / `toggleExplorer` / `toggleIdePanel` restent dans `app.js` (lot 7). Perf 8/8. **Lot 5 fait** : `renderer/accounts-ui.js` (`OVCR.accountsUi.init({ SERVICES, CD, prefs, saveAccounts, ensureWritable })`, qui renvoie `renderAccounts`, `saveCollapsed`, `refreshCooldownLabels`) reçoit tel quel `COLORS`, le repli des cartes, le rendu et les statistiques, la confirmation des cooldowns, la palette (et Échap), les fenêtres d'ajout / modification / suppression, `toggleCooldown` ; le tick des cooldowns et la vérification au démarrage restent dans `app.js` (lot 7). `app.js` : 677 lignes. **Lot 6 fait** : nouveau scénario `storage-revert.js` d'abord (retour arrière `--revert-storage-migration` côté interface : comptes réécrits, fichiers mis de côté, fermeture ; et cas « rien à réécrire », démarrage normal ; option `waitForList: false` du banc d'essai), puis `renderer/storage-ui.js` (`OVCR.storageUi.init({ api, SERVICES, renderAccounts })`) reçoit tel quel l'enregistrement, le mode protégé, les bandeaux, l'export/import, `applyLoadResult`, `retryLoadAccounts`, `migrateOldAccounts`, `showRecoveryUI` ; seul emballage : retour arrière et chargement initial deviennent `handlePendingRevert()` (renvoie `true` si le démarrage s'arrête) et `loadInitial()`. Les préférences (`prefs`) restent dans `app.js`, à leur place (elles ne doivent pas être initialisées en cas de retour arrière : vérifié). Intégration : 291. Un échec isolé non reproduit (5 relances) : cooldown « grok » marqué pendant `webview-errors`, que le test ne peut pas cliquer ; probable clic réel dans la fenêtre de test visible. **Lot 7 fait** : `renderer/layout.js` (`OVCR.layout.createPrefs()`, `init({ prefs })`, `setupResizers()`, chacun appelé au même endroit qu'avant) reçoit les préférences d'affichage, les replis du tableau de bord / de l'explorateur / de l'éditeur et le redimensionnement des colonnes (écart au plan : le redimensionnement devait rester dans `app.js`, il va avec les préférences qu'il utilise). `app.js` (231 lignes) ne garde que le démarrage, `SERVICES`, la délégation des clics, `COMMANDS`, le tick et la vérification des cooldowns ; en-tête et commentaire d'`index.html` décrivent l'ordre de chargement. **Découpage terminé.** Livraison : version **1.7.0** (`package.json`), doc à jour (PROJECT_CONTEXT §3, §7, §11, §13 « Phase 3 — P6 », README, SECURITY), section « Version 1.7.0 » de `TESTS-MANUELS.md` ; **validée à la main par l'utilisateur**. Ensuite : P7 → P5 → P9.
>
> **P7 fait** en version **1.8.0** (28/11/2026, branche `phase3-p7`) : export / import des comptes. Décisions de l'utilisateur : export **en clair** avec avertissement, **un seul choix** pour tous les conflits (Ignorer par défaut, Remplacer, Importer comme nouveaux comptes), boutons dans l'**en-tête des comptes**, déroulé comme P6 (4 lots, un commit local par lot, une version à la fin). Lot 0 : `accounts-transfer.js` (fonctions pures) et 16 tests unitaires, qui ont trouvé un défaut de « Remplacer » avant toute intégration. Lot 1 : canaux `accounts:export`, `accounts:import-pick`, `accounts:import-apply`, `accounts:import-cancel` (boîtes de dialogue du main, jeton à usage unique, aucun chemin vers l'interface), `importAccounts` (copie `backups/pre-import-*`, même file d'écriture et mêmes refus que `save()`), scénario `accounts-transfer.js`. Lot 2 : `renderer/transfer-ui.js`, deux boutons, scénario `ui-transfer.js` (2 modes) ; anciennes fondations `exportAccountsJSON` / `importAccountsJSON` retirées. Tests : 152 unitaires, 344 vérifications d'intégration. Détail : PROJECT_CONTEXT §13 « Phase 3 — P7 ». **Validé à la main par l'utilisateur** (`TESTS-MANUELS.md`, section « Version 1.8.0 »), zip `dist/OVCR-AI-Manager-1.8.0.zip` créé, pas de release GitHub. Ensuite : P5 → P9.
>
> **P5 fait (première étape)** en version **1.9.0** (28/11/2026, branche `phase3-p5`) : interface servie en `app://ovcr/index.html` (origine propre). Décisions de l'utilisateur : faire P5 maintenant ; garder les données de l'ancienne origine `file://` grâce à un **pont `file://` caché** (préférences reprises une fois, migration 1.0.4 et retour arrière `--revert-storage-migration` conservés) ; **en deux temps**, car un essai a montré que **fuse `GrantFileProtocolExtraPrivileges` coupé, une page `file://` n'a plus accès au localStorage** (`SecurityError`, et plus de lecture dans `app.asar`) : la 1.9.0 garde donc ce fuse actif, sa coupure devient **P5 bis** (§3). Déroulé : 4 lots, un commit local par lot. Lot 0 : `app-protocol.js` (fonctions pures, liste des fichiers servis) et tests unitaires. Lot 1 : `legacy-storage.js` + `legacy-bridge/legacy-storage.html` (fenêtre cachée sans script ni preload, clés autorisées seulement, une opération à la fois) et scénario `legacy-bridge.js`. Lot 2 : bascule (schéma enregistré avant `ready`, gestionnaire sur la session par défaut seulement, `isTrustedSender` sur `app://ovcr/index.html`, autorisations de l'interface pour `app://ovcr` et rien pour `file://`, canaux `storage:legacy-accounts` / `storage:legacy-prefs`, retour arrière écrit par le main, `supportFetchAPI` pour le worker de Monaco) et scénario `upgrade-1.8.js`. Lot 3 : `npm run test:fuses` rejoue 1.8.0 → 1.9.0 → retour arrière avec les vrais modules et les vrais fuses, plus un témoin « fuse coupé : le pont échoue ». Tests : 164 unitaires, 396 vérifications d'intégration, 28 vérifications des fuses, perf, lint. Détail : PROJECT_CONTEXT §13 « Phase 3 — P5 ». **Validé à la main par l'utilisateur** (`TESTS-MANUELS.md`, section « Version 1.9.0 »), zip `dist/OVCR-AI-Manager-1.9.0.zip` créé (142,3 Mo, 128 fichiers, mêmes chemins que la 1.8.0), pas de release GitHub. Ensuite : P9 (ou P5 bis quand la 1.9.0 aura été lancée partout).
>
> **P9 fait** (28/11/2026, branche `phase3-p9`), **sans nouvelle version** : l'app ne change pas, la 1.9.0 reste la dernière livrée. Décisions de l'utilisateur : la CI lance lint, `npm test`, `npm run test:electron`, `npm run test:fuses` et `npm run test:cookies` (pas `test:perf`, dont les seuils de mémoire dépendent de la machine) ; **pas de release GitHub** pour l'instant (zips toujours faits à la main) ; **pas de Dependabot** (actions mises à jour à la main, comme Electron). `.github/workflows/ci.yml` : `windows-latest`, à chaque push sur toutes les branches, sur les PR vers `main` et à la demande ; jeton en lecture seule et non gardé, aucun secret, actions épinglées par empreinte de commit (`actions/checkout` v7.0.1, `actions/setup-node` v7.1.0, Node 24), 30 min au plus, un passage en cours annulé par le suivant sur la même branche. Le premier passage a trouvé une hypothèse cachée dans `ui-basics.js` : l'écran de la machine de GitHub fait **1024×720**, Windows réduit la fenêtre (1008 px) et l'éditeur est déjà à sa largeur maximale ; le scénario dézoome désormais l'interface dans ce cas (`test:electron` affiche aussi les lignes « · »). Ajouts : `test/unit/ci.test.js` (règles du workflow), `.github/` exclu du `.exe`. Passage vert en ~2 min 10 s : 168 unitaires, 396 intégration, 28 fuses, 17 cookies. Détail : PROJECT_CONTEXT §13 « Phase 3 — P9 ». Reste de la phase 3 : P5 bis (quand la 1.9.0 aura été lancée partout) et P4 (dès qu'un certificat existe).
>
> **P5 bis fait** en version **1.10.0** (28/11/2026, branche `phase3-p5bis`) : fuse `GrantFileProtocolExtraPrivileges` **coupé**. Décisions de l'utilisateur : la 1.9.0 a été lancée sur tous les profils qui comptent ; un profil 1.0.4 jamais migré est **détecté et bloqué** ; numéro 1.10.0. Déroulé : 4 lots, un commit local par lot. Lot 0 : `legacy-trace.js` (repère en lecture seule le nom de clé `ai_accounts` dans `Local Storage/leveldb` ; vérifié sur le vrai LevelDB, avant et après compactage) et ses tests. Lot 1 : pont, migration directe 1.0.4, retour arrière et reprise des préférences `file://` retirés ; `--revert-storage-migration` ignoré avec un message ; profil 1.0.4 non migré : `legacy_pending`, écritures refusées par l'interface et par le main jusqu'à « Continuer sans eux » confirmé. Lot 2 : fuse coupé ; `npm run test:fuses` fait écrire un vrai profil 1.0.4 par un binaire témoin (fuse actif) et vérifie que le binaire aux vrais fuses sert toujours l'interface et Monaco en `app://`, repère ce profil et refuse les pages `file://`. Lot 3 : version et doc (`DISTRIBUTION-LISEZ-MOI.txt` §5, README, SECURITY, PROJECT_CONTEXT §13 « Phase 3 — P5 bis », section « Version 1.10.0 » de `TESTS-MANUELS.md`). Tests : 176 unitaires, 367 vérifications d'intégration, 28 fuses, 17 cookies, perf 8/8, lint. **Validé à la main par l'utilisateur** (`TESTS-MANUELS.md`, section « Version 1.10.0 »), zip `dist/OVCR-AI-Manager-1.10.0.zip` créé (142,3 Mo, 128 fichiers, mêmes chemins que la 1.9.0), pas de release GitHub. Reste de la phase 3 : P4 (dès qu'un certificat existe).
>
> **P4 préparé** (28/11/2026, branche `phase3-p4`), **sans certificat et sans nouvelle version**. Décision de l'utilisateur : préparer la mécanique maintenant et brancher le vrai certificat plus tard ; aucun n'est choisi. `scripts/sign.js` devient la **dernière** étape de `npm run dist`, après les fuses : ils réécrivent le `.exe`, et une signature posée avant ne vaudrait plus rien. C'est pour cela que l'option `windowsSign` du packager n'est pas utilisée. Sans variable `OVCR_SIGN_*`, rien n'est signé. Vérifié fichier par fichier : le build est identique à la 1.10.0 livrée, sauf `package.json` (nouveau script `test:sign`), donc `app.asar` et l'empreinte inscrite dans le `.exe`. Avec un certificat, `.pfx` hors du dépôt ou empreinte d'un certificat du magasin Windows, le script signe en SHA-256 avec horodatage obligatoire. Il laisse les fichiers déjà signés par un autre éditeur (`d3dcompiler_47.dll`, Microsoft), refuse une signature cassée, puis fait relire chaque fichier par Windows. Tests : 189 unitaires (dont `sign.test.js`, 12) ; `npm run test:sign`, 23 vérifications avec un certificat auto-signé jetable, ajouté à la CI. Détail : PROJECT_CONTEXT §13 « Phase 3 — P4 ». **Reste** : obtenir un certificat (§3 P4), puis livrer une version signée.

---

## 0. Comment démarrer la session

1. Lire, dans cet ordre : ce fichier, `PROJECT_CONTEXT.md` (§3 structure, §5 données, §13 « Phase 1 » et « Phase 2 »), `SECURITY.md` (§6 limites, §7 pistes), `TESTS-MANUELS.md`.
2. Vérifier que le point de départ est intact :
   ```powershell
   git log --oneline -3      # attendu : 3d7abe0 (doc 1.2.0), a3d8823 (phase 2), c7a4fa7 (phase 1) — ou plus récent
   npm ci
   npm run lint
   npm test                  # attendu : 99/99
   npm run test:electron     # attendu : 111/111
   ```
   Si un de ces résultats diffère, **s'arrêter et comprendre pourquoi** avant toute modification.
3. Vérifier les faits datés de ce document (versions d'Electron, alertes `npm audit`) : ils vieillissent.
4. Suivre la méthode du §5 : **audit → plan → validation explicite de l'utilisateur → petits lots testés**.

Prompt de démarrage suggéré :

> « On démarre la phase 3 d'OVCR AI Manager. Lis `PHASE-3.md`, `PROJECT_CONTEXT.md`, `SECURITY.md` et `TESTS-MANUELS.md`, vérifie le point de départ (§0), refais un audit rapide des chantiers du §3 avec les versions actuelles, puis propose-moi un plan par lots et les décisions du §4. Ne modifie rien avant ma validation. »

---

## 1. Point de départ (fin de phase 2)

| Élément | État |
|---|---|
| Version | **1.2.0** — `main` = `3d7abe0`, poussé sur GitHub ; zip `dist/OVCR-AI-Manager-1.2.0.zip` ; validée à la main par l'utilisateur |
| Electron | **43.8.10** (Chromium 150.0.7871.250) |
| Tests | 99 unitaires (`npm test`), 111 vérifications d'intégration (`npm run test:electron`), mesures (`npm run test:perf`), ESLint 0 signalement (`npm run lint`) |
| Données | `accounts.json` chiffré (safeStorage), `schema: 1`, migrations prêtes (`MIGRATIONS` vide) ; préférences `prefs_schema: 1` ; `site-permissions.json` `$schema: 1` |
| Release GitHub | **aucune** créée pour la 1.2.0 (le README pointe vers « la dernière release » : à décider) |

Ce que la phase 2 a mis en place et qui **sert de filet** à la phase 3 :
- tests d'intégration qui lancent un vrai Electron, avec un dossier de données temporaire et **sans réseau** (pages de service factices via `session.protocol.handle`) ;
- `security-policy.js` : règles de sécurité pures et testées (liste blanche, partitions, expéditeur IPC) ;
- `atomic-file.js`, `diagnostics.js`, versionnement des données, mode protégé du renderer.

---

## 2. Contraintes héritées (non négociables sans accord explicite)

- Ne jamais affaiblir la phase 1 : renderer sans Node, `contextIsolation`, sandbox, CSP sans inline/`eval`, IPC à expéditeur vérifié et paramètres validés **dans le main**, webviews `https` + liste blanche + partition `persist:`.
- JS vanilla en **scripts classiques** : pas de React/Vue, pas de TypeScript, pas de bundler.
- Ne supprimer aucune fonctionnalité ; ne pas changer l'identité visuelle (variables CSS du thème).
- Ne jamais perdre de données utilisateur ; ne pas casser les sessions persistantes (`Partitions/`).
- Ne pas changer les URLs des services sans nécessité.
- Pas de dépendance inutile ; versions **figées**, publiées depuis **au moins deux semaines**.
- Pas de release, de commit ni de push sans autorisation. Ne jamais dire qu'un test est passé s'il n'a pas été lancé.
- Les tests ne touchent **jamais** le vrai profil (`%APPDATA%\ai-manager`) ni le réseau. **Ne pas lancer le `.exe` packagé pendant les tests automatiques** : il utilise le vrai profil.

---

## 3. Chantiers candidats

Classés par priorité recommandée. Pour chacun : pourquoi, ce qu'on sait déjà, ce qu'il faut toucher, les risques, les tests, les décisions à demander.

### P1 — Monter Electron 43 → 45 (urgent, avant mi-décembre 2026)

**Pourquoi.** Electron ne maintient que les **3 dernières versions majeures**. Sorties : 43.0.0 le 30/06/2026, 44.0.0 le 25/08, 45.0.0 le 21/10 (45.5.0 = `latest` au 28/11). Au rythme de 8 semaines, la **46 devrait sortir vers mi-décembre 2026** : la 43 n'aura alors plus de correctifs de sécurité. *Dates à revérifier en début de session (`npm view electron time --json`).*

**Ce qui change.** Chromium change de version majeure. Or `browser-identity.js` reconstruit l'identité Chrome à partir de `process.versions.chrome` :
- `brandList()` calcule la marque « GREASE » et l'ordre des marques **selon le numéro de version majeure** (algorithme de Chromium : à revérifier pour la nouvelle version) ;
- l'UA Firefox présenté à Google se calcule d'après la date (`firefoxMajor()`) : rien à faire, mais vérifier qu'il reste plausible ;
- `app.commandLine.appendSwitch('disable-features', 'FedCm')` : vérifier que le nom de la fonctionnalité existe toujours ;
- relire les notes de version (« breaking changes ») de 44 et 45 : API `<webview>`, `session.registerPreloadScript`, `protocol.handle`, `webContents.debugger`, `will-attach-webview`, `setPermissionRequestHandler` / `CheckHandler`, `app.getAppMetrics`.

**Fichiers.** `package.json`, `browser-identity.js` (si l'algorithme des marques a changé), éventuellement `main.js` / `site-permissions.js` selon les changements d'API.

**Risques.** Connexion Google refusée (le point le plus fragile du projet, voir PROJECT_CONTEXT §13 « Connexion Google bloquée en webview ») ; régressions des popups OAuth.

**Tests.** Toute la batterie automatique, **plus** la section 2 de `TESTS-MANUELS.md` (connexions réelles aux 9 services, popups « Continuer avec Google »), à faire par l'utilisateur. Garder le zip 1.2.0 comme solution de repli.

**Décision utilisateur.** Cible 45.x (recommandé) ou rester en 43.x jusqu'à sa fin de vie.

### P2 — Fuses Electron (durcissement du `.exe`)

**Pourquoi.** Aujourd'hui, n'importe quel programme peut lancer le `.exe` comme un simple Node.js (`ELECTRON_RUN_AS_NODE`), injecter du code via `NODE_OPTIONS` ou `--inspect`, ou modifier `app.asar` sans être détecté (SECURITY.md §6).

**Outil.** `@electron/fuses`, à appliquer **après** le packaging (étape à ajouter dans `npm run dist`, avant `prune-locales.js`). Version vue le 28/11 : 2.1.3 (29/06/2026). Dépendance de développement uniquement.

| Fuse | Cible proposée | Remarques |
|---|---|---|
| `RunAsNode` | désactivé | Sans effet sur le dev ni sur les tests (les fuses ne touchent que le binaire packagé). |
| `EnableNodeOptionsEnvironmentVariable` | désactivé | |
| `EnableNodeCliInspectArguments` | désactivé | Plus de débogage du `.exe` packagé (le dev reste débogable). |
| `EnableEmbeddedAsarIntegrityValidation` | activé | **À vérifier** : support sous Windows dans Electron 43/45, et calcul de l'intégrité par `@electron/packager` 20.3.0 (sinon l'app refuse de démarrer). |
| `OnlyLoadAppFromAsar` | activé | L'app est déjà en asar ; Monaco est dans `app.asar.unpacked` (à revérifier). |
| `GrantFileProtocolExtraPrivileges` | **laisser tel quel** tant que l'interface est en `file://` | Le désactiver est lié au chantier P5 (`app://`). |
| `EnableCookieEncryption` | **décision utilisateur** | Voir P3. |

**Tests.** Script de vérification qui lit l'état des fuses du `.exe` produit (`@electron/fuses` sait les lire) ; vérifier que `ELECTRON_RUN_AS_NODE=1 "[OVCR] AI Manager.exe" -e "…"` ne lance plus Node ; lancer le `.exe` à la main (utilisateur) : démarrage, Monaco, services.

### P3 — Chiffrement des cookies de session (décision irréversible)

**Pourquoi.** Les sessions IA (`Partitions/<profil>/`) sont en clair : copier ce dossier suffit à se connecter aux comptes. Le fuse `EnableCookieEncryption` les chiffre avec la clé du compte Windows (même protection que `accounts.json`).

**Le piège.** Le passage de clair à chiffré se fait tout seul et sans perte. En revanche, **revenir en arrière est impossible** : une version sans ce fuse (1.2.0 ou antérieure) ne relit plus les cookies, et toutes les sessions sont perdues, donc **reconnexion à tous les services**. Le retour à la 1.0.4 (`--revert-storage-migration`) en perdrait aussi les sessions.

**À faire si l'utilisateur dit oui.**
- l'annoncer clairement dans `DISTRIBUTION-LISEZ-MOI.txt` (« après cette version, revenir en arrière demande de se reconnecter partout ») ;
- le tester sur une **copie** de profil : sessions conservées au passage, puis comportement d'une ancienne version ;
- mettre à jour SECURITY.md §5-6.

### P4 — Signature de l'exécutable

**Pourquoi.** Supprime l'avertissement SmartScreen et permet de vérifier l'éditeur du `.exe`.

**Prérequis hors code** (décision et coût pour l'utilisateur) : un certificat de signature de code (OV ou EV) ou un service de signature (ex. Azure Trusted Signing). **Rien n'est faisable sans.** `@electron/packager` sait signer sous Windows (option `windowsSign`, via `@electron/windows-sign` déjà présent dans `node_modules`). Le secret de signature ne doit **jamais** être commité.

> **Mécanique prête depuis le 28/11/2026** (voir l'avancement en tête de fichier). Seul le certificat manque.

**Options relevées le 28/11/2026** (prix et conditions à revérifier au moment de choisir) :
- **Certum « Open Source Code Signing »** : peu cher, au nom du développeur, réservé aux projets open source (le dépôt est public, sous MIT). La clé est dans le cloud (SimplySign) ou sur une carte, et le certificat apparaît dans le magasin Windows : c'est le mode `OVCR_SIGN_CERT_SHA1`, et l'horodatage est `http://time.certum.pl`.
- **SignPath Foundation** : gratuit pour l'open source, sur dossier, et le certificat est au nom de SignPath Foundation. La signature se fait depuis GitHub Actions. Il faudrait donc construire le `.exe` livré dans la CI, ce qui n'est pas le cas aujourd'hui, et `sign.js` ne couvre pas ce mode.
- **Certificat OV commercial** (Sectigo, DigiCert…) : quelques centaines d'euros par an, clé sur jeton matériel obligatoire depuis 2023. Mode `OVCR_SIGN_CERT_SHA1`.
- **Azure Artifact Signing** (ex-Trusted Signing) : réservé aux particuliers des États-Unis et du Canada. Son client (`/dlib`) n'est pas couvert par `sign.js` : il faudrait l'ajouter.
- Quel que soit le certificat, **l'avertissement SmartScreen ne disparaît pas tout de suite**. Depuis 2024, même un certificat EV ne donne plus de réputation d'emblée : elle se construit avec les téléchargements. Le gain immédiat, c'est un éditeur vérifiable et une signature qui casse à la moindre modification.

**Brancher le certificat** (PowerShell, dans la fenêtre qui lance le build ; rien n'est écrit dans le dépôt) :
1. Certificat du magasin Windows (jeton, SimplySign) : `$env:OVCR_SIGN_CERT_SHA1 = "<empreinte>"`, copiée depuis `certmgr.msc` (les espaces sont acceptés). Ou fichier : `$env:OVCR_SIGN_CERT_FILE = "C:\chemin\hors\du\projet\cert.pfx"` et `$env:OVCR_SIGN_CERT_PASSWORD = "…"`. Un `.pfx` posé dans le dossier du projet est refusé.
2. Facultatif : `$env:OVCR_SIGN_TIMESTAMP_URL` (serveur de l'autorité ; DigiCert par défaut) ; `$env:OVCR_SIGN_SIGNTOOL` pour un `signtool.exe` plus récent (Windows SDK).
3. `npm run dist`. Le journal `[sign]` liste les fichiers signés, et le build échoue (code 1) si un fichier n'est pas signé, pas horodaté ou pas reconnu par Windows. Une variable `OVCR_SIGN_*` mal orthographiée fait aussi échouer le build.
4. Contrôle : `node scripts/sign.js --check` (relecture seule), et Propriétés du `.exe` → « Signatures numériques ».
5. Nouvelle version (`package.json`), tests manuels (premier lancement depuis un zip téléchargé : éditeur affiché par SmartScreen et par l'UAC), zip, puis mise à jour de `DISTRIBUTION-LISEZ-MOI.txt` §2 (« Avertissement Windows au premier lancement »), du README et de SECURITY §6-7.

**Règle** : plus rien ne doit modifier un `.exe` ou une DLL après `sign.js` (ni fuses, ni `resedit`, ni prune). Un nouveau post-traitement se place **avant** lui dans `STEPS` (`scripts/dist.js`, vérifié par `dist.test.js`).

### P5 — Interface en `app://` au lieu de `file://` (moyen terme, à évaluer)

**Pourquoi.** Donner à l'interface une origine propre, et pouvoir désactiver `GrantFileProtocolExtraPrivileges`.

**Ce que ça touche (relevé du code actuel) :**
- `security-policy.js` `isAppIndexUrl()` et `isTrustedSender()` : reconnaissent l'interface par son chemin `file:` ;
- `main.js` : `win.loadFile(INDEX_PATH)` et le contrôle `will-navigate` ;
- `site-permissions.js` : l'origine `file://` reçoit `APP_UI_ALLOW` (presse-papiers, plein écran) ;
- **localStorage** : changer d'origine, c'est changer de stockage. Il faut migrer `prefs_schema`, `ide_w`, `explorer_w` et `collapsed_accounts`. Il faut aussi gérer les clés 1.0.4 (`ai_accounts`, `ai_accounts_backup`), que la migration d'origine lit et que **le retour arrière `--revert-storage-migration` réécrit dans le localStorage de l'origine `file://`** : soit ce retour arrière est conservé et adapté, soit il est abandonné explicitement, avec l'accord de l'utilisateur ;
- `renderer/app.js` `loadMonaco()` : URL calculée depuis `location.href` ;
- la CSP, et les tests (`smoke.js`, `security-policy.test.js`).

**Avis.** Gain réel mais modeste, et risque moyen. À faire **après** P1/P2, ou à reporter.

> **Fait en 1.9.0, première étape** (voir l'avancement en tête de fichier et PROJECT_CONTEXT §13 « Phase 3 — P5 »). Le fuse `GrantFileProtocolExtraPrivileges` reste **actif** : le pont vers l'ancien localStorage `file://` en a besoin.

### P5 bis — Couper `GrantFileProtocolExtraPrivileges` — **fait en 1.10.0** (voir l'avancement en tête de fichier)

**Constat (Electron 45.3.2, app jetable, 28/11/2026).** Fuse coupé : une page `file://` ne se charge plus depuis `app.asar` (`ERR_FILE_NOT_FOUND`) et, même hors de l'archive, n'a plus accès au localStorage (`SecurityError: Access is denied for this document`). Le pont `legacy-storage.js` ne peut donc pas survivre à la coupure (témoin dans `npm run test:fuses`).

**À faire, une fois la 1.9.0 lancée au moins une fois sur chaque profil** (préférences reprises, comptes 1.0.4 migrés) :
- passer `GrantFileProtocolExtraPrivileges` à `false` dans `WANTED` (`scripts/fuses.js`, `test/unit/fuses.test.js`) ;
- retirer le pont (`legacy-storage.js`, `legacy-bridge/`, canaux `storage:legacy-*`, `importLegacyPrefs`), le retour arrière `--revert-storage-migration` et la migration depuis la 1.0.4 (une 1.0.4 devra passer d'abord par la 1.9.0) ; le dire dans `DISTRIBUTION-LISEZ-MOI.txt` ;
- adapter les scénarios `legacy-bridge.js`, `upgrade-1.8.js`, `storage-revert.js`, `storage-versions.js` (legacy) et le témoin de `test:fuses` (qui deviendra la vérification normale).

> Écart au plan : au lieu de seulement documenter qu'une 1.0.4 doit passer par la 1.9.0, la 1.10.0 **repère** un tel profil (`legacy-trace.js`) et bloque les écritures, qui empêcheraient sinon la 1.9.0 de le migrer (décision de l'utilisateur). `storage-versions.js` (legacy) teste désormais ce blocage.

**Gain.** Défense en profondeur : plus de `fetch` en `file://`, plus de service workers ni d'accès universel entre cadres `file://`. Ne sert que si une page `file://` arrivait à se charger, ce que la navigation bloquée et la liste des sites empêchent déjà.

### P6 — Découpage progressif de `renderer/app.js`

**Constat.** 1 653 lignes ; une seule fonction `initApp()` qui contient 58 fonctions et méthodes `window.*` ; état partagé par fermeture (`accounts`, `storageWritable`, `layoutMode`, etc.).

**Approche proposée** (sans bundler, scripts classiques chargés dans l'ordre par `index.html`) :
- un espace de noms unique `window.OVCR` (état + services), créé par le premier script ;
- un module par lot, **un lot à la fois**, chacun suivi de toute la batterie de tests. Ordre suggéré : `diagnostics-ui` → `editor` (Monaco + secours + fichiers) → `panes` (`mountService`, `closePane`, hors ligne) → `accounts-ui` (rendu, modales, cooldowns) → `storage-ui` (chargement, mode protégé, récupération, bandeaux) → `app.js` réduit au démarrage ;
- mettre à jour la liste des globales de `eslint.config.js` à chaque lot ;
- **interdit** : changer un comportement dans le même lot qu'un déplacement de code.

**Risque.** Ordre de chargement et variables partagées. Le filet, ce sont les 10 scénarios d'intégration, à compléter si une zone n'est pas couverte (l'éditeur Monaco ne l'est presque pas : ajouter un scénario « ouvrir un dossier temporaire, éditer, Ctrl+S » **avant** de déplacer ce code).

### P7 — Export / import des comptes (fonctionnalité)

> **Fait en 1.8.0** (voir l'avancement en tête de fichier et PROJECT_CONTEXT §13 « Phase 3 — P7 »).

**Existant.** `exportAccountsJSON()` / `importAccountsJSON()` dans `renderer/app.js` (fondations, aucune interface).

**Conception proposée.**
- l'interface ne choisit jamais de chemin : nouveaux canaux `accounts:export` / `accounts:import` dans le main, avec les boîtes « Enregistrer sous » / « Ouvrir » du main (même principe que `files:select-folder`) ;
- le fichier exporté contient noms, e-mails, profils et cooldowns : **en clair**, le dire à l'utilisateur. Option à proposer : export chiffré, mais alors relisible seulement sur ce compte Windows (safeStorage), ce qui limite l'intérêt ;
- l'export ne contient **jamais** de cookies ni de sessions (on ne touche pas à `Partitions/`) ;
- import : validation stricte par `sanitizeList` du main ; collisions d'id et de **profil** (même profil = même session) gérées explicitement (fusion, remplacement ou ignorer, au choix de l'utilisateur) ; sauvegarde automatique (`backups/`) avant d'appliquer ; respect du mode protégé (`ensureWritable`).

**Tests.** Unitaires (validation, collisions), intégration (aller-retour export → import sur un profil temporaire). Les boîtes de dialogue se simulent comme dans `test/helpers/fake-electron.js`.

### P8 — Restes de l'audit phase 2 et dette technique

> **Fait en 1.6.0**, sauf les deux tests restés manuels et les dépendances publiées depuis moins de deux semaines (voir l'avancement en tête de fichier).

- **F4** : `shell.openExternal` sans limite de fréquence pour les liens hors liste ouverts par un site autorisé (`main.js`, `popupHandler`). Proposer une limite (ex. 5 par minute et par webview) avec trace dans le journal.
- **F5** : les popups OAuth restent ouvertes quand leur webview est remplacée ou fermée. Les fermer avec la webview parente (suivre `opener` dans `web-contents-created`).
- **F6** : la version est écrite deux fois (`"version"` et `--app-version=` dans le script `dist`). Attention : `npm run` passe par **cmd.exe** sous Windows, donc `$npm_package_version` ne marche pas. Solution robuste : un petit script Node de build qui lit `package.json`.
- **Tests manquants** (aujourd'hui manuels) : écran « ne répond plus » (`unresponsive` se déclenche après un long délai), boîte de dialogue d'une popup OAuth en échec (boîte native), vraie coupure réseau. À automatiser si un moyen fiable existe ; sinon, les garder dans `TESTS-MANUELS.md`.
- **Dépendances de dev** : `npm audit` signale `undici` (high), `@electron/asar`, `glob`, `minimatch` (moderate), via `@electron/packager` 20.3.0, et `eslint` (moderate, corrigé en 10.16.0). Rien n'est embarqué dans le `.exe`, mais les mettre à jour reste souhaitable (respecter la règle des deux semaines). Rappel : `npm audit --omit=dev` **ne voit pas Electron** (dépendance de dev mais embarqué) : toujours lancer `npm audit` complet.

### P9 — Intégration continue (optionnel) — **fait le 28/11/2026** (voir l'avancement en tête)

GitHub Actions sur `windows-latest` : `npm ci`, `npm run lint`, `npm test`, `npm run test:electron` à chaque push. Aucun secret n'est nécessaire (les tests n'utilisent ni réseau ni compte). À valider par l'utilisateur, car c'est une configuration persistante du dépôt.

Entretien : les actions sont épinglées par empreinte de commit. Pour les monter, prendre une version publiée depuis au moins deux semaines, relever son empreinte (`gh api repos/actions/checkout/commits/<tag> --jq .sha`) et mettre à jour l'empreinte et le commentaire `# vX.Y.Z` dans `ci.yml`. `test/unit/ci.test.js` refuse une action non épinglée, une permission en écriture ou un secret.

### Idées fonctionnelles (non prioritaires, PROJECT_CONTEXT §12)

Réorganiser les comptes par glisser-déposer, groupes, bouton de déconnexion d'un profil, raccourcis clavier entre comptes, notification à la fin d'un cooldown. Une notification devrait respecter le système d'autorisations, l'interface locale n'ayant pas `notifications` dans `APP_UI_ALLOW`.

---

## 4. Décisions à demander à l'utilisateur en début de phase

1. **Electron** : monter en 45.x maintenant (recommandé, fin de support de la 43 attendue mi-décembre) ?
2. **Fuses** : appliquer le jeu proposé (P2) ?
3. **Cookies chiffrés** (P3) : oui ou non, en connaissance de cause (retour arrière = reconnexion partout) ?
4. **Signature** (P4) : un certificat ou un service est-il disponible ou envisagé ?
5. **`app://`** (P5) : faire, reporter ou abandonner ? Si on le fait : garder ou abandonner le retour arrière vers la 1.0.4 ?
6. **Découpage** (P6) : d'accord pour un module par lot ?
7. **Export/import** (P7) : export en clair (avec avertissement), chiffré, ou les deux ?
8. **CI** (P9) et **release GitHub** pour les zips : oui ou non ?

Ordre recommandé si tout est accepté : **P1 → P2 (+P3 si oui) → P8 → P6 → P7 → P5 → P9**, et P4 dès qu'un certificat existe.

---

## 5. Méthode et liste de contrôle

**Pour chaque lot :**
1. Annoncer le périmètre exact du lot (fichiers, comportement attendu).
2. Écrire ou compléter les tests **avant** ou **avec** le changement.
3. `npm run lint` → `npm test` → `npm run test:electron` (et `npm run test:perf` si un panneau ou une boucle est touché).
4. Relire le diff ; vérifier qu'aucune règle de la phase 1 n'est assouplie (`test/unit/security-policy.test.js`, `test/integration/smoke.js`).
5. Pour tout changement visuel : une capture du rendu réel (`win.webContents.capturePage()` dans un scénario jetable, dans un dossier temporaire).

**Avant une livraison :**
- mettre à jour la version (`package.json` : `"version"` seulement, depuis F6 en 1.6.0) ;
- `npm run dist`, puis vérifier le contenu de `app.asar` : pas de `test/`, `eslint.config.js`, `*.md` internes ni `PHASE-3.md` ;
- tests manuels par l'utilisateur (`TESTS-MANUELS.md`, à compléter avec les nouveautés) sur une **sauvegarde** de son profil ;
- zip :
  ```powershell
  Compress-Archive -LiteralPath "dist\[OVCR] AI Manager-win32-x64" -DestinationPath "dist\OVCR-AI-Manager-<version>.zip" -CompressionLevel Optimal
  ```
- mettre à jour PROJECT_CONTEXT, SECURITY, README et DISTRIBUTION-LISEZ-MOI ;
- commit, puis push **seulement avec l'accord de l'utilisateur**.

---

## 6. Pièges connus (appris en phase 2)

- **Shell Bash de cet environnement** : les antislashs des heredocs et des chaînes passées à `eval` / `node -e` sont réinterprétés. Pour tout script non trivial, l'écrire dans un fichier avec l'outil d'écriture, puis l'exécuter.
- **Build de test** : un `eval "npx electron-packager …"` lancé depuis Bash **n'applique pas** les motifs `--ignore`. Depuis la 1.6.0, `npm run dist` passe lui-même par l'API JS (`scripts/dist.js`). Pour un build de test hors de `dist/`, reprendre `require('./scripts/dist').packagerOptions(pkg)` en changeant `out`, et exclure `dist/` à la main.
- **Profil neuf et `Local State`** : Chromium n'écrit la clé de chiffrement qu'environ 10 s après sa création (ou à la fermeture normale). Les scénarios d'intégration démarrent avec un `Local State` copié par `run.js` (profil déjà utilisé) ; un scénario qui veut un profil neuf passe `freshProfile: true`.
- `@electron/asar` n'est pas installé à la racine : il est sous `node_modules/@electron/packager/node_modules/@electron/asar`.
- **Tests de webview hors réseau** : `session.protocol.handle('https', …)` sert des pages factices. `Response.error()` produit un vrai `did-fail-load` (code -2), alors qu'**une requête annulée par `webRequest` n'en produit aucun**. Ne pas retirer le faux serveur pendant un test : la requête partirait vers le vrai service.
- **Instance unique** : le verrou porte sur le dossier `userData`. Les tests (dossier temporaire) peuvent donc tourner pendant que l'app réelle est ouverte, et inversement.
- `npm audit --omit=dev` ignore Electron (voir P8).
- Tests unitaires de dates : `process.env.TZ = 'Europe/Paris'` en tête de fichier (Node relit `TZ` à chaque affectation, y compris sous Windows).
- **Version affichée** : `app.getVersion()` renvoie la version d'Electron quand l'app est lancée par un autre point d'entrée (tests). Le main lit donc `package.json` (`APP_VERSION`).
