# AI Manager · Plan de l’Espace Code

Étude de faisabilité du 13 décembre 2026 · Application Windows 1.13.0

**Avancement du prototype.** Les profils, le sélecteur de projets, les notes et les terminaux intégrés existent désormais dans l’application. La connexion initiale reste externe. La vue simple ou double conserve une session active par profil, y compris entre deux profils du même outil. Les essais locaux couvrent cinq terminaux simultanés avec des programmes de test. La validation de bout en bout avec les abonnements réels reste à effectuer. Le plan ci-dessous décrit la progression initialement envisagée.

## 1. Décision proposée

Ajouter un bouton **Espace Code** à côté d’**Éditeur**. L’utilisateur y retrouve ses projets, ses profils et les sessions de travail qu’il a ouvertes. Il peut demander une modification, valider une commande dans l’outil officiel, lire les différences dans Monaco puis reprendre le lendemain avec le bon compte.

**Commencer par les deux outils officiels en terminal.** Cette voie permet de tester les abonnements existants sans créer de serveur OVCR, sans demander de clé API supplémentaire et sans développer d’emblée deux interfaces de conversation. La première expérience à valider est la reprise fiable d’un projet après fermeture. La priorité suivante est de réunir les terminaux dans la fenêtre d’AI Manager.

**Garder le choix du profil gratuit.** La piste payante la plus défendable est l’organisation du travail local, par exemple la comparaison de versions, les modèles de revue de code et la gestion visuelle des branches. Reporter la décision commerciale jusqu’au test de la version gratuite et à la vérification des conditions de distribution.

### Ce que signifieraient cinq comptes

Hypothèse de travail pour une personne utilisant ses propres comptes existants dans des contextes distincts. « Codex Pro » désigne ici un compte ChatGPT Pro éligible à Codex. Les noms et les projets suivants sont fictifs.

| Profil visible | Projet associé | Exemple de tâche | Réouverture attendue |
|---|---|---|---|
| Claude Code · Perso | AI Manager | Relire un correctif de recherche | Revue du correctif dans le profil Perso |
| Claude Code · Studio | Boutique | Préparer une migration | Plan de migration du Studio |
| Codex · Perso | AI Manager | Améliorer la recherche dans la palette | Branche de recherche et session Perso |
| Codex · Studio | Site vitrine | Corriger le menu mobile | Dossier et session du Studio |
| Codex · Association | Portail | Tester un formulaire | Tests du portail de l’association |

Cinq profils enregistrés ne nécessitent pas cinq processus actifs. Pour la première version, prévoir deux panneaux visibles, une seule session Codex active à la fois et aucun travail lancé au démarrage. Il s’agit d’un choix de conception prudent. La compatibilité de trois connexions Codex persistantes doit être démontrée sous Windows. Si elle échoue, garder les raccourcis vers les projets et demander la reconnexion officielle en indiquant clairement quel profil est attendu.

## 2. Ce que permettent les fournisseurs

