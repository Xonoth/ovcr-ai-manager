# [OVCR] AI Manager

**Version 1.16.2 · Bêta interne Windows x64 du 21 décembre 2026**

La 1.16.2 affiche le **numéro de version** en bas de la barre des comptes, en haut de la fenêtre quand cette barre est repliée, et en bas à droite dans l’Espace Code. Cliquez sur le numéro pour consulter la date et les nouveautés hors ligne. La touche **Échap** ferme la fiche et vous ramène à votre discussion. Les informations techniques restent disponibles dans **… → Diagnostic**.

La 1.16.2 corrige aussi l’affichage des autorisations d’équipe. Après un changement de partage des logiciels, la case **Modifications du projet** reflète le choix enregistré, même lors d’une réouverture immédiate.

La 1.16.1 corrige trois problèmes lors des changements rapides de fenêtre. Après une modification de la mémoire ou du résumé du projet, le chat attend la mise à jour du fil avant d’accepter le prochain message. Le panneau des autorisations reste utilisable quand on le rouvre aussitôt. Le retour au chat depuis le tableau des agents ne ferme plus le panneau d’équipe qu’on vient d’ouvrir.

Le chat de l’Espace Code affiche les réponses en Markdown pendant la rédaction. Il utilise davantage la largeur disponible, conserve la position de lecture et permet de revenir au dernier message. Les réponses finales remplacent les textes intermédiaires et le fil précédent est masqué pendant un changement de profil.

**Un poste de travail de bureau (Windows) pour utiliser plusieurs services d'IA web avec plusieurs comptes, sans jongler entre navigateurs.** Chaque compte dispose de sessions isolées (cookies séparés), chaque IA s'ouvre dans un panneau intégré, et un suivi de « cooldown » par service (rappel réglable : 5 h, 24 h, chaque samedi, le 1er du mois…) aide à gérer les quotas gratuits.

Pensé à l'origine pour la communauté [OverCreep](https://overcreep.ovh), publié ici pour quiconque en a l'usage.

> **Avertissement de non-affiliation** — Ce projet n'est affilié à, ni approuvé par, aucun des fournisseurs d'IA mentionnés (Anthropic/Claude, OpenAI/ChatGPT, Google/Gemini et Google AI Studio, Perplexity, Z.ai, xAI/Grok, Leonardo AI, Suno, Meshy AI, Alibaba/Qwen, DeepSeek, Ideogram, ElevenLabs). Les noms et marques citées appartiennent à leurs propriétaires respectifs et ne sont utilisés qu'à des fins d'identification.
>
> **Responsabilité d'usage** — AI Manager affiche les interfaces web des services et peut lancer les outils officiels de développement installés sur Windows. Chaque fournisseur gère la connexion et la facturation. Respectez ses conditions, en particulier les règles sur les abonnements individuels et les limites d’usage.

## Aperçu

<!-- Captures d'écran à ajouter dans docs/ (dossier pas encore créé), puis à référencer ici :
![Vue principale — barre des comptes et panneau IA](docs/screenshot-main.png)
![Vue scindée — deux services côte à côte](docs/screenshot-split.png)
-->

