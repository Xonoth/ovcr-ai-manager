// Texte des confirmations d'envoi et de terminal. Une information par ligne,
// du plus important au plus précis : où, quel accès, quel compte, quelles
// données, jusqu'à quand. Fonctions pures, affichées dans la boîte native.
const lines=(...items)=>items.filter(Boolean).join('\n');
const blocks=(...items)=>items.filter(Boolean).join('\n\n');

const rights='Ces programmes ont vos droits Windows : ils peuvent accéder au réseau et aux fichiers hors du projet. Leurs sorties sont transmises aux agents. Réservez ce choix aux projets de confiance.';
const manage='Retrait possible dans Équipe persistante → Gérer les autorisations.';
const software='Logiciels pour la conversation · Tous les participants pourront lancer la sélection et ses scripts sans autre demande, même après redémarrage. '+rights+' '+manage;
const edits='Accord pour ce fil · Il couvre les envois ordinaires et la file, même après redémarrage. Les changements sans conflit, suppressions comprises, sont intégrés après sauvegarde. '+
  'Pièces jointes, hooks, vérifications et logiciels gardent leur propre accord. '+manage;

function access({edit,mode,autoTeam,crew,folder}) {
  if (crew?.persistent && !folder) return 'Lecture seule · réponse du coordinateur';
  if (autoTeam) return 'L’équipe modifie ce projet automatiquement';
  if (mode==='plan') return 'Lecture seule · préparation d’un plan';
  if (mode==='review') return 'Lecture seule · revue du code';
  if (edit) return 'Lecture et modification des fichiers du projet';
  return folder?'Lecture seule pour l’agent principal, écriture dans des copies pour les autres':'Lecture seule';
}
function account({tool,source}) {
  if (tool==='codex') return 'Connexion ChatGPT du profil. Codex peut exécuter des commandes dans son bac à sable';
  return source==='subscription'?'Abonnement Claude du profil':'API Anthropic, appels facturés séparément de l’abonnement';
}
function duration({crew,software,autoTeam,mission,interactive,folder}) {
  if (crew) return '';
  if (software) return 'Uniquement cet envoi';
  if (autoTeam) return 'Envois en équipe auto de ce profil sur ce projet, jusqu’à la fermeture. Pièces jointes à confirmer';
  if (mission) return 'Uniquement cette mission et ses vérifications';
  if (interactive || folder) return 'Uniquement ce message';
  return 'Ce profil et ce mode, jusqu’à la fermeture. Pièces jointes, sous-agents et outils MCP à confirmer à chaque envoi';
}
function selection({crew}) {
  const list=crew?.selectedFiles;
  if (!list?.length) return '';
  if (crew.persistent) return blocks(lines('Nouvelle sélection · '+list.length,...list),
    !crew.offerEdits && lines('Participants du fil',...crew.roster),software);
  return blocks(lines('Sélection pour toute la mission · '+list.length,...list),
    'Si vous autorisez la sélection, tous les agents pourront lancer ces programmes et leurs scripts jusqu’à la fin de la mission. '+rights);
}
function team(r) {
  const {crew,folder,autoTeam,agents}=r;
  const copies='Les copies incluent les fichiers non suivis et restent sur le disque. Vérifiez les données sensibles.\n'+folder;
  if (crew) return lines(crew.detail,folder);
  if (autoTeam) return 'Équipe · Un à trois sous-agents. Les changements sans conflit, suppressions comprises, sont intégrés après sauvegarde. Les conflits vous sont présentés. Chaque appel consomme du quota.\n'+copies;
  if (folder) return 'Sous-agents en écriture dans leurs copies · '+agents.join(', ')+'. Vous choisirez les changements à intégrer. Chaque sous-agent consomme du quota.\n'+copies;
  return agents?.length?'Sous-agents en lecture seule · '+agents.join(', ')+'. Chacun utilise le même profil et consomme du quota.':'';
}
function chat(r) {
  const {tool,dir,crew,mission,interactive,memory,summary,skill,branch,images,files,mcp,source}=r;
  const persistent=!!crew?.persistent;
  const term=duration(r);
  return blocks(dir,
    lines('Accès · '+access(r)+'.','Compte · '+account(r)+'.',
      'Transmis au fournisseur · Vos messages et du contexte du projet.',term && 'Valable · '+term+'.'),
    crew?.offerEdits && lines(crew.selectedFiles?.length && persistent && 'Seul « Projet et logiciels pour la conversation » mémorise aussi les modifications du projet.',
      edits,'Participants du fil',...crew.roster),
    !crew?.offerEdits && crew?.projectEdits && 'Les modifications du projet sont déjà autorisées dans ce fil. Cet envoi demande un accord supplémentaire.',
    selection(r),
    crew?.approved?.length && 'Déjà autorisés dans cette conversation · '+crew.approved.join(', ')+'.',
    r.software && 'Logiciels locaux · '+r.software+'\n'+(crew?.selectedFiles?.length || crew?.approved?.length?'Les autres logiciels demandent':'Chaque lancement demande')+' votre accord.'+
      (tool==='claude'?' Hooks natifs de Claude Code désactivés.':''),
    interactive && 'Validation interactive · Les demandes de l’outil apparaissent dans le chat. Certaines opérations déjà autorisées peuvent avoir lieu sans demande. '+
      (tool==='claude'?'Les commandes Bash peuvent s’exécuter avec vos droits.':'Une commande approuvée peut sortir du bac à sable.')+' Utilisez un projet de confiance.',
    mission && lines('Mission autonome · '+mission.steps+' étapes et '+mission.minutes+' min maximum. Chaque étape consomme du quota sans nouvel accord.',
      mission.budget && 'Seuil de '+mission.budget+' jetons, contrôlé après chaque réponse. Dépassement possible.',
      mission.verify && 'Les tests sont exécutés avant chaque étape. Un échec suspend la mission.'),
    r.diagnostic,
    r.worktrees && 'Git Worktrees · Une branche locale par agent, dans le même dépôt. Branches et dossiers restent sur le disque. Aucun commit ni push automatique.',
    memory && 'Mémoire · Les consignes partagées du projet ('+memory+' caractères) accompagnent chaque message, sous-agents compris.',
    summary && 'Contexte · La discussion continue dans une session séparée avec son résumé ('+summary+' caractères).',
    skill && 'Skill /'+skill.name+' · '+skill.prompt.length+' caractères d’instructions transmis au fournisseur.',
    typeof r.hooks==='string' && r.hooks.trim(),r.checks,
    (skill || r.hooks && !persistent) && 'Skills et Hooks demandent un accord à chaque envoi.',
    branch && 'Nouvelle branche · '+(branch.native?'Le contexte d’origine est repris dans une session séparée.'
      :branch.length?'Le fournisseur reçoit aussi un extrait de '+branch.length+' caractères de la discussion d’origine.':'La session commence sans historique.'),
    images?.length && lines('Images transmises'+(r.autoTeam || r.agents?.length?' à chaque agent':'')+' · Vérifiez les données visibles.',...images),
    files?.length && lines('Fichiers transmis · Vérifiez qu’ils ne contiennent aucun secret.',...files),
    team(r),
    mcp && lines((mcp.local?'Pilotage de l’aperçu Web · ':'Serveur MCP · ')+mcp.url,'Outils · '+mcp.tools.join(', ')+'. Chaque appel demande votre accord.',
      tool==='claude' && source==='subscription' && 'Claude Code quitte son mode de dépannage pour ce tour. Le mode restreint reste actif.'));
}
function terminal({action,dir,exe}) {
  if (action==='watch') return dir+'\n\nLes discussions actuelles et futures de ce dossier seront copiées dans l’historique de ce profil. Vérifiez qu’il contient uniquement les sessions de ce compte.';
  if (action==='editor') return dir+'\n\nAutoriser la lecture et la modification des fichiers de ce dossier dans l’éditeur local ?';
  if (action==='login') return 'Une fenêtre de l’outil officiel s’ouvre, puis votre navigateur. Choisissez-y le compte de ce profil.\n\n'+exe;
  if (action==='logout') return 'La déconnexion se fait dans une fenêtre de l’outil officiel.\n\n'+exe;
  return dir+'\n\nL’outil pourra modifier des fichiers, lancer des commandes et transmettre du contexte au fournisseur. Ouvrez uniquement un projet de confiance.\n\n'+exe;
}
const detail=r=>r.action==='chat'?chat(r):terminal(r);
module.exports={detail,edits,software};
