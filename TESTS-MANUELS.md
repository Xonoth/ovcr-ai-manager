# Tests manuels — [OVCR] AI Manager

Ce qui **ne peut pas** être vérifié par `npm test` / `npm run test:electron` :
les tests automatisés n'utilisent ni le réseau, ni les vrais services IA, ni le
vrai profil. Cette liste est à dérouler **à la main** avant une diffusion.

> Avant de commencer : fermer l'app, puis **copier** le dossier
> `%APPDATA%\ai-manager` ailleurs (sauvegarde de sécurité de vos comptes et
> sessions). Cocher chaque case ; noter tout écart avec le diagnostic
> (menu « … » de la barre du haut → « Diagnostic » → « Copier le diagnostic »).
>
> Les sections « Version x.y.z » décrivent l'interface **de cette version**
> (par exemple le bouton `?` de l'aide et les boutons « Épuiser » jusqu'à la
> 1.12.0). Les sections numérotées (1 à 7), en fin de fichier, valent pour la
> version actuelle.

## Version 1.16.2 · Numéro de version et nouveautés

- [ ] Vérifier que le bouton **v1.16.2** et **… → Diagnostic** indiquent la même version. Replier la barre des comptes et retrouver le bouton en haut de la fenêtre.
- [ ] Hors connexion, cliquer sur le numéro. Vérifier la date du 21 décembre 2026, les trois nouveautés et la fermeture par la croix.
- [ ] Dans une discussion de l’Espace Code, saisir un brouillon. Ouvrir la fiche en bas à droite, appuyer sur **Échap** et vérifier que la discussion et le brouillon sont toujours là.
- [ ] Sur un projet de test, retirer le partage d’un logiciel depuis les réglages individuels de l’équipe. Revenir à la vue d’ensemble, cocher **Modifications du projet** et valider. Rouvrir immédiatement le panneau, vérifier la case puis révoquer l’autorisation.

## Version 1.16.1 · Fermeture et réouverture des panneaux

- [ ] Vérifier la version 1.16.1 dans **… → Diagnostic** puis ouvrir une discussion existante.
- [ ] Activer et enregistrer la mémoire du projet. Fermer le panneau et envoyer une consigne dès que la saisie redevient disponible. Vérifier la prise en compte de la mémoire et la présence d’une seule réponse.
- [ ] Sur une équipe de test, appliquer un accord au fil puis rouvrir aussitôt les autorisations. Vérifier la sélection, annuler une révocation, puis la confirmer et vérifier le retour aux confirmations à la demande.
- [ ] Revenir au chat depuis le tableau des agents et ouvrir immédiatement le panneau d’équipe. Vérifier qu’il reste ouvert et que les autorisations sont accessibles.

## Version 1.16.0 · Chat et Markdown

- [ ] Lancer l’exécutable Windows et vérifier la version 1.16.0 dans **… → Diagnostic**. Vérifier la réouverture des conversations précédentes.
- [ ] Envoyer plusieurs demandes de tableaux et de code sur quatre profils en parallèle. Changer de profil pendant la rédaction et au moment de la fin des réponses. Le dernier profil sélectionné doit afficher son propre fil, avec une seule réponse par question.
- [ ] Remonter dans une réponse longue, attendre de nouveaux fragments puis revenir à la fin avec la flèche. Réduire la largeur de la fenêtre et contrôler le défilement local des tableaux et du code.
- [ ] Comparer **Source Markdown**, **Aperçu**, la copie de la réponse et celle du code. Vérifier le retour à la ligne et la coloration après redémarrage.

## Version 1.15.0 · Première utilisation · bêta interne Windows à valider

- [ ] Extraire le ZIP 1.15.0 dans son propre dossier. Vérifier la version 1.15.0 dans les propriétés de l’exécutable puis dans **… → Diagnostic**.
- [ ] Sur une copie du profil 1.14.0, vérifier les comptes, les profils de l’Espace Code, les conversations et les checkpoints existants après mise à jour.

### Windows sans Codex ni Claude Code

- [ ] Créer un profil Claude Code. La carte **Préparer** affiche l’étape d’installation et sa commande. Lancer cette commande, puis revenir dans la fenêtre : l’outil est détecté sans redémarrer AI Manager.
- [ ] Se connecter depuis la carte. La fenêtre Windows externe s’ouvre. Après la connexion, revenir dans AI Manager : le profil passe à **Connecté** sans autre clic.
- [ ] Choisir un dossier de projet. La carte disparaît et la saisie est prête, en lecture seule.
- [ ] Envoyer un premier message. La confirmation doit se comprendre sans aide : compte utilisé, projet, droits et données transmises.
- [ ] Refaire les mêmes étapes avec un profil Codex, puis avec l’application Codex du Microsoft Store si elle est installée.
- [ ] Fermer la fenêtre de connexion sans se connecter. Le profil ne doit pas passer à **Connecté** et l’étape reste proposée.

### Checkpoints et équipe

- [ ] Dans un projet contenant une image et un fichier texte, autoriser l’écriture et faire modifier les deux. Le texte est restaurable, l’image est nommée sous **Non restaurables**.
- [ ] Lancer une mission ponctuelle avec une commande de test. Le résultat de la commande et le bilan du coordinateur s’affichent séparément.

## Version 1.14.0 · Espace Code · bêta interne Windows à valider

- [ ] Extraire le ZIP 1.14.0 dans son propre dossier. Vérifier la version 1.14.0 dans les propriétés de l’exécutable puis dans **… → Diagnostic**.
- [ ] Sur une copie du profil 1.13.0, vérifier les comptes, les favoris et les rappels après mise à jour. Ouvrir l’Espace Code puis vérifier la reprise après redémarrage.

### Saisie et fenêtres compactes

- [ ] Avec Codex puis Claude, atteindre la saisie par Tab. Un seul contour entoure le bloc. La première ligne et les sélecteurs restent dégagés.
- [ ] Coller un texte long, aller à la ligne avec Maj + Entrée, ouvrir puis fermer l’éditeur sans retaper. Vérifier la dernière ligne, le brouillon et le bouton d’envoi.
- [ ] Réduire la fenêtre à 1 000 × 600, activer une mission puis essayer une file d’attente et une autorisation. Les panneaux doivent pouvoir défiler sans pousser la saisie ni les actions hors de la fenêtre.
- [ ] Ouvrir Agents dans cette taille de fenêtre. La liste des participants et l’objectif défilent entre les commandes de fermeture et de lancement.

### Mémoire, contexte et Git

1. Utiliser un dossier temporaire avec deux profils de test, Codex et Claude Code. Enregistrer une consigne via `/memory`, l’activer et vérifier la confirmation au premier envoi de chaque profil. Changer de projet puis revenir. Vérifier que seules les consignes sont communes au projet et que la désactivation persiste après redémarrage.
2. Ouvrir `/context`, régler le seuil à 4 000 et dépasser le seuil avec une discussion de test. Relire le résumé, corriger une décision, valider et envoyer un message. Vérifier la reprise et la présence des messages précédents. Tester aussi `/compact` et l’annulation du résumé avant le prochain envoi.
3. Dans `/git`, initialiser le dépôt de test puis comparer deux fichiers. Ajouter les deux à l’index, en retirer un et vérifier son contenu sur disque. Annuler puis confirmer le premier commit. Vérifier les fichiers du commit, créer une branche et vérifier le refus de changer de branche avec des changements locaux. Vérifier le verrouillage pendant un travail du chat.
4. Utiliser uniquement un dépôt distant de test. Vérifier **Relier origin**, le refus d’une adresse avec jeton, l’annulation de Push et le suivi au premier envoi confirmé. Modifier la deuxième copie puis publier depuis celle-ci. Vérifier que **Actualiser** reste local et que **Pull** récupère le commit uniquement après confirmation.
5. Modifier les deux copies séparément et publier depuis une seule copie. Sur l’autre, vérifier le refus du Push et du Pull en cas de divergence et la conservation des deux historiques. Vérifier aussi les blocages pendant les travaux d’un autre profil et le refus du Pull en présence de fichiers modifiés.
6. Après divergence, lancer **Fusionner…** et ouvrir un fichier comportant deux blocs en conflit. Tester les deux versions, les deux blocs ensemble, l’annulation du choix et la correction manuelle. Vérifier que les marqueurs empêchent la validation. Modifier le fichier depuis un éditeur externe pendant la confirmation et vérifier que la copie externe est préservée.
7. Résoudre chaque fichier, fermer puis rouvrir le panneau avec l’autre profil. Contrôler l’index, terminer la fusion et vérifier les deux parents du commit sans modification du dépôt distant. Refaire le test sur un dépôt temporaire avec une suppression, un fichier binaire et l’abandon d’une fusion.

