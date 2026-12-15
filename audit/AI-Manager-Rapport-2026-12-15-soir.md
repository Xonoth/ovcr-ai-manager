# AI Manager | Rapport d’avancement

**15 décembre 2026 · Édition du soir · Windows x64**  
Version examinée [Studio-Accords-Chat](../dist/Studio-Accords-Chat/) · Construction de 19 h 04 · Heure de Paris

## 1. AI Manager en bref

**Bêta interne utilisable sous supervision.**

AI Manager réunit désormais la gestion des comptes Web, le développement avec Codex et Claude Code et le pilotage de Blender. **Je recommande de stabiliser cette version avant de la diffuser.** Les essais locaux sont concluants. Il manque surtout un état Git complet et une validation sur les comptes réels.

services Web | profils par équipe, max. | tests unitaires | contrôles Electron
--- | --- | --- | ---
**14** | **5** | **454 / 454** | **1 052 / 1 052**

### Ce qu’on peut faire dès aujourd’hui

| Usage | Avis | Condition à respecter |
| --- | --- | --- |
| Travail quotidien | Utilisable | Choisir un profil par compte et conserver une sauvegarde indépendante du projet. |
| Développement en équipe | Essai encadré | Commencer avec deux profils. Activer les tests et relire le résultat après fusion. |
| Création 3D | Essai concluant | Blender a produit une scène, un rendu et un GLB. Il reste à essayer un vrai projet dans sa cible. |
| Longue mission sans surveillance | À différer | Les interruptions, la consommation et les résultats métier exigent encore une vérification humaine. |
| Diffusion publique | À différer | Identifier une version unique, la reconstruire depuis Git et valider son installation et sa mise à jour. |

**Priorité avant diffusion**

Figer le périmètre de la bêta. **81 fichiers présents dans l’application sont absents du dernier commit.** Le ZIP local existe. Le dernier commit disponible ne contient que la version de novembre.

**Repères**   [package.json](../package.json) · [README.md](../README.md) · [TESTS-MANUELS.md](../TESTS-MANUELS.md) · [audit/BILAN-AI-MANAGER-2026-12-15.md](BILAN-AI-MANAGER-2026-12-15.md)  
Appréciation fondée sur le dossier local, le ZIP de 19 h 04 et les essais du soir. Détails et limites en pages 7 et 8.

## 2. Ce qui a changé depuis ce matin

Le bilan de 8 h 58 portait sur Studio-Accord-Projet. La version du soir ajoute notamment le diagnostic du projet, la reprise des files et les tests après fusion dans les conversations persistantes.

fichiers ajoutés | fichiers modifiés | tests unitaires réussis | contrôles Electron réussis
--- | --- | --- | ---
**10** | **27** | **+30** | **+35**

| Sujet | Bilan du matin | État du soir |
| --- | --- | --- |
| Avant une mission | Un fichier trop grand pouvait bloquer les copies après le début du travail. | Le diagnostic estime la place, indique les exclusions et signale les fichiers bloquants. Le test refuse un texte de 33 Mio avant tout appel. |
| Gros fichiers | 32 Mio par fichier et 256 Mio par copie. | 4 Gio par copie et 1 Gio pour les médias reconnus. Le seuil des autres fichiers reste à 32 Mio. |
| Reprise | Les messages en attente restaient en mémoire. | Les files des abonnements sont chiffrées et reviennent en pause. Un fil peut être restauré sans réactiver ses droits. |
| Plan d’équipe | Un plan invalide bloquait la mission. | Une équipe persistante peut demander un second plan. Deux échecs arrêtent la mission avant les copies. |
| Après fusion | Les vérifications intégrées manquaient dans le fil persistant. | Tests, revue croisée et jusqu’à deux corrections sont configurables. Un échec suspend la file. |
| Autonomie | 10 étapes et 30 minutes au maximum. | Jusqu’à 80 étapes et 4 heures. Critères de réussite, seuil de jetons et tests intermédiaires sont disponibles. |
| Blender et accès | Des scripts créaient déjà des scènes et rendus. | Le Studio pilote une scène ouverte. Les accords du fil distinguent projet, scène, scripts, pièces jointes, hooks et contrôles. |

**Ce qui reste ouvert**