*(Captures d'écran à venir.)*

## Fonctionnalités

- **Multi-comptes isolés** : chaque compte utilise une partition Electron dédiée (`persist:<profil>`) — cookies et sessions strictement séparés. L'unicité du profil est imposée par l'app.
- **14 services IA intégrés** : Claude, ChatGPT, Gemini, Perplexity, Z.ai, Grok, Leonardo AI (images), Suno (musique), Meshy AI (3D), Google AI Studio, Qwen, DeepSeek, Ideogram (images) et ElevenLabs (voix). En ajouter un est un pattern simple et documenté (voir [Contribuer](#contribuer)).
- **« Quel compte a encore Claude ? » en deux clics** (1.13.0) : la barre des comptes a deux onglets. **Par compte** : une ligne par compte, ses services visibles quand on le déplie, favoris (★) en tête. **Par service** : on choisit un service et on voit tous les comptes, ceux hors cooldown en premier. Services inutilisés masquables (« Services affichés… »), sans rien supprimer.
- **Suivi de quota (« cooldown ») par service** et par compte : un clic sur la pastille d'un service (« libre ») le marque comme vidé, avec compte à rebours visible (« ⏳ 4h 29m ») et réactivation automatique (« ✓ 14:05 »). Ces rappels Web sont **manuels**. Les compteurs de l’Espace Code utilisent les rapports des outils officiels. Depuis la 1.12.0, le rappel suit une **règle par service**, réglable dans « Durées de cooldown » (menu « … » de la barre du haut) : une durée après le marquage (par défaut 5 h pour Claude et Gemini, 24 h pour la plupart), ou une remise à zéro à heure fixe (par défaut le samedi 00:00 UTC pour Ideogram, le 1er du mois 00:00 UTC pour Meshy, selon leurs pages d'aide). La fenêtre rappelle la règle publiée par chaque service, ou « non publié ». **Clic droit** sur une pastille de cooldown : saisir l'heure de remise à zéro affichée par le service lui-même. Annuler un cooldown en cours demande une confirmation (deux clics) ; une échéance incohérente (horloge de l'ordinateur modifiée) est signalée.
- **1 ou 2 panneaux IA** côte à côte, colonnes redimensionnables. Chaque panneau a un en-tête : service, compte, état du cooldown, recharger, ouvrir dans le navigateur, fermer (libère la mémoire). En vue scindée, le panneau qui recevra le prochain service est surligné ; un clic sur l'autre le choisit.
- **Export / import des comptes** (menu « … ») : fichier JSON **en clair** (noms, e-mails, profils, cooldowns et durées de cooldown ; jamais de cookies ni de sessions), pour sauvegarder ou changer de PC. À l'import : résumé, un choix pour les comptes en conflit (ignorer, remplacer, ou importer comme nouveaux comptes) et, si le fichier en contient, la reprise des durées de cooldown ; copie de la liste actuelle (et des durées) faite avant.
- **Palette rapide (Ctrl+K, ou Ctrl+Maj+K depuis un site)** : taper « claude » liste les comptes qui ont Claude, hors cooldown d'abord ; « perso » les services du compte Perso ; « scindée » les actions. Flèches et Entrée ; Ctrl+Entrée ouvre dans l'autre panneau.
- **Raccourcis clavier** (F1 pour la liste ; pensés pour un clavier AZERTY) : Ctrl+1 / Ctrl+2 (par compte / par service), Ctrl+Maj+S (vue simple / scindée), Ctrl+Tab (panneau cible), Alt+↓ / Alt+↑ (même service, compte suivant / précédent hors cooldown), F5 ou Ctrl+R (recharger le **panneau**, plus toute l'application). La barre de menu est masquée : la touche Alt l'affiche.
- **Page d'aide intégrée** (bouton « Aide ») : description et cas d'usage de chaque IA, pour les utilisateurs qui ne les connaissent pas toutes.
- **Éditeur de code intégré** (Monaco, celui de VS Code) avec explorateur de fichiers local — chargé paresseusement au premier clic, avec éditeur de secours si Monaco échoue.
- **Interface locale** avec polices et icônes embarquées, sans CDN ni télémétrie OVCR. Les sites et les outils externes contactent leurs fournisseurs.
- **Stockage résilient** : écritures atomiques (jamais de fichier à moitié écrit, même en cas de coupure), sauvegarde automatique de la génération précédente, récupération proposée en cas de corruption ou de fichier manquant, aucune sauvegarde jamais écrasée sans copie, format de données versionné (une version plus ancienne relit toujours les comptes ; pour les cooldowns de plus de 24 h de la 1.12.0, elle affiche « échéance incohérente » sans rien perdre, voir [SECURITY.md](SECURITY.md) §6).
- **Erreurs claires dans les panneaux IA** : service injoignable, pas de connexion, certificat refusé, panneau planté ou figé → message explicite et actions (Réessayer, Recharger le service, Ouvrir dans le navigateur, Fermer le panneau, informations de diagnostic). Jamais confondu avec un quota.
- **Diagnostic local** (menu « … » → « Diagnostic ») : versions, état du stockage, mémoire, derniers événements — expurgés (aucun e-mail ni URL complète), à copier pour signaler un problème. Journal dans `%APPDATA%\ai-manager\logs`. Rien n'est envoyé.

## Espace Code · aperçu Windows

Ouvrez **Espace Code** dans la barre du haut ou recherchez « Espace Code » avec **Ctrl+K**. Les sessions Codex et Claude Code s’affichent directement dans AI Manager. Les deux outils sont facultatifs et s’installent séparément.

### Première utilisation

1. Créez un profil pour Codex ou Claude Code. Un profil correspond à un compte.
2. Suivez la carte **Préparer** dans le chat : installer l’outil officiel, se connecter, choisir un dossier de projet. Les étapes déjà faites sont cochées.
3. Envoyez votre premier message. Le chat démarre en lecture seule.

AI Manager trouve les outils installés avec leur installateur officiel, winget ou npm, l’application Codex du Microsoft Store et les programmes accessibles par le PATH. La recherche reprend quand vous revenez dans la fenêtre. Claude Code demande un abonnement Claude payant.

### Lire et copier les réponses

Le chat met en forme les titres, listes, cases à cocher, tableaux, citations et blocs de code pendant la rédaction. Une fois la réponse terminée, **Source Markdown** affiche le texte d’origine et **Aperçu** rétablit la mise en forme. **Copier** à côté de l’auteur reprend le Markdown complet.

Dans un bloc de code, **Copier** ne prend que le code et **Retour à la ligne** replie les lignes longues. Les tableaux larges défilent horizontalement. Les liens web et chemins de projet se copient sans ouverture automatique. Le HTML reste du texte et le chat ne télécharge pas les images référencées dans le Markdown.

### Logiciels locaux et rendus 3D

1. Sélectionnez votre projet dans **Espace Code**. Ouvrez **Outils et agents → Logiciels locaux**, ou **Agents → Nouvelle mission → Logiciels locaux**.
2. Cochez les installations à utiliser. La détection cherche dans le PATH, des dossiers d’installation et certains sous-dossiers du projet, notamment `build/<atelier>/outils/`. **Ajouter un exécutable** permet de choisir une autre installation. Vérifiez le chemin de chaque programme, y compris si plusieurs versions sont proposées.
3. Cochez **Partager avec les agents** pour chaque programme utilisable dans les copies de travail, puis enregistrez. Les choix sont communs aux profils du projet. Pour retirer l’accès, décochez le programme et enregistrez à nouveau. Une mise à jour de l’exécutable impose de valider la nouvelle empreinte.
4. En chat direct, choisissez **Logiciels locaux** dans le sélecteur d’accès, envoyez votre demande et vérifiez chaque lancement. Le sélecteur revient en lecture seule après l’envoi. Ce mode utilise le relais MCP local et ne se combine pas avec une file active, un autre serveur MCP, le pilotage Web ou une mission autonome.
5. En mode Agents ou sous-agents avec copies, les programmes partagés sont proposés automatiquement pendant les étapes d’écriture. Le coordinateur connaît leurs noms dès la répartition. Le programme peut rester dans le dossier `build` exclu des copies. Écrivez les scripts et les sorties dans la copie, par exemple dans `modeles/`, en créant d’abord ce dossier.
6. Dans **Agents → Nouvelle mission**, cochez les installations voulues sous **Autoriser pour cette mission**. Au lancement, vérifiez les chemins dans la fenêtre Windows et choisissez **Autoriser la sélection pour la mission**. Vous pouvez aussi revenir à **Valider chaque lancement**. L’accord couvre tous les participants et leurs reprises, jusqu’à la fin ou à l’arrêt de cette mission. Les autres logiciels partagés conservent leurs confirmations individuelles. Les cases sont décochées pour la mission suivante. Le bouton **Tester Blender** reste indépendant.

Les programmes autorisés et leurs scripts utilisent vos droits Windows et peuvent accéder au réseau et à des fichiers hors du projet. Réservez l’accord unique aux projets de confiance. Le tableau de bord indique la portée de l’accord et le chat identifie chaque lancement couvert. L’outil Git local conserve ses trois opérations de consultation.

Exemple de demande

> Crée une petite scène Blender avec une caméra et un éclairage. Écris un script Python dans le projet et utilise local_run pour enregistrer camion.blend et rendre camion.png. Affiche le résultat dans le chat.

Blender s’exécute en arrière-plan avec un script Python ou une scène existante. Choisissez des noms neufs pour les sorties. Les agents peuvent aussi lancer des scripts Python et Node.js, consulter Git (état, statistiques des différences, dix derniers commits) ou appeler un autre exécutable choisi manuellement avec des arguments. Chaque lancement est limité à cinq minutes. Les fichiers .blend et les autres formats 3D et médias reconnus peuvent atteindre 1 Gio par fichier dans les copies. Les checkpoints textuels ne remplacent pas une sauvegarde de la scène.

### Diagnostic et sauvegardes du projet

Dans **Espace Code → Chat → Projet**, choisissez de une à quatre copies. L’estimation inclut une sauvegarde de l’arborescence admissible. L’onglet affiche les exclusions, des noms potentiellement sensibles, les dépendances à vérifier, les tests disponibles, les logiciels partagés et les dernières informations connues sur les profils. Les versions dépendent des outils installés. Les compteurs de quota, quand ils sont connus, datent de moins de deux minutes. Le diagnostic n’exécute aucun test du projet. Les alertes par nom ne détectent pas tous les secrets. Vérifiez le contenu avant de le partager.

**Duo** et les équipes avec copies vérifient les limites et l’espace disponible avant de lancer les agents. Les nouveaux fichiers, les données Git et la croissance des rendus peuvent demander davantage de place. Un fichier exclu ne sera pas fourni dans la copie initiale. Un chemin bloquant est indiqué dans le diagnostic.

**Projet → Sauvegardes** donne accès aux conversations de l’abonnement sélectionné pour le projet courant. AI Manager conserve trois emplacements chiffrés sur ce PC, chacun remplacé lors de la prochaine opération de même type.

- La copie automatique est mise à jour après un tour et lors de l’enregistrement du tableau d’équipe.
- **Sauvegarder maintenant** conserve une version manuelle indépendante.
- La suppression d’une discussion locale liée au projet conserve une copie avant suppression. Pour effacer une ancienne copie, sélectionnez **Supprimer** pour chaque emplacement concerné.

**Restaurer dans un nouveau fil** recrée les messages, l’équipe, ses tâches, décisions et notes épinglées. Un résumé local amorce la prochaine session. Les notes privées du projet et sa mémoire commune sont consultables dans la sauvegarde. Les fichiers du disque, les points de restauration des fichiers, les sessions de connexion et les accords d’exécution ne sont pas rétablis. Si l’archive active est illisible, une confirmation permet de la mettre de côté et de reconstruire l’historique à partir du fil choisi. Restaurez les autres fils séparément. Conservez une sauvegarde indépendante du projet et des données Windows.

Au premier accès au profil, le dernier fil du projet interrompu ou en attente se rouvre. Pendant le travail, une partie de la réponse et de la progression est enregistrée lors des mises à jour espacées d’au moins deux secondes. Les dernières secondes peuvent manquer. Comparez les copies encore ouvertes, vérifiez les fichiers déjà créés, puis utilisez **Préparer la reprise** pour relire le brouillon. Aucun lancement automatique après redémarrage.

Le chat affiche les sorties et les aperçus PNG ou JPEG de 8 Mio maximum. Cliquez sur l’image pour l’agrandir. Une vignette compressée est conservée dans l’historique chiffré du coordinateur, dans la limite de 2 Mio de vignettes par archive. Le fichier original reste sur disque. Un appel de prévisualisation affiche l’image localement. Le journal de commande est transmis à l’agent.

### Orchestrer plusieurs comptes

Dans **Agents → Nouvelle mission**, choisissez **Mission ponctuelle** pour un objectif unique ou **Équipe persistante** pour retrouver vos profils au fil de la discussion. Le mode ponctuel reste sélectionné au premier lancement.

1. Connectez chaque abonnement dans un profil distinct. Dans **Espace Code**, sélectionnez le profil qui coordonnera le travail puis son projet. Le coordinateur peut être Codex ou Claude Code.
2. Cliquez sur **Agents → Nouvelle mission**. Décrivez le résultat attendu et cochez un à quatre autres profils. Vous pouvez mélanger les deux outils ou choisir plusieurs profils du même outil. Une indication comme « API et données » suggère un domaine au coordinateur. Le plan final est visible dans le tableau de bord.
3. Réglez séparément le **modèle** et le **raisonnement** du coordinateur et de chaque profil coché. **Auto** laisse le choix à l’outil. Le coordinateur conserve ses choix pour le plan, les ajustements et le bilan. Les participants gardent les leurs pendant la concertation, le travail et les reprises. Vérifiez les profils, les droits et le nombre maximal d’appels avant de confirmer. La mission ouvre un nouveau fil d’abonnement. Aucun profil de remplacement n’est choisi en cas de quota épuisé. Les profils occupés, en Duo, avec une file d’attente ou des copies à comparer sont indisponibles.
4. Pour une **mission ponctuelle**, choisissez une commande dans **Corrections et tests** pour activer **Corriger et tester**. Deux réglages indépendants permettent d’autoriser de zéro à deux corrections directes du coordinateur en cas d’échec des tests, et de zéro à deux renvois aux participants si les tests passent mais que le résultat est insuffisant. Les renvois sont désactivés par défaut. Les tests exécutent du code du projet sur votre PC. Vérifiez la commande et réservez ce mode à un projet de confiance.
5. Suivez **Agents → Tableau de bord**. Le coordinateur répartit le travail. Les participants préparent simultanément leurs propositions en lecture seule. Chacun reçoit le plan commun et toutes les notes avant de modifier sa copie. Après masquage des secrets, les propositions et les comptes rendus sont transmis en entier. La limite est de 32 Kio par message encodé en JSON. Une proposition trop longue bloque les écritures. Un compte rendu trop long écarte la copie concernée et suspend les essais.
6. AI Manager sauvegarde les fichiers remplacés ou supprimés puis intègre les changements compatibles. En cas de conflit ou de travail incomplet, les tests automatiques restent suspendus. Les modifications déjà intégrées restent dans le projet.
7. Après une intégration complète, AI Manager lance la commande choisie. Si vous avez autorisé les corrections, le coordinateur reçoit un extrait du journal d’échec et peut modifier directement le projet avant le prochain essai. Un échec ne rétablit pas automatiquement la version précédente.
8. Consultez séparément le résultat de la commande et le **bilan du coordinateur** dans le tableau de bord et le chat. La relecture est en lecture seule. Elle confronte chaque proposition aux fichiers intégrés et précise les preuves et les contrôles manquants. **Objectif validé** exige une intégration complète, un dernier essai réussi, tous les fichiers intégrés ou modifiés par une réparation déclarés relus et tous les critères déclarés vérifiés, sans réserve. La liste de ces fichiers est constatée par AI Manager. La suppression d’un fichier de test empêche cette validation, et un test modifié par une réparation est signalé en tête du bilan. **Validation partielle** signale une couverture incomplète. Les éléments du bilan reposent sur les observations du coordinateur. Un essai manuel reste nécessaire pour tout comportement que les tests ne reproduisent pas.

Si les renvois sont autorisés, le coordinateur peut confier un écart corrigeable dans le projet à un ou plusieurs participants parmi ceux de la mission. Chacun reçoit le critère, la preuve et les consignes sur une nouvelle copie du projet intégré. Après la fusion, AI Manager vérifie à nouveau la commande, lance les tests et fait relire le résultat cumulé. Le tableau conserve le bilan précédent, les fichiers, les sauvegardes et les résultats de chaque tour. Les modifications déjà intégrées restent disponibles si vous arrêtez la mission.

Pour un modèle articulé, mentionnez la **cohérence mécanique** dans la demande et sélectionnez une commande de test. Le coordinateur examine la course utile, la transmission de l’effort, les interférences et le dégagement. Il doit justifier ses observations et distinguer les défauts des essais à réaliser en conditions réelles. Un point mort ou une traversée de pièces détectés pendant la manœuvre demandée ont priorité sur les compléments de tests. Si un renvoi est disponible, le responsable reçoit le fichier source à corriger et une cible mesurable. Une reprise limitée aux tests laisse le défaut ouvert. Une modification de la source est nécessaire et le coordinateur doit encore contrôler le résultat. Cette revue dépend des mesures réalisées par les participants et des outils du projet. Quand le mouvement corrigé change aussi la durée attendue, le coordinateur peut demander en parallèle à un autre agent de recalculer la borne physique et de vérifier le mouvement à chaque pas. Les commandes ordinaires doivent conserver leur réponse à impulsion égale.

Un renvoi coûte au plus un appel par participant et un bilan du coordinateur. Avec quatre profils, sans coordination en direct, deux corrections après échec et deux renvois, le plafond est de 18 appels. Le budget des réparations après échec est commun à tous les tours. Une simple vérification manuelle ne déclenche pas de renvoi. Une reprise sans nouveau changement arrête les renvois après le contrôle. Une nouvelle mission repart sans autorisation de renvoi.

Si la répartition échoue, ouvrez la mission dans le **Tableau de bord** avec le profil coordinateur et le même projet. **Reprendre la demande** recopie l’objectif dans le formulaire. Vérifiez les participants et leurs priorités, puis confirmez le lancement. La reprise du texte seule ne déclenche aucun appel.

En mode ponctuel, le coordinateur doit attribuer une tâche à chaque profil sélectionné. Si le projet est vide, il peut commencer par vérifier les prérequis. Une répartition incomplète ou illisible interrompt la mission avant la création des copies. Les messages d’avancement sont séparés du plan final.

#### Continuer avec une équipe persistante

1. Choisissez **Équipe persistante**, cochez les participants et réglez leur modèle, leur raisonnement et leur domaine. Ouvrez **Choisir les accès** pour préparer les autorisations du fil, puis cliquez sur **Créer l’équipe et envoyer**. La coordination en direct est active dans ce mode.
2. Cliquez sur **Ouvrir le chat**. Le bouton **Équipe persistante** au-dessus de la saisie ouvre la liste des agents, leurs réglages, les quotas et les mémoires. Le compteur affiche les participants hors pause, sans le coordinateur.
3. Envoyez votre prochaine demande dans le même fil. Après redémarrage, sélectionnez le profil coordinateur et le même projet, puis le fil marqué **Équipe** dans son historique. Les profils, domaines, réglages et journaux sont conservés. Une opération interrompue ne redémarre jamais d’elle-même. Vérifiez les copies en attente avant de continuer.

| Message | Comportement |
|---|---|
| « Que reste-t-il à faire ? » | Le coordinateur choisit qui solliciter et peut répondre seul. |
| « @Coordination Résume les décisions sur les matériaux. » | Réponse du coordinateur en lecture seule, sans lancer les participants. |
| « @Claude1 Revois les textures. » | Seul ce participant reçoit une tâche du coordinateur. |
| « @Codex1 @Claude2 Vérifiez ensemble les dimensions. » | Les deux profils nommés sont sollicités. |
| « @Tous Préparez une version de démonstration. » | Tous les participants disponibles reçoivent une tâche. |

Les adresses sont propres au fil et restent stables. Le coordinateur est toujours présent. Une mention cible le travail, elle ne crée pas de conversation privée. Les rapports et les décisions peuvent être repris dans le contexte collectif. Cliquez sur une adresse ou tapez **@** puis **Tab** pour compléter le nom. Le même menu permet de joindre un fichier.

Pendant la phase de travail, **Ctrl + Entrée** dépose une précision dans le canal des agents actifs. Les participants la récupèrent en consultant leur canal. Une consigne tardive peut entraîner une reprise avant la fusion. Le journal indique à qui le message a été transmis. Une précision adressée à **@Coordination** demande un réexamen du plan si le budget le permet. Chaque tour accepte 12 précisions de 1 600 caractères maximum. **Entrée** prépare un tour distinct dans la file. Un arrêt ou un conflit suspend la file.

Dans **Équipe persistante → Tâches et décisions**, enregistrez jusqu’à 30 tâches, un responsable et un état pour chacune. Les missions des agents alimentent le tableau en fin de tour. Les résultats restent à valider ou sont signalés comme bloqués. Une fois la limite atteinte, retirez les lignes devenues inutiles. Le coordinateur et les agents sollicités reçoivent le tableau et les décisions communes. Les notes épinglées sont adressées au membre choisi. Un rapport peut ensuite en reprendre le contenu. Enregistrez les modifications avant l’envoi.

Pour les tours suivants, **Vérifications** permet d’activer les tests et la revue croisée après fusion sans conflit. Les corrections sont plafonnées à deux essais. Un contrôle en échec suspend la file. Le panneau des autorisations permet de mémoriser une configuration précise pour le fil. **@Coordination** reste en lecture seule. Si la répartition initiale est invalide, le coordinateur dispose d’un seul nouvel essai en lecture seule, portant le maximum à 17 appels pour cinq profils en équipe persistante, hors vérifications.

La mémoire collective contient un résumé local de la discussion et des décisions récentes. Chaque participant retrouve aussi des extraits de ses cinq derniers comptes rendus dans ce fil. Ces données sont tirées de l’historique chiffré du coordinateur. Les sessions de travail des participants sont temporaires. À chaque tour, ils repartent de nouvelles copies du projet actuel. Utilisez **Contexte** pour gérer le résumé automatique et **Mémoire** pour inscrire une consigne durable à l’échelle du projet. Les archives restent soumises à la limite locale de stockage.

**Mettre en pause** et **Réactiver** concernent ce fil. Le coordinateur écarte les participants en pause ou occupés pendant une répartition automatique. Une demande nominative reste en brouillon si son destinataire est indisponible. Un quota général à 100 % suspend le profil jusqu’à la réinitialisation annoncée, ou cinq minutes si l’outil ne précise pas la date. **Vérifier le quota** interroge le profil. Le coordinateur épuisé bloque les nouveaux tours. Aucun compte n’est remplacé automatiquement. Les compteurs peuvent être indisponibles.

#### Préparer un tableau avec le coordinateur

1. Dans une équipe persistante au repos, ouvrez **Tâches et décisions → Proposer un plan depuis le chat**. Saisissez votre objectif puis envoyez-le. Seul le coordinateur intervient, en lecture seule. La proposition du dernier tour contient jusqu’à 12 tâches.
2. Rouvrez ce panneau et choisissez **Ajouter la proposition**. Relisez le brouillon, choisissez les responsables et dépliez les lignes pour régler les dépendances et les réservations. Indiquez au plus huit chemins exacts par tâche, relatifs au dossier du projet. Les cycles sont refusés. Cliquez sur **Enregistrer le tableau**.
3. Choisissez **1 lot** pour valider chaque résultat vous-même ou **2, 3 ou 6 lots** pour enchaîner les tâches. Cliquez sur **Préparer dans le chat**, vérifiez la consigne puis envoyez-la sans mention, fichier ou image. Le premier lot demande toujours un accord. Les lots suivants restent soumis aux autorisations du fil et aux confirmations des contrôles choisis.
4. Les tâches **À faire** deviennent disponibles une fois leurs prérequis **Terminés**. Une tâche par participant est confiée à chaque lot. Les responsables nommés sont prioritaires. Le choix **Automatique** tient compte des mots communs entre la tâche et les spécialités, puis des quotas connus. Cochez **Réaffecter** pour autoriser le remplacement d’un responsable en pause, occupé ou sans quota. Les lignes **Coordination** restent manuelles.

Une réservation empêche d’attribuer simultanément le même chemin à deux agents. Elle est contrôlée à la fusion des copies. Elle ne verrouille ni le disque ni les autres applications. Une modification par un autre agent reste à arbitrer. En mode plusieurs lots, une fusion réussie sans conflit et les contrôles choisis suffisent pour passer à **Terminée**. Vérifiez le résultat métier. La pause après le lot, les erreurs, les conflits et les vérifications incomplètes arrêtent l’enchaînement. Chaque lot consomme les quotas des profils sollicités.

**Modifier les participants** permet de faire évoluer l’équipe au repos. Chaque changement de composition retire les accords du fil pour le projet et les logiciels. Les nouvelles recrues reçoivent le contexte commun. Après trois minutes sans activité signalée, le tableau des agents affiche un avertissement et laisse la tâche en cours se poursuivre.

#### Régler les autorisations de l’équipe dès sa création

1. Dans **Agents → Nouvelle mission → Équipe persistante**, sélectionnez les membres et cliquez sur **Choisir les accès**. Au départ, aucun accord permanent n’est coché. Le panneau affiche le profil coordinateur et le dossier concerné.
2. Cochez **Modifications du projet** pour les envois ordinaires sans confirmation. Pour la scène ouverte, utilisez **Relier Blender**, partagez la liaison et cochez **Scène Blender Studio**. Une scène sans fichier reste autorisée uniquement jusqu’à la déconnexion.
3. Ouvrez **Gérer les logiciels** pour enregistrer et partager les installations du projet. Vérifiez le chemin de chacune et choisissez sa portée dans le panneau.

| Choix | Effet pour les membres de ce fil |
|---|---|
| **Sur demande** | Demander l’accord à chaque lancement. |
| **Premier tour seulement** | Autoriser cette installation pour le premier envoi de l’équipe. |
| **Scripts seuls** | Autoriser les scripts de Blender, Python ou Node.js, même ceux créés ou modifiés plus tard. |
| **Logiciel et scripts** | Autoriser aussi les autres opérations prises en charge pour cette installation. |
| **Logiciel pour le fil** | Autoriser les opérations prévues pour les autres logiciels. Git reste en lecture seule dans cet outil. |

Cliquez sur **Garder ces choix** pour préparer la sélection. Aucun accès n’est accordé à ce stade. Cliquez sur **Créer l’équipe et envoyer**, vérifiez les participants, le dossier et les chemins dans le récapitulatif Windows, puis confirmez avec **Créer et envoyer**. Sans accord permanent sur le projet, cette confirmation vaut pour le premier envoi seulement. Pour envoyer sans nouvelle confirmation, cochez **Modifications du projet** et tous les accès nécessaires au message.

| Accord facultatif | Ce que vous autorisez dans cette conversation |
|---|---|
| **Pièces jointes** | Transmission aux modèles des fichiers @, images et captures joints à vos messages, y compris ceux en file. Les chemins, les types et les tailles restent contrôlés. Vérifiez le contenu avant l’envoi. |
| **Hooks du projet** | Exécution des hooks de chat actifs pour le coordinateur. Si la liste est vide, configurez-les dans **Hooks**, puis rouvrez le panneau. Le hook de commit reste lié à la confirmation Git. |
| **Vérifications automatiques** | Choisissez une commande de test, une revue croisée ou les deux. Fixez le nombre maximal de corrections à 0, 1 ou 2. Après une fusion réussie, les tests s’exécutent et le profil de revue reçoit les différences de texte. |

Les tests et hooks exécutent du code avec vos droits Windows. Des dépendances et des fichiers de test peuvent évoluer. Les corrections transmettent les journaux au coordinateur, qui peut modifier le projet directement. La revue utilise l’abonnement du profil choisi. Réservez ces accords aux projets de confiance.

Une nouvelle configuration de hooks, une autre commande de test, un autre nombre de corrections ou un autre profil de revue sortent de l’accord. Vérifiez et enregistrez à nouveau un hook dont le script a changé. Mettez ensuite à jour les accords du fil. Les vérifications choisies dans ce panneau sont rétablies à la réouverture de la conversation.

Dans un fil existant, ouvrez **Équipe persistante → Gérer les autorisations**. Modifiez la **Vue d’ensemble** puis cliquez sur **Appliquer au fil**. L’option **Scripts sélectionnés** conserve les accords déjà donnés pour certains fichiers. L’onglet **Accords individuels et accès pour un tour** permet d’ajuster un accord à la fois. **Tout révoquer** retire les accords du fil, même pendant le travail. Les opérations déjà lancées peuvent se terminer.

#### Autoriser les modifications du projet pour tout le fil

Avec **Modifications du projet**, la mention **Projet autorisé** apparaît au-dessus de la saisie. Les messages ordinaires et ceux de la file partent sans confirmation, même après avoir rouvert le fil. Les profils sollicités utilisent leurs abonnements. Les ajouts, modifications et suppressions sans conflit sont intégrés après sauvegarde. Les conflits restent à résoudre. **@Coordination** conserve son accès en lecture seule.

**Redemander à chaque envoi** retire cet accord dès le prochain tour, y compris si un message attend déjà dans la file. Le tour en cours peut se terminer. Les accords supplémentaires se règlent séparément dans la vue d’ensemble. Utilisez **Tout révoquer** pour les retirer également et bloquer les tests, corrections, revues et hooks encore à lancer. Un nouveau fil ou un remplacement du dossier du projet exige un nouvel accord. Une mission ponctuelle garde son fonctionnement habituel.

#### Autoriser Blender et les logiciels locaux pour tout le fil

Dans **Équipe persistante → Gérer les autorisations → Accords individuels et accès pour un tour**, cochez les logiciels voulus et cliquez sur **Appliquer à la conversation**. Pour un besoin temporaire, utilisez **Pour le prochain tour seulement**.

L’accès reste valable après redémarrage pour les participants de ce fil, sur ce projet et pour les installations choisies. Les scripts lancés peuvent utiliser vos droits Windows et accéder au réseau. Réservez cet accord aux projets de confiance. L’accès aux logiciels et l’autorisation des modifications du projet sont indépendants.

Décochez un logiciel et appliquez la sélection ou cliquez sur **Révoquer les logiciels**. Cela s’applique aussi aux prochains lancements du tour en cours. Les processus déjà démarrés continuent. Retirer le partage d’un logiciel dans le projet efface ses autorisations pour tous les fils du projet. Après une mise à jour de l’exécutable, vérifiez à nouveau le logiciel et son autorisation.

#### Donner un accord pour les scripts externes dans une équipe persistante

Partagez d’abord l’installation de Blender, Python ou Node.js dans **Logiciels locaux**. Demandez aux agents de lancer les scripts de leur copie du projet avec `local_run`. Les scripts Python pour Blender utilisent une instance en arrière-plan. Les commandes de la scène ouverte dans **Blender Studio** ont un accord distinct.

| Choix dans la fenêtre Windows | Portée |
|---|---|
| **Lancer une fois** | L’appel affiché uniquement. |
| **Ce script pour le fil** | Tous les participants peuvent relancer ce fichier au même chemin relatif avec le même contenu et les mêmes paramètres, y compris les chemins des sorties et la scène d’entrée éventuelle. Un changement demande un accord. Les dépendances importées peuvent évoluer. |
| **Tous les scripts pour le fil** | Tous les scripts pris en charge par cette installation, y compris ceux créés ou modifiés ensuite. Les opérations sans script, par exemple la consultation de la version de Blender, gardent leurs propres autorisations. |

Pour donner l’accord avant un envoi, sélectionnez **Scripts seuls** dans la vue d’ensemble. Dans **Accords individuels et accès pour un tour → Scripts externes**, la mention **Inclus dans Logiciels locaux** indique que le logiciel entier est déjà autorisé pour le fil. Remettez-le sur **Sur demande** pour revenir à une sélection par script.

Les accords restent actifs après redémarrage pour les participants de ce fil. Cliquez sur **Retirer** pour un seul accord ou **Retirer les accords de scripts** pour l’ensemble, même pendant le travail. Les lancements déjà commencés peuvent se terminer. Un changement de participants, le retrait du partage de l’installation ou la suppression du fil retire les accords correspondants. Une autorisation globale du logiciel remplace les accords de scripts liés à cette installation dans le fil.

Les scripts ont vos droits Windows et peuvent accéder au réseau et à vos fichiers hors du projet. Réservez ces options aux projets et scripts de confiance. Les hooks, les commandes de test et les logiciels personnalisés restent soumis à leurs contrôles habituels.

#### Utiliser Blender Studio

1. Dans **Logiciels locaux**, activez Blender pour le projet, vérifiez son chemin et enregistrez. Pour une équipe, activez aussi le partage du logiciel. Ouvrez **Blender Studio** depuis le profil qui coordonne le travail. Cochez le partage de la scène uniquement si vous souhaitez la rendre accessible aux participants.
2. **Ouvrir Blender** démarre une instance avec les réglages d’usine. Vous pouvez préciser un chemin du projet comme `models/camion.blend`. Pour **Relier Blender déjà ouvert**, utilisez l’éditeur de texte de Blender, ouvrez le script temporaire indiqué par AI Manager avec **Alt + O**, puis lancez-le avec **Alt + P**. Utilisez un seul Blender par liaison. Déconnectez puis reconnectez après un changement de fichier dans Blender.
3. Choisissez un objet parmi les 100 premiers ou une primitive. Réglez la position, les angles en degrés, l’échelle et la couleur. **Actualiser** relit la scène après une intervention manuelle. Le suivi des agents affiche leurs derniers résultats en préservant les champs en cours de saisie.
4. **Rendu rapide** utilise la caméra active. Comparez les deux dernières images et ouvrez le dossier des versions pour récupérer les PNG, les copies .blend et les GLB. L’export vérifie l’en-tête et la longueur du GLB. Testez séparément les contraintes du logiciel ou du jeu cible.

Pour donner une consigne à Codex ou Claude Code, choisissez **Logiciels locaux**, activez cette option dans une mission autonome ou utilisez une équipe autorisée. Demandez par exemple « Inspecte la scène avec Blender Studio, crée une roue puis montre-moi un rendu ». Par défaut, toute opération autre que l’inspection demande un accord.

#### Autoriser les modifications dans Blender Studio pour un fil

1. Partagez l’installation dans **Logiciels locaux**, puis cochez **Partager avec les agents de ce profil** au moment de connecter la scène. Si la liaison est privée, déconnectez-la puis reconnectez-la avec le partage activé.
2. Dans **Équipe persistante → Gérer les autorisations**, cochez **Scène Blender Studio** puis cliquez sur **Appliquer au fil**. Vous pouvez aussi choisir **Autoriser pour la conversation** dans la fenêtre Windows lors d’une demande d’agent. Vérifiez le projet, le fichier et les membres avant de confirmer. Le choix **Autoriser une fois** s’applique uniquement à l’action affichée.
3. La mention **Accord actif** couvre tous les participants de ce fil pour les créations et transformations d’objets, les matériaux, les copies .blend, les rendus et les exports GLB. Les commandes des agents sont exécutées l’une après l’autre. Le lancement de Blender ou de scripts externes et les modifications des fichiers du projet gardent leurs propres autorisations.
4. **Redemander à chaque action** rétablit la confirmation pour la prochaine commande, même en cours de travail. Une opération déjà transmise à Blender peut se terminer. Si la scène est déconnectée, **Retirer l’accord mémorisé** permet de supprimer l’accord associé à un fichier.

Une scène enregistrée est reconnue par le chemin du fichier et le nom de la scène, y compris après redémarrage et reconnexion. Vérifiez le fichier si vous remplacez son contenu au même emplacement. Pour une scène sans fichier, la déconnexion met fin à l’accord. Un nouvel accord remplace le précédent dans ce fil. Les autres conversations, les missions ponctuelles et les copies du fichier n’héritent pas de ce droit. Changer les participants ou retirer le partage de l’installation supprime l’autorisation.

Les agents partagent la même scène ouverte. Confiez sa modification à un seul responsable à la fois. Une copie .blend précède chaque création ou modification par Studio. Les versions sont conservées dans les données locales de l’application, par projet et par profil, hors des copies de travail. Seules les 100 sorties les plus récentes sont listées. Surveillez la place disponible et gardez une sauvegarde indépendante. **Déconnecter** laisse la fenêtre Blender ouverte.

#### Coordination en direct

L’option **Coordination en direct** est cochée par défaut pour les nouvelles missions. Par exemple, pendant la création d’une galerie, l’agent chargé de l’interface peut demander le nom du champ de texte alternatif à l’agent chargé de l’API. Si une image sans titre pose problème, il signale le blocage et le coordinateur peut confier le test manquant à un troisième agent.

- **En direct** affiche les questions, réponses, avancées, blocages et décisions dès leur enregistrement. **Plan et rapports** conserve la mission initiale et sa dernière version. Après la mission, retrouvez les échanges dans **Journal** depuis le fil du coordinateur.
- Chaque agent peut envoyer un message à un collègue, à l’équipe ou au coordinateur pendant l’écriture. Les outils MCP locaux `team_send` et `team_sync` renvoient le plan courant et les messages disponibles. Un agent en attente reçoit la réponse dès son arrivée, dans une fenêtre de dix secondes. Sinon il récupère les messages à son prochain appel. Une commande déjà en cours continue. « Transmis » signale une remise à l’outil, sans garantie que le modèle applique la suggestion. Chaque agent dispose de douze appels au relais dont cinq envois maximum.
- Le coordinateur réexamine le plan à partir des messages, des changements de fichiers signalés ou des premiers résultats. Il peut déclencher un second examen en cas de blocage, d’erreur ou de modification d’un même fichier. Les décisions restent en lecture seule. Les agents concernés appliquent les corrections dans leurs copies existantes. Une réponse de coordination invalide laisse le plan précédent en place.
- Un agent qui a terminé avec succès peut reprendre sa copie une fois avant fusion pour traiter une question, une réponse, un blocage ou une révision encore en attente. L’utilisation des outils dépend du modèle et de la disponibilité de MCP. Le tableau indique si le canal a été utilisé.
- Avec quatre participants et un coordinateur, la mission peut lancer jusqu’à **16 appels aux modèles**. Ce plafond inclut deux réexamens du plan et une reprise par participant. Décochez l’option pour conserver uniquement la concertation avant écriture et limiter cette même équipe à **10 appels**.

Les dossiers des participants restent inchangés. Les copies de la mission proviennent du projet du coordinateur et utilisent les mêmes limites que le mode Duo. **Git Worktrees** est facultatif. En cas de conflit, ouvrez le fil du coordinateur puis **Résoudre les conflits**. Les numéros des agents correspondent à ceux du tableau de bord. Aucun commit ni push automatique.

Fermer le tableau laisse les agents travailler tant que l’application reste ouverte. **Arrêter la mission** interrompt les appels actifs sans annuler les intégrations déjà réalisées. Le menu du tableau liste les missions actives et les missions du coordinateur consulté. Le bouton **Tableau de bord et échanges** de la conversation permet aussi de retrouver la mission. Les notes et le bilan sont conservés dans le fil local chiffré du coordinateur. Les autres profils n’ouvrent pas de fil permanent pour ces appels. Les sessions interrompues par la fermeture d’AI Manager ne redémarrent pas automatiquement.

### Faire travailler Codex et Claude ensemble

1. Dans **Espace Code**, sélectionnez un profil Codex ou Claude Code et le projet à partager. Attendez la fin des réponses et fermez les terminaux concernés. Cliquez sur **Duo**, choisissez le profil partenaire puis réglez le modèle et le raisonnement de chaque côté avant de confirmer. Ces choix servent de valeurs de départ aux nouvelles discussions sur abonnement et aux nouveaux terminaux pendant le Duo. Vous pouvez ajuster chaque discussion indépendamment.
2. Chaque profil ouvre une discussion indépendante sur sa copie du même état local. Choisissez **Modifications autorisées** dans chaque chat si nécessaire, puis envoyez des consignes complémentaires. Vous pouvez passer d’un profil à l’autre pendant les réponses. Les terminaux acceptent aussi les deux copies et la vue **Côte à côte**.
3. Quand les deux tâches sont terminées, fermez les terminaux puis ouvrez **Duo actif**. Cliquez sur un fichier pour comparer les versions du projet, de Codex et de Claude. Par défaut, le projet reste inchangé. Le bouton de sélection groupée retient les ajouts et modifications sans conflit. Les suppressions nécessitent un choix individuel.
4. Un fichier **Fusionnable** réunit les blocs indépendants ou identiques. Pour arbitrer un conflit, cliquez sur le fichier, choisissez la version de chaque bloc puis **Retenir ces choix pour ce fichier**. Vous pouvez aussi garder le projet ou une version entière. Les modifications extérieures au Duo sont protégées. Les aperçus des fichiers complets sont limités à 64 Kio par version.
5. **Intégrer et terminer** applique les fichiers sélectionnés après confirmation. **Terminer sans intégrer** conserve le projet intact. Les deux profils reviennent au projet d’origine. Les fils du Duo restent consultables. Lancez un nouveau Duo pour repartir de l’état intégré.

Le dossier voisin `AI-Duo-…` contient les copies `Codex` et `Claude`, puis les sauvegardes des fichiers remplacés ou supprimés dans `Sauvegarde-…`. Les fichiers restent sur le disque. Vérifiez le résultat et les tests du projet avant de supprimer manuellement ces copies. Un Duo non terminé reste disponible après redémarrage.

Les copies simples fonctionnent sans Git. Les modifications locales, y compris les fichiers non suivis, sont copiées. Les métadonnées Git, certains dossiers de dépendances et de compilation comme `node_modules`, `dist` et `build`, les fichiers `.env` et certaines clés sont exclus du scan. Les règles de `.gitignore` ne sont pas interprétées. Vérifiez les données sensibles et les dépendances nécessaires. Les ports, services et bases de données peuvent être partagés.

**Git Worktrees** est facultatif dans Duo et dans **Outils et agents → Sous-agents** avec les copies séparées ou l’équipe automatique. Sélectionnez la racine d’un dépôt avec un premier commit et sans conflit non résolu. Chaque agent reçoit une branche locale dédiée `codex/ai-…` depuis le même commit, son propre index et une copie des fichiers courants. Le dépôt, sa configuration et son historique sont partagés. Le projet initial conserve sa branche et son index. L’intégration applique les fichiers choisis sans créer de commit ni publier les branches. Les dossiers et branches restent disponibles après intégration. Pour les retirer, vérifiez les changements avec Git puis utilisez `git worktree list` et `git worktree remove` sur les arbres que vous souhaitez retirer. Conservez les sauvegardes nécessaires.

La fusion par blocs concerne les éditions de textes UTF-8 existants jusqu’à 256 Kio, 12 000 lignes et 250 blocs. Les lignes sont comparées à l’original commun. Une fusion sans chevauchement peut encore introduire une incompatibilité logique. Relisez le résultat et lancez les tests. Les créations, suppressions, binaires et fichiers hors limites restent comparés en entier.

Prévoyez un dossier parent accessible en écriture. Chaque copie est limitée à 8 000 fichiers, 10 000 entrées, 4 Gio au total et 64 niveaux de sous-dossiers. La limite est de 32 Mio par fichier et de 1 Gio pour les formats 3D et médias reconnus. Les liens, jonctions et chemins ambigus sont refusés. Pour un projet plus grand, sélectionnez un sous-dossier.

### Chat

Sélectionnez un profil dédié à un seul compte, puis un dossier de confiance. Écrivez dans **Chat** et utilisez **Entrée** pour envoyer ou **Maj + Entrée** pour ajouter une ligne. La première demande de chaque profil et projet nécessite une confirmation Windows, renouvelée si vous changez le mode d’accès. Les demandes suivantes partent directement. **Lecture seule** est le mode initial. **Modifications autorisées** permet à l’agent de modifier des fichiers.

- **Codex** utilise la [connexion enregistrée par le CLI](https://developers.openai.com/codex/noninteractive/) dans ce profil. Utilisez **Vérifier le compte** puis **Se connecter** si nécessaire. Les conditions et limites de votre compte s’appliquent.
- **Claude Code** démarre en mode **Abonnement Claude** pour cet usage personnel sur Windows. Installez la version récente de l’outil officiel. Le chat lance Claude Code en arrière-plan sur votre ordinateur. Les [limites de votre abonnement](https://support.claude.com/fr/articles/15036540-utiliser-le-claude-agent-sdk-avec-votre-plan-claude) et les options de consommation du compte s’appliquent.

#### Suivre la durée et préparer la suite

Chaque nouvelle réponse affiche le temps écoulé depuis le début du tour. Ce temps comprend les outils, les vérifications et les attentes d’autorisation pendant le travail. La durée finale reste visible dans la discussion, y compris si vous changez de profil. Les anciennes réponses sans mesure restent sans durée.

Après la réponse, une suggestion peut apparaître quand le brouillon est vide. Appuyez sur **Tab** ou cliquez sur **Tab** pour la reprendre et la modifier. **Entrée** envoie le message. **Échap** masque la suggestion pour ce tour. Les menus de fichiers et de commandes restent prioritaires.

Le chat demande une suite facultative dans la réponse en cours. Cela peut utiliser quelques jetons supplémentaires, sans appel séparé. À défaut, AI Manager propose une suite locale à partir du fil actif, par exemple une tâche inachevée ou un fichier modifié.

#### Développer à côté du chat

1. Dans **Espace Code**, ouvrez le chat d’un profil Codex ou Claude Code avec un projet, puis **Éditeur**. Confirmez le dossier dans la fenêtre Windows. Cette autorisation concerne vos propres modifications dans l’éditeur. Le mode d’accès de l’agent reste inchangé.
2. Dépliez les dossiers dans **Fichiers**. Le filtre s’applique aux éléments affichés. Utilisez **+** pour créer un fichier, par exemple `src/page.js`. Les sous-dossiers manquants sont créés à l’enregistrement. **Agrandir** masque le chat.
3. Ouvrez plusieurs onglets Monaco, puis utilisez **Ctrl + S**. Les fichiers texte UTF-8 sont limités à 2 Mio. Les fichiers à fins de lignes mixtes s’ouvrent en lecture seule. Les dossiers générés, liens et noms sensibles connus sont filtrés. Si le projet est occupé ou si le fichier a changé sur le disque, conservez votre brouillon et vérifiez les changements avant de choisir **Relire**. Les brouillons restent en mémoire par profil et projet jusqu’à la fermeture de l’application.
4. Sélectionnez du code et cliquez sur **Demander à l’IA**. L’extrait, son chemin et les numéros de ligne sont ajoutés au brouillon du chat. Vérifiez le contenu avant l’envoi.
5. Après une réponse qui a modifié des fichiers, ouvrez son **Checkpoint**. Pour chaque bloc du fichier, choisissez **Garder la modification** ou **Revenir à l’original**. Confirmez avec **Appliquer**. Les choix portent sur des changements déjà écrits. Les créations, suppressions et fichiers dépassant 250 blocs se traitent par fichier. Une retouche externe incompatible bloque la restauration.
6. Dans **Aperçu Web**, ouvrez une page HTML enregistrée ou indiquez l’adresse HTTP d’un serveur déjà lancé sur `localhost` ou `127.0.0.1` avec son port. Choisissez une largeur mobile, tablette ou bureau et dépliez la console si nécessaire. L’aperçu statique relit les fichiers enregistrés du projet. Les ressources et services externes à l’origine de la page peuvent manquer. Pour les projets nécessitant une compilation, utilisez leur serveur de développement. **Fermer** arrête la page sans arrêter le serveur.

#### Lancer et tester une application Web

- **Éditeur → Aperçu Web → Serveur** propose les scripts npm `dev`, `start`, `serve` et `preview` présents dans le `package.json` à la racine. Installez Node, npm et les dépendances du projet au préalable. Vérifiez le script et les éventuelles étapes avant et après, puis confirmez **Démarrer**. Si une adresse locale est détectée dans le journal, utilisez **Ouvrir la page**. Vous pouvez aussi saisir le port à la main. **Arrêter** termine le processus lancé par AI Manager. Fermer l’éditeur ou changer de profil arrête également ce processus. Les serveurs lancés par d’autres outils restent indépendants.
- **Cibler un élément** permet de cliquer dans la page sans activer le contrôle. Le chat reçoit un brouillon avec le chemin, la balise, le sélecteur CSS, le texte et les classes disponibles. Une indication `data-source` peut être fournie par la page. Elle ne garantit pas la localisation du composant d’origine. Relisez l’extrait, décrivez le changement et choisissez **Modifications autorisées** si l’agent doit modifier les fichiers.
- **Pilotage IA** associe cette page au prochain message direct du profil, en lecture ou modification. Demandez par exemple « Affiche la galerie, clique sur le premier voyage puis vérifie la console ». Gardez l’aperçu ouvert. Un relais MCP local propose la lecture de la page, les captures, les clics, les saisies de test, le défilement, la navigation de même origine, le rechargement et les journaux de console et de requêtes. Le modèle choisit ses appels, dans la limite de 12 tentatives par message. Chaque appel nécessite votre accord. Les résultats sont transmis au fournisseur sélectionné. Les actions dans la page peuvent avoir des effets même en lecture seule sur les fichiers.
- Ce pilotage nécessite une version du CLI compatible MCP. Il ne se combine pas avec une file active, un autre serveur MCP, les sous-agents, les modes Plan, Revue, Autonome ou Validation interactive. Le profil suivant dispose de son propre aperçu. L’historique des comptes Web et leurs cookies ne sont pas utilisés.

#### Piloter une réponse en direct

Dans une discussion Codex ou Claude Code, démarrez une demande. Lorsque le programme accepte une nouvelle instruction, **Envoyer maintenant** apparaît à côté de **Mettre en file**.

| Action | Effet |
|---|---|
| **Ctrl + Entrée** ou **Envoyer maintenant** | Transmet une précision en texte au programme actif, dans le même fil et avec les mêmes droits. |
| **Entrée** ou **Mettre en file** | Prépare une nouvelle demande après la réponse en cours. Les pièces jointes restent possibles. |
| **Arrêter** | Interrompt le processus et suspend la file. |

La mention **Consigne reçue en direct** indique que le programme a accusé réception. Il peut finir l’opération déjà commencée avant de la prendre en compte. Si l’accusé manque, le chat garde le brouillon et ne renvoie rien automatiquement. Limites par tour de 12 précisions, 4 000 caractères par précision et 12 000 caractères cumulés.

Le direct repose sur [Codex App Server](https://learn.chatgpt.com/docs/app-server) et sur [les entrées et sorties en flux de Claude Code](https://code.claude.com/docs/en/cli-reference). Les travaux planifiés, les sous-agents, les appels MCP du Studio et les vérifications utilisent leurs processus séparés. Les missions autonomes Codex gardent le mode isolé du CLI qui ignore la configuration utilisateur. Dans ces cas, utilisez la file lorsqu’elle est disponible.

#### Valider les actions dans la discussion

1. Dans le menu d’accès au projet, choisissez **Validation interactive** pour un envoi direct. Confirmez le profil et le dossier dans la fenêtre Windows. Cette option rend disponibles les modifications et, avec Claude Code, l’outil Bash. Le sélecteur revient en lecture seule pour la prochaine demande.
2. Lorsqu’une autorisation prise en charge est demandée, vérifiez l’action, son dossier et le texte de la commande ou du changement. Choisissez **Autoriser une fois** ou **Refuser**. Après deux minutes sans réponse, AI Manager refuse la demande. Le bouton **Validation** en haut de l’espace permet de retrouver une demande d’un autre profil.
3. Les programmes peuvent exécuter des actions déjà permises sans afficher de question. Une commande validée peut intervenir en dehors du dossier. Les tests et corrections de **Vérifications** dépendent de leur propre accord de lancement.

#### Suivre le travail et recevoir les alertes Windows

Le **Plan de travail** apparaît lorsque l’outil fournit une liste de tâches. Il présente le nombre de tâches terminées, les étapes en cours et ce qui reste à faire. Sans plan, **Opérations observées** regroupe les actions signalées dès la deuxième opération. Ce compteur porte sur les actions connues et ne prédit pas la durée restante. Le suivi dépliable affiche aussi les fichiers du projet, la durée des actions et les codes de sortie transmis. Les extraits de commandes et de résultats sont temporaires. Vérifiez ce que vous partagez à l’écran.

Cliquez sur **Alertes** au-dessus du champ de saisie pour activer les notifications de tous les profils. La version portable propose d’enregistrer un raccourci dans le menu Démarrer. Quand la fenêtre est en arrière-plan, les alertes signalent une demande de validation, une pause, une fin ou une erreur. Cliquez sur l’alerte pour ouvrir le fil concerné quand AI Manager est en cours d’exécution. Cliquez à nouveau sur **Alertes** pour désactiver les notifications. Windows peut masquer les bannières selon les réglages de concentration et de notification.

#### Skills et Hooks dans le chat

Dans **Espace Code → Chat → Outils et agents**, ouvrez **Skills** ou **Hooks**. Les raccourcis `/skills` et `/hooks` ouvrent ces onglets sans envoyer de message. Choisissez Codex, Claude Code ou les deux. Les règles sont partagées entre les profils concernés. Chaque profil garde son propre historique.

**Créer une commande.** Dans **Skills**, cliquez sur **Nouvelle Skill**. Par exemple, donnez-lui le nom `accessibilite` et les instructions « Vérifie les contrastes et la navigation au clavier sur $ARGUMENTS. Propose trois améliorations concrètes. ». Enregistrez puis saisissez `/accessibilite la page de connexion`. Le texte qui suit la commande remplace chaque occurrence de `$ARGUMENTS`. Sans cette variable, il est ajouté à la fin. **Utiliser** insère la commande dans le brouillon. Relisez avant l’envoi. Vous pouvez ensuite déplier les instructions dans le fil.

- Les Skills du projet sont disponibles dans ses copies Duo. Une Skill active du projet a priorité sur une commande globale du même nom pour le fournisseur choisi. Suspendre cette Skill peut rendre la commande globale à nouveau disponible.
- **Importer SKILL.md** ouvre un brouillon avec le corps Markdown et les champs simples `name` et `description`. Les autres métadonnées, scripts et ressources du dossier ne sont pas importés. **Copier SKILL.md** copie ce format dans le presse-papiers. AI Manager n’installe rien dans les réglages natifs de Codex ou Claude Code.
- Une Skill s’utilise explicitement par sa commande. La limite est de 60 Skills globales et 60 par projet, avec 12 000 caractères d’instructions et 32 000 après insertion des arguments. Si la Skill change pendant l’attente d’un message, sélectionnez à nouveau la commande avant de relancer.

**Exécuter un script du projet.** Ouvrez **Hooks → Nouveau Hook**. Choisissez un script npm déclaré dans `package.json` ou un fichier Node.js du projet comme `scripts/verifier.cjs`. Node.js et, si nécessaire, npm doivent être installés. Vérifiez le contenu du script et ses dépendances avant de confirmer l’exécution avec vos droits Windows. Vous pouvez suspendre, modifier ou supprimer chaque règle.

| Événement | Moment d’exécution |
| --- | --- |
| Avant la demande | Avant le premier appel de l’agent. Un échec empêche cet appel. |
| Après modification de fichiers | Une fois si des changements de texte sont détectés après une réponse réussie, avant les vérifications. |
| Après réussite | Après la réponse et les éventuelles vérifications réussies. |
| Après échec | Après une erreur de l’agent ou des vérifications. Les annulations et les erreurs des Hooks eux-mêmes sont exclues. |
| Avant un commit | Lors d’un commit ou d’une fin de fusion dans le panneau Git. Un échec bloque le commit. |

Les quatre premiers événements concernent les demandes en écriture et l’équipe automatique sur le dossier d’origine. Pour cette équipe, les événements de fin demandent une intégration sans conflit. Les copies Duo, les équipes avec intégration manuelle, les analyses en lecture seule et les tâches planifiées sont exclues. Les Hooks ne surveillent pas l’éditeur, le terminal ou les commandes Git externes.

Jusqu’à 10 Hooks par projet sont exécutés dans leur ordre d’enregistrement pour un même événement. Un échec arrête la suite et suspend la file du chat. Chaque script dispose d’une minute. Le journal dépliable du chat affiche la commande, la durée et les dernières lignes de sortie. Le panneau Git signale le résultat des Hooks de commit. Consultez [les précautions d’emploi](SECURITY.md#espace-code-et-programmes-externes).

#### Outils, sous-agents et automatisations

Dans **Espace Code → Chat**, choisissez le profil et le projet, puis ouvrez **Outils et agents**. Les onglets sont aussi disponibles dans le menu **/**.

- **Outils MCP** (`/mcp`). Donnez un nom au serveur, indiquez son adresse et cliquez sur **Connecter**. Vérifiez la destination avant de demander la liste des outils. Cochez jusqu’à 12 outils du même serveur et cliquez sur **Appliquer au prochain message**. Vérifiez les paramètres de chaque appel dans la fenêtre Windows. Un outil distant peut modifier des données même si les fichiers du projet sont en lecture seule. Les modes Plan et Revue ne permettent pas cette sélection.
- **Sous-agents** (`/agents`). Choisissez **Exploration**, **Relecture** ou **Tests**, puis appliquez la sélection au prochain message. Chaque sous-agent partage le compte, le modèle, la demande, les pièces jointes et des extraits de trois échanges récents au maximum. Par défaut, les sous-agents sont en lecture seule et l’agent principal garde les droits du chat. Dépliez les rapports pour lire chaque résultat. Arrêter la réponse interrompt également les sous-agents. Chaque invocation consomme du quota.
- **Automatisations** (`/automations`). Indiquez une consigne, une date et une fréquence, puis cliquez sur **Planifier**. Une confirmation Windows autorise les prochaines exécutions. Choisissez une seule exécution, chaque jour ou chaque semaine, à l’heure locale de Windows. Le modèle et le raisonnement choisis au moment de la création sont conservés. Une tâche ouvre une nouvelle discussion **Auto · …** sans joindre le fil en cours. **Lancer maintenant** demande une confirmation distincte et conserve le calendrier. **Actualiser** met à jour les huit exécutions les plus récentes. Suspendre ou supprimer une tâche conserve les discussions.

Gardez AI Manager ouvert et l’ordinateur éveillé. Le profil doit utiliser un abonnement, être connecté et avoir gardé le projet sélectionné hors Duo. Le minuteur local vérifie les échéances toutes les 15 secondes. Au-delà de 90 secondes de retard, l’échéance est marquée comme passée. Une erreur de projet ou de connexion est visible dans le journal. Aucune exécution manquée n’est relancée en série. Les tâches sont en lecture seule, sans sous-agents ni outils MCP du panneau. L’archivage du profil et les actions de connexion ou déconnexion suspendent ses tâches. Oublier un projet supprime les tâches rattachées à ce dossier pour tous les profils.

Cette version prend en charge les serveurs MCP **Streamable HTTP** sans authentification, en HTTPS ou en HTTP sur la boucle locale. Les outils doivent avoir des noms simples et des entrées au format objet. Les résultats sont transmis sous forme de texte. Les transports stdio et SSE historique, les jetons et OAuth ne sont pas pris en charge. Utilisez uniquement des serveurs de confiance et des adresses dépourvues de secrets. Les serveurs restent associés au profil et au mode de connexion. Les sélections d’outils et de sous-agents disparaissent après l’envoi.

#### Laisser l’agent principal répartir le travail

Tapez par exemple `/equipe Ajoute une galerie responsive et des tests de navigation au clavier` dans le chat Codex ou Claude Code. Vous pouvez aussi ouvrir **Outils et agents → Sous-agents → Équipe auto** puis **Appliquer au prochain message**. Ce mode s’applique à une demande. Il nécessite un projet hors Duo, sans serveur MCP sélectionné, en dehors des modes Plan et Revue.

Lors du premier envoi, confirmez les droits pour le profil, le projet, le mode de connexion et le programme affichés. L’accord reste en mémoire pour la session. Les pièces jointes nécessitent un nouvel accord à chaque envoi. Chaque invocation utilise le compte et le modèle choisis, avec leur quota ou leur facturation.

1. L’agent principal lit le projet, la demande et le contexte récent, puis choisit un à trois rôles et rédige une mission par rôle. Si sa répartition est invalide, aucun sous-agent ne démarre.
2. Chaque sous-agent travaille en parallèle dans une copie créée à partir du même état local. Vous pouvez déplier sa mission et son rapport dans le chat.
3. AI Manager intègre les ajouts, modifications et suppressions sans conflit. Les fichiers remplacés ou supprimés sont sauvegardés. Les modifications identiques sont prises une seule fois. Tout fichier touché par un sous-agent en échec est écarté de l’intégration automatique.
4. L’agent principal examine le résultat en lecture seule et fournit sa synthèse. Le bilan local indique les compteurs, un aperçu des fichiers et les chemins des copies et sauvegardes. Une erreur pendant cette synthèse n’annule pas une intégration déjà effectuée.

L’équipe automatique fusionne les blocs indépendants d’un même fichier texte. En cas de chevauchement, le fichier concerné attend votre choix dans **Résoudre les conflits**. Les autres fichiers déjà intégrés restent en place. Une modification concurrente du projet est protégée et nécessite une décision explicite sur le fichier concerné. Le projet est libéré dès qu’il ne reste plus de conflit.

Si une vérification d’intégrité ou une écriture échoue, consultez le message du chat et **Comparer les copies**. Les dossiers locaux sont conservés à côté du projet, comme en mode manuel. Une interruption ne déclenche aucune reprise automatique des écritures.

#### Modifier des fichiers en parallèle avec les sous-agents

1. Choisissez un projet hors Duo, puis ouvrez **Outils et agents → Sous-agents** ou tapez `/agents`. Cochez **Modifier des copies séparées**. Cette option est disponible en mode Chat, sans outil MCP sélectionné. Les modes Plan et Revue et les tâches planifiées restent en lecture seule.
2. Choisissez un à trois rôles. Donnez éventuellement une consigne à chacun, dans la limite de 400 caractères. Par exemple, demandez à Exploration de développer la galerie, à Relecture de corriger les cas limites de pagination et à Tests de couvrir la navigation au clavier. Chaque rôle reçoit sa propre consigne et le message commun.
3. Cliquez sur **Appliquer au prochain message**, rédigez la demande commune et envoyez-la. Vérifiez le chemin de destination dans la confirmation Windows. Pour Codex, laissez la préférence MXC cochée si elle fonctionne sur votre machine. AI Manager crée un dossier `AI-Agents-…` à côté du projet avec une copie par rôle. Chaque sous-agent travaille sur son exemplaire. L’agent principal produit la synthèse en lecture seule. La sélection vaut pour cet envoi.
4. Ouvrez **Comparer les copies**. Cliquez sur un fichier pour voir sa version actuelle et les variantes. Le bouton de sélection groupée retient les ajouts et modifications sans conflit issus des copies terminées. Les suppressions, conflits et changements potentiellement incomplets exigent un choix individuel. Les fichiers modifiés dans l’original depuis le départ sont protégés.
5. Pour chaque conflit, choisissez les blocs à intégrer, la version complète à garder ou conservez le projet actuel. **Intégrer et terminer** sauvegarde les fichiers remplacés ou supprimés et applique la sélection après confirmation. **Terminer sans intégrer** libère le projet et laisse les fichiers d’origine intacts. Dans les deux cas, les copies restent sur disque.

Le projet reste réservé dans AI Manager jusqu’à la fin de la comparaison. Après une interruption ou un redémarrage, retrouvez **Comparer les copies** depuis le profil concerné. Vérifiez les fichiers incomplets avant de les retenir. Si une copie manque, vous pouvez terminer sans intégrer. Les exclusions et limites de taille du mode Duo s’appliquent. Les consignes par rôle guident le travail sans imposer de restriction par fichier. Les services externes, ports et bases de données peuvent être communs aux processus.

#### Partager des consignes entre Codex et Claude Code

Sélectionnez un dossier dans **Espace Code**, puis ouvrez **Mémoire** au-dessus du champ de saisie ou tapez `/memory`. Écrivez les conventions du projet, les commandes de test ou les décisions à conserver (8 000 caractères maximum). Cochez **Activer pour ce projet** puis **Enregistrer la mémoire**.

La mémoire est désactivée par défaut. Tous les profils associés au projet peuvent consulter et modifier les consignes. Quand elles sont actives, les prochains messages du chat et les sous-agents les reçoivent, y compris dans les copies Duo. Les automatisations planifiées les ignorent. Les notes privées et les conversations restent séparées par compte. Décochez l’option et enregistrez pour suspendre l’envoi ou utilisez **Effacer les consignes** pour les supprimer du projet.

#### Réduire le contexte d’une conversation

Dans une discussion du projet, ouvrez **Contexte** ou tapez `/context`. La jauge estime le texte connu de l’application à raison d’environ quatre caractères par jeton. Les images et une partie des échanges internes des outils ne sont pas comptées. Le seuil de résumé est indépendant des quotas du compte.

Le résumé automatique est activé par défaut à 32 000 jetons estimés. Réglez le seuil de 4 000 à 128 000 ou désactivez cette option, puis cliquez sur **Appliquer**. Quand le seuil est atteint, AI Manager extrait localement l’objectif, les échanges récents, des décisions et des noms de fichiers. Cette opération ne lance aucun appel au modèle. Pour préparer un résumé à la demande, tapez `/compact`, corrigez le texte et cliquez sur **Utiliser au prochain envoi**.

Lorsque **Résumé prêt** apparaît, vous pouvez encore le relire, le modifier ou choisir **Annuler et désactiver**. Le prochain envoi, y compris depuis la file d’attente, ouvre une nouvelle session de l’outil avec ce résumé. L’historique complet reste visible dans la même discussion. Vérifiez les détails importants et joignez de nouveau les images nécessaires.

#### Travailler avec Git depuis le chat

Installez Git et sélectionnez la racine d’un projet de confiance. Dans **Git** ou `/git`, initialisez le dépôt si nécessaire. Cliquez sur un fichier pour examiner ses différences. Utilisez **+** pour ajouter sa version actuelle à l’index et **−** pour la retirer de l’index en conservant les modifications sur disque. Vérifiez tout l’index, y compris les fichiers préparés dans d’autres outils, saisissez un message et confirmez **Créer le commit**.

Vous pouvez consulter les 20 derniers commits, créer une branche à partir du commit courant et changer de branche locale si le dossier est propre. Les écritures sont bloquées pendant les travaux en cours sur le projet. Les branches Git sont indépendantes des variantes de discussion créées avec `/fork`.

#### Publier et récupérer des commits

1. Dans **Git** ou `/git`, sélectionnez le dépôt distant. Si le projet n’est relié à aucun dépôt, collez l’adresse HTTPS ou SSH d’un dépôt existant et cliquez sur **Relier origin**. Cette étape enregistre seulement l’adresse. N’y incluez aucun mot de passe ni jeton.
2. Vérifiez la branche cible. Le panneau utilise la branche suivie sur le dépôt sélectionné ou, à défaut, le nom de la branche locale. Les compteurs d’avance et de retard reposent sur le dernier état connu. **Actualiser** relit les données locales sans contacter le serveur.
3. **↑ Push** publie les commits de la branche courante après confirmation de l’adresse et de la branche. Les modifications non validées restent locales. Le premier Push établit le suivi si la branche n’en avait aucun. Il faut au moins un commit local.
4. **↓ Pull** récupère les commits et avance la branche locale uniquement lorsque c’est possible sans fusion (`fast-forward`). Validez ou mettez de côté les modifications et les fichiers non suivis avant le Pull. Si les historiques divergent, utilisez **Fusionner…** pour intégrer la version récupérée. Le panneau ne propose ni envoi forcé ni rebase automatique.

Git utilise les accès HTTPS ou SSH configurés sur ce PC, indépendamment du compte Codex ou Claude Code. Les deux profils voient les mêmes branches quand ils travaillent dans le même dossier. Les transferts demandent une confirmation à chaque fois. Un dépôt miroir ou plusieurs adresses pour une même opération sont refusés.

#### Résoudre les conflits dans le panneau Git

1. Ouvrez **Git** ou `/git` avec un profil Codex ou Claude Code. Après un Pull divergent, **Fusionner…** propose d’intégrer le dernier commit récupéré. Pour une branche locale, sélectionnez-la et cliquez sur **Fusionner**. Vérifiez le sens de la fusion dans la confirmation. Si la fusion a déjà commencé, ouvrez le panneau ou cliquez sur **Actualiser**.
2. Dans **À résoudre**, choisissez un fichier. Les flèches permettent de parcourir les blocs en conflit. Comparez les versions actuelle et entrante, puis utilisez **Garder ce bloc** ou **Garder les deux**. Vous pouvez aussi afficher le fichier entier et consulter l’ancêtre commun lorsqu’il est disponible.
3. Relisez et modifiez le résultat. **Annuler le choix** rétablit le dernier choix avant toute retouche manuelle. **Recommencer** revient au contenu affiché à l’ouverture. Aucun brouillon de résolution n’est enregistré sur disque avant la validation du fichier.
4. Cliquez sur **Marquer comme résolu** et confirmez. L’application écrit le résultat et l’ajoute à l’index. Si une version correspond à une suppression, celle-ci fait l’objet d’un choix explicite. Une modification externe détectée depuis l’aperçu bloque l’enregistrement.
5. Après le dernier fichier, vérifiez tout l’index et cliquez sur **Terminer la fusion** pour créer le commit local. **Push** reste une action séparée. **Abandonner la fusion** demande confirmation et peut faire perdre les modifications effectuées depuis le début de la fusion.

L’éditeur traite les fichiers texte UTF-8 jusqu’à 512 Kio. Pour les fichiers binaires ou plus volumineux, choisissez une version entière. Les liens, les sous-modules, les fichiers protégés et les fichiers de travail dépassant 32 Mio nécessitent un autre outil. Pour un rebase, un cherry-pick ou un revert commencé ailleurs, résolvez les fichiers ici, puis poursuivez l’opération dans l’outil d’origine.

#### Proposer une résolution avec Codex ou Claude Code

Dans un fichier texte en conflit, cliquez sur **Proposer avec Codex** ou **Proposer avec Claude Code**. Le profil actif, sa source de connexion, son modèle et son niveau de raisonnement sont utilisés. La demande ouvre une session auxiliaire en lecture seule. Elle contient les blocs encore en conflit, le texte voisin et, si nécessaire, l’ancêtre commun. La proposition s’applique uniquement au brouillon. Les lignes hors des blocs et les choix déjà faits restent en place.

Vérifiez le résultat, modifiez-le ou utilisez **Annuler le choix**. Le fichier et l’index ne changent qu’après validation de **Marquer comme résolu**. La proposition nécessite des marqueurs complets, deux versions texte, au maximum 50 blocs et 64 000 caractères pour le brouillon et l’ancêtre réunis. Vous pouvez toujours résoudre le conflit à la main.

#### Lancer les tests, corriger les erreurs et faire relire les changements

Ouvrez **Vérifications** au-dessus du chat ou tapez `/checks`. Les options sont désactivées au départ. Elles s’appliquent aux prochains messages en mode **Modifications autorisées**, **Autonome** ou **Équipe auto** pour le profil, la source et le projet courants, jusqu’à la fermeture de l’application. Les messages déjà en file gardent leurs options. Chaque lancement avec vérifications demande un accord.

1. Choisissez une commande disponible sur ce PC. Le panneau peut proposer `npm test` si le projet a un script de test, `node --test`, `python -m pytest`, `cargo test` ou `go test ./...`. Installez au préalable les dépendances nécessaires, notamment pytest pour Python. Les tests exécutent du code local avec les droits de votre utilisateur. Utilisez un projet de confiance.
2. Choisissez **Afficher les erreurs**, une ou deux corrections. Après chaque échec admissible, le profil principal reçoit un extrait de fin du journal et tente de corriger les fichiers. L’application relance ensuite la même commande. La limite est de deux minutes par essai. Les missions mécaniques ponctuelles avec coordinateur disposent de cinq minutes par essai, comme indiqué avant confirmation. Un changement du script npm suspend les relances. **Arrêter** interrompt le travail en cours.
3. Sélectionnez éventuellement un profil de l’autre fournisseur. Son abonnement sert à une revue en lecture seule des différences de texte observées pendant le tour, corrections comprises. Cette revue est aussi disponible seule. Elle ne modifie pas les fichiers. Les résultats restent dans la conversation d’origine. Les appels supplémentaires utilisent les quotas ou la facturation des comptes concernés.
4. Consultez les journaux, les corrections et l’avis de l’autre agent sous la réponse. Si les vérifications échouent, la file est mise en pause. Dans **Équipe auto**, les vérifications commencent après intégration réussie des copies. En cas de conflit, terminez d’abord la comparaison. Les automatisations planifiées restent séparées.

#### Confier une mission autonome à Codex ou Claude Code

1. Choisissez le profil et le projet dans **Espace Code → Chat**. Sélectionnez **Autonome** dans le menu d’accès ou tapez `/auto` suivi de l’objectif. Essayez par exemple `/auto Ajoute une recherche par titre, écris les tests et vérifie les cas sans résultat`. La commande prépare un brouillon.
2. Réglez le maximum d’étapes (2 à 80) et la durée totale (5 minutes à 4 heures). Les valeurs par défaut sont de 4 étapes et 10 minutes. Dans **Objectif et budget**, indiquez les critères de réussite, activez au besoin les logiciels locaux et choisissez un seuil facultatif de 25 000 à 500 000 jetons. Il est vérifié après chaque réponse principale et peut être dépassé. Si le compteur manque, un seuil actif bloque la poursuite. Les questions et les appels de vérification sont en supplément. **Lancer la mission** demande un accord ponctuel. L’agent écrit dans le dossier sélectionné. Les étapes utilisent la même session, le même modèle et le même niveau de raisonnement.
3. AI Manager continue uniquement si l’agent indique explicitement qu’une étape supplémentaire est nécessaire. Le chat affiche l’état de chaque étape. La mission s’arrête en cas de décision requise, de réponse ambiguë ou répétée, de problème de session ou de checkpoint incomplet. **Pause après cette étape** laisse finir la réponse en cours. **Arrêter** demande une interruption immédiate. Les fichiers déjà modifiés restent sur le disque. **Préparer la reprise** permet de préciser l’objectif et de confirmer de nouvelles limites.
4. Pour tester avant de continuer, configurez une commande dans **Vérifications** et cochez **Tester avant chaque étape suivante**. Un échec suspend la progression. Les vérifications finales démarrent lorsque l’agent signale que l’objectif est atteint. La revue croisée reçoit les différences cumulées admissibles. Les éventuelles corrections et la revue sont incluses dans le délai. Si la mission est interrompue, la file est suspendue.
5. Pendant la mission, **Question de suivi** permet de poser jusqu’à trois questions séparées en lecture seule au même profil. Elles utilisent son quota, restent hors de l’historique principal et ne modifient pas les consignes. La fin de la mission ferme aussi la demande en cours.

Gardez AI Manager ouvert. Les missions ne démarrent ni depuis une tâche planifiée ni depuis la file. Les outils MCP et les sous-agents du Studio restent séparés de ce mode. Contrôlez le résultat annoncé par le modèle, en particulier si les vérifications sont désactivées.

#### Checkpoints automatiques

Avant chaque étape, AI Manager enregistre localement un point chiffré des textes admissibles. À la fin de l’étape, il conserve les différences dans l’historique du profil. Le suivi s’applique aussi aux messages ordinaires en écriture. Un lien ou un gros fichier n’empêche pas de couvrir le reste du projet. La confirmation d’envoi indique combien de fichiers sont restaurables et nomme des exemples de ceux qui ne le sont pas. Un nouvel accord est demandé si un fichier texte sort ensuite du point.

Ouvrez **Checkpoints** ou tapez `/checkpoints`. Choisissez un fichier, une étape ou **Mission entière** si les versions enregistrées permettent de reconstituer les changements cumulés. Contrôlez les différences et les suppressions puis confirmez **Restaurer le point**. **Rétablir tout** remet les modifications. Une retouche incompatible bloque la restauration groupée. Les messages, l’index Git et les commits restent en place.

Après une fermeture brutale, rouvrez la discussion pour consulter le point récupéré. Les nouveaux fichiers sont conservés par précaution. Aucune reprise de mission ni restauration de fichiers n’est lancée automatiquement. Consultez les limites de taille et les exclusions ci-dessous. Gardez une sauvegarde indépendante du projet.

#### Explorer une variante et comparer deux réponses

1. Dans **Espace Code → Chat**, ouvrez une conversation terminée. Sous la réponse qui vous intéresse, choisissez **Créer une branche** pour poursuivre à partir de cette réponse ou **Modifier et réessayer** pour reprendre la question avec le contexte qui la précède.
2. Nommez la nouvelle discussion puis cliquez sur **Ouvrir le brouillon**. L’historique distingue les branches par **↳**. Le modèle et le niveau de raisonnement sont repris. L’accès initial est en lecture seule. Ajustez la consigne et vérifiez les pièces jointes avant de l’envoyer.
3. Après la réponse, cliquez sur **Comparer les réponses** dans la branche. Vous pouvez sélectionner un échange dans chaque colonne et copier le texte. Le lien en haut du fil permet de revenir à l’original. Les branches sont également accessibles depuis la discussion d’origine.

Pour la dernière réponse d’une session locale compatible, laissez la case de reprise cochée pour créer une session dérivée avec l’outil du profil. La session sera créée au premier envoi. Décochez-la pour vous limiter à un extrait de texte. Ce dernier mode s’applique aussi aux messages plus anciens, aux variantes d’une question et aux copies importées du Web ou du PC. Il utilise les 24 000 derniers caractères du texte disponible au point choisi. Vérifiez l’extrait dans le nouveau fil et joignez de nouveau les images et fichiers utiles. Si la discussion d’origine a avancé dans AI Manager avant le premier envoi, la confirmation indique le passage à l’extrait enregistré.

Les discussions restent séparées, mais elles utilisent **le même dossier du projet**. Une branche de conversation ne crée aucune branche Git et ne rétablit aucun fichier. Les modifications ultérieures du projet restent visibles depuis les deux discussions. Le mode Duo permet de travailler sur des copies séparées.

#### Préparer les instructions suivantes pendant une réponse

Dans **Espace Code → Chat**, écrivez dans la discussion où Codex ou Claude Code travaille. Appuyez sur **Entrée** ou cliquez sur **Mettre en file** pour préparer la suite. **Maj + Entrée** ajoute une ligne. L’instruction en cours continue. Après chaque réponse réussie, AI Manager lance le message suivant dans la même discussion, même si vous consultez un autre profil ou revenez aux autres IA.

- La liste au-dessus du champ affiche l’ordre et le mode de chaque message. **↑** et **↓** changent l’ordre, **×** retire une consigne et **Vider** retire toutes les consignes en attente de cette discussion. Cliquez sur un texte pour mettre la file en pause et le modifier. Cliquez ensuite sur **Reprendre**.
- **Pause** laisse finir la réponse en cours. **Arrêter** interrompt la réponse et suspend la suite. Après une erreur, une autorisation refusée ou des copies à comparer, vérifiez la situation puis utilisez **Reprendre**. Un message déjà parti reste dans le chat et ne sera pas rejoué. Une demande bloquée avant son départ reste en tête de file.
- Choisissez le mode d’accès avant chaque ajout. Vous pouvez par exemple programmer une modification puis une revue en lecture seule. La sélection des outils MCP et des sous-agents vaut pour un seul envoi. Le modèle et le niveau de raisonnement sont ceux de la discussion au moment du départ.
- Les images restent associées à leur message. Les fichiers **@** sont lus au moment de l’envoi pour inclure les dernières modifications. Les confirmations habituelles restent nécessaires, même quand un autre profil est à l’écran.

Chaque file est séparée par profil, source de connexion et discussion. Les limites sont de **10 messages par discussion** et de **48 Mio pour toutes les files**, pièces jointes encodées comprises. Les messages des abonnements sont chiffrés localement et restaurés en pause. **Reprendre** relance les envois après vérification. La file du mode API reste en mémoire et disparaît à la fermeture. La suppression de la discussion, l’archivage du profil ou la réinitialisation de sa connexion effacent aussi les messages concernés.

#### Joindre des images ou des captures d’écran

Dans **Espace Code → Chat**, choisissez le compte et le projet. Cliquez sur **Images**, déposez les fichiers dans le chat ou collez une capture dans le champ du message avec **Ctrl + V**. Sous Windows, **Windows + Maj + S** permet de capturer une zone avant de la coller.

Cliquez sur une miniature pour agrandir l’image préparée et vérifier les informations visibles. Retirez-la avec **×**. Écrivez votre consigne, par exemple « Corrige le décalage visible sur cette capture », ou envoyez les images seules pour demander leur analyse. Vérifiez le profil et confirmez l’envoi. En équipe, le planificateur et les agents concernés reçoivent aussi les images. Leur traitement peut consommer davantage de quota.

Le chat accepte jusqu’à **4 images** PNG, JPEG ou WebP par message, de 20 Mio chacune au départ. Il prépare localement une image fixe PNG ou JPEG de 2 048 pixels au maximum sur le grand côté, jusqu’à 3 Mio par image et 8 Mio par envoi. Les brouillons sont séparés par compte, source et discussion. Les nouveaux messages affichent les noms et, pour les plus récents, une miniature chiffrée dans l’historique. Les originaux ne sont pas joints automatiquement au message suivant.

Les images utilisent la connexion du profil sélectionné. Choisissez un modèle capable de les lire. Les paramètres employés sont décrits dans la [référence de Codex](https://developers.openai.com/codex/cli/reference/) et la [référence de Claude Code](https://code.claude.com/docs/en/cli-reference).

#### Comparer, annuler ou rétablir les modifications d’un message

1. Dans le chat Codex ou Claude Code, choisissez un projet et envoyez une demande en mode **Modifications autorisées**. Le suivi fonctionne aussi pour les fichiers intégrés depuis les copies des sous-agents, en sélection manuelle ou en **Équipe auto**.
2. Cliquez sur **Checkpoint** sous la réponse ou tapez `/diff`. Choisissez un message de cette discussion et un fichier. Les repères **A**, **M** et **S** indiquent un ajout, une modification ou une suppression. Le vert montre les lignes ajoutées et le rouge les lignes retirées.
3. Vérifiez le chemin puis confirmez **Annuler la modification** pour restaurer le fichier d’avant le message. **Rétablir la modification** remet la version obtenue après le message. Quand l’opération doit supprimer le fichier, le bouton le précise. Chaque opération concerne le fichier entier. La conversation et les autres fichiers restent en place.

La comparaison est locale et fonctionne sans Git. Elle commence avec les nouveaux envois. En écriture directe, elle couvre les changements observés entre le début et la fin du travail, y compris les éventuelles retouches d’un éditeur externe pendant cet intervalle. Si une nouvelle modification diffère des deux versions connues, la restauration est bloquée. Utilisez **Actualiser** après une intervention externe ou une intégration. Le projet de la conversation doit être sélectionné et disponible.

Le suivi conserve au plus 100 points et 64 Mio par projet, dans la limite de 256 Mio par historique de profil et de source. Un projet très actif ne retire plus les points des autres avant ce plafond global. Les plus anciens sont supprimés en premier et le message concerné affiche alors **Checkpoint expiré**. Sont restaurables les fichiers texte UTF-8 jusqu’à 512 Kio et 20 000 sauts de ligne par version, y compris `auth.js`, `tokens.css`, `.gitignore` et `.github`. Un lot couvre au plus 200 fichiers et 6 Mio avant compression. Le point de départ contient au plus 32 Mio de texte, les petits fichiers en premier.

Les images, binaires, liens, clés, fichiers `.env`, dossiers `.claude` et `.codex` et sorties `build`, `dist` ou `target` ne sont pas enregistrés. Leur changement est signalé par son nom sous **Non restaurables**, d’après la taille et la date du fichier. Il n’interrompt pas une mission. Un texte non conservé rend le point partiel et suspend la mission. `node_modules`, `.git`, les environnements et les caches ne sont pas suivis. Au-delà de 20 000 fichiers, le point est partiel et les missions autonomes sont refusées. Conservez une sauvegarde indépendante.

#### Fichiers, commandes et plan de travail

Tapez **@** après une espace ou cliquez sur **@ Fichiers**. Filtrez les chemins, puis sélectionnez un fichier avec les flèches et **Entrée** ou **Tab**. Une pastille permet de le retirer. Le chat joint le contenu des fichiers choisis au prochain message après confirmation. Chaque brouillon garde sa propre sélection. Limites de 8 fichiers texte UTF-8 et 192 Ko au total. Certaines extensions, les dossiers cachés et les dépendances sont exclus. Vérifiez le contenu avant envoi.

Tapez **/** en début de message ou cliquez sur **/ Commandes**. Échap ferme les suggestions. Ces raccourcis sont traités localement par AI Manager. Ils reprennent des usages des [commandes Codex](https://learn.chatgpt.com/docs/developer-commands?surface=cli) et du [mode interactif de Claude Code](https://code.claude.com/docs/en/interactive-mode). Le terminal conserve les commandes natives propres à chaque outil.

| Commande | Fonction |
|---|---|
| `/plan` | Analyse et préparation d’un plan en lecture seule |
| `/review` | Revue de code en lecture seule |
| `/memory` | Consignes partagées du projet |
| `/context` | Estimation du contexte et réglage du résumé automatique |
| `/compact` | Préparer et relire le résumé de la discussion |
| `/git` | Différences, index, commits, branches, Push, Pull et résolution des conflits |
| `/checks` | Tests du projet, corrections automatiques et revue croisée |
| `/auto` | Préparer une mission autonome et en régler les limites |
| `/checkpoints` | Comparer et restaurer les fichiers d’une étape ou d’une mission |
| `/fork` | Préparer une branche à partir de la dernière réponse |
| `/retry` | Modifier la dernière demande dans une nouvelle discussion |
| `/diff` | Afficher les changements par message et par fichier |
| `/undo`, `/rewind` | Ouvrir la comparaison pour annuler ou rétablir un fichier après confirmation |
| `/mention` | Sélection d’un fichier du projet |
| `/mcp`, `/agents`, `/automations` | Outils MCP, analyses parallèles et tâches planifiées |
| `/equipe` | Répartition des missions et intégration automatique des changements sans conflit pour un envoi |
| `/model`, `/effort`, `/permissions` | Modèle, niveau de raisonnement et accès au projet |
| `/new`, `/resume` | Nouvelle discussion ou recherche dans l’historique du profil |
| `/status`, `/usage`, `/help` | Réglages actuels, actualisation des limites ou liste des commandes |

Vous pouvez écrire directement `/plan Adapter la galerie aux mobiles`. Le chat ajoute une consigne de planification et restreint l’outil à la lecture seule. **Préparer la mise en œuvre** passe ensuite en mode modification et remplit le brouillon. Relisez-le et envoyez-le pour lancer le travail. La revue fonctionne aussi avec une demande après `/review`.

Pendant la réponse, déroulez le suivi des actions signalées par l’outil. Le chat affiche leur état et les noms de fichiers du projet quand ils sont disponibles. Chaque tour conserve les 40 dernières actions. Un outil qui ne communique aucun événement détaillé affiche une progression simple.

#### Utiliser deux comptes Claude Pro

1. Dans **Espace Code → Chat**, ajoutez un profil sous **Claude Code**. Donnez-lui un nom distinct et cliquez sur **Se connecter à Claude**. Terminez la connexion officielle avec le premier compte. Le navigateur peut avoir déjà sélectionné un compte.
2. Vérifiez le compte dans le navigateur et, si elle est disponible, l’adresse masquée dans le chat. Choisissez un projet de confiance et envoyez votre premier message.
3. Créez un second profil et connectez le deuxième compte. Cliquez sur les profils pour retrouver les discussions et brouillons de chacun. Pour deux réponses simultanées, choisissez des dossiers distincts et non imbriqués.

Chaque profil utilise un [répertoire Claude Code dédié](https://code.claude.com/docs/en/authentication). En cas de changement d’identité détecté, reconnectez le compte initial depuis **Projet et terminal**. Le chat ne change jamais de compte automatiquement.

Le sélecteur sous le message permet de retrouver les anciens fils **API Anthropic**. Ce mode utilise une clé fournie manuellement et une facturation séparée. La clé reste en mémoire pour le profil jusqu’à son retrait, la déconnexion ou le rechargement. L’abonnement et l’API gardent chacun leur historique. Une erreur de connexion ou de quota ne déclenche aucun recours à l’API.

**Nouvelle discussion** ouvre un contexte indépendant. Recherchez un titre dans l’historique, sélectionnez-le pour reprendre la conversation, renommez-le ou supprimez la copie locale. Les outils peuvent conserver leur propre historique, nécessaire pour reprendre un fil. Un projet oublié laisse les messages de son historique local consultables en lecture seule. La commande **Arrêter** interrompt la réponse sans annuler les modifications déjà effectuées.

#### Choisir le modèle et le niveau de raisonnement par discussion

Sous la zone de saisie, ouvrez **Modèle · Auto** et choisissez un modèle. Le changement s’applique au prochain message, sans effacer le contexte ni modifier les réponses précédentes. Chaque discussion enregistrée conserve son choix, y compris après redémarrage. Hors réglages de Duo ou de mission multi-comptes, les nouvelles discussions démarrent en **Auto**. Ce réglage laisse la décision à l’outil ou à la session en cours.

La liste vient de [Codex](https://learn.chatgpt.com/docs/app-server) ou de [Claude Code](https://code.claude.com/docs/en/model-config) pour le profil actif. L’accès et la consommation dépendent du compte et du modèle. Cliquez sur **Actualiser** pour recharger la liste. Si un modèle devient indisponible, sélectionnez-en un autre ou revenez en **Auto**.

Le menu **Raisonnement** se trouve juste à droite du modèle. En **Auto**, le chat laisse l’outil ou la session choisir le niveau. Pour le régler, sélectionnez un niveau proposé pour ce modèle. Si le modèle reste sur **Auto**, la liste est celle du modèle par défaut. Un menu grisé signifie qu’aucun niveau réglable n’est annoncé ou qu’une réponse est en cours.

Le niveau est mémorisé par conversation dès que vous le changez, même sans envoyer de message dans une discussion existante. Si vous changez de modèle, un niveau compatible est conservé. Dans le cas contraire, le chat signale le retour en **Auto**. Chaque réponse garde l’indication du niveau demandé explicitement. Les modes de délégation et de travail continu sont exclus de ce menu.

AI Manager applique ce choix à chaque envoi avec [le réglage de raisonnement de Codex](https://learn.chatgpt.com/docs/config-file/config-reference) ou [l’option d’effort de Claude Code](https://code.claude.com/docs/en/cli-reference). Les limites du compte peuvent modifier le niveau effectivement appliqué.

Pour les copies importées en lecture seule, utilisez **Préparer la suite** puis choisissez le modèle dans le nouveau chat. Le choix reste local et ne modifie aucune conversation sur le Web.

#### Consommation du compte

Dans **Chat**, la ligne sous le titre indique les jetons d’entrée et de sortie mesurés dans la discussion et les pourcentages **utilisés** sur 5 heures et 7 jours, avec les échéances en heure locale. Survolez le total pour lire le dernier tour. Les anciens messages sans mesure et les copies importées ne contribuent pas au total. Celui-ci est distinct de la taille du contexte.

Les limites proviennent des rapports du [serveur local Codex](https://learn.chatgpt.com/docs/app-server) ou de [Claude Code](https://code.claude.com/docs/en/agent-sdk/typescript#sdkusagereport). La flèche à droite actualise les données. Un tiret indique une valeur absente ou expirée. Le suivi des comptes Web hors Espace Code conserve ses rappels manuels.

#### Historique unifié

Ouvrez **Historique** depuis la barre principale ou depuis **Espace Code**. Choisissez un compte en haut de la fenêtre. La recherche et les filtres **Tous**, **Web**, **Code** et **Favoris** s’appliquent à ce seul compte. L’étoile conserve un favori. La croix retire un lien Web local. Rouvrir cette discussion sur le site peut ajouter le lien à nouveau.

Les panneaux Claude.ai et ChatGPT enregistrent automatiquement le titre, le lien et la date de consultation des discussions ouvertes dans AI Manager. Cliquez sur une ligne marquée ↗ pour rouvrir le site dans le profil Web d’origine. Un lien peut nécessiter une nouvelle connexion. L’index ne télécharge pas le texte de la conversation et ne voit pas les discussions jamais ouvertes dans l’application.

Dans **Associer les profils**, choisissez le profil Claude Code et le profil Codex du même compte. Un profil de code peut être associé à un seul compte Web. Sans association, chaque profil a sa propre entrée dans le sélecteur. L’association regroupe les résultats sans transférer de session. Dans la barre latérale du chat, un profil lié affiche aussi les liens Web du service correspondant.

Conservez un compte distinct par profil Web dans AI Manager. Si vous changez d’identité directement sur un site à l’intérieur de la même session, l’application ne peut pas distinguer les deux identités.

#### Retrouver les anciens échanges

Dans le profil de destination connecté, ouvrez **Historique → Synchroniser**. Choisissez une source, lancez la recherche puis cochez les discussions à importer.

- **Ce profil** retrouve les discussions du terminal pour les projets connus. L’historique se met à jour à l’ouverture puis environ toutes les 30 secondes tant que la vue est visible et le profil disponible. Les fils compatibles reprennent leur session d’origine. Une discussion supprimée de l’historique reste masquée jusqu’à sa réimportation volontaire.
- **Autre dossier du PC** lit les sessions dans `.claude\projects`, `.codex\sessions` ou un sous-dossier. Pour un dossier partagé entre plusieurs comptes, cochez les fils de ce seul profil. Les échanges ajoutés à ces fichiers seront récupérés automatiquement. Pour inclure les nouvelles conversations aussi, utilisez **Suivre un dossier dédié** et confirmez qu’il appartient à un seul compte. **Arrêter le suivi du dossier** conserve les copies déjà enregistrées. Les imports individuels restent suivis séparément. Pour les copies importées avant cette version, refaites une fois la sélection des fichiers locaux.
- **Export Web** lit les fichiers de conversations de l’export [Claude.ai](https://support.claude.com/en/articles/9450526-export-your-claude-data) ou [ChatGPT](https://help.openai.com/en/articles/7260999-how-do-i-export-my-chatgpt-history-and-data). Décompressez l’archive et sélectionnez `conversations.json` ou les fichiers numérotés. Répétez l’import avec un nouvel export pour mettre les copies à jour. La mise à jour est manuelle et à sens unique.

Les deux dernières sources produisent des copies locales du texte. **Préparer la suite** place les 24 000 derniers caractères au maximum dans un brouillon modifiable. Relisez le texte avant l’envoi. Les fichiers joints, appels d’outils et variantes de réponse ne sont pas repris. Les sources restent intactes. En cas de limite, importez moins de fils à la fois ou choisissez un sous-dossier.

### Projet et terminal

1. **Ajouter** un profil Codex ou Claude Code et lui donner un nom. Un profil de développement est indépendant des comptes web, y compris si les noms sont identiques.
2. **Se connecter** avec l’outil officiel dans sa fenêtre Windows, puis utiliser **Vérifier**. La vérification indique la méthode de connexion. Contrôlez vous-même l’identité et les éventuels crédits supplémentaires dans l’outil avant toute demande.
3. **Parcourir** pour associer un dossier local de confiance. **Nouvelle session** démarre l’outil dans ce dossier. **Reprendre…** ouvre son sélecteur d’historique. Une confirmation Windows rappelle le profil et le chemin.
4. Écrivez dans le terminal ou préparez un brouillon sous la session. **Insérer** ou **Ctrl+Entrée** le place dans le terminal du profil. Vérifiez le contenu et validez dans l’outil. Le collage multiligne nécessite que l’outil ait activé le mode de collage encadré.
5. Ouvrez un autre profil pour travailler en parallèle. **Côte à côte** affiche deux sessions. Cliquez dans le panneau à remplacer puis choisissez un profil dans la barre latérale. **Retour aux IA** conserve les sessions et leurs brouillons en mémoire.
6. **Projet et notes** donne accès à l’éditeur et à la **note de reprise** enregistrée manuellement pour ce profil et ce projet. **Éditeur** ouvre le dossier dans l’explorateur local après confirmation.
7. **Arrêter** termine uniquement la session visée. **Archiver** masque le profil sans le déconnecter. Pour révoquer la connexion, utilisez d’abord **Vérifier** puis **Se déconnecter**. **Oublier le projet** retire le dossier et ses notes de tous les profils de développement, en conservant les fichiers sur disque.

Le lanceur détecte le binaire natif de Claude Code dans `%USERPROFILE%\.local\bin` et Codex dans les emplacements Windows pris en charge, dont l’application du Microsoft Store. Si vous venez d’installer un outil, cliquez sur **Actualiser**. La vérification de Claude exige une version qui indique son répertoire de configuration dans `claude auth status`.

L’affichage interactif repose sur xterm.js, son extension de redimensionnement et node-pty pour Windows ConPTY. Ces trois dépendances du terminal sont incluses dans le paquet Windows.

Au démarrage et à la reprise de Codex, la case **Privilégier l’isolation Windows MXC** est cochée par défaut. Sur un PC compatible, Codex peut ainsi isoler ses commandes sans installation administrateur. Décochez-la pour laisser le CLI utiliser ses réglages habituels. Ce choix vaut pour le lancement en cours. Si MXC est indisponible ou interdit par la politique Windows, Codex peut proposer la configuration classique. Consultez le [guide Windows de Codex](https://developers.openai.com/codex/windows/).

Pour les versions de Codex qui annoncent `--no-daemon` dans leur aide, le démarrage et la reprise utilisent un serveur intégré à la session. Cette option évite la limite de longueur du chemin du socket partagé sous Windows. Les dossiers de profil et l’historique restent inchangés. Quand une session échoue, ouvrez le profil concerné pour consulter le code de sortie et, si disponible, le **Détail de l’erreur**. **Masquer** efface ce diagnostic local.

Chaque profil peut ouvrir une session à la fois. Plusieurs profils du même outil peuvent travailler simultanément dans des dossiers distincts et non imbriqués. Pour modifier un même projet avec Codex et Claude Code, préparez un **Duo** avant le lancement. Fermer ou recharger l’application interrompt les terminaux intégrés et efface les brouillons. La reprise dépend de l’historique conservé par l’outil, qui peut demander une nouvelle connexion.

## Installation

### Utilisateur (binaire Windows)

Récupérez le zip de la [dernière release](../../releases), décompressez le dossier **en entier**, lancez `[OVCR] AI Manager.exe`. Au premier lancement, Windows SmartScreen affiche un avertissement (exécutable non signé) : « Informations complémentaires » → « Exécuter quand même ». Voir `DISTRIBUTION-LISEZ-MOI.txt` pour le détail.

### Développement

Prérequis : **Windows 10/11** (seule plateforme testée — `main.js` et le packaging ciblent win32 ; un portage Mac/Linux demanderait au minimum de revoir le packaging), **Node.js 22+** et npm.

```bash
git clone <url-du-repo>
cd ai-manager
npm install
npm start               # lance l'app en dev (electron .)
npm test                # tests unitaires (node:test)
npm run test:electron   # tests d'intégration (vrai Electron, données temporaires, sans réseau)
npm run test:perf       # mesures mémoire / fuites
npm run test:fuses      # fuses du .exe, sur une app jetable (dossier temporaire)
npm run test:zip        # construit, extrait et lance le ZIP Windows avec un profil vierge ; archive validée dans dist/verified/
npm run test:cookies    # chiffrement des cookies : mise à jour, reconnexion, retour arrière (app jetable)
npm run test:sign       # signature du .exe avec un certificat de test jetable (app jetable)
npm run lint            # ESLint
```

Ces tests (sauf `test:perf`) sont relancés automatiquement par GitHub Actions, sur une machine Windows, à chaque push et sur chaque pull request ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)).

Les tests n'utilisent **jamais** votre vrai profil (`%APPDATA%\ai-manager`) ni le réseau : chaque scénario d'intégration tourne dans un dossier temporaire avec des pages de service factices. Ce qui ne peut pas être automatisé (connexions réelles aux services, OAuth, vraie coupure réseau) est listé dans [TESTS-MANUELS.md](TESTS-MANUELS.md).

### Construire l'exécutable

```bash
npm run dist
```

Produit `dist/[OVCR] AI Manager-win32-x64/` (l'exe a besoin du dossier complet — pour distribuer, zippez tout le dossier). Le script purge automatiquement les locales Chromium inutilisées et les traductions Monaco (−46 Mo), et applique puis vérifie les **fuses Electron** du `.exe` (`scripts/fuses.js`, voir [SECURITY.md](SECURITY.md) §2). En dernier, `scripts/sign.js` signe le `.exe` et les DLL si un certificat est désigné par les variables `OVCR_SIGN_*` (voir `PHASE-3.md` §3 P4) ; sinon le build reste non signé.

**Limitation connue** : le packaging utilise `@electron/packager`. `electron-builder` ne fonctionne pas sans droits administrateur ou Mode développeur Windows (création de liens symboliques) — c'est pourquoi il n'y a ni installateur ni exe portable mono-fichier, et pourquoi il n'est plus installé (seule sa config `build` reste dans `package.json`).

## Structure du projet

```
ai-manager/
├── index.html              # Interface : HTML + CSP
├── assets/app.css          # Styles de l'interface (variables du thème, échelles d'espacement)
├── renderer/core.js        # Socle de l'interface : espace de noms window.OVCR, état partagé, diagnostics
├── renderer/*-ui.js, editor.js, layout.js, panes.js # Un script par zone de l'interface (comptes, services, stockage, éditeur, panneaux…)
├── renderer/palette.js, shortcuts.js # Palette Ctrl+K et raccourcis clavier (1.13.0)
├── app-menu.js             # Menu de l'application (barre masquée) : commandes d'une liste fermée vers l'interface
├── renderer/app.js         # Démarrage de l'interface (JS vanilla, sans accès Node)
├── renderer/cooldowns.js   # Règles par service, états et libellés des cooldowns (fonctions pures)
├── renderer/cooldown-rules-ui.js # Fenêtres « Durées de cooldown » et « Échéance du cooldown » (1.12.0)
├── cooldown-rules-store.js # Règles de cooldown choisies par l'utilisateur (fichier à part, validé)
├── renderer/pane-errors.js # Messages d'erreur des panneaux IA (fonctions pures)
├── app-preload.js          # Pont minimal interface -> processus principal (window.ovcr)
├── main.js                 # Process principal Electron : instance unique, fenêtre, IPC validés, durcissement navigation/popups/webviews
├── app-protocol.js         # Protocole app://ovcr de l'interface : fichiers servis (liste fermée), refus
├── legacy-trace.js         # Repère un profil 1.0.4 jamais migré (lecture seule du localStorage) : garde-fou
├── security-policy.js      # Règles de sécurité pures (liste blanche, partitions, expéditeur IPC)
├── atomic-file.js          # Écriture atomique des fichiers de données
├── diagnostics.js          # Journal local expurgé + erreurs non interceptées
├── renderer/code-space.js   # Profils, projets et notes dans l’Espace Code
├── renderer/code-chat.js    # Messages, brouillons et historique par profil
├── code-chat.js             # Archives chiffrées, consentement et suivi des tours
├── chat-runner.js           # Échanges par entrée standard et flux JSONL des CLI
├── renderer/code-terminal.js # Affichage xterm.js et brouillon par session
├── code-space.js           # Stockage chiffré, validation et routage des sessions
├── code-terminal.js        # Pilotage d’un processus utilitaire Electron par session
├── code-pty.js             # Terminal natif ConPTY via node-pty
├── code-tools.js           # Détection et lancement des CLI officiels sous Windows
├── file-access.js          # Accès aux fichiers de l'explorateur/éditeur (validation des chemins)
├── accounts-store.js       # Stockage chiffré des comptes (safeStorage), schéma versionné, migrations, récupération
├── accounts-transfer.js    # Export / import des comptes (format, validation, conflits ; fonctions pures)
├── browser-identity.js     # Identité navigateur (Firefox sur Google, Chrome ailleurs) pour la connexion Google
├── browser-identity-preload.js # Preload : aligne ce que voient les pages Google
├── site-permissions.js     # Autorisations des sites : question à l'utilisateur au lieu d'un accord d'office
├── assets/
│   ├── icons.js            # Icônes SVG inline (sous-ensemble Font Awesome + icônes dessinées pour le projet) + hydrateIcons()
│   └── fonts/              # Polices WOFF2 locales (Space Grotesk, Inter, JetBrains Mono)
├── scripts/                # Outils de build (exclus du .exe) : construction (dist.js), fuses Electron, purge des locales, signature
├── test/                   # Tests unitaires (node:test) et d'intégration (Electron) — exclus du .exe
├── eslint.config.js        # ESLint (développement uniquement)
├── TESTS-MANUELS.md        # Vérifications à faire à la main (services réels, OAuth, réseau…)
├── PROJECT_CONTEXT.md      # Documentation interne détaillée (architecture, historique des chantiers)
├── SECURITY.md             # Modèle de sécurité, stockage, limites restantes
└── DISTRIBUTION-LISEZ-MOI.txt # Notice utilisateur jointe au zip distribué
```

Pas de framework, pas de bundler, pas de TypeScript : JS vanilla en scripts classiques (`index.html` + `renderer/*.js`, partagés par l'espace de noms `window.OVCR`), volontairement. `PROJECT_CONTEXT.md` contient la documentation d'architecture complète pour qui veut contribuer.

## Sécurité et limites connues

Transparence complète — ce qui est fait, et ce qui ne l'est pas :

Le détail complet (modèle, migrations, limites) est dans [SECURITY.md](SECURITY.md).

**Limites assumées (à connaître avant d'utiliser) :**
- L’application chiffre normalement la **liste des comptes** (noms, e-mails, profils et cooldowns) avec une clé protégée par Windows. Sur un profil neuf, si vous enregistrez un compte avant que la clé soit sur le disque, la liste est écrite en clair puis chiffrée dès que la clé est enregistrée. Si le service de chiffrement est indisponible, la liste peut rester en clair jusqu’à un chargement où le chiffrement fonctionne de nouveau.
- Depuis la 1.5.0, les nouveaux **cookies de connexion** sont chiffrés avec une clé liée à votre compte Windows. Un programme qui s’exécute sous votre compte peut demander leur déchiffrement. Utilisez une session Windows personnelle.
- Les sessions ouvertes **avant** la 1.5.0 restent en clair tant que le service ne les renouvelle pas : se déconnecter puis se reconnecter les chiffre tout de suite. Le chiffrement est **irréversible** : revenir à une version antérieure efface toutes les sessions (reconnexion partout). Détail : [SECURITY.md](SECURITY.md) §5.
- L'exécutable distribué n'est **pas signé** (avertissement SmartScreen normal).
- Depuis la 1.10.0, un profil de la **1.0.4** doit passer d'abord par la **1.9.0** (qui reprend ses comptes) : la 1.10.0 ne sait plus les lire, le signale et ne modifie rien. Plus de retour arrière `--revert-storage-migration` vers la 1.0.4 (passer par la 1.9.0). Détail : `DISTRIBUTION-LISEZ-MOI.txt` §5.

**Mesures en place :**
- **Interface sans accès à Node.js** : `nodeIntegration: false`, `contextIsolation: true`, sandbox Chromium pour tous les processus. L'interface ne parle au processus principal que par une API minimale (`window.ovcr`, une méthode par opération) ; chaque appel est validé côté processus principal et refusé s'il ne vient pas de la page locale de l'app.
- **Content Security Policy** stricte sur l'interface : aucun script inline, aucun `eval`, aucune connexion réseau.
- **Fichiers** : seul le dossier choisi par l'utilisateur est accessible (chemins normalisés et résolus, traversée `..\` et liens sortants refusés) ; on ne peut réenregistrer qu'un fichier ouvert dans l'éditeur ; binaires refusés, fichiers non UTF-8 en lecture seule, 20 Mo max.
- **Webviews** : préférences de sécurité imposées à la création, destination `https://` vers un service connu et partition de profil obligatoires.
- Échappement HTML systématique de toute donnée utilisateur injectée dans le DOM ; aucun `onclick` généré dynamiquement (délégation d'événements par `data-*`).
- La fenêtre hôte ne peut pas naviguer vers une URL distante ni ouvrir de fenêtre ; les popups des webviews sont filtrées par **liste blanche d'origines** (les 14 services + fournisseurs OAuth courants, chaque domaine justifié dans [SECURITY.md](SECURITY.md) §3), tout le reste part dans le navigateur système (5 liens par minute et par page au plus). Une popup de connexion se ferme avec le panneau qui l'a ouverte.
- **Autorisations des sites demandées, plus accordées d'office** : position, micro, caméra, notifications, lecture du presse-papiers, capture d'écran et ouverture d'applications externes déclenchent une question (« Autoriser / Refuser », mémorisable par site). Le reste (USB, MIDI, série…) est refusé. « Réinitialiser les autorisations des sites » : menu « … » de la barre du haut, ou bouton « Aide ».
- **Exécutable durci (fuses Electron)** : le `.exe` ne peut plus servir de Node.js (`ELECTRON_RUN_AS_NODE`), ignore `NODE_OPTIONS` et `--inspect`, ne charge l'app que depuis `app.asar` et refuse de démarrer si cette archive a été modifiée ; depuis la 1.5.0, il chiffre les cookies des sessions.
- **Export des comptes en clair** (choix assumé, annoncé avant chaque export) : le fichier contient noms, e-mails, profils, cooldowns et durées de cooldown, **jamais** de cookies ni de sessions. Le chemin est choisi dans une boîte de dialogue du processus principal ; un import est validé strictement et précédé d'une copie de la liste actuelle.
- Garde-fous divers : unicité des profils (pas de partage de session accidentel), limite de taille des fichiers ouverts dans l'éditeur, stockage tolérant à la corruption avec backup, **une seule instance** de l'app à la fois (pas d'écritures concurrentes).
- Journal de diagnostic **local et expurgé** ; « Ouvrir dans le navigateur » n'accepte que l'adresse https d'un service connu.

Les issues de sécurité sont bienvenues — merci de les signaler de façon responsable.

## Contribuer

Projet maintenu en solo, contributions bienvenues — en particulier :

- **Ajouter un service IA** (le pattern est entièrement data-driven) : une entrée dans `SERVICES` (`renderer/app.js`, avec un `shortName` facultatif si le nom ne tient pas sur le bouton), des variables de couleur `--<id>`/`--<id>-dim` + une classe `.svc-<id>` (`assets/app.css`), une fiche `SERVICE_INFO` pour la page d'aide (`renderer/diagnostics-ui.js`), sa règle de cooldown par défaut et la règle publiée par le service, datée (`SERVICE_DEFAULTS` de `renderer/cooldowns.js`, « non publié » plutôt qu'une estimation), et le domaine du service dans `ALLOWED_POPUP_HOSTS` (`security-policy.js`), plus ceux des popups de connexion s'il en ouvre, chacun vérifié, justifié dans [SECURITY.md](SECURITY.md) §3 et testé (`test/unit/security-policy.test.js`). La migration attache automatiquement le nouveau service aux comptes existants.
- Corrections de bugs, améliorations de performance mesurées, durcissement sécurité (pistes ouvertes dans [SECURITY.md](SECURITY.md) §7 : signature du `.exe`).

Règles du projet : JS vanilla sans dépendance nouvelle, toute donnée utilisateur passe par `escapeHtml()`, aucun script ni `onclick` inline (CSP), tout accès disque passe par une méthode dédiée de `window.ovcr` validée dans le processus principal, les écritures de comptes passent par `saveAccounts()`, les listes cliquables utilisent la délégation d'événements. Lisez `PROJECT_CONTEXT.md` avant une contribution non triviale. Fork → branche → pull request : la CI doit être verte avant la fusion.

## Licence

[MIT](LICENSE). Composants tiers (polices OFL, icônes Font Awesome CC BY 4.0, Monaco MIT) : voir [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## Crédits

Développé pour la communauté **[OverCreep](https://overcreep.ovh)** (le thème violet/rose vient de là). Merci aux membres qui ont servi de bêta-testeurs.