### Vérifications et propositions de fusion

1. Dans un projet temporaire de confiance, ouvrir `/checks`, choisir une commande avec un test qui échoue, une correction et un autre fournisseur. Confirmer l’envoi en mode modification. Vérifier le journal, la relance, les fichiers modifiés et la revue dans l’historique du profil d’origine. Refaire le parcours en inversant Codex et Claude.
2. Tester un échec persistant avec une instruction en file. Vérifier la limite des corrections et la mise en pause. Recommencer en arrêtant un test long puis une revue. Vérifier que les deux profils et le dossier sont libérés.
3. Dans un dépôt temporaire contenant deux blocs en conflit, résoudre le premier à la main. Demander une proposition pour le second. Vérifier que le premier choix et les lignes voisines restent intacts. Annuler la suggestion puis vérifier le fichier et l’index avant toute validation.

### Éditeur de projet et aperçu Web

#### Duo et tests de l’interface Web

- [ ] Initialiser un dépôt de test avec un commit et une retouche locale. Activer **Git Worktrees** dans Duo puis dans les sous-agents. Contrôler les chemins avec `git worktree list`, les branches distinctes et l’absence de commit automatique.
- [ ] Faire modifier des régions différentes du même fichier, puis proposer un changement concurrent sur une même ligne. Vérifier la fusion des régions indépendantes et les choix par bloc. Modifier une copie après aperçu et vérifier que l’intégration refuse une version périmée.
- [ ] Lancer un script npm de confiance dans **Aperçu Web → Serveur**. Contrôler les étapes affichées, le port, la console et le bouton **Arrêter**. Vérifier la fermeture du processus en changeant de profil.
- [ ] Cibler un titre et un bouton sans les activer. Vérifier le brouillon, puis annuler une nouvelle sélection avec Échap. Tester sur une page HTML et un serveur local.
- [ ] Avec chaque outil, joindre le pilotage au prochain message, refuser une action puis autoriser un clic et une capture. Vérifier la nouvelle demande d’autorisation, la limite à une origine et la disparition du pilotage au message suivant.

#### Édition et comparaison

1. Ouvrir un projet de test avec Codex puis Claude Code. Refuser une première fois l’accès via **Éditeur**, puis confirmer le dossier. Ouvrir plusieurs onglets, créer `src/essai.js` avec **+** et enregistrer avec **Ctrl + S**.
2. Sélectionner des lignes et utiliser **Demander à l’IA**. Vérifier le brouillon sans envoi. Changer de profil avec une modification non enregistrée. Vérifier que le brouillon reste propre au profil de départ.
3. Modifier un fichier ouvert avec un autre éditeur. Vérifier que l’enregistrement est bloqué et que **Relire** demande confirmation avant d’abandonner un brouillon.
4. Faire modifier deux lignes séparées par une ligne inchangée. Ouvrir le checkpoint, revenir à l’original pour un seul bloc, annuler puis confirmer. Contrôler le fichier et son onglet Monaco, rouvrir le checkpoint et inverser les choix.
5. Ouvrir une page HTML avec feuille de style et script locaux. Tester les largeurs et la console. Modifier la feuille de style et enregistrer. Vérifier le rafraîchissement. Essayer un serveur local de test, vérifier la confirmation du port et le refus d’une adresse externe. Fermer la page et vérifier que la console se vide.

### Logiciels locaux

- [ ] Dans un projet temporaire, tester la détection et le sélecteur d’exécutables. Enregistrer un logiciel pour le chat et un autre pour les agents. Vérifier la persistance après relance et l’absence de ces choix dans un second projet.
- [ ] En chat direct, choisir **Logiciels locaux**, annuler un premier lancement et contrôler l’absence de sortie sur disque. Confirmer le suivant et consulter son journal.
- [ ] Avec Codex puis Claude Code en coordination, faire créer un script bpy, une scène et un rendu dans la copie d’un participant. Vérifier le PNG dans le chat, l’agrandissement et la présence du fichier après intégration. Refaire le test avec et sans coordination en direct.
- [ ] Le scénario Electron `local-software` accepte la variable `OVCR_TEST_BLENDER` contenant le chemin absolu d’une installation de confiance. Il exécute la scène de test de ce dépôt dans un projet temporaire. Sans cette variable, le scénario utilise une image miniature et Node.js.

### Agents multi-comptes

Tester la coordination en direct avec des profils connectés. Faire poser une question à un agent et demander à un autre de signaler un blocage pendant une édition. Vérifier les destinataires, les heures, les missions révisées, la reprise des messages tardifs et la persistance dans le journal. Fermer puis rouvrir le tableau. Interrompre la mission pendant une révision et vérifier que les profils sont disponibles. Décocher la coordination et contrôler le plafond de la mission classique.

1. Connecter deux profils distincts ou plus et préparer un projet jetable. Sélectionner un coordinateur puis **Agents**. Vérifier la liste des comptes et le coût annoncé. Annuler la demande et vérifier qu’aucune copie n’est créée.
2. Avec deux à cinq profils autorisés, demander des changements sur des fichiers distincts. Vérifier le plan, les notes et les rapports dans le tableau. Fermer puis rouvrir le tableau, contrôler les réservations des profils et les compteurs si disponibles. Retrouver la mission depuis le chat du coordinateur. Vérifier que les fils et les projets des participants sont inchangés.
3. Interrompre la mission pendant la concertation. Les profils doivent être libérés sans démarrer les écritures. En cas de conflit, vérifier la comparaison par numéro d’agent, choisir la version d’un bloc et contrôler le projet et le checkpoint après intégration.
4. Refaire le parcours avec l’autre fournisseur en coordination et, sur un dépôt de test avec un commit initial, vérifier aussi l’option Git Worktrees. Contrôler que l’index de départ reste inchangé.

5. Dans un projet vide, décrire un objectif créatif sans imposer de format de réponse. Essayer Codex puis Claude Code en coordination avec un seul participant. Contrôler que le tableau affiche une mission et que les annonces de progression ne figurent pas dans sa consigne.
6. Sur un fil où la répartition a échoué, revenir au profil et au projet d’origine. Cliquer sur **Reprendre la demande**, contrôler le texte et les participants. Vérifier qu’aucun appel ne part avant confirmation et qu’un brouillon existant reste intact.

### Skills et Hooks

1. Utiliser un dossier temporaire et deux profils, Codex et Claude Code. Ouvrir `/skills`, créer une Skill globale `/design` contenant `$ARGUMENTS` puis une version projet réservée à Codex. Vérifier la priorité, le filtre et les historiques indépendants après redémarrage.
2. Copier la Skill au format Markdown, importer un fichier `SKILL.md`, contrôler le brouillon puis annuler. Vérifier que les métadonnées supplémentaires n’installent aucun Hook. Modifier ou suspendre une Skill dont un message attend dans la file et vérifier l’arrêt avant envoi.
3. Créer un script Node.js affichant `process.env.AI_MANAGER_EVENT` et un script npm qui l’appelle. Dans `/hooks`, tester les quatre événements du chat, l’annulation de la confirmation et la suspension. Vérifier le journal et les checkpoints. Aucune exécution en lecture seule.
4. Modifier le fichier Node directement sélectionné ou la commande npm dans le manifeste. Vérifier le refus puis relire et enregistrer à nouveau le Hook. Contrôler que l’arrêt du chat interrompt un script long.
5. Préparer un commit dans un dépôt de test avec un Hook qui retourne le code 1. Le commit doit être bloqué. Corriger le script, enregistrer de nouveau le Hook et vérifier le commit ainsi que le résultat dans le panneau Git.

### Pilotage du chat et notifications

1. Ouvrir un projet de test avec Codex puis Claude Code en **Validation interactive**. Demander une tâche en plusieurs étapes. Vérifier la liste de tâches si elle est fournie et la progression des actions.
2. Utiliser **Ctrl + Entrée** pour préciser la demande en cours. Tester **Entrée** pour mettre une autre demande en file. Contrôler que chaque instruction n’est transmise qu’une fois et que le modèle et les droits restent identiques.
3. Lors d’une demande d’autorisation, changer de profil et revenir via **Validation**. Refuser une première action. Dans un autre tour, autoriser une action bénigne. Vérifier le refus après deux minutes, la fermeture de la carte après arrêt et l’absence de commande dans le journal d’actions après redémarrage.
4. Depuis la version portable, activer **Alertes** et accepter le raccourci. Réduire la fenêtre, attendre une validation ou la fin du travail et cliquer sur la notification. Contrôler le profil, la source et le fil, puis désactiver les alertes.

