# Sécurité — [OVCR] AI Manager

État après la **phase 1 « Sécurité et fondations »**, la **phase 2 « Fiabilité et robustesse »** et le début de la **phase 3** (Electron 45 en 1.3.0, fuses en 1.4.0, cookies chiffrés en 1.5.0, restes de l'audit en 1.6.0, interface en `app://` en 1.9.0, fuse `GrantFileProtocolExtraPrivileges` coupé en 1.10.0, 5 services ajoutés en 1.11.0 avec leurs domaines justifiés au §3, cooldowns par service en 1.12.0 (§5), refonte de l'interface en 1.13.0 avec un canal à sens unique pour le menu de l'application (§2) ; novembre 2026). Ce document décrit le modèle de sécurité, ce qui est protégé, et surtout ce qui **ne l'est pas**. La phase 2 n'a assoupli **aucune** règle de la phase 1 : elle est vérifiée par des tests automatisés (`test/unit/security-policy.test.js`, `test/integration/smoke.js`).

## 1. Modèle : qui a le droit de faire quoi

| Contexte | Contenu | Node.js | Sandbox | Accès au disque / comptes |
|---|---|---|---|---|
| Processus principal (`main.js` + modules) | code de l'app | oui | — | oui, **seul** à y toucher |
| Fenêtre hôte (`app://ovcr/index.html` + `renderer/*.js`) | interface locale | **non** | oui | uniquement via `window.ovcr` (preload), validé par le main |
| `<webview>` des services IA | sites distants | non | oui | aucun |
| Popups OAuth | sites distants | non | oui | aucun |

`app.enableSandbox()` impose la sandbox Chromium à **tous** les processus de rendu.

## 2. Fenêtre hôte

- `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`, `webSecurity: true`.
- **Preload `app-preload.js`** : expose `window.ovcr` avec une liste **fermée** de méthodes (une par opération). Jamais `ipcRenderer`, `require`, `process`, ni fonction « envoyer sur n'importe quel canal ».
- **Chaque canal IPC vérifie l'expéditeur** (`isTrustedSender`, règle pure dans `security-policy.js`) : il faut être le cadre principal de la fenêtre hôte, chargé depuis **exactement** `app://ovcr/index.html` (depuis la 1.9.0). Une autre fenêtre, une webview, une popup ou la même page ouverte en `file://` — même avec un preload qui aurait `ipcRenderer` — est refusée.
- **Protocole `app://`** (depuis la 1.9.0, `app-protocol.js`) : l'interface a son **origine propre** (`app://ovcr`) au lieu de `file://`, partagée jusque-là avec n'importe quel fichier local (même localStorage, et `'self'` de la CSP couvrant en pratique tout `file://`). Le gestionnaire n'existe que sur la session de la fenêtre principale (les webviews ne le voient pas), n'accepte que GET et ne sert que la liste `ALLOWED` (`index.html`, `renderer/*.js`, `assets/icons.js`, `assets/app.css` (1.13.0), polices, Monaco `min/vs`) : `main.js`, les preloads, le stockage, `package.json` répondent 404. Chemins décodés vérifiés, en-têtes `nosniff` et `no-store`. Privilèges du schéma : `standard`, `secure`, `supportFetchAPI` (worker de Monaco) ; ni CORS, ni service workers, ni contournement de la CSP.
- Canaux ajoutés en phase 2, avec la même vérification :
  - `services:open-in-browser(url)` : n'ouvre dans le navigateur système qu'une URL **https** d'un domaine de `ALLOWED_POPUP_HOSTS` (refus et trace sinon) ;
  - `diag:report(payload)` : objet validé, textes tronqués (2 000 / 4 000 caractères), niveau « fatal » interdit, **60 rapports par minute** au plus ; tout est expurgé avant écriture ;
  - `diag:get()` : lecture seule (versions, état du stockage sans contenu, mémoire, derniers événements expurgés) ;
  - `diag:open-logs()` : aucun paramètre, ouvre le dossier **fixe** `userData/logs`.
- Une erreur imprévue dans un canal est journalisée côté main ; l'interface ne reçoit qu'un message générique (`Erreur interne (<canal>)`), sans pile ni détail interne.
- **Menu de l'application (1.13.0, `app-menu.js`)** : remplace le menu par défaut d'Electron (dont le `Ctrl+R` rechargeait toute l'interface). Barre masquée (`autoHideMenuBar`, Alt l'affiche). Une entrée du menu envoie à l'interface le **nom** d'une commande par `ui:command`, canal à **sens unique** du main vers la seule fenêtre principale (`webContents.send`) : l'interface n'envoie rien par ce canal et le main n'y écoute rien. Les noms viennent d'une **liste fermée** (`UI_COMMANDS`, 17 noms : palette, vues, recharger le panneau, fenêtres de l'interface…), sans paramètre ; le main refuse un nom inconnu, le preload (`window.ovcr.ui.onCommand`, un seul abonné) filtre de nouveau et ne transmet que le nom, jamais l'objet événement d'IPC. Une commande n'ouvre que ce qu'un bouton de l'interface ouvre déjà (aucun nouvel accès au disque, aux comptes ou au réseau). Liste recopiée dans le preload (sandboxé, il ne peut pas charger `app-menu.js`) : `test/unit/app-menu.test.js` vérifie l'égalité. Les entrées standard gardées du menu d'Electron (édition, zoom, plein écran, outils de développement de l'interface, recharger l'interface par `Ctrl+Maj+R`) ne changent rien au modèle.
- **Instance unique** (`app.requestSingleInstanceLock()`, sur le dossier de données) : deux instances n'écrivent jamais les mêmes fichiers en parallèle.
- Navigation : la fenêtre hôte ne peut charger que `app://ovcr/index.html` (un retour vers l'ancienne adresse `file://` est bloqué) ; elle ne peut ouvrir aucune fenêtre.
- Autorisations (position, micro, caméra, notifications…) : l'interface n'a que le presse-papiers (éditeur) et le plein écran.

### Content Security Policy

Posée par `<meta>` dans `index.html`, elle ne concerne **que l'interface** — chaque webview garde la CSP envoyée par son propre site.

```
default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline';
font-src 'self'; img-src 'self' data:; connect-src 'self'; worker-src 'self';
frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'
```

- **Aucun script inline, aucun `eval`** : tout le JS est dans des fichiers (`assets/icons.js`, `renderer/*.js`, Monaco), les boutons statiques passent par `data-cmd` au lieu de `onclick`.
- `style-src 'unsafe-inline'` est conservé : attributs `style=""` de l'interface et balises `<style>` injectées par Monaco. Cela n'exécute aucun code.
- `'self'` = `app://ovcr` depuis la 1.9.0. Aucune connexion réseau depuis l'interface (`connect-src 'self'` : seuls les fichiers de l'app, testé) ; les `<webview>` ne sont pas des iframes et ne dépendent pas de `frame-src`.
- Monaco tourne sans `unsafe-eval`, avec ses web workers (`worker-src 'self'`).

### Binaire packagé : fuses Electron (depuis la 1.4.0)

Les fuses sont des octets écrits dans le `.exe` lui-même, lus par Electron avant tout code JS. `npm run dist` les applique (`scripts/fuses.js`, une seule source), les **relit** et échoue si l'état obtenu diffère ou si l'empreinte d'`app.asar` manque dans le `.exe`. Ils ne concernent que le binaire de `dist/` : `npm start` et les tests utilisent l'Electron de `node_modules`, jamais modifié.

| Fuse | État | Effet |
|---|---|---|
| `RunAsNode` | désactivé | `ELECTRON_RUN_AS_NODE=1` ne transforme plus le `.exe` en Node.js : l'app démarre normalement. |
| `EnableNodeOptionsEnvironmentVariable` | désactivé | `NODE_OPTIONS` ignoré. (Electron refusait déjà `--require` dans une app packagée, mais d'autres options passaient.) |
| `EnableNodeCliInspectArguments` | désactivé | `--inspect` / `--inspect-brk` ignorés : pas de débogueur attachable au `.exe`. |
| `EnableEmbeddedAsarIntegrityValidation` | activé | Refus de démarrer si l'en-tête d'`app.asar` ne correspond plus à l'empreinte inscrite dans le `.exe` (ressource `ELECTRONASAR`, écrite par `@electron/packager`), refus de lire un fichier de l'archive dont le contenu a changé. |
| `OnlyLoadAppFromAsar` | activé | Un dossier `resources/app` posé à côté n'est pas chargé. |
| `GrantFileProtocolExtraPrivileges` | **désactivé** depuis la 1.10.0 | Une page `file://` ne lit plus rien dans `app.asar` et n'a plus de localStorage (`SecurityError`), de `fetch` en `file://`, de service workers ni d'accès universel entre cadres `file://`. L'interface est en `app://` depuis la 1.9.0 ; le pont vers l'ancien localStorage `file://` est retiré (§5). |
| `EnableCookieEncryption` | **activé** depuis la 1.5.0 | Les cookies des sessions sont chiffrés sur le disque. Décision de l'utilisateur, **irréversible** : voir §5 « Cookies chiffrés ». |
| `LoadBrowserProcessSpecificV8Snapshot`, `WasmTrapHandlers` | défauts d'Electron | Écrits explicitement : chaque fuse est décidé (une future version d'Electron qui en ajoute un fait échouer le build). |

Vérifié par `npm run test:fuses` sur une app **jetable** construite comme la vraie, avec le même Electron et le même jeu de fuses : chaque contournement est d'abord constaté **sans** fuses (témoin), puis refusé **avec**. L'app jetable vérifie aussi que l'interface `app://` charge toujours un worker et ses textes depuis `app.asar.unpacked`, comme Monaco, et qu'un vrai profil 1.0.4 écrit en `file://` (binaire témoin, fuse actif) est bien repéré par la 1.10.0. Le vrai `.exe` n'est jamais lancé par les tests (il utiliserait le vrai profil).

## 3. Webviews et popups

À chaque création de `<webview>` (`will-attach-webview`), le main **impose** `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`, `webSecurity: true`, supprime tout preload demandé par la page, et refuse la webview si :

- son adresse n'est pas en `https://` vers un domaine de `ALLOWED_POPUP_HOSTS` ;
- elle n'a pas de partition `persist:<profil>` (sinon elle partagerait la session de l'interface).

Seul le preload d'identité navigateur (`browser-identity-preload.js`, enregistré sur la session) s'exécute dans les sites.

### Liste blanche `ALLOWED_POPUP_HOSTS` (`security-policy.js`)

Une entrée autorise le domaine **et tous ses sous-domaines**. Elle sert à trois choses : l'adresse de départ d'une webview, l'ouverture d'une popup dans l'app (sinon : navigateur système) et « Ouvrir dans le navigateur ». Les **navigations à l'intérieur** d'un panneau ou d'une popup déjà ouverts ne sont pas filtrées : une connexion qui redirige la page elle-même (Google OAuth de DeepSeek ou de Qwen) n'a besoin que du domaine de départ. Un domaine ne s'ajoute que si un besoin est constaté (adresse du service, ou popup de connexion), et chacun est testé (`test/unit/security-policy.test.js` : acceptés, imitations refusées).

Domaines ajoutés en **1.11.0** (relevés le 28/11/2026 sur les pages publiques et dans le code des pages de connexion, sans se connecter) :

| Entrée | Service | Pourquoi |
|---|---|---|
| *(aucune)* | Google AI Studio | `aistudio.google.com` et la connexion `accounts.google.com` sont déjà couverts par `google.com`. Comme Gemini, la page reçoit l'identité Firefox de `browser-identity.js`. |
| `chat.qwen.ai` | Qwen | Adresse du chat (`qwen.ai` seul est la vitrine). Connexion par e-mail dans la page ; Google, GitHub et Apple passent par `auth.qwen.ai` en **navigation dans le panneau** (`window.location.href`), donc sans popup : ni `qwen.ai` ni `auth.qwen.ai` n'ont été ajoutés. |
| `chat.deepseek.com` | DeepSeek | Adresse du chat. Google : navigation dans le panneau (`/oauth/google/authorize`) ; Apple : popup vers `appleid.apple.com` (déjà présent). Les pages de conditions (`cdn.deepseek.com`) s'ouvrent dans le navigateur système. |
| `ideogram.ai` | Ideogram | Adresse de l'app (`/create`). Connexion Firebase : Google par `ideogram.ai/__/auth/handler`. |
| `ideogram-prod.firebaseapp.com` | Ideogram | Popups Firebase pour Apple, Microsoft et SSO (`authDomain` de ce projet). **Hôte exact** : `firebaseapp.com` entier autoriserait toute application Firebase, que n'importe qui peut créer. |
| `elevenlabs.io` | ElevenLabs | Adresse de l'app (`/app`) et domaine de connexion Firebase (`authDomain: elevenlabs.io`, y compris `*.residency.elevenlabs.io`) : popups Google, Apple et SSO. |

Non ajoutés, faute de besoin constaté : `qwen.ai`, `auth.qwen.ai`, `deepseek.com`, `firebaseapp.com`, les domaines de mesure d'audience ou de CDN chargés par ces sites (sous-ressources, non concernées par la liste).

Popups : seules les origines de `ALLOWED_POPUP_HOSTS` ouvrent une fenêtre (sandboxée, même session que la webview) ; un autre lien web part dans le navigateur système, **au plus 5 par minute et par page** depuis la 1.6.0 (au-delà, le lien est ignoré et une ligne est écrite dans le journal) ; les autres schémas sont refusés. Le filtre s'applique aussi aux popups ouvertes **depuis** une popup. Une popup est **fermée avec sa page d'origine** (panneau fermé ou changé de service, depuis la 1.6.0) : elle ne reste pas ouverte sans personne à qui répondre. Aucune webview ne peut en imbriquer une autre.

## 4. Fichiers (explorateur + éditeur) — `file-access.js`

Aucune validation côté renderer n'est considérée comme suffisante ; tout est contrôlé dans le main :

- un dossier n'est accessible qu'après avoir été choisi dans la boîte « Choisir un dossier » (**racines autorisées**, pour la session) ;
- chemin : chaîne absolue, sans octet nul, hors espaces de noms `\\?\` / `\\.\`, normalisé (`path.resolve`), puis **résolu** (`realpath`, liens symboliques et jonctions suivis) et obligatoirement **dans** une racine autorisée → `..\`, chemins absolus extérieurs, liens qui sortent : refusés ;
- lecture : fichier régulier, **20 Mo max**, binaires refusés (octet nul), fichiers non UTF-8 ouverts **en lecture seule** (les réenregistrer les abîmerait) ;
- écriture : uniquement un fichier **ouvert au préalable** dans l'éditeur → impossible de créer ou d'écraser un fichier arbitraire ; 20 Mo max.

Pas de liste blanche d'extensions : l'éditeur sert à du code de toute sorte (`.lua`, `.py`, `.gitignore`…) ; la règle « seulement un fichier ouvert, dans le dossier choisi » est plus protectrice qu'un filtre par extension.

## 5. Données locales

| Donnée | Emplacement | Protection |
|---|---|---|
| Comptes (noms, e-mails, profils, cooldowns : échéances et, depuis la 1.12.0, moments des marquages) | `%APPDATA%\ai-manager\accounts.json` (+ `.bak`) | **chiffré** `safeStorage` (DPAPI : lisible seulement par ce compte Windows). Profil **neuf** : en clair quelques secondes, le temps que Chromium écrive la clé sur le disque (voir ci-dessous) |
| Sauvegardes (`pre-migration-*`, `pre-schema-*`, `bak-preserved-*`, `pre-import-*`) | `%APPDATA%\ai-manager\backups\` | copies d'enveloppes : chiffrées de même ; jamais supprimées par l'app |
| Règles de cooldown choisies par l'utilisateur (1.12.0) | `%APPDATA%\ai-manager\cooldown-rules.json` (+ `.bak` ; copie `backups\pre-import-<date>.cooldown-rules.json` avant un import qui les remplace) | en clair (une durée ou une heure par service : rien de personnel) ; validées par le main |
| Autorisations des sites | `%APPDATA%\ai-manager\site-permissions.json` | en clair (origines + oui/non : rien de personnel) |
| Préférences d'affichage (largeurs, comptes dépliés, et depuis la 1.13.0 favoris, services masqués, onglet de la barre) | `localStorage` de `app://ovcr` (depuis la 1.9.0 ; l'ancienne copie de l'origine `file://` est laissée sur le disque, plus lue depuis la 1.10.0) | en clair (non sensibles) |
| Journal de diagnostic | `%APPDATA%\ai-manager\logs\ovcr*.log` (3 × 1 Mo max) | en clair, **expurgé** : e-mails masqués, URL réduites à l'hôte (pas de jeton OAuth), nom du compte Windows retiré des chemins ; ne contient que des identifiants techniques (id de compte, hôte, code d'erreur). Rien n'est envoyé : l'utilisateur copie le diagnostic s'il veut le partager. |
| **Cookies / sessions des services IA** | `%APPDATA%\ai-manager\Partitions\<profil>\Network\Cookies` | **chiffrés** depuis la 1.5.0 (fuse `EnableCookieEncryption`, même DPAPI et même clé que `safeStorage`), **sauf** les cookies écrits en clair par une version antérieure et pas encore réécrits — voir ci-dessous |

