# Audit OVCR AI Manager — trace de progression

Mission : audit approfondi et stratégie d'évolution (6 livrables). Aucun fichier
source modifié. Ce fichier sert de point de reprise entre les sessions.

| Phase | État | Date |
|---|---|---|
| 1. Exploration | **faite** | 01/12/2026 |
| 2. Vérification | à faire | |
| 3. Réflexion | à faire | |
| 4. Comparaison des scénarios | à faire | |
| 5. Documentation (6 livrables) | à faire | |
| 6. Synthèse | à faire | |

---

## Phase 1 — Exploration (01/12/2026)

Base : `main` à 67ea8b6 (version 1.13.0), 114 fichiers suivis, 61 commits,
dépôt `github.com/Xonoth/ovcr-ai-manager`.

### Vérifications lancées (sans rien modifier)

- `npm test` : **233 tests unitaires, 233 réussis** (1,07 s).
- `npm run lint` (ESLint 10.14) : **aucune erreur**.
- `npm ls` / `npm outdated` : electron 45.3.2 (45.5.0 publiée), monaco-editor
  0.45.0 (0.58.0 publiée), eslint 10.14 (10.16), @electron/packager 20.3.0 (20.3.1).
- **Non lancés** : `test:electron`, `test:perf`, `test:fuses`, `test:cookies`,
  `test:sign` (ils ouvrent des fenêtres Electron ; à décider avec l'utilisateur).

### Fichiers lus en entier

`main.js`, `accounts-store.js`, `security-policy.js`, `browser-identity.js`,
`browser-identity-preload.js`, `app-preload.js`, `site-permissions.js`,
`file-access.js`, `renderer/core.js`, `renderer/app.js`, `renderer/panes.js`,
`renderer/accounts-ui.js`, `renderer/services-ui.js`, `renderer/cooldowns.js`,
`renderer/palette.js`, `renderer/shortcuts.js`, `README.md`.
Parcourus : `index.html`, `app-protocol.js`, `accounts-transfer.js`,
`cooldown-rules-store.js`, `diagnostics.js`, `renderer/storage-ui.js`,
`renderer/editor.js`, `renderer/layout.js`, `renderer/diagnostics-ui.js`,
`.github/workflows/ci.yml`, sommaires de `SECURITY.md`, `PROJECT_CONTEXT.md`,
`TESTS-MANUELS.md`, `PHASE-3.md`.
Pas encore lus en détail : `renderer/cooldown-rules-ui.js`,
`renderer/transfer-ui.js`, `renderer/pane-errors.js`, `app-menu.js`,
`atomic-file.js`, `legacy-trace.js`, `scripts/*`, tests d'intégration.

### Architecture constatée

- **Electron 45.3.2** (Chromium 156), JavaScript sans framework, sans bundler,
  sans TypeScript. Environ 6 000 lignes de code applicatif, 6 100 lignes de tests.
- **Processus principal** (racine) : `main.js` (fenêtre, durcissement, IPC),
  `accounts-store.js` (comptes chiffrés DPAPI, schéma versionné, sauvegardes),
  `accounts-transfer.js` (export/import, fonctions pures),
  `cooldown-rules-store.js`, `site-permissions.js`, `browser-identity.js`,
  `file-access.js`, `diagnostics.js`, `app-protocol.js` (`app://ovcr`),
  `app-menu.js`, `security-policy.js`, `atomic-file.js`, `legacy-trace.js`.
- **Interface** : `index.html` + 15 scripts classiques dans `renderer/` qui
  partagent l'espace de noms `window.OVCR` ; fonctions de boutons en globales
  `window.*` ; rendu par `innerHTML` complet de la liste à chaque changement.
- **Pont** : `app-preload.js` expose `window.ovcr` (liste fermée de canaux) ;
  `main.js` vérifie l'expéditeur de chaque appel (`isTrustedSender`).

### Données sur le disque (`%APPDATA%\ai-manager`)

| Donnée | Fichier | Protection |
|---|---|---|
| Comptes (nom, e-mail, profil, couleur, services, échéances) | `accounts.json` + `.bak` + `backups/` | chiffré DPAPI (safeStorage) |
| Règles de cooldown modifiées | `cooldown-rules.json` + `.bak` | en clair (non sensible) |
| Autorisations des sites | `site-permissions.json` | en clair |
| Sessions des services (cookies, stockage) | `Partitions/<profil>/` | cookies chiffrés par fuse depuis 1.5.0 |
| Préférences d'affichage | localStorage de `app://ovcr` | en clair (non sensible) |
| Journal | `logs/ovcr*.log` | expurgé (e-mails, URL, nom Windows) |

### Constats fonctionnels principaux

1. **14 services codés en dur** (`renderer/app.js`, tableau `SERVICES`).
   Ajouter un service touche au moins 5 endroits : `renderer/app.js`,
   `assets/app.css`, `renderer/diagnostics-ui.js` (`SERVICE_INFO`),
   `renderer/cooldowns.js` (`SERVICE_DEFAULTS`), `security-policy.js`
   (`ALLOWED_POPUP_HOSTS`), plus `SECURITY.md` et un test. Pas de registre
   central, pas de plugin.
2. **Un compte = un profil = une partition Chromium** partagée par les 14
   services. Chaque compte reçoit d'office **tous** les services
   (`migrateOldAccounts`, `renderer/storage-ui.js`) ; impossible de dire « ce
   compte n'a que Gemini ». « Masquer un service » est global.
3. **Deux panneaux au maximum** (`renderer/panes.js`). Ouvrir un service détruit
   la webview du panneau visé (`pane.innerHTML = ''`) : pas d'onglets, pas de
   service gardé en arrière-plan. Économe en mémoire, mais limite le travail
   sur plusieurs IA à la fois.
4. **Cooldowns 100 % manuels** et honnêtes (`renderer/cooldowns.js`) : l'app ne
   lit aucun quota et le dit partout. Règles par service (durée, quotidienne,
   hebdomadaire, mensuelle, fuseau). Pas de notification de fin, pas
   d'historique, pas de statistiques d'usage.
5. **Aucune notion d'état de connexion** (connecté / à reconnecter). Pas de
   déconnexion d'un profil ; supprimer un compte laisse sa session dans
   `Partitions/` (le dialogue le dit).
6. Organisation des comptes : pas d'ordre choisi, pas de groupes, d'étiquettes
   ni de notes ; recherche via la palette Ctrl+K seulement (bonne qualité).
7. Export/import JSON en clair (sans cookies), robuste et bien validé.
8. Éditeur Monaco + explorateur (liste à plat, sans sous-dossiers) : hors du
   cœur de mission ; Monaco en 0.45 (0.58 disponible).
9. Erreurs de panneau très soignées (`renderer/pane-errors.js`), diagnostic
   local expurgé.

### Constats de sécurité principaux

- Socle **solide** : sandbox partout, `contextIsolation`, CSP stricte sans
  script inline, IPC à expéditeur vérifié, préférences des webviews imposées,
  liste blanche d'hôtes, fuses Electron, DPAPI, autorisations des sites
  demandées à l'utilisateur, écritures atomiques.
- **Point à trancher (conformité)** : `browser-identity.js` +
  `browser-identity-preload.js` font passer les webviews pour **Firefox** sur
  les pages Google (UA, suppression de `navigator.userAgentData` et
  `window.chrome`) afin d'éviter le refus de Google pour les navigateurs
  embarqués (`disallowed_useragent`). C'est un contournement d'un mécanisme de
  sécurité d'un fournisseur : en tension avec la règle « aucun contournement »
  de la mission. Fragile aussi (à revalider à chaque montée de Chromium).
- Limites déjà documentées (`SECURITY.md` §6) : `.exe` non signé,
  `app.asar.unpacked` non couvert par l'intégrité, `style-src 'unsafe-inline'`,
  confiance aux sous-domaines de la liste blanche.

### Tests et qualité

- 233 tests unitaires (Node), ~27 scénarios d'intégration en vrai Electron avec
  pages factices, tests du binaire (fuses, cookies, signature), CI GitHub
  Actions sous Windows. Tests manuels 1.13.0 et 1.11.0 **non validés**
  (`TESTS-MANUELS.md`).

### Documentation

Abondante et à jour (README, SECURITY, PROJECT_CONTEXT 684 lignes,
TESTS-MANUELS), mais : tout en français, pas de `CONTRIBUTING.md`, pas de
modèles d'issues, pas de captures d'écran, pas de feuille de route publique.

### Questions ouvertes pour la phase 2

- **Conditions d'utilisation et multi-comptes** : plusieurs fournisseurs
  interdisent peut-être la création de comptes multiples pour dépasser les
  limites gratuites. À vérifier service par service (sources officielles) :
  c'est central pour la philosophie du projet.
- Position officielle de Google sur la connexion depuis un navigateur embarqué.
- Mémoire réelle d'un panneau sur un vrai service (non mesurée ; `test:perf`
  utilise des pages factices).
- Lancer les tests d'intégration (fenêtres sans focus) : accord de l'utilisateur.
- Fichiers non encore lus en détail (liste ci-dessus).