### Missions autonomes et checkpoints

1. Dans un projet de test avec Codex puis Claude Code, taper `/auto` et un objectif en plusieurs étapes. Vérifier les valeurs initiales, annuler le premier accord et confirmer qu’aucun fichier ne change. Relancer avec 2 étapes et 5 minutes.
2. Demander une pause en cours de réponse, contrôler la fin de l’étape et préparer la reprise. Vérifier le retour en lecture seule après lancement, la conservation de la session et la nouvelle confirmation. Tester aussi **Arrêter** et la suspension de la file.
3. Faire modifier un même fichier deux fois, en ajouter un et en supprimer un. Examiner `/checkpoints` puis **Mission entière**. Refuser une restauration puis l’accepter, contrôler les trois fichiers et les rétablir. Retoucher un fichier dans un éditeur et vérifier que la restauration groupée est bloquée.
4. Sur une copie jetable du projet, fermer brutalement pendant une modification. Rouvrir la discussion. Vérifier le point récupéré, l’absence de reprise spontanée et la protection des fichiers créés depuis le dernier relevé.

### Branches de conversation

1. Dans un projet de test, envoyer deux demandes avec Codex puis lancer `/fork`. Renommer la branche, ouvrir le brouillon et vérifier que l’accès est en lecture seule et que le modèle et le niveau de raisonnement sont conservés. Aucun message ne doit partir avant validation.
2. Envoyer une autre demande puis revenir au fil d’origine. Vérifier les deux historiques après redémarrage. Répéter avec un profil Claude Code.
3. Utiliser **Modifier et réessayer** sur une ancienne demande. Vérifier le texte prérempli, l’absence des réponses ultérieures dans l’extrait et la possibilité de joindre de nouveaux fichiers. Envoyer puis comparer les deux réponses et sélectionner un autre échange dans chaque colonne.
4. Tester une copie importée et une session dont la discussion a progressé après la création d’un brouillon. Vérifier la confirmation de reprise par extrait. Supprimer l’original et contrôler que la branche reste consultable.

### File d’attente du chat

1. Démarrer une réponse lente sur Codex. Pendant la réponse, ajouter deux instructions avec **Entrée** puis **Mettre en file**. Choisir deux modes d’accès différents. Contrôler l’ordre, le mode et la présence du bouton **Arrêter** séparé.
2. Remonter le deuxième message, modifier son texte puis laisser la réponse finir. Vérifier que la file reste en pause, reprendre et passer sur Claude. Vérifier l’absence du contenu Codex dans ce profil et le départ unique des messages sur le bon fil.
3. Refaire le test sur Claude Code avec une image et un fichier **@**. Retirer un message, arrêter le travail puis vérifier que la suite attend **Reprendre**. Refuser l’accès à une pièce jointe et contrôler que le message reste en tête.
4. Provoquer un conflit de copies, le résoudre et reprendre la suite. Vérifier qu’aucun nouveau message ne part avant l’arbitrage. Tester la fermeture de l’application avec une file en pause et choisir de rester.

### Images dans le chat

1. Sélectionner un profil et un projet de test. Capturer une zone avec Windows + Maj + S, coller avec Ctrl + V dans le champ de saisie et vérifier la miniature. Ajouter un JPEG avec **Images** et déposer un WebP. Vérifier l’aperçu agrandi et le retrait individuel.
2. Changer de profil puis revenir. Vérifier l’isolation des brouillons, y compris entre abonnement et API Claude. Refuser un envoi et contrôler que le brouillon reste disponible.
3. Envoyer un exemple sans texte avec un modèle compatible. Vérifier la confirmation, la miniature après redémarrage et l’absence d’images automatiquement jointes au message suivant. Répéter avec un texte et plusieurs captures dans une discussion existante.
4. Essayer de joindre cinq images, un fichier corrompu et un format non pris en charge. Vérifier l’erreur locale et l’absence d’envoi.

### Comparaison et restauration

1. Dans un projet de test sans Git, demander avec **Modifications autorisées** de modifier, créer et supprimer trois fichiers texte distincts. Vérifier les trois entrées, les lignes colorées et la numérotation dans **Checkpoint**.
2. Annuler puis rétablir un fichier. Contrôler le chemin du dialogue natif, le contenu sur disque et la conservation des deux autres fichiers. Refuser une suppression et vérifier que le fichier reste en place.
3. Modifier le fichier dans un éditeur pendant que la comparaison est ouverte. Vérifier le refus de restauration puis **Actualiser**. Changer de projet et vérifier que seule la consultation est possible.
4. Redémarrer puis utiliser `/diff`, `/undo` et `/rewind` dans la même conversation. Vérifier le choix du message et l’absence de nouvel envoi. Changer de profil et de source Claude pour contrôler l’isolation.
5. Faire intégrer deux fichiers de sous-agents dont un en conflit. Résoudre le conflit puis vérifier que les deux changements figurent sous la demande initiale.

### Outils et agents

- [ ] Avec Codex puis Claude Code, activer **Équipe auto** pour une demande et contrôler le premier accord Windows. Vérifier la répartition des missions, les copies distinctes, le bilan du chat et la libération automatique du projet en l’absence de conflit. Refaire une demande avec `/equipe` sans ajout de pièce jointe et contrôler l’absence de nouvelle confirmation.
- [ ] Créer plusieurs changements, dont deux versions différentes d’un même fichier, une suppression et une modification extérieure. Vérifier que les fichiers sans conflit sont intégrés et sauvegardés, que les versions divergentes sont préservées et que seules celles-ci restent à trancher après redémarrage. Vérifier le refus d’un choix devenu périmé.
- [ ] Interrompre la répartition puis le travail des sous-agents. Contrôler que les copies incomplètes ne sont pas intégrées automatiquement. Vérifier que les modes Plan, Revue, Duo, MCP et les tâches planifiées ne déclenchent pas ce mode.

- [ ] Avec Codex puis Claude Code, préparer une demande avec **Modifier des copies séparées**, les trois rôles et des consignes distinctes. Annuler la confirmation et vérifier l’absence de copies. Envoyer à nouveau et confirmer. Contrôler les dossiers de travail, la synthèse en lecture seule et l’absence de modification de l’original.
- [ ] Modifier le même fichier dans les trois copies, créer deux fichiers différents, supprimer un fichier et modifier un original depuis l’éditeur. Comparer les quatre versions, vérifier la sélection groupée, choisir une version en conflit et contrôler la sauvegarde. Vérifier la réouverture du même chat et le retour à la lecture seule.
- [ ] Arrêter une réponse en cours. Relancer l’application et retrouver la comparaison depuis le profil. Vérifier que les fichiers des copies incomplètes restent exclus de la sélection groupée et que **Terminer sans intégrer** libère le projet. Contrôler les incompatibilités avec Duo, Plan, Revue et MCP.

1. Sur un projet de test, ouvrir `/mcp`, connecter un serveur Streamable HTTP de test et cocher un seul outil. Vérifier la destination et les paramètres. Refuser un appel, puis en accepter un autre et contrôler les requêtes sur le serveur. Vérifier que la sélection est vide au tour suivant et que les autres profils ne voient pas ce serveur.
2. Ouvrir `/agents` et cocher deux rôles. Envoyer une demande, suivre la progression, déplier les rapports et rouvrir le fil. Vérifier que les fichiers restent intacts en lecture seule. Refaire le test en arrêtant les analyses avant la synthèse.
3. Créer une tâche depuis `/automations` à quelques minutes de l’heure locale. Laisser AI Manager ouvert sur un autre profil. Vérifier qu’une seule discussion apparaît dans le bon historique. Tester **Suspendre**, **Lancer maintenant**, **Actualiser**, **Voir le chat** et **Réactiver**.
4. Quitter puis rouvrir plus de 90 secondes après une échéance. Vérifier l’absence de rattrapage. Vérifier le refus sur un autre projet, la suspension après déconnexion, puis la suppression de la tâche sans perte de la discussion. Refaire les essais avec l’autre fournisseur.