### Premier enregistrement d'un profil neuf (depuis la 1.6.0)

La clé de `safeStorage` est rangée dans `Local State`, que Chromium n'écrit qu'**environ 10 s** après l'avoir créée. Jusqu'à la 1.5.0, un arrêt brutal dans cet intervalle (plantage, coupure de courant, fin de tâche) rendait les premiers comptes **indéchiffrables**. Depuis la 1.6.0, l'app crée la clé dès le démarrage et, tant qu'elle n'est pas sur le disque, écrit les comptes **en clair** ; elle les rechiffre (avec `.bak` et `backups/`) dès que la clé y est. Ne concerne qu'un profil neuf : premier lancement (ou, jusqu'en 1.9.0, migration depuis la 1.0.4). Le contenu en clair a pu rester dans les secteurs libres du disque, comme pour toute réécriture de fichier.

### Cookies chiffrés (depuis la 1.5.0)

Mesuré avec Electron 45.3.2 sur une app jetable (`npm run test:cookies`, 17 vérifications) :

- **Mise à jour sans perte** : la 1.5.0 relit tous les cookies écrits en clair par une version antérieure. Aucune reconnexion n'est nécessaire.
- **Chiffrement au fil de l'eau** : un cookie nouveau ou réécrit par un service est enregistré chiffré (préfixe `v10`, AES-GCM, clé protégée par DPAPI dans `Local State`). L'ancienne valeur en clair disparaît des fichiers (`Cookies` et `Cookies-journal`).
- **Ce qui reste en clair** : Chromium ne rechiffre **pas** les cookies existants. Un cookie de connexion longue durée (par exemple ceux de Google) peut donc rester en clair des mois, tant que le service ne le renouvelle pas. Pour protéger **tout de suite** un compte, il suffit de **se déconnecter du service puis de se reconnecter** : la nouvelle session est chiffrée et l'ancienne est effacée (vérifié par le test). Un rechiffrement automatique par l'API `cookies` d'Electron a été écarté : il perdrait des attributs qu'elle ne sait pas exprimer (partition CHIPS, priorité, date de création), avec un risque de déconnexion, Google surtout.
- **Irréversible** : une version **sans** ce fuse (1.4.0 et antérieures, ou la 1.0.4 après un retour arrière par la 1.9.0) **efface tous les cookies de toutes les partitions** au démarrage, y compris ceux qui étaient encore en clair : il faut se reconnecter partout. Revenir ensuite à la 1.5.0 ne les rend pas. Les comptes (`accounts.json`) ne sont pas concernés : ils restent lisibles dans les deux sens. Seule parade : une **copie du dossier** `%APPDATA%\ai-manager` faite **avant** le passage à la 1.5.0, remise en place avant de relancer l'ancienne version. Cette copie contient les anciens cookies en clair : la supprimer une fois la 1.5.0 adoptée.

### Profils de la 1.0.4 (migration par la 1.9.0 seulement)

Jusqu'en 1.0.4, les comptes vivaient **en clair** dans le `localStorage` de l'interface (`ai_accounts`, `ai_accounts_backup`). Les versions 1.1.0 à 1.9.0 les migraient au premier lancement : sauvegarde préalable chiffrée dans `backups/pre-migration-<date>.json`, écriture de `accounts.json(.bak)`, relecture et comparaison, puis effacement des anciennes clés. La 1.9.0 (interface en `app://`) les lisait par un **pont** `file://` caché.

**Depuis la 1.10.0** (fuse `GrantFileProtocolExtraPrivileges` coupé), plus aucune page ne peut lire ce localStorage : la migration directe et le pont sont retirés. Un profil 1.0.4 doit passer **d'abord par la 1.9.0**. S'il arrive directement en 1.10.0 :

- le main repère, **en lecture seule**, le nom de clé `ai_accounts` dans les fichiers LevelDB du localStorage (`legacy-trace.js` ; recherche seulement si aucun fichier de comptes n'existe, fichiers de 32 Mo au plus) ;
- `accounts:load` répond `legacy_pending` : liste vide, **bandeau** « lancez d'abord la 1.9.0 », écritures **refusées par l'interface et par le main** (`legacy_pending`), car un `accounts.json` créé ici empêcherait la 1.9.0 de migrer ces comptes ;
- « Continuer sans eux… », confirmé une seconde fois, lève le blocage pour ce lancement (`accounts:skip-legacy`) ; dès le premier enregistrement, la question ne se pose plus.

### Retour arrière vers la 1.0.4

Plus pris en charge depuis la 1.10.0 : l'option `--revert-storage-migration` est **ignorée** (message d'information, rien n'est modifié, trace dans le journal). Pour revenir à la 1.0.4, passer par la 1.9.0, qui l'accepte encore. Depuis la 1.5.0, la 1.0.4 ne relit de toute façon plus les cookies chiffrés (reconnexion partout, voir « Cookies chiffrés »).

### Export / import des comptes (depuis la 1.8.0)

- **Export en clair** (décision de l'utilisateur) : noms, e-mails, profils, couleurs, services et cooldowns, dans un fichier choisi par l'utilisateur. L'interface le dit avant chaque export. Le fichier ne contient **jamais** de cookies, de sessions ni de mot de passe : l'app ne lit pas `Partitions/` (au plus la **liste des noms** de ses dossiers, à l'import, pour qu'un compte « nouveau » n'hérite pas de la session d'un compte supprimé).
- **Aucun chemin ne vient de l'interface** : les boîtes « Enregistrer sous » / « Ouvrir » sont ouvertes par le processus principal ; seul le nom du fichier repart vers l'interface. Les comptes lus restent dans le main jusqu'à l'application, liés à un jeton à usage unique.
- **Import** : 5 Mo au plus, format ou schéma plus récent refusé, validation **stricte** (un seul compte invalide refuse tout le fichier), doublons d'id ou de profil refusés. Conflits (même id ou même profil = même session) : un choix explicite, jamais deux comptes sur une session. Copie chiffrée du fichier principal dans `backups/pre-import-<date>.json` avant chaque import ; refusé en lecture seule (`newer_schema`, `migration_pending`), par l'interface et par le main.
- Les noms et e-mails lus dans un fichier importé ne sont jamais interprétés en HTML.

### Cooldowns par service (depuis la 1.12.0)

- **Toujours manuels.** L'app ne lit pas le quota restant des services, et ne le fera pas : il faudrait lire le contenu de leurs pages ou appeler leurs adresses internes avec la session de l'utilisateur (fragile, contraire à la plupart des conditions d'utilisation, et contraire à « l'app ne lit pas les sessions ; seuls les panneaux contactent les sites »). Seul ElevenLabs publie une API officielle du solde, qui demanderait une clé API stockée par l'app et une connexion réseau du processus principal : écartée (étude du 28/11/2026). Aucune requête n'est ajoutée ; la CSP de l'interface est inchangée (`connect-src 'self'`), aucune télémétrie.
- **Règle par service** (`renderer/cooldowns.js`) : durée après le marquage, ou remise à zéro à heure fixe (UTC, heure du Pacifique, heure de l'ordinateur), calculée sur des timestamps UTC (changements d'heure sans effet sur une durée ; heure fixe calculée dans son fuseau). Défauts tirés des pages d'aide des services (relevées le 28/11/2026, « non publié » sinon), modifiables. Les libellés disent que ce sont des rappels.
- **Données** : l'échéance reste un nombre dans `cooldowns` (seule donnée lue par les versions ≤ 1.11.0) ; le moment du marquage est un champ à part, `cooldownStarts`, facultatif, validé par le main (écarté s'il est incompatible avec l'échéance). **Pas de nouveau schéma** : une version plus ancienne relit et réécrit toujours les comptes.
- **Retour à la 1.11.0** : elle garde les échéances, mais supprime `cooldownStarts` à son premier enregistrement (champ inconnu), et affiche « ⚠ Échéance incohérente » pour un cooldown de plus de 24 h (compté épuisé, remis à zéro seulement après deux clics ; décompte normal dans ses dernières 24 h). Elle ne touche pas à `cooldown-rules.json`, et importe un export de la 1.12.0 sans ses règles ni ses moments de marquage. De retour en 1.12.0 : échéances intactes ; les moments effacés sont « non enregistrés » (jamais devinés) et la cohérence d'une échéance se juge alors sur la durée maximale de la règle du service.
- **Mise à jour depuis la 1.11.0** : au premier lancement (pas encore de `cooldown-rules.json`), les cooldowns en cours, tous posés pour 24 h, reçoivent leur moment de marquage exact (échéance − 24 h) ; les échéances ne changent pas.
- **Horloge** : un moment de marquage dans le futur (horloge reculée) ou, sans lui, une échéance plus lointaine que la règle ne le permet est signalé « échéance incohérente », jamais corrigé en silence. Une échéance saisie à la main (clic droit) doit être dans le futur, à moins de 31 jours.
- **Export / import** : l'export ajoute les règles remplacées (`cooldownRules`) et les moments des marquages ; à l'import, les règles du fichier sont validées (les invalides écartées et comptées) et reprises seulement si l'utilisateur laisse la case cochée, après copie des règles actuelles dans `backups/`. Depuis la 1.12.0, un compte dont seuls les cooldowns diffèrent n'est plus dit « déjà présent, à l'identique » (les cooldowns n'étaient pas comparés jusqu'en 1.11.0).

### Récupération

Fichier corrompu, indéchiffrable (autre compte Windows, mot de passe Windows réinitialisé par un administrateur) ou **introuvable** alors qu'une sauvegarde existe → modale proposant la sauvegarde. Un fichier illisible est toujours **mis de côté** (`accounts.unreadable-<date>.json`), jamais supprimé ; si l'utilisateur continue sans restaurer, une **copie de la sauvegarde** est d'abord mise à l'abri dans `backups/` (elle ne peut plus être écrasée par les rotations suivantes). En dernier recours, recréer un compte avec le **même nom de profil** retrouve sa session.

Données écrites par une **version plus récente** de l'app (schéma ou conteneur) ou dont la **migration a échoué** : affichées en **lecture seule** — ni l'interface ni le main ne les réécrivent (le main refuse `newer_schema` / `migration_pending` même si l'interface le demandait).

## 6. Limites restantes (assumées, à connaître)

- **Cookies écrits avant la 1.5.0** : restés en clair dans `Partitions/` tant que le service ne les a pas renouvelés (se déconnecter puis se reconnecter les remplace, §5). Les cookies sont gérés par Chromium, pas par l'app ; l'app ne les lit ni ne les exporte. Le chiffrement est **irréversible** : revenir à une version antérieure efface toutes les sessions.
- `safeStorage`/DPAPI (comptes **et** cookies depuis la 1.5.0) protège contre les autres comptes Windows et la copie du disque à froid, **pas** contre un programme malveillant qui tourne sous votre compte (il peut demander le déchiffrement lui-même). Règle inchangée : **une session Windows = une personne**.
- Les anciennes valeurs effacées du `localStorage` peuvent subsister quelque temps dans les fichiers internes de LevelDB (`Local Storage\leveldb\*.log`) jusqu'à leur compactage par Chromium. Les préférences de l'ancienne origine `file://` (non sensibles) y restent : la 1.10.0 ne peut plus les effacer.
- Un **fichier exporté** est en clair : qui y accède lit les noms, e-mails et profils des comptes (pas les sessions). C'est à l'utilisateur de le ranger.
- **Cooldowns** : un rappel, pas une mesure. Les règles par défaut viennent des pages d'aide des services au 28/11/2026 et peuvent devenir fausses sans que l'app le sache. Une version ≤ 1.11.0 qui réécrit les comptes efface les moments des marquages (les échéances restent).
- `style-src 'unsafe-inline'` dans la CSP (nécessaire à Monaco et aux styles en ligne).
- Exécutable non signé (SmartScreen). La vérification d'intégrité (1.4.0) protège `app.asar` contre une modification **isolée**, mais : elle ne couvre ni `app.asar.unpacked` (Monaco, chargé par l'interface), ni le `.exe` et les DLL ; et sans signature, rien n'empêche de remplacer **ensemble** le `.exe` et `app.asar` (ou d'inscrire une nouvelle empreinte). Comme pour `safeStorage`, cela ne protège pas d'un programme malveillant qui écrit déjà dans le dossier de l'app : la signature (§7) est le complément. La mécanique est prête depuis P4 (`scripts/sign.js`, dernière étape de `npm run dist`) ; il manque le certificat.
- La liste `ALLOWED_POPUP_HOSTS` fait confiance à tous les sous-domaines de ses entrées (ex. `*.google.com`), et pas aux navigations faites à l'intérieur d'un panneau ou d'une popup déjà ouverts (un site autorisé peut rediriger sa propre page ailleurs, comme le fait une connexion OAuth). Les services ajoutés en 1.11.0 sont, pour l'essentiel, des hôtes exacts (`chat.qwen.ai`, `chat.deepseek.com`, `ideogram-prod.firebaseapp.com`).
- Un site autorisé peut toujours ouvrir des liens dans le navigateur système, mais au plus 5 par minute et par page depuis la 1.6.0.
- **Electron** : passé de 43.7.1 à 43.8.10 en 1.2.0 (4 alertes `npm audit` d'Electron corrigées), puis à **45.3.2** en 1.3.0 (Chromium **156.0.8078.100**), avant la fin de support de la 43 (Electron ne corrige que les 3 dernières versions majeures). Version désormais **figée** dans `package.json`. Le changement de Chromium modifie la marque « GREASE » annoncée (`"Not:A-Brand"` v8 en 156) : un test d'intégration la compare à celle que Chromium calcule lui-même, et vérifie que FedCM reste désactivé. La connexion Google réelle reste à valider à la main à chaque montée de Chromium. Le chiffrement des comptes passe par l'**API asynchrone** de `safeStorage` (l'API synchrone disparaît en Electron 46) : même DPAPI, même clé, même format, donc même protection et retour arrière vers la 1.2.0 possible. Attention, `npm audit --omit=dev` ne voit pas Electron (déclaré en dépendance de développement alors qu'il est **embarqué dans le .exe**) : toujours lancer `npm audit` complet. Les alertes restantes concernent les **outils de développement** (packager, ESLint), pas le .exe : `undici` corrigé en 1.6.0 (7.30.2) ; `glob`, `minimatch`, `@electron/asar`, `eslint` (« moderate ») attendent eslint 10.16.0 et @electron/packager 20.3.1, publiés le 27/11/2026 (règle des deux semaines : pas avant le 11/12/2026).

## 7. Pistes pour la suite (non faites)

- Signature de l'exécutable : **mécanique prête** (P4, `scripts/sign.js` : SHA-256, horodatage obligatoire, relecture par Windows, testée par `npm run test:sign` avec un certificat de test). En attente d'un certificat (options : PHASE-3.md §3 P4). Même signé, l'avertissement SmartScreen ne disparaît qu'une fois la réputation acquise.
- ~~Protocole `app://` personnalisé à la place de `file://`~~ : **fait en 1.9.0** (§2).
- ~~Couper `GrantFileProtocolExtraPrivileges`~~ : **fait en 1.10.0** (« P5 bis », §2 « fuses » et §5).