| Besoin | Claude Code | Codex |
|---|---|---|
| Utiliser son forfait dans l’outil officiel | Claude Pro inclut Claude Code. Les limites du compte sont partagées avec les autres interfaces Claude. [Forfait Pro](https://support.claude.com/en/articles/8325606-what-is-the-pro-plan) · [Limites](https://support.claude.com/en/articles/11647753-how-do-usage-and-length-limits-work) | Le CLI propose la connexion ChatGPT pour les comptes éligibles. Vérifier le compte et l’espace de travail au lancement. [Authentification](https://learn.chatgpt.com/docs/auth) |
| Conserver plusieurs profils | Anthropic documente un répertoire `CLAUDE_CONFIG_DIR` par compte Claude.ai pour séparer connexions, réglages et historiques. L’exception concernant les connexions Console sans clé ne vise pas le cas Pro décrit ici. [Comptes multiples](https://code.claude.com/docs/en/authentication#log-in-with-multiple-accounts) | `CODEX_HOME` définit le dossier d’état du CLI. Le stockage des identifiants peut aussi dépendre du coffre système. Tester la séparation avant de l’annoncer. Pour une intégration directe, OpenAI documente la sélection de comptes enregistrés séparément. [Configuration](https://learn.chatgpt.com/docs/config-file/environment-variables) · [Comptes et sessions](https://developers.openai.com/siwc/token-sharing-open-source/profiles-and-sessions) |
| Construire un chat OVCR personnalisé | Anthropic exclut la collecte des jetons Claude.ai et le routage des demandes des utilisateurs via leurs identifiants Pro. Prévoir l’API ou un fournisseur pris en charge pour un chat personnalisé. [Règles d’intégration](https://code.claude.com/docs/en/legal-and-compliance) | Pour un projet local ou open source éligible, étudier **Sign in with ChatGPT** avec autorisation d’utiliser le forfait, puis **Codex app-server**. La connexion seule ne suffit pas et ne donne aucun accès aux anciens chats ChatGPT. [Guide](https://developers.openai.com/siwc/token-sharing-open-source) · [Intégration](https://developers.openai.com/siwc/token-sharing-open-source/codex-app-server) |
| Vendre une édition du logiciel | Faire tourner ou préinstaller Claude Code dans un produit implique d’accepter les conditions commerciales applicables, de conserver le binaire et les modes de connexion intacts et de laisser chaque utilisateur payer directement son fournisseur. Vérifier aussi les règles de marque. [Distribution](https://code.claude.com/docs/en/legal-and-compliance) | Le mécanisme d’authentification intégré d’app-server est exclu des services commerciaux ou hébergés. Pour la connexion officielle d’une application commerciale, vérifier l’admission au programme et les conditions propres à l’offre. [App-server](https://learn.chatgpt.com/docs/app-server) · [Demande partenaire](https://openai.com/form/sign-in-with-chatgpt-interest/) |

### Où placer la limite produit

OpenAI documente le choix entre plusieurs comptes déjà enregistrés. Pour l’autorisation d’utiliser un forfait via **Sign in with ChatGPT**, la section 3.1 interdit de faciliter ou d’encourager la création de plusieurs comptes, la répartition des usages, la rotation et la mutualisation. Elle exige également que l’utilisateur puisse utiliser son forfait via cette intégration sans payer l’application ni passer à une version supérieure. [Conditions OpenAI, section 3.1](https://openai.com/policies/sign-in-with-chatgpt-terms/) · [Sélection d’un compte](https://developers.openai.com/siwc/token-sharing-open-source/profiles-and-sessions)

En pratique, choisir un profil pour son contexte professionnel ou personnel et le fixer à sa session. Si les trois abonnements visent à prolonger une seule tâche en franchissant les plafonds successifs, écarter ce scénario, y compris au moyen d’un bouton manuel. Les [conditions européennes d’OpenAI](https://openai.com/policies/eu-terms-of-use/) interdisent aussi le contournement des limites. En cas de blocage, garder la tâche en pause et proposer les options du fournisseur.

Le sélecteur intégré de ChatGPT sur le web et sur mobile gère actuellement deux connexions simultanées. Cette limite concerne ce sélecteur précis. Elle ne permet pas de déduire le comportement de trois profils indépendants du CLI. [Aide ChatGPT](https://help.openai.com/en/articles/20001068-using-multiple-chatgpt-accounts-on-web-and-mobile)

## 3. Parcours utilisateur

### Première ouverture

1. **Espace Code → Ajouter un profil**. Choisir l’outil installé et donner un nom parlant au profil. Proposer de le rattacher visuellement à un compte web existant, sans réutiliser ses cookies. Autoriser des libellés différents même si deux inscriptions ont la même adresse.
2. **Connexion officielle**. L’outil ouvre son propre parcours de connexion. Lors du retour, contrôler autant que possible l’identité et le mode de facturation. Si seule la méthode de connexion est vérifiable, demander de confirmer le compte dans l’outil. Un nom renseigné dans AI Manager ne prouve aucune identité.
3. **Ouvrir un projet**. Choisir le dossier, examiner le dépôt et la branche, signaler les modifications locales et les fichiers non enregistrés. Afficher l’outil, le compte attendu et la destination des données avant la première demande. Une application locale envoie tout de même du contexte au fournisseur choisi.
4. **Démarrer**. Ouvrir le terminal du profil dans le dossier confirmé. Garder les demandes d’autorisation de l’outil visibles. Ne transmettre aucune commande à l’ouverture.

### Une session de développement

Exemple pour AI Manager. Dans le premier panneau, Codex · Perso corrige la recherche des noms accentués. L’utilisateur examine les fichiers modifiés et lance les tests. S’il souhaite une seconde lecture, il sélectionne les différences utiles, retire les données sensibles et valide le contenu à transmettre à Claude Code · Perso. La revue se déroule dans un dossier distinct contenant uniquement la copie validée lorsque cela est possible. L’utilisateur choisit les corrections à intégrer.

La **note de reprise** est un court texte révisable, créé localement à partir des informations choisies. Une première version peut simplement proposer un modèle et un bouton de copie. Aucun transfert automatique d’un historique, d’une mémoire ou d’un dossier complet entre fournisseurs.

> - **Objectif** — Retrouver « Équipe » en tapant « equipe ».
> - **État** — La recherche ignore les accents. Les libellés d’origine sont conservés.
> - **Pièce choisie** — Diff de `renderer/palette.js`.
> - **À vérifier** — Les raccourcis clavier et les noms contenant des apostrophes.

### Reprise et incidents

| Situation | Comportement attendu |
|---|---|
| Retour le lendemain | Retrouver projet, branche, profil et titre local. Utiliser l’identifiant officiel si disponible, sinon ouvrir le sélecteur de reprise du bon outil. |
| Changement de profil | Afficher ses propres sessions. Une session existante conserve le compte avec lequel elle a été ouverte. |
| Compte inattendu ou expiré | Suspendre le lancement de la tâche. Proposer de vérifier ou de reconnecter uniquement ce profil. |
| Limite atteinte | Conserver le travail et afficher l’information officielle si disponible. Sinon indiquer « Limite à vérifier ». Aucun envoi vers un autre compte ou une API payante. |
| Fichier modifié pendant une édition | Comparer la version disque et le tampon Monaco avant tout enregistrement. Laisser choisir entre recharger, comparer ou enregistrer une copie. |
| Arrêt d’un agent | Interrompre son processus. Montrer les fichiers déjà modifiés. Arrêter un agent ne restaure pas l’état précédent du disque. |
| Retrait d’un profil | Distinguer « Délier de l’application », « Se déconnecter dans l’outil » et « Effacer les données locales ». Préserver les projets et demander confirmation pour tout effacement. |

## 4. Choix d’intégration

| Option | Ce que l’on obtient | Coût et limite | Décision proposée |
|---|---|---|---|
| Panneaux web existants | Conversations et interfaces des sites, avec les sessions web séparées | Faible effort. Ajouter une URL ne donne pas accès au dossier local ouvert dans Monaco. | Conserver cet usage à côté de l’Espace Code |
| Lancement des outils officiels | Sélection du profil et du projet dans AI Manager, travail dans un terminal Windows séparé | Peu de dépendances, une fenêtre supplémentaire | Prototype pour prouver la séparation |
| Terminaux intégrés | Travail dans la même fenêtre, deux panneaux, demandes d’autorisation natives | Intégration de terminal, compatibilité Windows et maintenance à prévoir | Cible de la première version complète |
| Interface Codex personnalisée | Conversation en continu, approbations, reprise et suivi des modifications via app-server | Connexion et autorisation spécifiques, gestion des erreurs et des versions | Extension facultative après validation |
| Chat commun via API | Une zone de saisie, formats de réponses et outils homogènes pour les deux fournisseurs | Nouveaux frais d’API possibles, développement d’une couche d’exécution et de permissions | Produit distinct si les utilisateurs acceptent ce mode de facturation |

Sur ce PC, les commandes d’aide et de version ont répondu pour **Claude Code 2.1.334** et **Codex CLI 0.177.1**. Elles proposent toutes deux la reprise de session. L’aide locale de Codex classe encore app-server comme expérimental. Ces constats vérifient la présence des logiciels uniquement. Les comptes, leur forfait, leurs quotas et le maintien de cinq connexions n’ont pas été testés.

### Deux circuits de facturation à rendre visibles

- **Abonnement personnel** — le CLI officiel assure la connexion et gère ses conditions d’usage. Vérifier les réglages de crédits supplémentaires chez le fournisseur. Refuser toute bascule silencieuse déclenchée par AI Manager. L’application ne peut pas garantir un coût nul si l’utilisateur a activé des crédits chez le fournisseur. [Crédits Claude](https://support.claude.com/en/articles/12429409-manage-usage-credits-for-paid-claude-plans) · [Forfait ChatGPT dans des applications](https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites)
- **API personnelle, sur demande** — chaque utilisateur choisit sa clé, son fournisseur et ses limites de dépenses. Afficher « API facturée à l’usage » avant de démarrer. Les factures API sont distinctes des abonnements grand public. La facturation liée de Claude Platform s’adresse aux clients disposant d’une organisation éligible. Un forfait Pro seul ne suffit pas. [Facturation OpenAI](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform) · [Facturation liée Anthropic](https://platform.claude.com/docs/en/manage-claude/oauth-apps/linked-billing)

## 5. Intégration dans le dépôt

Le projet utilise déjà Electron, JavaScript sans framework, des panneaux redimensionnables, Monaco, un explorateur, une palette et un stockage local. Les [comptes actuels](../README.md) sont des profils de navigateur. Créer une couche séparée pour les sessions de développement permet de conserver la compatibilité des exports et de limiter les effets sur les quatorze services existants.

| Zone existante | Évolution proposée |
|---|---|
| [Interface](../index.html), [mise en page](../renderer/layout.js), [palette](../renderer/palette.js) | Ajouter « Espace Code », un choix de projet et les actions « Ouvrir » et « Reprendre ». Conserver les préférences des panneaux web lorsqu’on change d’espace. |
| [Initialisation](../renderer/app.js), [panneaux](../renderer/panes.js), [raccourcis](../renderer/shortcuts.js) | Créer une vue dédiée aux agents. Garder les raccourcis de compte suivant, le tri par disponibilité et les rappels de quota hors de cette vue. Transmettre les touches au terminal lorsqu’il a le focus. |
| [Pont Electron](../app-preload.js), [processus principal](../main.js) | Ajouter des opérations précises pour détecter les outils, choisir un projet, démarrer, interrompre et reprendre une session. Contrôler l’expéditeur, la fenêtre, le profil et le dossier côté principal. Aucun lancement depuis une page web. |
| [Accès aux fichiers](../file-access.js), [éditeur](../renderer/editor.js) | Valider de nouveau la racine à chaque lancement. Détecter les changements sur disque et protéger les modifications non enregistrées avant d’autoriser l’écriture depuis Monaco. |
| [Stockage](../accounts-store.js), [transferts](../accounts-transfer.js), [écritures atomiques](../atomic-file.js) | Créer un fichier local versionné pour les métadonnées des projets et des sessions. Conserver les secrets dans les outils officiels. Exclure sessions, notes, chemins, clés et jetons de l’export des comptes. |
| [Distribution](../scripts/dist.js), [sécurité](../SECURITY.md), [tests manuels](../TESTS-MANUELS.md) | Vérifier le lancement dans le ZIP installé sur une machine propre. Actualiser la documentation sur les transferts de données et la capacité des agents à exécuter des commandes. |

**Modèle local minimal**

- **Profil** — identifiant aléatoire immuable, fournisseur, libellé, référence au répertoire géré pour ce profil, lien facultatif vers un compte web. Une adresse e-mail ne sert jamais de clé unique.
- **Projet** — identifiant, dossier réel validé, profils autorisés par l’utilisateur, profil préféré, branche et règles de confirmation. Une référence enregistrée n’accorde pas à elle seule un accès permanent au disque.
- **Session** — identifiant, profil et projet immuables, dossier de travail, titre choisi, identifiant de reprise officiel lorsqu’il existe, dernier état et date. Aucun besoin d’indexer tous les anciens messages.
- **Note de reprise** — texte facultatif, éléments sélectionnés et destinataire choisi. Par défaut, garder le brouillon en mémoire et ne rien envoyer.

### Garde-fous techniques

1. **Connexion.** Chaque processus reçoit son propre répertoire d’état précréé hors du dépôt. Ne jamais modifier les variables globales ni les dossiers par défaut de l’utilisateur. Détecter les clés API, réglages d’authentification ou répertoires partagés hérités susceptibles de modifier le compte effectif. Signaler le conflit sans afficher les valeurs. Respecter les règles d’administration de la machine.
2. **Exécution.** Résoudre un exécutable de confiance installé hors du projet. Utiliser des arguments séparés et un dossier autorisé. Aucune commande arbitraire assemblée depuis le nom d’un profil. Pour le terminal intégré, limiter les entrées au terminal interactif actif et traiter sa sortie comme du texte non fiable. Isoler les événements de chaque session. [Sécurité Electron](https://www.electronjs.org/docs/latest/tutorial/security)
3. **Droits.** Les contrôles de l’explorateur protègent ses propres opérations. Un programme lancé sur le PC peut avoir davantage de droits. Conserver les confirmations natives, éviter les autorisations globales et signaler les configurations de projet susceptibles d’exécuter du code. Pour des dépôts non fiables, prévoir un environnement isolé. Le bac à sable Bash de Claude Code nécessite WSL2 sous Windows. Codex propose des options natives à vérifier sur la machine. [Claude Code](https://code.claude.com/docs/en/sandboxing) · [Codex Windows](https://learn.chatgpt.com/docs/windows/windows-sandbox)
4. **Travail parallèle.** Par défaut, un seul agent susceptible de modifier une même copie du projet. Pour deux développements indépendants, proposer deux répertoires de travail Git avec des branches distinctes. Les branches partent d’une révision choisie. Les modifications non validées ne suivent pas automatiquement. Une copie de travail Git facilite les comparaisons mais ne constitue pas un cloisonnement de sécurité. [Git worktree](https://git-scm.com/docs/git-worktree)
5. **Confidentialité.** Ne jamais journaliser les commandes, les sorties brutes du terminal, les conversations ou les URL de connexion. Une éventuelle connexion directe OpenAI utiliserait le navigateur système, un consentement distinct, des jetons protégés localement et révocables par inscription. Ne jamais réutiliser les identifiants d’un autre client. [Connexion et révocation](https://developers.openai.com/siwc/token-sharing-open-source/profiles-and-sessions)
6. **Terminal intégré.** Étudier un émulateur de terminal et une liaison à [ConPTY sous Windows](https://learn.microsoft.com/en-us/windows/console/creating-a-pseudoconsole-session). Le dépôt privilégie actuellement l’absence de nouvelles dépendances. Comparer un composant maintenu et ses coûts de mise à jour à la conservation du terminal externe. Évaluer le paquet natif dans le ZIP avant d’en dépendre. Ne jamais simuler un terminal en injectant du texte dans les sites web.

## 6. Feuille de route et critères de décision

Estimations de travail pour une personne connaissant le dépôt, par journées pleines, hors attente d’accords, portail de paiement et prise en charge d’autres systèmes. Les fourchettes seront à corriger après le prototype.

| Étape | Charge indicative | Livrable et critère de sortie |
|---|---:|---|
| A · Prouver la séparation | 2 à 4 jours | Sur un dépôt de test, vérifier deux profils par outil puis un troisième pour Codex. Redémarrer, reprendre, déconnecter un profil et vérifier les quatre autres. Si l’identité est ambiguë, arrêter ici l’intégration automatique de cet outil. |
| B · Lanceur gratuit | 4 à 7 jours | Choisir le projet et le compte, lancer le terminal externe, retrouver les dernières sessions, gérer les outils absents. Aucune modification du comportement web. |
| C · Fenêtre unique | 7 à 12 jours | Intégrer un puis deux terminaux. Valider redimensionnement, copier-coller, accents, raccourcis AZERTY, confirmations, arrêt et fermeture propre. Vérifier les conditions applicables avant diffusion. |
| D · Revue du code | 4 à 7 jours | Comparer les changements dans Monaco, détecter les conflits d’écriture, préparer une note de reprise et faire relire une sélection sur confirmation. |
| E · Bêta Windows | 3 à 5 jours | Faire tester le ZIP sur un PC propre, avec et sans Git, en cas de panne réseau et de connexion expirée. Documenter les incompatibilités et les procédures de retrait. |

**Premier lanceur utilisable en 6 à 11 jours de développement.** Pour la bêta réunissant les deux outils dans la même fenêtre, prévoir **20 à 35 jours** au total, soit environ 4 à 7 semaines à temps plein. Une interface de chat sur mesure, les fonctions payantes et l’infrastructure de vente constituent des chantiers séparés.

### Tests prioritaires

- **Sans réseau en intégration continue** — simuler les deux outils. Vérifier le compte attendu, les chemins avec espaces et accents, la concurrence entre panneaux, les erreurs, les profils dupliqués, les sorties de processus et l’absence de secrets dans les diagnostics et les exports.
- **Avec les outils réels sur un projet jetable** — ouvrir chaque profil à tour de rôle, confirmer son identité via l’outil, fermer puis rouvrir dans l’ordre inverse. Contrôler la reprise de la bonne session, la déconnexion ciblée et l’absence d’impact sur les installations habituelles. Ne jamais provoquer l’épuisement d’un forfait pour tester un message d’erreur.
- **Avec des fichiers déjà modifiés** — lancer une tâche, modifier aussi un fichier dans Monaco, interrompre l’outil et vérifier qu’aucune version n’est écrasée silencieusement. Répéter avec un dépôt sans Git.
- **Avec des utilisateurs pilotes** — une personne doit pouvoir retrouver son projet le lendemain, nommer le compte et le mode de facturation utilisés et identifier les fichiers qui seront envoyés à un autre fournisseur. Toute confusion de compte, perte de fichier ou facturation imprévue bloque la diffusion.

## 7. Offre gratuite et piste premium

| Gratuit durable | Premium à tester ensuite |
|---|---|
| Profils distincts, lancement des outils autorisés et reprise par projet | Espaces de travail enregistrés combinant plusieurs projets, branches et dispositions |
| Connexion, déconnexion, état d’authentification et choix de facturation | Tableau de suivi de plusieurs tâches avec notes locales et filtres |
| Deux panneaux, accès aux confirmations, interruption et lecture des changements | Création guidée de copies Git, comparaison de solutions et préparation de la fusion |
| Contrôle des conflits, suppression des données et note de reprise simple | Bibliothèque de procédures de revue, modèles de consignes et rapports de tests exportables |

Privilégier une **licence locale en achat unique** comme première hypothèse si les utilisateurs valorisent ces outils. Évaluer une formule récurrente seulement si un service continu ou une maintenance identifiable la justifie. Garder les abonnements et la consommation facturés par leurs fournisseurs. Vérifier l’éligibilité de l’édition commerciale avant de l’associer à une connexion directe OpenAI, même si une partie du produit reste gratuite. Le dépôt actuel est sous [licence MIT](../LICENSE). Décider séparément de la distribution des modules additionnels.

**Test commercial proposé** — faire essayer gratuitement le parcours complet à quelques développeurs sur deux projets pendant une semaine. Leur demander combien de fois ils ont rouvert un projet, où ils ont perdu du temps et pour quelle manipulation précise ils envisageraient de payer. Si la seule valeur perçue est le cumul des forfaits, abandonner cette piste commerciale. Si la revue et la reprise apportent un gain concret, tester d’abord le module de comparaison Git.

## 8. Prochaine décision

Autoriser la poursuite vers la fenêtre intégrée uniquement après une démonstration reproductible des cinq profils sur la configuration ciblée, ou annoncer explicitement une reconnexion éventuelle pour l’outil concerné. Le premier investissement utile porte sur l’identité, la reprise et la protection des fichiers. Les quotas, le paiement et un chat universel peuvent attendre.
