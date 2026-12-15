# AI Manager · Bilan fonctionnel et technique

15 décembre 2026 · Windows · Studio-Accord-Projet · version interne 1.13.0

AI Manager est déjà utilisable comme atelier personnel sous Windows pour coordonner Codex et Claude Code. Son principal atout est de réunir des profils de fournisseurs différents sur un même projet, avec des copies séparées et des droits réglables par conversation. Je le classerais aujourd’hui en bêta personnelle.

**Pour une mission courte sur un dépôt sauvegardé, le parcours est crédible. Pour une longue production 3D laissée sans surveillance, il manque surtout le contrôle des fichiers avant lancement, la validation après fusion et la reprise fiable après incident.**

- 424/424 · Tests unitaires
- 1 017/1 017 · Contrôles Electron
- 55/55 · Scénario avec Blender
- 104/104 · Sources du paquet identiques

## Ce que tu peux faire aujourd’hui

| Objectif | Avis | Usage conseillé |
|---|---|---|
| Développer une application | Oui, avec contrôle | Chat direct pour éditer et vérifier. Équipe pour les tâches indépendantes. Revoir les différences, puis lancer les tests après la fusion. |
| Faire travailler 3 Codex et 2 Claude | À éprouver sur les abonnements | Le nombre de places convient. Une équipe de cinq n’est pas nécessaire à chaque envoi. Commencer à deux et réserver @Tous aux tâches réellement parallèles. |
| Continuer un ancien chat Web | Partiellement | Un lien suffit pour rouvrir le site. Pour reprendre du texte dans le chat local, importer l’export compatible ou fournir un extrait. |
| Fabriquer un mod 3D complet | Partiellement | Scène et rendu vérifiés techniquement. Le traitement des gros fichiers, les exigences d’export et l’essai dans le jeu restent à vérifier. |
| Laisser travailler toute la nuit | Déconseillé | Les missions sont bornées et les tâches planifiées sont en lecture seule. La reprise après incident reste supervisée. |

## Quel mode utiliser ?

| Mode | Usage | Fonctionnement |
|---|---|---|
| Chat individuel | Modifier et vérifier | Un profil travaille directement dans le projet. Activer les vérifications pour tester, corriger ou faire relire par l’autre fournisseur. Plan et revue seuls restent en lecture seule. |
| Duo | Comparer deux solutions | Donner une consigne à chaque profil dans sa copie. Choisir ensuite les fichiers ou blocs à intégrer. Adapté aux variantes que tu veux départager. |
| Équipe auto | Déléguer depuis un profil | Le profil principal répartit les tâches entre ses sous-agents. Après intégration sans conflit, les vérifications peuvent s’exécuter. Tous les sous-agents utilisent le même compte. |
| Mission multi-comptes | Livrer un objectif précis | Un coordinateur délègue à d’autres profils sur un tour. Les modifications compatibles sont intégrées. Les résultats restent consultables et les conflits nécessitent une décision. |
| Équipe persistante | Itérer avec les mêmes profils | La conversation conserve les rôles et les rapports. Les logiciels partagés et les accords du fil sont disponibles. Pour le contrôle qualité intégré, ouvrir ensuite un chat individuel ou lancer les tests séparément. |
| Autonome | Enchaîner des étapes bornées | Un profil poursuit un objectif dans une durée et un nombre d’étapes fixés. Il peut vérifier le résultat. Cette mission ne se lance pas depuis l’automatisation planifiée. |
| Automatisation | Surveiller un projet | Programmer une analyse en lecture seule, avec le PC éveillé et l’application ouverte. Ne pas compter sur elle pour terminer des modifications en équipe. |