- [ ] Avec Codex puis Claude, ouvrir la palette avec **/**, lancer **Plan**, filtrer les fichiers avec **@** et en joindre deux. Retirer un fichier, changer de profil puis revenir. Annuler la confirmation et vérifier que le brouillon reste intact. Envoyer puis suivre les actions et vérifier l’absence de modifications.
- [ ] Vérifier que **Préparer la mise en œuvre** ne déclenche aucun envoi. Ouvrir un autre fil et retrouver le plan dans le bon historique. Vérifier la revue de code, les réglages et le statut depuis les commandes.

- [ ] Préparer un Duo Codex et Claude sur un petit projet local avec des changements non validés. Confier une tâche à chaque profil. Contrôler que les deux réponses avancent et que le projet ne change pas. Vérifier la reprise après redémarrage.
- [ ] Modifier le même fichier dans les deux copies et un autre dans le projet initial. Vérifier les trois versions, le conflit et la protection du changement extérieur. Sélectionner les modifications sans conflit. Vérifier que les suppressions restent exclues. Choisir la version d’un profil et vérifier le projet et sa sauvegarde après intégration.

- [ ] Dans Chat, envoyer deux demandes sur un projet jetable et vérifier la reprise du contexte. Tester Entrée, Maj + Entrée, le copier-coller des blocs de code et l’arrêt en cours de réponse.
- [ ] Changer de profil pendant une réponse. Vérifier les brouillons, la recherche par titre, le renommage, la suppression locale et la reprise après redémarrage. Un autre profil ne doit voir aucun message du premier.
- [ ] Pour Codex puis Claude Code, choisir un modèle sous le message, envoyer une question puis changer de modèle et relancer dans le même fil. Vérifier le contexte, les étiquettes des réponses et le blocage du sélecteur pendant la réponse. Changer encore de modèle sans envoyer, redémarrer et vérifier que seul ce fil garde le choix. Ouvrir une nouvelle discussion sur un autre profil et contrôler le mode **Auto**.
- [ ] Pour chaque outil, choisir deux niveaux de raisonnement dans le même fil et vérifier l’étiquette propre à chaque réponse. Changer de modèle et vérifier la conservation du niveau compatible ou le retour annoncé en **Auto**. Choisir un niveau sans envoyer puis redémarrer. Vérifier la restauration du niveau et son indépendance entre discussions, comptes et modes de connexion.
- [ ] Ajouter deux profils Claude. Vérifier le choix **Abonnement Claude** par défaut. Connecter un compte Pro différent par profil avec le bouton du chat et contrôler les indices d’adresse. Envoyer un message puis une relance par profil. Aucune clé ne doit être demandée et aucun terminal ne doit s’ouvrir lors des échanges. Contrôler les historiques après redémarrage.
- [ ] Déconnecter le premier profil et tenter une reconnexion avec l’autre compte. Si Claude fournit son identité, l’historique initial et l’envoi doivent rester bloqués. Reconnecter le premier compte et reprendre la conversation.
- [ ] Comparer les compteurs d’un compte connecté avec les limites affichées par son outil officiel. Vérifier le pourcentage utilisé, la remise à zéro locale, les valeurs manquantes et l’actualisation après une réponse.
- [ ] Ouvrir deux discussions Web sur des comptes distincts, renommer un fil sur le site et changer de discussion sans recharger la page. Contrôler les titres et les favoris par compte dans **Historique** après redémarrage. Vérifier que le lien ouvre la bonne session et que les pages de connexion ne sont jamais proposées.
- [ ] Associer un profil Claude Code puis un profil Codex. Vérifier les filtres et la barre du chat. Changer d’association et vérifier que seul le nouveau compte rassemble les deux historiques associés.
- [ ] Reprendre un fil dans le terminal, le fermer puis vérifier la suite dans l’historique. Suivre un dossier externe dédié, ajouter une discussion de test, arrêter le suivi et confirmer que les nouveaux fichiers ne sont plus copiés.
- [ ] Synchroniser un terminal du profil puis reprendre ce fil. Importer aussi des copies depuis un autre dossier local et les exports JSON de Claude.ai et ChatGPT. Refaire l’opération et vérifier l’absence de doublon. Contrôler que **Préparer la suite** laisse le texte modifiable sans envoi et que les autres comptes restent inchangés.
- [ ] Basculer explicitement sur **API Anthropic**. Contrôler l’historique, les brouillons et le rappel de facturation séparés. Retirer la clé ou recharger la fenêtre pour l’oublier. Vérifier l’absence de bascule automatique en cas d’erreur d’abonnement.

- [ ] Sur un projet jetable, créer trois profils Codex et deux Claude Code pour des comptes existants autorisés. Confirmer l’identité dans chaque outil après connexion, puis dans l’ordre inverse après fermeture et redémarrage. Vérifier aussi les installations habituelles, hors AI Manager.
- [ ] Démarrer et reprendre une session dans un dossier dont le nom contient des espaces, des accents et des crochets. Vérifier les touches, les demandes d’autorisation et la fermeture du terminal.
- [ ] Ouvrir les cinq sessions dans cinq dossiers distincts. Afficher deux profils du même outil puis un de chaque. Changer de vue, passer aux comptes web et revenir. Vérifier que les brouillons, les notes et les réponses restent associés à leur compte.
- [ ] Contrôler le collage simple et multiligne, Ctrl+C, Échap et Ctrl+Entrée. Vérifier que chaque validation dans le terminal concerne le bon profil. Arrêter une session et contrôler les quatre autres. Annuler un rechargement, puis le confirmer et tester la reprise.
- [ ] Vérifier que déconnecter un profil ne déconnecte aucun autre compte. Tester une connexion expirée et une installation absente, sans déclencher de dépense.
- [ ] Avec un chemin de profil Windows long, tester **Nouvelle session** et **Reprendre…**. Sur les CLI compatibles, vérifier que les deux commandes Codex utilisent `--no-daemon`. Vérifier que le détail d’un échec reste limité au profil concerné et que **Masquer** l’efface.
- [ ] Pour Codex, vérifier la case MXC du dialogue natif au lancement et à la reprise. La décocher doit conserver les réglages habituels du CLI. Sur une machine compatible, vérifier avec la case cochée qu’une commande de test s’exécute dans MXC. Claude Code et les procédures de connexion ne doivent pas afficher cette case.
- [ ] Modifier un fichier ouvert dans l’éditeur depuis un autre programme. Ctrl+S doit conserver le contenu du disque et le brouillon de l’éditeur.
- [ ] Contrôler que les chemins des projets, les notes et les sorties des CLI sont absents des diagnostics et de l’export web. Ne jamais joindre les dossiers de profils à un rapport.

## Version 1.13.0 (refonte de l'interface) — publiée le 29/11/2026, à valider

Vérifié automatiquement (pages factices, fenêtres sans focus) : liste compacte,
dépliage au clavier, vue Services et tri hors cooldown d'abord, favoris,
services masqués, pastilles, en-têtes de panneau, panneau cible, palette
(services, comptes, actions, flèches, Ctrl+Entrée), menu « … », entrées du menu
de l'application, garde-fous, préférences, comptes inchangés sur le disque
(`ui-basics.js`, `ui-services.js`, `ui-keyboard.js`, `ui-menu.js`,
`test/unit/app-menu.test.js`). **Pas** vérifiable automatiquement : les
raccourcis du menu au **vrai clavier** (Windows ne les traite que pour une
fenêtre active, et les fenêtres de test ne le sont jamais), les vrais sites,
l'œil.

- [ ] **Sauvegarde** : app fermée, copier `%APPDATA%\ai-manager` ailleurs.
- [ ] **Premier lancement** sur le vrai profil : comptes, sessions et cooldowns en cours intacts. Les comptes sont **repliés** (une ligne chacun). Aucune barre de menu visible ; la touche **Alt** l'affiche (Comptes, Édition, Affichage, Aide), puis Alt ou Échap la cache.
- [ ] **Liste des comptes** : un clic sur un compte affiche ses 14 services (pastille de couleur, nom, pastille « libre » / « ⏳ … » / « ✓ HH:MM ») ; « Tout déplier / Tout replier ». Pastille : un clic marque, deux clics annulent, clic droit = échéance. « Modifier », « Supprimer », « Services affichés… » sous le compte.
- [ ] **Onglet « Services »** : choisir Claude ; les comptes hors cooldown sont en haut ; un clic ouvre Claude avec ce compte ; la ligne ouverte est surlignée.
- [ ] **Favoris et masqués** : ★ sur deux services : ils passent en tête et en petits points sur chaque ligne de compte. Masquer un service (« Services affichés… ») : il disparaît des listes et du total « hors cooldown » ; le ré-afficher : il revient avec ses cooldowns.
- [ ] **En-tête de panneau** : service, compte, e-mail, pastille. « Recharger » : la page se recharge, **toujours connecté**. « Ouvrir dans le navigateur » : le site s'ouvre dans le navigateur habituel. Croix : panneau vidé.
- [ ] **Vue scindée** : le panneau qui recevra le prochain service a une ligne violette ; un clic sur l'en-tête de l'autre le choisit. En vue simple avec un panneau 2 caché, « Fermer le panneau 2 » apparaît dans la barre du haut.
- [ ] **Palette** : Ctrl+K, taper « claude » (comptes hors cooldown d'abord), le nom d'un compte, « claude perso », « scindée » ; flèches, Entrée ; Ctrl+Entrée ouvre dans l'autre panneau.
- [ ] **Raccourcis au vrai clavier, clavier dans l'interface** (cliquer d'abord sur la barre des comptes) : F1 (liste), Ctrl+1 / Ctrl+2, Ctrl+B, Ctrl+Maj+S, Ctrl+Tab, Alt+↓ / Alt+↑ (même service, compte suivant hors cooldown).
- [ ] **Raccourcis au vrai clavier, clavier DANS un site** (cliquer dans la zone de saisie de ChatGPT ou Claude) : **F5** puis **Ctrl+R** rechargent **seulement ce panneau** (texte tapé dans l'autre panneau conservé, barre des comptes intacte) ; **Ctrl+Maj+K** ouvre la palette ; **Alt+↓** change de compte ; **Ctrl+Maj+S** change de vue. **Ctrl+K** et **Ctrl+B** restent au site (ChatGPT : recherche ; texte : gras ou rien).
- [ ] **Recharger toute l'interface** : Affichage → « Recharger l'interface » (Ctrl+Maj+R) : tout se recharge, sessions conservées.
- [ ] **Édition dans les sites** : copier, coller, couper, annuler, tout sélectionner (Ctrl+C / V / X / Z / A) fonctionnent dans un site et dans l'éditeur ; zoom Ctrl+plus / Ctrl+moins / Ctrl+0 de l'interface.
- [ ] **Éditeur** (Monaco) : Alt+↑ / Alt+↓ déplacent la ligne, **sans** changer de compte ; Ctrl+S enregistre.
- [ ] **Petite fenêtre** (1000 × 600) : rien ne déborde ; les libellés de la barre du haut deviennent des icônes quand l'éditeur est ouvert. **Grand écran** : lisible, rien d'étiré.
- [ ] **Retour à la 1.12.0** (sur une **copie** du profil) : elle démarre, comptes et cooldowns intacts (ses cartes dépliées comme avant) ; revenir à la 1.13.0 : favoris, services masqués et onglet retrouvés.

## Version 1.12.0 (cooldowns par service) — validée le 28/11/2026

Vérifié automatiquement : règles par défaut, durées différentes, heures fixes
(UTC, heure du Pacifique, heure de l'ordinateur) et changements d'heure,
horloge reculée, moment du marquage, reprise des cooldowns de la 1.11.0,
données relues et réécrites par la 1.11.0 (copies conformes de son code),
export / import (`test/unit/cooldown-rules.test.js`, `cooldown-data.test.js`,
`test/integration/cooldown-rules.js`). Reste à voir dans la vraie app, sur le
vrai profil et entre deux binaires.

- [ ] **Sauvegarde** : app fermée, copier `%APPDATA%\ai-manager` ailleurs.
- [ ] **Mise à jour** : avant, marquer un service épuisé avec la 1.11.0 et noter son décompte. Lancer la 1.12.0 : décompte **inchangé** ; infobulle « Marqué épuisé (manuellement) HH:MM » avec l'heure du marquage d'origine. Un fichier `cooldown-rules.json` apparaît dans `%APPDATA%\ai-manager`.
- [ ] **Libellés** : « Épuiser (5h) » pour Claude et Gemini, « Épuiser (sem.) » pour Ideogram, « Épuiser (mois) » pour Meshy, « Épuiser (24h) » ailleurs ; aucun libellé coupé ni débordant.
- [ ] **Marquer** Claude : décompte d'environ 5 h. Marquer Ideogram : infobulle « fin prévue » le samedi suivant à 00:00 UTC (01:00 en hiver, 02:00 en été à Paris).
- [ ] **Durées de cooldown** (bouton horloge de l'en-tête des comptes) : 14 services, chacun avec sa règle publiée datée ; passer ChatGPT à 2 h, Enregistrer : le bouton affiche « Épuiser (2h) ». « Défaut » le remet à 24 h. Une durée de 1 minute est refusée. Fermer et relancer l'app : les durées sont conservées.
- [ ] **Clic droit** sur un bouton de cooldown : fenêtre « Échéance du cooldown » ; saisir l'heure affichée par le service (par exemple le « resets at … » de Claude) : le décompte la suit. « Annuler le cooldown » remet le bouton à « Épuiser ».
- [ ] **Export / import** : exporter, remettre une durée au défaut, importer le fichier : la case « Reprendre les durées de cooldown du fichier » est cochée ; après l'import, la durée exportée est revenue. Un fichier `pre-import-….cooldown-rules.json` est dans `backups`.
- [ ] **Retour à la 1.11.0** (sur une **copie** du profil, avec un cooldown Meshy ou Ideogram en cours) : la 1.11.0 démarre, garde tous les comptes ; le cooldown long affiche « ⚠ Échéance incohérente », les cooldowns de moins de 24 h un décompte normal. Marquer un service dans la 1.11.0, puis revenir à la 1.12.0 : échéances intactes ; infobulles « heure du marquage non enregistrée » pour les cooldowns touchés ; durées de cooldown inchangées.
- [ ] **Horloge** (optionnel) : reculer l'horloge Windows de 2 h après avoir marqué Claude, relancer : « ⚠ Échéance incohérente » ; le réinitialiser ; **remettre l'horloge à l'heure**.

## Version 1.11.0 (5 services de plus : Google AI Studio, Qwen, DeepSeek, Ideogram, ElevenLabs) — à valider

Vérifié automatiquement : rattachement des 5 services aux anciens comptes sans
toucher aux cooldowns, boutons, palette, ouverture dans un panneau avec la
session du profil (`test/integration/services-1.11.js`, pages factices) ; liste
blanche (`test/unit/security-policy.test.js`). Vérifié une fois dans la vraie
app, sur un dossier de test et **sans se connecter** : les 5 sites se chargent
dans leur panneau. Reste tout ce qui demande un vrai compte. Utiliser de
préférence un **compte de test** ; Google se méfie des connexions enchaînées
(voir PROJECT_CONTEXT §13 « Connexion Google bloquée »).

- [ ] **Sauvegarde** : app fermée, copier `%APPDATA%\ai-manager` ailleurs.
- [ ] **Anciens comptes** : lancer la 1.11.0 sur le vrai profil. Chaque carte a 14 boutons (les 9 d'avant dans le même ordre, puis AI Studio, Qwen, DeepSeek, Ideogram, ElevenLabs). Les cooldowns en cours sont **inchangés** (noter un décompte avant la mise à jour et le comparer). Carte repliée : « N/14 ». Sessions des 9 anciens services conservées.
- [ ] **Affichage** : cartes lisibles, aucun libellé coupé ; couleurs des 5 nouveaux boutons distinctes de leurs voisins (ElevenLabs blanc / Grok gris, Ideogram corail / Suno orange).
- [ ] **Aide** (`?`) : 14 fiches ; AI Studio, Qwen et DeepSeek ont une ligne « Confidentialité ».
- [ ] **Palette** : Ctrl+K, taper un nom de compte : ses 14 services apparaissent, Entrée ou clic ouvre le bon.

Pour **chacun** des 5 services, sur un compte dont le profil n'y est pas encore connecté :

| Service | Connexion par e-mail | Connexion Google (et autres) | Popup attendue |
|---|---|---|---|
| Google AI Studio | (compte Google) | « Se connecter » → page Google **dans le panneau** (identité Firefox) | aucune |
| Qwen | code reçu par e-mail ou mot de passe | Google / GitHub / Apple s'ils sont proposés : redirection **dans le panneau** par `auth.qwen.ai` | aucune |
| DeepSeek | e-mail + mot de passe ou code | Google : redirection **dans le panneau** ; Apple : **popup** `appleid.apple.com` | Apple seulement |
| Ideogram | lien de vérification par e-mail, ou mot de passe | Google (popup ou redirection `ideogram.ai`) ; Apple, Microsoft, SSO : **popup** `ideogram-prod.firebaseapp.com` | Apple, Microsoft, SSO, peut-être Google |
| ElevenLabs | e-mail + mot de passe | Google, Apple, SSO : **popup** `elevenlabs.io` | Google, Apple, SSO |

- [ ] **E-mail** : la connexion aboutit (le lien ou le code reçu par e-mail s'ouvre où il faut : un lien cliqué dans la messagerie ouvre le navigateur habituel, pas l'app ; si le service exige d'ouvrir le lien dans la même fenêtre, le noter).
- [ ] **Google** : la page ou la popup Google s'affiche **sans** « Ce navigateur ou cette application ne sont peut-être pas sécurisés », et la connexion aboutit.
- [ ] **Popup** : une popup de connexion s'ouvre **dans l'app** (fenêtre de l'application), pas dans le navigateur habituel. Si elle part dans le navigateur, noter le domaine (`?` → « Diagnostic » : ligne « popup hors liste -> navigateur système ») : il manque à la liste blanche.
- [ ] **Session** : fermer l'app, la relancer, rouvrir le service : toujours connecté. Ouvrir le même service avec un **autre** compte : non connecté (sessions séparées).
- [ ] **Micro** (ElevenLabs : saisie vocale ou clonage de voix ; Qwen : mode vocal ; AI Studio : conversation en direct, s'ils sont proposés) : la question « Autoriser / Refuser » de l'app apparaît ; « Refuser » est respecté ; « Autoriser » fait fonctionner le micro.
- [ ] **Téléchargements** (Ideogram : télécharger une image ; ElevenLabs : télécharger un audio ; AI Studio : « Get code » ou export, s'il existe) : l'app n'a **pas** de gestion des téléchargements propre. Noter ce qui se passe : boîte « Enregistrer sous », fichier rangé directement dans Téléchargements, ou rien. Vérifier que le fichier obtenu est complet.
- [ ] **Liens externes** : un lien vers les conditions d'utilisation ou l'aide d'un service s'ouvre dans le navigateur habituel.
- [ ] **Cooldowns** : « Épuiser (24h) » sur un nouveau service, relancer : conservé ; deux clics pour l'annuler.

## Version 1.10.0 (fuse GrantFileProtocolExtraPrivileges coupé, phase 3 P5 bis) — validée le 28/11/2026

La 1.10.0 coupe le fuse `GrantFileProtocolExtraPrivileges` : plus aucune page
`file://` n'a de privilèges. Le pont vers l'ancien localStorage `file://`, la
migration directe depuis la 1.0.4 et le retour arrière `--revert-storage-migration`
sont retirés. Le format des comptes ne change pas (retour à la 1.9.0 possible
sans perte). Le risque principal est que l'interface ou Monaco ne se chargent
plus. `npm run test:fuses` le vérifie sur une app jetable, mais **pas** sur le
vrai `.exe` ni sur le vrai profil. Un profil 1.0.4 jamais migré est couvert par
`npm run test:electron` et `npm run test:fuses` : rien à faire à la main.

- [ ] **Sauvegarde** : app fermée, copier `%APPDATA%\ai-manager` ailleurs.
- [ ] **Démarrage** : lancer le `.exe` 1.10.0 sur le vrai profil (déjà passé par la 1.9.0) : tous les comptes sont là, **aucun** bandeau d'alerte. `?` → « Diagnostic » indique **1.10.0**. Clic droit sur le `.exe` → Propriétés → Détails : version **1.10.0**.
- [ ] **Préférences** : mêmes largeurs d'éditeur et d'explorateur, mêmes cartes repliées qu'avec la 1.9.0.
- [ ] **Sessions** : ouvrir deux services sur deux comptes différents : toujours connectés (aucune reconnexion).
- [ ] **Éditeur** (le point le plus sensible) : ouvrir l'éditeur (Monaco, coloration), choisir un dossier, ouvrir un fichier texte, le modifier, Ctrl+S ; copier / coller dans l'éditeur.
- [ ] **Polices et icônes** : l'interface a son aspect habituel (polices, icônes des boutons).
- [ ] **Export / import** : un export puis l'import du même fichier (« rien à importer ») fonctionnent toujours ; supprimer le fichier exporté.
- [ ] **Ancienne option** : fermer l'app, puis la lancer avec `--revert-storage-migration` (commande ci-dessous, depuis le dossier du `.exe`). Un message « n'est plus pris en charge » s'affiche, puis l'app démarre normalement, avec tous ses comptes.
  ```powershell
  & ".\[OVCR] AI Manager.exe" --revert-storage-migration
  ```
- [ ] **Diagnostic** : « Copier le diagnostic » fonctionne ; le journal (`logs\ovcr.log`) ne contient aucune ligne `[app://] refus` et ne mentionne aucun compte 1.0.4 détecté.
- [ ] (Facultatif) **Retour à la 1.9.0** : fermer, lancer la 1.9.0 : comptes, sessions et préférences présents ; puis revenir à la 1.10.0.

## Version 1.9.0 (interface en app://, phase 3 P5) — validée le 28/11/2026

La 1.9.0 ne charge plus l'interface en `file://` mais en `app://ovcr`. Son
stockage local (préférences d'affichage) est donc neuf : au premier lancement,
elle reprend celles de la 1.8.0. Le format des comptes ne change pas (retour à
la 1.8.0 possible sans perte ; la 1.8.0 retrouve ses propres préférences).
`npm run test:electron` et `npm run test:fuses` couvrent la reprise, la
migration 1.0.4 et le retour arrière, mais **pas** le vrai `.exe` sur le vrai profil.

- [ ] **Sauvegarde** : app fermée, copier `%APPDATA%\ai-manager` ailleurs.
- [ ] **Avant** (avec la 1.8.0) : noter la largeur de l'éditeur et de l'explorateur, et quelles cartes de comptes sont repliées (au besoin, en replier une et élargir l'éditeur, puis fermer l'app).
- [ ] **Démarrage** : lancer le `.exe` 1.9.0 sur le vrai profil : tous les comptes sont là, **aucun** bandeau d'alerte. `?` → « Diagnostic » indique **1.9.0**. Clic droit sur le `.exe` → Propriétés → Détails : version **1.9.0**.
- [ ] **Préférences reprises** : mêmes largeurs d'éditeur et d'explorateur, mêmes cartes repliées qu'avec la 1.8.0.
- [ ] **Préférences enregistrées** : changer une largeur et replier / déplier une carte, fermer, relancer : les changements sont gardés.
- [ ] **Sessions** : ouvrir deux services sur deux comptes différents : toujours connectés (aucune reconnexion).
- [ ] **Éditeur** : ouvrir l'éditeur (Monaco, coloration), choisir un dossier, ouvrir un fichier texte, le modifier, Ctrl+S ; copier / coller dans l'éditeur.
- [ ] **Polices et icônes** : l'interface a son aspect habituel (polices, icônes des boutons).
- [ ] **Export / import** : un export puis l'import du même fichier (« rien à importer ») fonctionnent toujours ; supprimer le fichier exporté.
- [ ] **Diagnostic** : « Copier le diagnostic » fonctionne ; le journal (`logs\ovcr.log`) ne contient aucune ligne `[app://] refus` ni `[legacy-storage]`.
- [ ] (Facultatif) **Retour à la 1.8.0** : fermer, lancer la 1.8.0 : comptes et sessions présents, ses anciennes préférences aussi ; puis revenir à la 1.9.0.

## Version 1.8.0 (export / import des comptes, phase 3 P7) — validée le 28/11/2026

La 1.8.0 ajoute l'export et l'import de la liste des comptes (boutons de
l'en-tête des comptes). Le format des données enregistrées ne change pas
(retour à la 1.7.0 possible sans perte). `npm run test:electron` couvre les
deux parcours avec des boîtes de dialogue simulées, mais **pas** les vraies
boîtes Windows, le vrai `.exe` ni le vrai profil.

- [ ] **Sauvegarde** : app fermée, copier `%APPDATA%\ai-manager` ailleurs.
- [ ] **Démarrage** : lancer le `.exe` 1.8.0 sur le vrai profil : tous les comptes sont là. `?` → « Diagnostic » indique **1.8.0**. Clic droit sur le `.exe` → Propriétés → Détails : version **1.8.0**.
- [ ] **Boutons** : dans l'en-tête « Comptes enregistrés », deux nouvelles icônes (flèche vers le haut = exporter, flèche vers le bas = importer), avec leur info-bulle.
- [ ] **Export** : cliquer sur Exporter : l'avertissement « en clair » s'affiche avec le bon nombre de comptes. « Choisir l'emplacement… » ouvre la **vraie** boîte « Enregistrer sous » (dossier Documents, nom `ovcr-comptes-<date>.json`). L'annuler : l'avertissement reste. Recommencer et enregistrer sur le Bureau : message « N compte(s) exporté(s) dans … ». Ouvrir le fichier dans le Bloc-notes : comptes lisibles, **aucun** cookie ni mot de passe.
- [ ] **Import identique** : Importer → choisir ce fichier : « déjà présents, à l'identique : rien à importer ».
- [ ] **Import avec conflit** : dans le Bloc-notes, changer le `name` d'un compte du fichier et enregistrer. Importer : le résumé nomme ce compte en conflit, « Ignorer » est coché. « Annuler » : rien ne change. Recommencer avec « Remplacer » : le compte prend le nouveau nom, sa session est conservée (ouvrir un service).
- [ ] **Sauvegarde préalable** : `%APPDATA%\ai-manager\backups` contient un `pre-import-<date>.json` (illisible en clair : chiffré).
- [ ] **Fichier refusé** : importer un fichier qui n'est pas un export (ex. un `.json` quelconque) : message clair, rien ne change.
- [ ] **Remettre le vrai nom** du compte modifié (bouton crayon), puis **supprimer le fichier exporté** du Bureau.
- [ ] (Facultatif) **« Importer comme nouveaux comptes »** sur un compte en conflit : un compte apparaît avec un nouveau profil (`profil_N`), sans session (il faudrait se reconnecter). Le supprimer ensuite.

## Version 1.7.0 (découpage de l'interface, phase 3 P6) — validée le 28/11/2026

La 1.7.0 ne change ni le format des données, ni les fuses, ni le processus
principal : seul le code de l'interface est réparti en plusieurs fichiers
(`renderer/`), **sans changement voulu de comportement**. Tout est couvert par
`npm run test:electron` sur des pages locales, mais **pas** avec le vrai `.exe`,
le vrai profil, les vraies boîtes de dialogue ni les vrais services. Le but de
cette liste : vérifier que **rien n'a changé** à l'usage. Retour à la 1.6.0
possible sans perte (même format de données).

- [ ] **Sauvegarde** : app fermée, copier `%APPDATA%\ai-manager` ailleurs.
- [ ] **Démarrage** : lancer le `.exe` 1.7.0 sur le vrai profil. L'app démarre, tous les comptes sont là, les cartes repliées le sont toujours, les largeurs de l'éditeur et de l'explorateur sont celles d'avant. `?` → « Diagnostic » indique **1.7.0** et « Stockage : ok, N compte(s), chiffré ». Clic droit sur le `.exe` → Propriétés → Détails : version **1.7.0**.
- [ ] **Services** : ouvrir 2 ou 3 services déjà connectés : sessions conservées. Passer en vue scindée, ouvrir un 2e service (il va dans le panneau 2), « Fermer le panneau 2 », revenir en vue simple.
- [ ] **Popup Google** : « Continuer avec Google » sur un service : la popup s'ouvre et la connexion aboutit comme avant.
- [ ] **Cooldowns** : « Épuiser (24h) » sur un service (décompte affiché), puis deux clics pour l'annuler.
- [ ] **Comptes** : ajouter un compte de test, le modifier (changer le profil affiche l'avertissement), le supprimer. Replier une carte, « Tout replier », « Tout déplier ».
- [ ] **Palette** : Ctrl+K, taper un nom de compte, Entrée : le service s'ouvre. Échap ferme la palette.
- [ ] **Aide** : `?` affiche les 9 fiches ; « Diagnostic », « Copier le diagnostic » puis coller dans le Bloc-notes : le texte est là ; « Ouvrir le dossier des journaux » ouvre l'Explorateur sur `logs`.
- [ ] **Éditeur** : ouvrir le panneau éditeur (« Chargement de l'éditeur… » puis Monaco), choisir un dossier de test dans la **vraie** boîte « Choisir un dossier », ouvrir un fichier (coloration), le modifier, Ctrl+S (« Fichier enregistré ! »), vérifier le fichier sur le disque.
- [ ] **Colonnes** : élargir l'éditeur et l'explorateur à la souris, fermer l'app, relancer : largeurs conservées.
- [ ] (Facultatif) **Retour à la 1.6.0** : fermer, lancer la 1.6.0 sur le même profil : comptes et sessions intacts. Puis revenir à la 1.7.0.

## Version 1.6.0 (restes de l'audit, phase 3 P8) — validée le 28/11/2026

La 1.6.0 ne change ni le format des données ni les fuses. Nouveautés : premier
enregistrement d'un profil neuf protégé contre un arrêt brutal, popups de
connexion fermées avec leur panneau, liens externes limités à 5 par minute et
par page, construction du `.exe` par `scripts/dist.js`. Tout est couvert par
`npm run test:electron` sur des pages locales, mais **pas** avec le vrai `.exe`,
le vrai profil ni les vrais services.

- [ ] **Sauvegarde** : app fermée, copier `%APPDATA%\ai-manager` ailleurs.
- [ ] Lancer le `.exe` 1.6.0 sur le vrai profil : l'app démarre, tous les comptes sont là, `?` → « Diagnostic » indique la version **1.6.0** et « Stockage : ok, N compte(s), chiffré ». Clic droit sur le `.exe` → Propriétés → Détails : version **1.6.0**.
- [ ] Ouvrir 2 ou 3 services déjà connectés : sessions conservées.
- [ ] **Popup Google** : sur un service, cliquer « Continuer avec Google » (la popup s'ouvre), puis, sans la fermer, ouvrir un autre service dans le même panneau : la popup se ferme toute seule. Recommencer et aller au bout de la connexion : elle aboutit comme avant.
- [ ] Éditeur Monaco : s'ouvre et colore un fichier (contrôle rapide).
- [ ] (Facultatif, profil neuf) Sur un compte Windows de test, ou après avoir renommé `%APPDATA%\ai-manager` (app fermée) : lancer la 1.6.0, attendre 15 s, ajouter un compte, fermer, relancer : le compte est là, Diagnostic « chiffré ». Puis remettre le vrai dossier à sa place.

## 0. Version 1.5.0 (cookies chiffrés) — validée le 28/11/2026

La 1.5.0 active un seul fuse de plus, `EnableCookieEncryption` (SECURITY.md
§5 « Cookies chiffrés »). `npm run test:cookies` vérifie le mécanisme sur une
app jetable : mise à jour sans perte, nouveaux cookies chiffrés, reconnexion,
perte totale au retour arrière. Il ne vérifie **pas** le vrai `.exe`, le vrai
profil ni les vrais services.

⚠️ **Irréversible** : une fois le profil ouvert par la 1.5.0, **ne plus le
rouvrir avec la 1.4.0**, qui effacerait toutes les sessions. La sauvegarde
ci-dessous est la seule voie de retour.

- [ ] **Sauvegarde OBLIGATOIRE** : app fermée, copier `%APPDATA%\ai-manager` ailleurs (par exemple `ai-manager-avant-1.5.0`).
- [ ] Lancer le `.exe` 1.5.0 sur le vrai profil : l'app démarre, tous les comptes sont là, `?` → « Diagnostic » indique la version **1.5.0** et « Stockage : ok, N compte(s), chiffré ».
- [ ] Ouvrir **tous** les services déjà connectés (ou au moins 4 ou 5, dont Gemini et un service connecté par Google) : sessions conservées, **pas de reconnexion demandée**.
- [ ] **Reconnexion** sur un compte peu important : dans le service, se déconnecter puis se reconnecter (de préférence par « Continuer avec Google ») : la connexion aboutit. Fermer l'app, la rouvrir : ce service est toujours connecté. C'est le vrai `.exe` qui relit des cookies chiffrés.
- [ ] Fermer et rouvrir l'app deux fois : toutes les sessions sont toujours là.
- [ ] Éditeur Monaco et popup « Continuer avec Google » : comme en 1.4.0 (contrôle rapide).
- [ ] (Facultatif, vérifie la parade du retour arrière) app fermée : renommer `%APPDATA%\ai-manager` en `ai-manager-1.5.0`, remettre la sauvegarde sous le nom `ai-manager`, lancer la **1.4.0** : comptes et sessions d'avant la mise à jour sont là. Fermer, supprimer ce dossier `ai-manager` (celui de la 1.4.0), renommer `ai-manager-1.5.0` en `ai-manager`, relancer la 1.5.0 : tout est là.
- [ ] Une fois la 1.5.0 adoptée : **supprimer la sauvegarde**, qui contient les anciennes sessions en clair.

## 0 bis. Version 1.4.0 (fuses Electron) — validée le 28/11/2026

La 1.4.0 ne change que le `.exe` (fuses, voir SECURITY.md §2) : ni le code, ni
les données. `npm run test:fuses` vérifie le mécanisme sur une app jetable,
mais **pas** le vrai `.exe` avec le vrai profil (les tests ne le lancent jamais).

- [ ] **Sauvegarde** : app fermée, copier `%APPDATA%\ai-manager` ailleurs.
- [ ] Copier le dossier `dist\[OVCR] AI Manager-win32-x64` dans un chemin avec `[ ]`, des espaces et des accents, lancer le `.exe` : l'app démarre (pas de fermeture immédiate ni de message d'erreur), tous les comptes sont là, `?` → « Diagnostic » indique la version **1.4.0** et « Stockage : ok, N compte(s), chiffré ».
- [ ] **Éditeur Monaco** (chargé hors de l'archive vérifiée) : ouvrir un dossier, ouvrir un fichier, la coloration s'affiche ; modifier, Ctrl+S, rouvrir : modification présente.
- [ ] Ouvrir 2 ou 3 services déjà connectés : sessions conservées ; une popup « Continuer avec Google » s'ouvre normalement.
- [ ] (Contrôle facultatif) dans PowerShell, depuis le dossier du `.exe` : `$env:ELECTRON_RUN_AS_NODE='1'; & '.\[OVCR] AI Manager.exe' -e "console.log('node')"; Remove-Item Env:ELECTRON_RUN_AS_NODE` : l'app **s'ouvre normalement** et rien n'est affiché dans la console (en 1.3.0, le `.exe` servait de Node.js et affichait `node`).
- [ ] Retour à la 1.3.0 puis à la 1.4.0 : tout est toujours là (les fuses ne touchent pas aux données ; `EnableCookieEncryption` n'est **pas** activé).

## 0 ter. Version 1.3.0 (Electron 45) — validée le 28/11/2026

La 1.3.0 change de moteur (Chromium 150 → 156) et d'API de chiffrement des
comptes. Les tests automatiques couvrent le format et l'identité navigateur,
**pas** les vrais services ni le vrai profil.

- [ ] **Sauvegarde** : app fermée, copier `%APPDATA%\ai-manager` ailleurs.
- [ ] Lancer la 1.3.0 sur le vrai profil : tous les comptes sont là ; `?` → « Diagnostic » indique la version 1.3.0, « Stockage : ok, N compte(s), chiffré ».
- [ ] Ouvrir 2 ou 3 services déjà connectés : sessions conservées (pas de reconnexion).
- [ ] **Gemini** et une popup **« Continuer avec Google »** (Claude ou Perplexity, idéalement avec un vrai compte, voir l'avertissement de PROJECT_CONTEXT sur les essais répétés) : la page Google s'affiche, la connexion aboutit, **aucun** « Ce navigateur ou cette application ne sont peut-être pas sécurisés ».
- [ ] Claude et ChatGPT : pas de boucle de vérification Cloudflare.
- [ ] Modifier un compte (ou « Épuiser » un service), fermer, rouvrir : modification conservée.
- [ ] **Retour arrière** (sur la COPIE ou après la sauvegarde) : fermer la 1.3.0, lancer le `.exe` du zip **1.2.0** : les comptes (y compris la modification faite en 1.3.0) sont lus, aucun écran « illisible ». Puis relancer la 1.3.0 : tout est toujours là.
- [ ] (Si utilisé) partage d'écran dans un service : la question dit « capturer votre écran » (et non « micro et caméra »).

## 1. Mise à jour depuis la 1.1.0 (vrai profil)

- [ ] Lancer la nouvelle version sur le profil existant : tous les comptes sont là, mêmes noms, mêmes profils, mêmes cooldowns.
- [ ] Ouvrir un service déjà connecté : la session est conservée (pas de reconnexion).
- [ ] Menu « … » → « Diagnostic » : « Stockage : ok, N compte(s), chiffré », « Écriture des comptes : possible ».
- [ ] Modifier un compte, fermer, rouvrir : la modification est conservée.
- [ ] Aucun bandeau rouge au démarrage.

## 2. Connexions aux 14 services (vraies sessions)

Pour chaque service — Claude, ChatGPT, Gemini, Z.ai, Perplexity, Grok, Leonardo AI, Suno, Meshy AI, Google AI Studio, Qwen, DeepSeek, Ideogram, ElevenLabs (détail des 5 derniers : section « Version 1.11.0 ») :

- [ ] Le service s'ouvre et s'affiche (le spinner disparaît).
- [ ] Une connexion neuve fonctionne (compte de test), y compris « Continuer avec Google » (popup OAuth) là où elle existe.
- [ ] La session survit à un redémarrage de l'app.

Points d'attention : Leonardo, Suno (auth Clerk : Google / Discord / téléphone) et Meshy n'avaient jamais été testés en connexion réelle avant la phase 2.

## 3. Erreurs réelles des panneaux

- [ ] **Coupure réseau réelle** : débrancher le Wi-Fi/câble, ouvrir un service → écran « Pas de connexion Internet » ; un panneau déjà ouvert affiche le bandeau « Hors ligne » en haut. Rebrancher → « Réessayer » recharge le service, le bandeau disparaît.
- [ ] **Service indisponible / DNS** (ex. pendant une panne d'un fournisseur, ou en bloquant un domaine dans le pare-feu) → écran « Site introuvable » ou « Service injoignable ».
- [ ] **Ouvrir dans le navigateur** : ouvre l'adresse du service dans le navigateur habituel ; le message rappelle que la session du compte n'y est pas.
- [ ] **Fermer le panneau** depuis l'écran d'erreur : panneau vide, mémoire libérée (diagnostic : un processus « Tab » en moins).
- [ ] **Service qui ne répond plus** (difficile à provoquer : page très lourde) → écran « Le service ne répond plus » avec « Attendre ». Pas de test automatique : en 1.6.0, cinq façons de bloquer la page d'un panneau ont été essayées, aucune n'a déclenché la détection de Chromium.
- [ ] **Popup de connexion qui échoue** (couper le réseau pendant la popup Google) → boîte « La page de connexion n'a pas pu se charger » avec Réessayer / Ouvrir dans le navigateur / Fermer. Depuis la 1.6.0, la boîte et ses trois boutons sont vérifiés automatiquement (`test/integration/popups.js`, réponse simulée) : ce test manuel vérifie la vraie boîte native et une vraie coupure.
- [ ] Aucun de ces écrans ne parle de quota ou de cooldown, et aucun cooldown n'est modifié.

## 4. Cooldowns

- [ ] Clic sur la pastille « libre » d'un service (son infobulle donne la règle : « rappel dans 5 h », « chaque samedi à 00:00 UTC »…) → décompte « ⏳ … » ; infobulle « Marqué épuisé (manuellement) … fin prévue … ».
- [ ] Cliquer sur un décompte → « Confirmer ? » ; attendre 5 s → le décompte revient ; deux clics → annulé.
- [ ] Fermer/rouvrir l'app : les décomptes sont conservés.
- [ ] (Optionnel) Reculer l'horloge Windows de 2 jours puis relancer : les cooldowns actifs affichent « ⚠ Incohérent » (texte complet dans l'infobulle) ; les réinitialiser ; **remettre l'horloge à l'heure**.

## 5. Stockage et récupération (sur une COPIE du profil)

À faire uniquement avec un profil de test ou après avoir sauvegardé `%APPDATA%\ai-manager`.

- [ ] App fermée, renommer `accounts.json` en `accounts.json.test` → au lancement : « Liste de comptes introuvable », sauvegarde proposée ; « Restaurer » remet les comptes.
- [ ] App fermée, remplacer le contenu de `accounts.json` par `{abc` → « Données de comptes illisibles » ; « Continuer sans restaurer », créer un compte : un fichier `backups\bak-preserved-main-unreadable-*.json` apparaît.
- [ ] Lancer l'app deux fois : la 2ᵉ fois, la fenêtre existante revient au premier plan (pas de 2ᵉ fenêtre).
- [ ] Fermer l'app juste après avoir marqué un service (clic sur sa pastille) : la modification est bien enregistrée au lancement suivant.

## 6. Diagnostic

- [ ] « Copier le diagnostic » puis coller dans un bloc-notes : aucune adresse e-mail, aucune URL complète.
- [ ] « Ouvrir le dossier des journaux » ouvre `%APPDATA%\ai-manager\logs`.
- [ ] Ouvrir `ovcr.log` : aucune adresse e-mail ni jeton.

## 7. Build distribué (.exe)

- [ ] `npm run dist` puis lancer `[OVCR] AI Manager.exe` depuis un dossier dont le chemin contient `[ ]`, des espaces et des accents : l'app démarre, l'éditeur Monaco s'ouvre, le diagnostic indique la bonne version et « (développement) » n'apparaît **pas**.
- [ ] Le dossier packagé ne contient ni `test/`, ni `scripts/`, ni `eslint.config.js`, ni `TESTS-MANUELS.md`.
- [ ] La sortie de `npm run dist` contient `[fuses] appliqués et vérifiés` (sinon le build a échoué : ne pas distribuer).