La sauvegarde locale ne couvre pas un changement de PC. Le suivi de l’identité Codex reste limité. La durée maximale d’une mission indique un réglage disponible, sans garantie de résultat sur quatre heures.

**Repères**   [audit/BILAN-AI-MANAGER-2026-12-15.md](BILAN-AI-MANAGER-2026-12-15.md) · [project-health.js](../project-health.js) · [chat-queue.js](../chat-queue.js) · [chat-mission.js](../chat-mission.js) · [team-access.js](../team-access.js) · [chat-crew.js](../chat-crew.js) · [code-duo.js](../code-duo.js)  
Comparaison des fichiers applicatifs des deux archives app.asar, hors dépendances. Les volumes de tests du matin sont repris du bilan précédent.

## 3. Du compte Web au projet de code

Deux parcours coexistent. Les panneaux ouvrent les sites avec leurs propres sessions. L’Espace Code utilise les programmes Codex et Claude Code installés sur Windows pour agir sur un projet local.

### Comptes et historique

Les 14 services sont Claude, ChatGPT, Gemini, Perplexity, Z.ai, Grok, Leonardo AI, Suno, Meshy AI, Google AI Studio, Qwen, DeepSeek, Ideogram et ElevenLabs. Les vues par compte ou par service, les favoris, la palette et les deux panneaux facilitent le passage d’une session à l’autre.

| Fonction | Ce que l’outil sait faire | Point de vigilance |
| --- | --- | --- |
| Comptes Web | Séparer les sessions, régler les rappels de disponibilité et importer ou exporter la liste des comptes. | Les rappels sont manuels. Les sites ne communiquent pas tous un quota exploitable. |
| Historique | Retrouver les liens ChatGPT et Claude.ai visités. Importer des exports JSON et reprendre des sessions locales compatibles. | Un lien ne contient pas le texte. Une suite préparée depuis un export reprend au plus 24 000 caractères, sans pièces jointes. |
| Profils de code | Associer le dossier, les notes et le terminal à chaque profil. Afficher deux sessions côte à côte. | La connexion initiale se fait à l’extérieur. Le mode API Anthropic utilise une clé et un historique distincts. |

### Le cycle de développement

| Étape | Fonctions disponibles et limites pratiques |
| --- | --- |
| Préparer | Le chat accepte un plan, une revue ou des modifications. Il gère les branches de discussion, les consignes du projet, 8 fichiers de contexte et jusqu’à 4 images par message. |
| Éditer et voir | Monaco propose plusieurs onglets, des comparaisons et une restauration par blocs. L’aperçu Web affiche un fichier ou un serveur local avec console et pilotage sur autorisation. |
| Tester et publier | Le projet peut lancer des tests Node, npm, pytest, Go ou Cargo selon les outils présents. Git gère les différences, branches, commits, conflits, envois et récupérations en avance rapide. |
| Étendre | Les Skills réutilisent des consignes. Les hooks déclenchent des scripts. Le panneau MCP accepte jusqu’à 12 outils d’un serveur HTTP sans authentification. OAuth et stdio restent hors de ce panneau. |