Repères · [Options des équipes](../code-chat.js#L475) · [Sélection des vérifications](../renderer/code-chat.js#L842) · [Guide du chat](../README.md#L146).

## Ordre de travail conseillé

### 1. Rendre cette version récupérable · P0

Établir un inventaire Git, vérifier les fichiers non suivis, versionner les sources et tests nécessaires, puis construire une version clairement identifiée depuis une copie propre. Tester une sauvegarde et une restauration séparées des conversations.

**Critère de réussite**  
Une copie propre reconstruit l’application et ses tests. Sur un profil isolé, un fil et ses mémoires sont récupérés sans réactiver les anciens droits.

### 2. Vérifier le compte avant de travailler · P0

Créer un diagnostic par profil indiquant fournisseur, version du CLI, identité masquée si disponible, abonnement ou API, capacités du modèle et état du dossier. Indiquer explicitement quand l’identité est inconnue.

**Critère de réussite**  
Deux profils Claude et trois Codex peuvent être distingués. Une reconnexion ou un changement d’identité demande une vérification avant le prochain tour autorisé. Aucun transfert silencieux d’historique.

### 3. Vérifier le projet avant le premier appel · P0

Estimer la taille des copies, signaler les fichiers exclus, bloquants ou sensibles, les dépendances manquantes et l’espace disque nécessaire. Afficher les versions de Blender et les logiciels réellement partagés.

**Critère de réussite**  
Sur un projet avec un fichier de 33 Mio ou un chemin exclu, le problème est signalé avant de consommer du quota. L’utilisateur peut choisir un sous-dossier ou un traitement distinct.

### 4. Fiabiliser la répartition des tâches · P1

Si le coordinateur produit un plan invalide, montrer la cause, conserver la demande et proposer une correction bornée ou une répartition manuelle. Prévoir un propriétaire par fichier et un budget d’appels visible.

**Critère de réussite**  
Le scénario du véhicule 3D peut être corrigé sans ressaisir la mission. Aucun agent ne démarre sur une répartition invalide et la relance ne double pas les tâches.

### 5. Tester chaque fusion d’équipe · P1

Rendre les vérifications disponibles dans le fil persistant. Lancer les tests après la fusion, demander une revue croisée si choisie, plafonner les corrections et suspendre la file en cas d’échec.

**Critère de réussite**  
Deux modifications sans conflit textuel mais incompatibles font échouer le contrôle. Le fil montre le test, le fichier en cause et la décision à prendre avant de continuer.

### 6. Reprendre un travail interrompu · P1

Sauvegarder la file, les décisions et les tâches inachevées. Présenter l’état des copies au redémarrage, détecter les résultats déjà intégrés et proposer un nettoyage contrôlé.

**Critère de réussite**  
Après arrêt pendant une copie, un rendu ou une fusion, l’application distingue déjà fait, à vérifier et à reprendre. Aucune commande ne redémarre seule et aucun message n’est envoyé deux fois.

### 7. Gérer les gros fichiers Blender · P1

Prévoir des sorties versionnées hors des copies de texte, une seule personne ou un seul agent responsable du .blend, des aperçus et un contrôle de disponibilité de l’exporteur cible.

**Critère de réussite**  
Une scène réelle dépassant 32 Mio, ses textures et son export sont retrouvés après redémarrage. Deux agents peuvent produire des variantes sans écraser l’original. Le test en jeu reste indépendant.

### 8. Compléter les intégrations selon l’usage · P2

Prioriser la reprise de texte Web avec consentement, les serveurs MCP authentifiés ou locaux, la recherche multi-fichiers et le suivi Git distant. Étudier l’automatisation en écriture dans une copie séparée.

**Critère de réussite**  
Chaque intégration annonce son compte, ses données et sa portée. Un refus ne supprime pas le brouillon. Une tâche planifiée ne touche pas à la branche de travail sans autorisation.

## Revue des 28 sujets

« Testé » désigne un parcours démontré dans les scénarios locaux. « Partiel » indique une limite qui affecte l’usage visé. « À créer » désigne une fonction complète que je n’ai pas trouvée dans le code examiné. Le décompte porte sur les sujets retenus, sans prétendre mesurer un pourcentage d’avancement.

### Comptes

#### Panneaux Web · Testé

14 services Web, profils séparés, favoris, recherche et deux panneaux côte à côte. Fermer un panneau libère sa vue.

Les 14 services ne sont pas 14 moteurs de code. Masquer un panneau conserve son processus. Tester les connexions réelles et la reprise de session après mise à jour.

_Repères_ · [README.md:23](../README.md#L23) · [test/integration/perf.js](../test/integration/perf.js)

#### Profils Codex et Claude Code · Partiel

Chaque profil a son dossier de configuration et son historique. Le chat peut lancer les programmes officiels en arrière-plan. Le mode API de Claude est distinct.

Les tests ne prouvent pas que les cinq abonnements fonctionnent simultanément. Vérifier session, modèle, reprise et facturation sur chaque compte. La version Codex installée est une alpha.

_Repères_ · [code-tools.js:21](../code-tools.js#L21) · [chat-runner.js:36](../chat-runner.js#L36)

#### Identité et séparation · Partiel

Claude contrôle le dossier et calcule une empreinte si les données d’identité sont disponibles. Codex vérifie notamment le type de connexion ChatGPT.

Le contrôle Codex observé ne rattache pas le fil à un identifiant utilisateur stable. Un changement de compte sur le site dans une même partition peut aussi mélanger les références Web. Garder un profil dédié par identité.

_Repères_ · [code-tools.js:119](../code-tools.js#L119) · [code-chat.js:98](../code-chat.js#L98) · [README.md:448](../README.md#L448)

#### Utilisation et quotas · Partiel

Fenêtres de 5 h et de 7 jours, échéances et jetons selon les rapports du fournisseur. Une équipe peut mettre un profil en pause.

Une valeur absente ne signifie pas que le quota est épuisé. Les compteurs manuels des sites sont distincts. Pas de budget global fiable pour toute l’équipe. Afficher la date de mesure, les appels et les jetons par tour.

_Repères_ · [chat-usage.js:5](../chat-usage.js#L5) · [persistent-crew.js:50](../persistent-crew.js#L50) · [README.md:436](../README.md#L436)

### Historique

#### Discussions locales · Testé

Reprise des fils compatibles, titres, favoris, import local et actualisation des sessions connues du profil actif.

Les échanges extérieurs importés peuvent n’être que des copies. Prévoir un écran indiquant ce qui est repris nativement et ce qui est simplement recopié.

_Repères_ · [chat-import.js:123](../chat-import.js#L123) · [README.md:454](../README.md#L454)

#### Conversations ChatGPT et Claude.ai · Partiel

Les pages ouvertes enregistrent titre, URL et date. Un import manuel d’export peut apporter le texte. Les sources restent intactes.

Aucune récupération automatique du texte complet ni synchronisation bidirectionnelle observée. La préparation d’une suite reprend au plus 24 000 caractères, sans pièces jointes, variantes ni outils. Proposer une reprise explicite avec aperçu de la source.

_Repères_ · [web-history.js:10](../web-history.js#L10) · [README.md:444–458](../README.md#L444)

#### Contexte long et mémoire · Partiel

Consignes partagées par projet, résumé local ajustable, mémoire collective et extraits des cinq derniers rapports par participant.

Résumé par sélection et troncature. Le profil dispose d’une archive limitée à 12 Mio par source. Une équipe conserve ses profils mais recrée ses copies de travail. Ajouter des décisions épinglées et un indicateur de capacité.

_Repères_ · [code-chat.js:30](../code-chat.js#L30) · [chat-summary.js:3](../chat-summary.js#L3) · [persistent-crew.js:64](../persistent-crew.js#L64)

### Chat

#### Confort de conversation · Testé

Chat direct, modèle et raisonnement par fil, temps écoulé, proposition avec Tab, commandes, plan, revue et comparaison de variantes.

La disponibilité des réglages varie avec les outils. Les modes proposés dans une discussion individuelle ne se combinent pas tous avec une équipe. Afficher le modèle effectivement utilisé et la raison d’un éventuel repli.

_Repères_ · [chat-probe.js:85](../chat-probe.js#L85) · [chat-followup.js](../chat-followup.js) · [README.md:153](../README.md#L153)

#### Fichiers et images · Testé

Mentions de fichiers, glisser-déposer, collage et vignettes. Jusqu’à 8 fichiers de contexte et 4 images pour un total de 8 Mio d’images.

Les références sont bornées et les images sont préparées avant envoi. Un fichier binaire de projet ne devient pas un document lisible par le modèle. Montrer les extraits réellement transmis.

_Repères_ · [chat-context.js:7](../chat-context.js#L7) · [chat-images.js:22](../chat-images.js#L22)

#### Consignes et permissions en direct · Partiel

Codex utilise notamment app-server pour démarrer, reprendre et guider certains tours. Claude utilise les flux de son CLI. Journal, tâches, alertes et demandes d’accord existent.

Les confirmations interactives dépendent du mode. Dans une équipe, les agents doivent consulter leur canal pour recevoir les précisions. Distinguer visuellement déposé, récupéré, appliqué et non traité.

_Repères_ · [chat-live-codex.js:34](../chat-live-codex.js#L34) · [chat-live.js](../chat-live.js) · [crew-live.js:38](../crew-live.js#L38)

#### File d’attente · Partiel

Jusqu’à 10 messages en attente. En cas d’échec ou de refus, la file peut être suspendue. Les autorisations sont relues à l’envoi.

La file est en mémoire. Après fermeture, les messages en attente ne sont pas récupérés. Conserver les brouillons chiffrés et les réafficher en pause au redémarrage.

_Repères_ · [chat-queue.js:8–78](../chat-queue.js#L8) · [README.md:90](../README.md#L90)

### Équipe

#### Duo et sous-agents · Testé

Deux profils Codex et Claude en Duo. Sous-agents spécialisés d’un même compte pour explorer, relire ou tester. Copies séparées et worktrees Git possibles.

Les sous-agents d’un même profil consomment son quota. Les copies n’isolent ni les ports ni les bases ni les logiciels du PC. Attribuer des dossiers de sortie distincts.

_Repères_ · [chat-team.js:6](../chat-team.js#L6) · [code-duo.js:98](../code-duo.js#L98) · [duo-worktrees.js:26](../duo-worktrees.js#L26)

#### Orchestration multi-comptes · Partiel

Un coordinateur et jusqu’à quatre participants. Répartition, concertation, écriture parallèle, journal et reprise de tâche. Jusqu’à 16 appels potentiels à cinq profils en coordination directe.

Une répartition invalide peut encore interrompre le départ. Prévoir une réparation bornée, puis un plan modifiable avant relance. Afficher le coût en appels avant de solliciter toute l’équipe.

_Repères_ · [chat-crew.js:12–41,192–215](../chat-crew.js#L12) · [README.md:70,122](../README.md#L70)

#### Conversation persistante · Testé

Même équipe sur plusieurs tours, mentions ciblées, coordinateur en lecture seule, modèles et efforts par agent, pause, mémoire et reprise. Un scénario simulé atteint 30 tours.

Le test de 30 tours concerne surtout la coordination seule. Il ne valide pas 30 cycles complets d’écriture à cinq profils. Mesurer la fidélité des consignes et le volume de copies sur une mission longue.

_Repères_ · [persistent-crew.js:35](../persistent-crew.js#L35) · [test/unit/code-chat.test.js](../test/unit/code-chat.test.js)

#### Accord du projet et des logiciels · Testé

Accords distincts par fil, combinaison possible. Les envois ordinaires et ceux de la file peuvent partir sans demande. Un retrait du projet rétablit la confirmation pour le tour suivant.

Le tour engagé continue. Pour les logiciels, la révocation affecte les lancements suivants. Les pièces jointes et hooks gardent leurs propres contrôles. Les scripts autorisés disposent des droits Windows du compte.

_Repères_ · [team-edits.js](../team-edits.js) · [code-chat.js:664–716,1210](../code-chat.js#L664) · [local-software.js:342](../local-software.js#L342)

#### Contrôle qualité du fil persistant · À créer

Les tests, corrections et revues croisées sont disponibles dans d’autres modes. Le fil persistant accepte notamment des fichiers, images et logiciels.

La sélection intégrée des vérifications n’est pas admise dans les options du fil persistant. Ajouter une étape explicite de test après fusion, une revue par l’autre fournisseur et une pause en cas d’échec.

_Repères_ · [code-chat.js:475–481](../code-chat.js#L475) · [renderer/code-chat.js:842–862](../renderer/code-chat.js#L842) · [chat-checks.js](../chat-checks.js)

### Projet

#### Éditeur et aperçu · Testé

Monaco, explorateur, création de fichiers, sélection de code vers le chat, serveur local, sélection visuelle et pilotage de l’aperçu.

Le pilotage Web est limité à un contexte précis et incompatible avec plusieurs modes. Pour le développement quotidien, ajouter recherche multi-fichiers, diagnostics du langage et liens vers les erreurs.

_Repères_ · [project-workbench.js](../project-workbench.js) · [preview-pilot.js](../preview-pilot.js) · [README.md:161–175](../README.md#L161)

#### Git et résolution de conflits · Testé

État, différences, commits, push, pull en avance rapide, worktrees, fusion de blocs et proposition IA pour les conflits texte.

Les conflits restent soumis à décision. Une fusion textuellement propre peut casser le comportement. La fusion par blocs a des limites de taille et ne sait pas combiner deux scènes Blender.

_Repères_ · [project-git.js](../project-git.js) · [git-remote.js](../git-remote.js) · [git-conflicts.js](../git-conflicts.js) · [README.md:142](../README.md#L142)

#### Tests et missions autonomes · Partiel

Plusieurs commandes de test détectées, zéro à deux essais de correction et revue par l’autre fournisseur. Le mode autonome est limité à 10 étapes et 30 minutes au maximum.

Une commande de test est limitée à deux minutes. Le mode autonome dépend du signal de poursuite de l’agent. Prévoir des critères de fin observables et des contrôles spécifiques au projet.

_Repères_ · [chat-mission.js:4](../chat-mission.js#L4) · [chat-checks.js:36](../chat-checks.js#L36) · [README.md:309–325](../README.md#L309)

#### Restauration et sauvegarde · Partiel

Historique de modifications, restauration par fichier ou étape pour les textes admissibles, sauvegardes de fusion et reprise partielle après interruption.

Au plus 20 points par archive, enveloppe de 4 Mio et 512 Kio par version de texte. Les binaires ne sont pas couverts de façon générale. Une sauvegarde de fusion n’est pas une sauvegarde complète du projet.

_Repères_ · [chat-revisions.js:9](../chat-revisions.js#L9) · [chat-checkpoints.js](../chat-checkpoints.js) · [README.md:374](../README.md#L374)

#### Blender et logiciels locaux · Testé

Blender 5.1.2 a exécuté un script réel et produit une scène et un rendu dans le scénario isolé. Node.js, Python et Git ont été appelés. Les agents étaient simulés.

L’outil Git local est limité à la consultation. Les lancements standards du relais sont bornés à 5 minutes. Une image générée ne valide ni le format d’export ni le chargement du mod en jeu.

_Repères_ · [local-software.js:218–251,362](../local-software.js#L218) · [test/integration/local-software.js](../test/integration/local-software.js)

#### Gros projets 3D et Blender · Partiel

Le mécanisme de copie accepte des binaires dans ses limites. Un fichier factice de 32 Mio a été copié lors de l’audit.

Un octet de plus a suffi à provoquer duoLimit. Plafond de 256 Mio et 8 000 fichiers par arborescence. Ajouter un diagnostic avant le premier appel IA, un espace d’artefacts versionnés et un responsable unique par scène.

_Repères_ · [code-duo.js:90–121](../code-duo.js#L90) · [local-software.js:7](../local-software.js#L7)

### Extensions

#### Skills et hooks · Testé

Instructions locales globales ou par projet, commandes personnalisées et actions déclenchées autour des tours compatibles.

Les Skills d’AI Manager sont activées explicitement. Les modes d’exécution restreignent les personnalisations natives. Rendre visibles la provenance et le champ d’application de chaque règle.

_Repères_ · [studio-rules.js](../studio-rules.js) · [renderer/code-chat.js:848](../renderer/code-chat.js#L848) · [README.md:203–225](../README.md#L203)

#### MCP externe · Partiel

Un serveur Streamable HTTP sans authentification par sélection, jusqu’à 12 outils et résultats texte. Les relais internes de l’équipe sont distincts.

Le panneau ne gère pas les serveurs stdio, OAuth ni les jetons. L’équipe persistante ne reprend pas librement les sélections du Studio. Ajouter d’abord un serveur local de référence avec des permissions limitées.

_Repères_ · [studio-mcp.js](../studio-mcp.js) · [code-studio.js](../code-studio.js) · [README.md:231–237](../README.md#L231)

#### Automatisations · Partiel

Exécution ponctuelle, quotidienne ou hebdomadaire. Un nouveau fil en lecture seule est créé et un journal est conservé.

Application ouverte et PC éveillé requis. Au-delà de 90 secondes de retard, la tâche peut être marquée passée. Pas de mission persistante planifiée en écriture. Commencer par une reprise supervisée.

_Repères_ · [code-studio.js:124–175](../code-studio.js#L124) · [README.md:233–235](../README.md#L233)

### Livraison

#### Sauvegarde globale et migration · À créer

Export des paramètres des comptes Web en JSON. Le stockage de l’Espace Code utilise des archives chiffrées séparées.

Je n’ai pas identifié de sauvegarde portable complète, testée en restauration, des conversations, mémoires et configurations. Prévoir une migration chiffrée, sans sessions ni autorisations actives par défaut.

_Repères_ · [accounts-transfer.js:9](../accounts-transfer.js#L9) · [code-space.js:57](../code-space.js#L57) · [code-chat.js:69](../code-chat.js#L69)

#### Publication et suivi des versions · Partiel

Version portable construite, intégrité des sources contrôlée et tests Windows disponibles. Le dernier paquet porte toujours la version 1.13.0.

31 fichiers suivis modifiés et 113 fichiers non suivis au début de l’audit. Le binaire n’est pas signé. Créer un point Git reproductible, numéroter les versions, publier une empreinte et tester le retour arrière.

_Repères_ · [package.json](../package.json) · [scripts/dist.js](../scripts/dist.js) · [.github/workflows/ci.yml](../.github/workflows/ci.yml)

#### Collaboration distante · À créer

Le dépôt dispose d’une intégration continue et AI Manager sait pousser et récupérer des commits.

Je n’ai pas trouvé dans l’application de flux complet de pull requests, de suivi de CI distante ou de pilotage mobile. À envisager après la fiabilisation des projets locaux, selon le besoin réel.

_Repères_ · [git-remote.js](../git-remote.js) · [index.html](../index.html) · [.github/workflows/ci.yml](../.github/workflows/ci.yml)

## Comparaison avec les outils officiels

### Intégration de Codex

OpenAI documente un serveur local pour l’historique, les approbations et les événements. AI Manager emploie déjà ce protocole dans certains parcours. La priorité est de tester sa continuité lors d’une mise à jour du CLI et de mieux identifier le compte utilisé. [Codex App Server](https://developers.openai.com/codex/app-server/) · [Authentification Codex](https://developers.openai.com/codex/auth/)

### Coordination de Claude Code

Anthropic décrit des équipes expérimentales avec un responsable et des sessions indépendantes. AI Manager coordonne ses propres copies et rapports entre Codex et Claude. Il conserve les profils entre les tours, sans maintenir une session native permanente pour chaque participant. [Équipes Claude Code](https://code.claude.com/docs/en/agent-teams) · [Exécution en arrière-plan](https://code.claude.com/docs/en/headless)

### Outils externes

Les deux outils documentent les serveurs locaux stdio et l’authentification OAuth. Le panneau MCP d’AI Manager est plus restreint. Ajouter ces transports n’apporterait de valeur que si les modes de travail qui en ont besoin peuvent sélectionner les outils. [MCP pour Codex](https://developers.openai.com/codex/mcp/) · [MCP pour Claude Code](https://code.claude.com/docs/en/mcp)

### Planification

Le client de bureau documenté par OpenAI permet de planifier du travail local dans un worktree. Dans AI Manager, l’automatisation programmée est limitée à la lecture. Une première extension utile serait une tâche qui propose un changement isolé et attend sa validation. [Tâches planifiées](https://developers.openai.com/codex/app/automations/)

### Import Web

Les deux fournisseurs documentent des exports de données. Le code audité sait importer certains JSON décompressés. Il ne faut pas en déduire qu’une synchronisation continue de tout le compte est disponible. Tester régulièrement les formats d’export avec des exemples anonymisés. [Exporter ChatGPT](https://help.openai.com/en/articles/7260999-how-do-i-export-my-chatgpt-history-and-data) · [Exporter Claude](https://support.claude.com/en/articles/9450526-export-your-claude-data)

### Usage personnel et diffusion

Le CLI Claude officiel fonctionne en arrière-plan dans cette architecture. Anthropic encadre l’emploi des identifiants d’abonnement dans les applications tierces et interdit notamment de relayer pour ses utilisateurs des demandes via leurs identifiants de forfait personnel. Avant une diffusion, vérifier le cadre applicable et prévoir une voie prise en charge. Ces tests personnels ne démontrent aucune autorisation de distribution. [Règles d’Anthropic](https://code.claude.com/docs/en/legal-and-compliance)

## Essai recommandé sur le véhicule Dirt Town

1. **Préparer** — Utiliser une copie de projet sans données sensibles, avec un état Git de référence. Fixer un plafond d’appels et des sorties distinctes. Vérifier les profils et le partage de Blender.
2. **Répartir** — Un responsable crée les scripts de géométrie et la scène maîtresse. Un second prépare les matériaux ou les vérifications dans d’autres fichiers. Le coordinateur maintient un cahier de décisions.
3. **Produire** — Générer le véhicule, un rendu et une fiche de dimensions. Consigner version de Blender, chemins, dépendances et tailles. Conserver les variantes binaires séparées.
4. **Éprouver** — Interrompre puis rouvrir le fil, retirer un accès logiciel, provoquer un conflit de texte et un échec de test. Vérifier que les fichiers et les décisions sont encore identifiables.
5. **Accepter** — Vérifier séparément le format et les exemples officiels du jeu, puis l’import et le comportement dans le jeu. Une scène Blender réussie ne valide pas cette dernière étape.

## Vérifications et limites du bilan

### Ce qui a été rejoué

Lint, tests unitaires et intégration Electron sur Windows. Les scénarios critiques simulent les réponses, les comptes et les décisions des fenêtres natives. Les 55 contrôles avec logiciels réels reprennent un scénario d’intégration et ne s’additionnent pas au total général.

### Logiciels et abonnements

AI Manager détecte Codex CLI 0.178.0-alpha.5 et Claude Code 2.1.346. Versions et options vérifiées avec des répertoires isolés. L’avertissement de Codex sur le dossier temporaire concerne cette sonde. Aucun appel de modèle facturé ni connexion à des comptes personnels pendant l’audit. La disponibilité réelle des modèles, l’authentification de chaque abonnement et la qualité des réponses restent à confirmer.

### Essai 3D

Le scénario a utilisé Blender 5.1.2, Python, Node.js et Git avec des profils simulés. Création d’une scène et d’un rendu, intégration et réouverture de la vignette vérifiées. L’essai utilise un script de test et ne vérifie ni la capacité d’une IA à l’écrire ni un export compatible avec Dirt Town.

### Copie contrôlée

Sur un dossier fictif, le fichier modele.blend de 32 Mio est passé. À 32 Mio + 1 octet, la copie a renvoyé duoLimit. Un fichier nommé dans .gitignore a été inclus. Le dossier build et le fichier .env ont été exclus. Ce test mesure le traitement des fichiers, pas la validité d’une scène.

### Mémoire de l’application

Sur 30 remplacements de panneaux Web fictifs, les 8 contrôles ont réussi. L’outil a mesuré environ 735 Mo avec un panneau, 932 Mo avec deux, 921 Mo avec le second masqué et 720 Mo après sa fermeture. La fin du test affiche un avertissement GPU, sans échec fonctionnel constaté. Aucun résultat de charge avec cinq agents IA réels.

### Version examinée

Dossier de travail sur la base de 67ea8b6. L’exécutable Studio-Accord-Projet n’est pas signé. Les 104 fichiers JavaScript, HTML et CSS de l’application contrôlés dans app.asar correspondent au dépôt local. L’empreinte du ZIP correspond à celle de la construction. Le dossier dist contient environ 22,0 Go de livraisons et autres fichiers. Rien n’a été supprimé.

### Protection des données

Le profil de test a signalé une écriture provisoire en clair des métadonnées des comptes Web, puis leur rechiffrement. Ce mécanisme est prévu dans accounts-store.js. L’export des comptes Web est aussi lisible en clair et exclut les cookies. Les archives de code suivent un autre mécanisme. Un logiciel autorisé peut accéder au réseau et à des fichiers hors projet avec les droits de l’utilisateur Windows.

### Portée

Revue des parcours et de leurs points de contrôle, avec scénarios automatisés et vérifications ciblées. Les 180 cases non cochées du guide de tests manuels ne correspondent pas à 180 défauts. Elles ne constituent pas non plus une attestation de réussite. L’audit ne certifie ni la sécurité ni la conformité du produit.

Commandes rejouées sur le poste · `npm run lint`, `npm test`, `npm run test:electron`, `npm run test:perf`. Scénario complémentaire · [logiciels locaux](../test/integration/local-software.js).

Empreinte SHA-256 du ZIP Studio-Accord-Projet · `00DF0C3E788C639E7073C9516763AA8073C0AA2335A105D0B4BA320E7A036F76`