**Repères**   [README.md L20](../README.md#L20) · [README.md L319](../README.md#L319) · [README.md L536](../README.md#L536) · [web-history.js](../web-history.js) · [chat-import.js](../chat-import.js) · [project-workbench.js](../project-workbench.js) · [project-tests.js](../project-tests.js) · [project-git.js](../project-git.js) · [studio-mcp.js](../studio-mcp.js)  
Les fonctions décrites ont été relevées dans le code et la documentation locale. L’accès aux services distants n’a pas été testé.

## 4. Quel mode choisir pour une mission ?

Pour un correctif court, commencer avec un seul profil. Passer au Duo pour comparer des variantes ou à une équipe pour répartir des tâches indépendantes.

| Mode | Quand le choisir | Ce qui arrive aux fichiers |
| --- | --- | --- |
| Chat individuel | Corriger un défaut et lancer les tests. | En mode modification, le profil écrit directement dans le projet. Plan et revue restent en lecture seule. |
| Duo | Comparer une proposition Codex avec une proposition Claude. | Deux copies séparées. L’utilisateur choisit les fichiers ou blocs à intégrer. |
| Sous-agents | Confier plusieurs rôles au même profil. | Jusqu’à trois rôles partagent le quota du compte. Ils peuvent analyser ou modifier des copies, avec intégration manuelle ou automatique. |
| Mission ponctuelle | Répartir un objectif unique entre plusieurs comptes. | Un coordinateur et jusqu’à quatre participants. Les changements compatibles sont intégrés. Les conflits restent à arbitrer. |
| Équipe persistante | Retrouver les mêmes profils, tâches, décisions et rapports. | Chaque tour repart de copies actualisées. Les tests après fusion sont facultatifs. Les commandes ciblées sollicitent seulement les membres utiles. |
| Mission autonome | Confier des étapes successives à un profil. | Écriture directe. Par défaut, 4 étapes et 10 minutes. Une réponse ambiguë, une décision ou un échec peut arrêter la suite. |
| Tâche planifiée | Programmer une analyse ponctuelle ou récurrente. | Lecture seule. Application ouverte et PC éveillé. Un retard supérieur à 90 secondes peut faire manquer l’exécution. |

### Combien d’appels pour cinq profils ?

Le plafond annoncé pour une mission ponctuelle est de **10 appels** en coordination simple et de **16** en direct. Un tour persistant peut atteindre **17 appels** avec la nouvelle répartition, hors vérifications. Le seuil de jetons des missions autonomes se contrôle après chaque réponse principale et peut être dépassé.

**Pour un premier essai**

Utiliser un coordinateur et un participant, un seul lot et une commande de test. Le tableau accepte 30 tâches, jusqu’à 8 chemins réservés par tâche et des séries de 1, 2, 3 ou 6 lots. Une réservation organise le travail sans verrouiller le disque.

**Repères**   [chat-crew.js L32](../chat-crew.js#L32) · [chat-crew.js L229](../chat-crew.js#L229) · [team-workflow.js](../team-workflow.js) · [persistent-crew.js](../persistent-crew.js) · [chat-checks.js](../chat-checks.js) · [chat-mission.js](../chat-mission.js) · [code-studio.js](../code-studio.js) · [README.md L110](../README.md#L110)  
Les montants en appels sont des plafonds pour les modes indiqués. La consommation réelle des abonnements n’a pas été mesurée.

## 5. La chaîne 3D fonctionne en local

Blender 5.1.2 a exécuté les essais sur une scène temporaire. Le test unitaire couvre l’export GLB. Le scénario Electron vérifie le passage par l’interface, les logiciels locaux, le partage et la révocation des droits.

contrôles logiciels locaux | par média reconnu | par copie de projet | fichiers par copie
--- | --- | --- | ---
**90 / 90** | **1 Gio** | **4 Gio** | **8 000**

### Ce que les essais démontrent

| Opération | Résultat observé | Ce qui reste à démontrer |
| --- | --- | --- |
| Scène ouverte | Connexion, inspection, création et transformation d’objets dans Blender. Plusieurs demandes sont exécutées à la suite. | Stabilité sur une scène complexe, avec les extensions et les textures du projet réel. |
| Rendu et versions | Création d’une image, comparaison de rendus, sauvegarde de la scène et lecture de la vignette après réouverture. | Qualité visuelle, temps de rendu et récupération des ressources externes après déplacement. |
| Export GLB | Un vrai fichier a été exporté. Le Studio contrôle son en-tête et la longueur déclarée. | Import dans l’application cible, échelle, axes, matériaux et comportement du modèle. |
| Copie de projet | Un fichier factice de 33 Mio portant l’extension .blend a été copié puis vérifié. Renommé en .txt, il a été refusé avant le départ des agents. | Le test à 33 Mio ne mesure ni les performances à 1 Gio ni la validité géométrique de la scène. |

### Essai recommandé sur le véhicule Dirt Town

**1. Préparer une copie de référence.** Rassembler la scène et ses textures. Contrôler les exclusions et la place disponible. Le diagnostic compte les copies et une sauvegarde. Avec quatre copies de 2 Gio, prévoir au moins 10 Gio supplémentaires, puis une marge pour les rendus.

**2. Confier la scène à un seul responsable.** Le second profil peut vérifier les dimensions ou préparer les matériaux dans des fichiers distincts. La scène Blender ouverte est commune. Les fichiers binaires doivent rester séparés jusqu’au choix de la version à retenir.

**3. Démontrer le résultat.** Fermer puis rouvrir le projet, retrouver les textures, comparer le rendu et importer le GLB dans la cible. Pour un mod, consigner le résultat en jeu avant de déclarer le véhicule terminé.

**Repères**   [blender-studio.js](../blender-studio.js) · [blender-studio.py](../blender-studio.py) · [test/unit/blender-studio.test.js](../test/unit/blender-studio.test.js) · [test/integration/local-software.js](../test/integration/local-software.js) · [test/unit/code-chat.test.js L1887](../test/unit/code-chat.test.js#L1887) · [code-duo.js L10](../code-duo.js#L10)  
Les scripts d’essai sont fournis par le projet. Le jeu et les fichiers du véhicule n’ont pas été utilisés pendant les tests.

## 6. Que récupère-t-on après un arrêt ?

Les mécanismes de récupération sont plus complets ce soir. Ils couvrent des besoins différents. Une sauvegarde de discussion ne permet pas de reconstruire les fichiers du projet.

| Élément | Ce qui est conservé | Limite à retenir |
| --- | --- | --- |
| Conversations | Trois emplacements chiffrés sur ce PC pour les fils d’abonnement du projet. Sauvegarde automatique, manuelle et avant suppression. | Chaque emplacement remplace sa version précédente. La restauration crée un fil avec ses tâches et décisions, sans session, droits ni points de restauration. |
| File d’attente | Jusqu’à 10 messages par discussion et 48 Mio au total. Les files d’abonnement reviennent en pause et filtrent les demandes déjà enregistrées. | La file API disparaît à la fermeture. Pour un travail interrompu, les dernières secondes peuvent manquer. Vérifier les copies avant de repartir. |
| Fichiers texte | Les points de restauration conservent jusqu’à 20 états par archive, dans une enveloppe de 4 Mio. Chaque version de texte est limitée à 512 Kio. | Un fichier exclu, volumineux ou binaire peut ne pas être couvert. Conserver une copie complète et indépendante du projet. |
| Comptes Web | Sessions séparées et récupération des métadonnées. Le profil de test a signalé une écriture provisoire en clair, suivie du rechiffrement de deux fichiers. | L’export JSON est lisible en clair et exclut les cookies. Il ne transfère ni les sessions ni les discussions de l’Espace Code. |

### Décisions à prendre avant de donner des droits durables

Pour **Claude Code**, l’application vérifie le répertoire et peut comparer une empreinte si l’outil fournit une identité. Pour Codex, le contrôle observé distingue le mode ChatGPT du mode API. Il ne démontre pas à lui seul que le même utilisateur a repris le profil. Garder un profil dédié par identité.

Les **accords du fil** distinguent les modifications, les pièces jointes, les scripts, les logiciels, la scène et les vérifications. Un script, un hook ou un test peut agir avec les droits Windows du compte. L’option « Scripts seuls » couvre aussi les scripts créés ou modifiés plus tard. Révoquer un accord ne met pas fin à un processus déjà lancé.

**Réglage conseillé**

Sur un nouveau projet, commencer en lecture seule et autoriser une opération à la fois. Examiner les fichiers joints et les exclusions. Les copies d’agents n’appliquent pas les règles du fichier .gitignore.

**Repères**   [code-recovery.js](../code-recovery.js) · [chat-queue.js](../chat-queue.js) · [chat-revisions.js](../chat-revisions.js) · [accounts-store.js](../accounts-store.js) · [code-tools.js L114](../code-tools.js#L114) · [team-access.js](../team-access.js) · [script-grants.js](../script-grants.js) · [SECURITY.md](../SECURITY.md)  
Observation locale des mécanismes de l’application. La portée de cette revue ne couvre pas une certification de sécurité ou de conformité.

## 7. Résultats des essais Windows

Les tests ont utilisé des données temporaires. Electron, le disque et les programmes locaux ont réellement fonctionné. Les services Web, les identités, les réponses IA et plusieurs confirmations ont été simulés.

| Essai | Résultat | Ce que le contrôle établit |
| --- | --- | --- |
| Analyse ESLint | Réussie | La commande npm run lint se termine sans erreur. |
| Tests unitaires | 454 / 454 | Le premier passage a ignoré le cas Blender. La suite complète relancée avec Blender a réussi sans omission. |
| Intégration Electron | 1 052 / 1 052 | 47 scénarios du lanceur standard, dont les comptes, le terminal, le chat, les équipes, Git et la récupération. |
| Logiciels locaux | 90 / 90 | Rejeu ciblé avec Blender 5.1.2, Python, Node.js et Git. Une partie de ces contrôles figure déjà dans la suite Electron. |
| Réglages Electron | 28 / 28 | Comportement des options de protection du binaire sur des applications de test. |
| Cookies | 17 / 17 | Chiffrement, changement de version et retour arrière sur des profils de test. |
| Performance | 8 / 8 | 30 remplacements de panneaux fictifs. Une seule vue Web subsiste et le tas JavaScript augmente de 1 Mo. |

### Mémoire totale observée avec des pages Web fictives

| Situation | Mémoire |
| --- | ---: |
| Au démarrage | 370 Mo |
| Un panneau | 603 Mo |
| Deux panneaux | 815 Mo |
| Second masqué | 807 Mo |
| Second fermé | 588 Mo |
| Après 30 remplacements | 619 Mo |

Fermer le deuxième panneau a libéré environ **219 Mo** par rapport à son état masqué. Après 30 remplacements, la consommation se situe 16 Mo au-dessus du premier panneau. Ces chiffres dépendent de la machine et ne prédisent pas la charge de cinq agents réels.

**Comment lire les chiffres**

Les scénarios complémentaires recouvrent une partie des suites principales. Les additionner gonflerait le bilan. Les essais ne mesurent ni la qualité des réponses des modèles ni le coût d’une mission réelle.

**Repères**   [package.json](../package.json) · [test/integration/run.js](../test/integration/run.js) · [test/integration/harness.js](../test/integration/harness.js) · [test/integration/perf.js](../test/integration/perf.js) · [test/integration/local-software.js](../test/integration/local-software.js) · [test/packaged/fuses.js](../test/packaged/fuses.js) · [test/packaged/cookies.js](../test/packaged/cookies.js)  
Poste Windows x64 · Node.js 26.14.0 · npm 11.21.3 · Electron 45.3.2 · Exécution locale du 15 décembre 2026.

## 8. Le dépôt Git ne suffit pas à recréer le ZIP

Le dernier paquet local est Studio-Accords-Chat, créé à 19 h 04. Son exécutable et son manifeste indiquent encore 1.13.0, comme la version de novembre. Deux installations différentes peuvent donc afficher le même numéro.

fichiers suivis modifiés | fichiers non suivis | sources hors commit | taille du ZIP
--- | --- | --- | ---
**31** | **126** | **81** | **143,6 Mio**

### État des sources avant création de ce rapport

La branche main et la référence locale origin/main pointent sur **67ea8b6** du 30 novembre. Le tag v1.13.0 pointe sur **8eccb39** du 29 novembre. Parmi les 126 fichiers non suivis, 54 sont à la racine, 27 dans renderer, 41 dans test et 4 dans audit. Les 81 fichiers de la racine et de renderer sont embarqués. Le code de l’application est passé de **33 fichiers au tag v1.13.0 à 114 aujourd’hui**, hors tests et dépendances.

| Contrôle | Constat |
| --- | --- |
| Contenu du ZIP | Les 155 fichiers correspondent par empreinte au dossier de livraison. Les 114 sources JS, Python, HTML et CSS et les six polices correspondent aux fichiers locaux. |
| Démarrage | Sur un profil vierge, le ZIP extrait a créé ses données. Une première détection a échoué en mode masqué. Un second contrôle a trouvé les commandes Comptes, Espace Code et Historique dans la fenêtre masquée. L’affichage visible reste à valider. |
| Reconstruction | Dans un dossier vierge, npm ci --offline puis npm run dist ont réussi avec 236 fichiers locaux, dont les sources non suivies. Le dossier audit était exclu. Le scénario des terminaux sur ces sources a réussi ses 24 contrôles. |
| Différences | Les 264 fichiers communs des archives applicatives sont identiques. La reconstruction ajoute deux doublons de composants ConPTY. Le dossier de livraison ajoute deux notices. L’exécutable et l’archive app.asar ont des empreintes différentes. |
| Signature et suivi | Les réglages Electron et l’empreinte embarquée sont conformes au contrôle local. Windows indique que l’exécutable est non signé. Les tests automatiques sur GitHub prévoient Node 24. Leur exécution distante reste à vérifier. |

### Identification du paquet contrôlé

[OVCR-AI-Manager-Studio-Accords-Chat.zip](../dist/Studio-Accords-Chat/OVCR-AI-Manager-Studio-Accords-Chat.zip)  
SHA-256   `046E785A8397ED99E8CD65AA42A655399628261DC238E7AA7E3F117E04FFEECE`

**Repères**   [scripts/dist.js](../scripts/dist.js) · [scripts/fuses.js](../scripts/fuses.js) · [test/packaged/zip.ps1](../test/packaged/zip.ps1) · [.github/workflows/ci.yml](../.github/workflows/ci.yml) · [package-lock.json](../package-lock.json)  
Inventaire local avant rapport · 44 dossiers Studio dans dist · 24,96 Go pour l’ensemble de dist · Aucun paquet d’origine remplacé.

## 9. Plan de stabilisation proposé

Je propose deux étapes. Les priorités P0 préparent une bêta interne élargie. Les priorités P1 conditionnent la diffusion publique. Chaque étape se termine par un résultat vérifiable.

| Priorité | Action proposée | Critère de réussite |
| --- | --- | --- |
| P0 · Version | Relire les 81 sources et les tests associés. Enregistrer les fichiers utiles dans Git, attribuer un numéro distinct et conserver l’empreinte du paquet. | La construction réussit depuis le seul commit retenu. Le numéro affiché permet d’identifier le ZIP. Les notices font partie de la livraison. |
| P0 · Comptes | Tester un profil de chaque outil, puis trois profils Codex et deux Claude Code. Inverser les connexions après redémarrage. Vérifier modèle, quota, historique et dossier. | L’identité attendue est confirmée ou signalée comme inconnue. Une reconnexion au mauvais compte ne donne pas silencieusement accès au fil initial. |
| P0 · Données | Tester une mise à jour depuis novembre sur une copie de profil. Interrompre un travail et restaurer séparément une discussion et les fichiers du projet. | Les comptes et décisions sont retrouvés. Aucun double envoi ni accord restauré. Les fichiers correspondent à la sauvegarde indépendante. |
| P1 · Équipe | Essayer un projet réel avec un conflit, un test en échec, un quota manquant et une révocation pendant le travail. | Le lot suivant attend la résolution. L’utilisateur distingue ce qui est fusionné, bloqué ou à reprendre et peut lire les résultats des tests. |
| P1 · 3D | Réaliser le scénario du véhicule, d’abord avec deux profils. Mesurer la durée, la place occupée et les appels consommés. | Le projet rouvert retrouve ses ressources. L’export est accepté dans la cible et le comportement est contrôlé en jeu. |
| P1 · Diffusion | Tester le ZIP sur un second poste, y compris le terminal et les logiciels locaux. Décider de la signature et documenter le retour arrière. | Une installation vierge et une mise à jour passent la recette. L’équipe sait identifier une version défaillante et revenir à un état connu. |

**Après stabilisation**

Évaluer une sauvegarde portable chiffrée, une meilleure identification des profils et le suivi des projets volumineux. Le guide contient 180 cases non cochées sur plusieurs versions, dont 44 pour l’Espace Code. Ces cases indiquent des vérifications à documenter.

**Ma recommandation est de continuer les essais supervisés sur des projets sauvegardés.** Réserver la diffusion publique à une version dont les profils, la reprise et la livraison ont été vérifiés en conditions réelles.

**Repères**   [TESTS-MANUELS.md L17](../TESTS-MANUELS.md#L17) · [TESTS-MANUELS.md L174](../TESTS-MANUELS.md#L174) · [TESTS-MANUELS.md L411](../TESTS-MANUELS.md#L411) · [DISTRIBUTION-LISEZ-MOI.txt](../DISTRIBUTION-LISEZ-MOI.txt) · [audit/PLAN-ESPACE-CODE.md](PLAN-ESPACE-CODE.md)  
Aucun compte personnel connecté, aucun appel de modèle facturé par ces essais, aucun commit ni envoi distant effectué.
