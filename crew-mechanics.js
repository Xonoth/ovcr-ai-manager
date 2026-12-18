// Le domaine est déduit de la demande d'origine, jamais d'un fichier du
// projet, de la mémoire ou du compte rendu d'un participant.
const {scrub}=require('./project-tests');
function relevant(question) {
  const q=question.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
  return /\b(?:mecanique|cinematique|mechanical|kinematics?|verins?|godets?|hydrauliques?|hydraulics?|linkages?|skid steer)\b/.test(q) ||
    (/\b(?:articulations?|hinges?|joints?|pivots?|bras|arms?|bucket|suspension)\b/.test(q) &&
     /\b(?:but[e]+s?|course|levage|debattement|ancrages?|rotations?|tilt|clearance|motion|angles?)\b/.test(q));
}
const axes={
  course:'Course utile et commandes',
  transmission:'Transmission de l’effort',
  interferences:'Interférences des pièces',
  degagement:'Dégagement et limites de fonctionnement'
};
const labels={conforme:'Vérifié',defaut:'À corriger',incertain:'Non démontré',externe:'Essai externe',sansObjet:'Sans objet'};
const plan=[
  'Mission mécanique. Affecte les sources de commande, les sources qui génèrent la géométrie et les ancrages, et les vérifications, en identifiant leurs vrais fichiers. Un responsable peut prendre plusieurs fichiers liés.',
  'Partage une référence géométrique et une enveloppe de mouvement communes. Demande de corriger les défauts de géométrie dans les sources, y compris les défauts préexistants qui affectent la manœuvre demandée.',
  'Confie les calculs et les transformations géométriques aux participants qui peuvent les exécuter. Ne limite pas leurs missions à la butée ou aux tests.',
  'Si un changement de trajectoire affecte le délai ou le protocole de mesure, confie aussi au responsable des tests la démonstration du délai physique. Fais vérifier les commandes ordinaires, à durée d’impulsion égale, et chaque pas de retour.'
].join(' ');
const worker=[
  'Pour la mécanique, déduis la course utile des pivots et des surfaces réelles. Préserve les manœuvres antérieures hors de la zone demandée, notamment près du sol. Évite une ouverture globale des butées.',
  'Sur la course entière, examine le signe et la marge du bras de levier, la sortie des tiges, les raccords et les interférences des pièces animées, axes compris. Distingue contacts fonctionnels et traversées.',
  'Dans tes fichiers attribués, corrige la cause physique et conserve la cohérence entre pièces, points d’attache, animation, collisions et commande. Ne masque pas un défaut par une tolérance, une exclusion ou un simple constat. Propose des contrôles de propriétés physiques indépendants des coordonnées choisies par un autre agent.'
].join(' ');
const instruction=[
  'Remplis aussi mecanique, sur le résultat actuellement intégré. Sépare les quatre axes. Pour chacun donne dans preuve des mesures chiffrées, la plage couverte, les références aux sources et les limites, ou justifie pourquoi il est sans objet.',
  'course : mesure le mouvement réellement commandé au point utile, les deux extrêmes, le retour et les fonctions conservées.',
  'transmission : contrôle sur TOUTE la course le bras de levier signé, sa marge au point mort et les longueurs. Une inversion, même brève, est un défaut de géométrie, même si le moteur simule un couple constant.',
  'interferences : recherche aussi les traversées entre tiges, axes, pièces animées et structure. Seuls les contacts de fixation justifiés sont normaux. Une traversée non fonctionnelle, même héritée ou plafonnée par un test, est un défaut à corriger.',
  'degagement : distingue la garde sur le trajet demandé, les contacts de travail voulus et le risque ajouté aux faibles hauteurs. Une extension inutile de la commande dans le sol par rapport à l’origine doit être corrigée. Réserve les effets impossibles à simuler aux essais externes.',
  'Pour un problème local constaté sur cette manœuvre, état defaut, même si les tests sont verts ou si un essai en jeu manque aussi. Mets dans source le chemin relatif exact du fichier de production à modifier, relu et inclus dans fichiers. Désigne dans responsable son agent, le même pour un même fichier. Dans objectif donne la correction et sa preuve mesurable en 320 caractères maximum.',
  'Sinon etat vaut conforme, incertain (preuve locale manquante), externe (seul un essai hors projet manque) ou sansObjet. Alors source et objectif sont vides et responsable vaut aucun. Un contrôle seul ne résout pas un défaut signalé au tour précédent.',
  'Si un defaut existe, AI Manager construit les reprises prioritaires depuis mecanique. Réserve les renvois ordinaires, quand ils sont disponibles, aux autres écarts en absence de défaut mécanique.',
  'Compare la réponse des commandes ordinaires à durée et entrée identiques. Une accélération générale pour satisfaire un délai de test, même avec les mêmes butées, est un défaut si elle altère les commandes à préserver.'
].join('\n');
const repair=[
  'Respecte les contraintes mécaniques et les commandes ordinaires, y compris les vitesses, les efforts et les temps de réponse. Ne surdimensionne pas un actionneur pour faire réussir un test.',
  'Distingue un défaut de source d’une hypothèse de test contredite par les calculs. Pour un délai physiquement impossible et non exigé par la demande, démontre la contradiction, déduis une borne des courses et vitesses et contrôle le mouvement à chaque pas. Conserve les exigences initiales, les tests des autres manœuvres et la détection des régressions. Aucun simple allongement de délai.'
].join(' ');
const companion=[
  'Si la correction mécanique exige une régression ou rend une hypothèse du test incompatible (par exemple le délai d’un seul vérin pour un mouvement coordonné), remplis aussi regression. Confie au responsable des tests, en parallèle, un fichier de test relu, la preuve et la cible commune mesurable. Ce travail complète la correction des sources et ne la remplace pas.',
  'Dans regression indique responsable, source, preuve et objectif (320 caractères maximum). Sinon responsable vaut aucun et les trois textes sont vides.'
].join(' ');

function schema(roles,object,string) {
  const item=object({etat:{type:'string',enum:Object.keys(labels)},preuve:string,source:string,
    responsable:{type:'string',enum:['aucun',...roles]},objectif:string});
  return object(Object.fromEntries(Object.keys(axes).map(k=>[k,item])));
}

// Le chemin sert de preuve d'intégration et d'indication au responsable.
// Il ne déclenche jamais une lecture, une écriture ou une extension des droits.
const testFile=/(?:^|[._/-])(?:tests?|specs?|__tests__|verification|verifier)(?:[._/-]|$)/i;
function eligible(file,files,test=false) {
  return file && file.length<160 && files.includes(file) &&
    !/[:\\\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(file) &&
    !file.split('/').some(s=>!s || s==='.' || s==='..' || /[ .]$/.test(s)) &&
    !/(?:^|[._/-])fixtures?(?:[._/-]|$)|\.(?:md|txt|rst|log)$/i.test(file) && testFile.test(file)===test;
}
const clean=s=>scrub(s).replace(/\/mcp\/[0-9a-f-]{36}/gi,'/[canal masqué]').trim();

function assess(review,roles,merge,rounds) {
  const findings=review.mecanique;
  const invalid={status:'unknown',reason:'Revue mécanique absente ou incohérente.',lines:[]};
  if (!findings || Object.keys(findings).length!==Object.keys(axes).length) return invalid;
  const owners=new Map(),pending=[],lines=[];
  let partial=false;
  for (const [key,label] of Object.entries(axes)) {
    const item=findings[key];
    if (!item || typeof item.etat!=='string' || !Object.hasOwn(labels,item.etat) ||
        ![item.preuve,item.objectif,item.source].every(v=>typeof v==='string') || !clean(item.preuve)) return invalid;
    const {etat,responsable:role,source}=item;
    const preuve=clean(item.preuve);
    lines.push('- **'+labels[etat]+'** · '+label+' — '+preuve);
    if (etat==='defaut') {
      if (!roles.includes(role) || !eligible(source,review.fichiers) || clean(source)!==source ||
          !clean(item.objectif) || item.objectif.length>400) return invalid;
      pending.push({role,source,label,preuve,objectif:clean(item.objectif)});
    } else {
      if (item.source || item.objectif || role!=='aucun') return invalid;
      if (etat==='incertain' || etat==='externe') partial=true;
    }
  }
  // Ne pas confondre la liste cumulée relue avec le delta de cette reprise.
  // Une synthèse optimiste ne peut effacer une correction restée sans suite.
  for (const [role,task] of Object.entries(rounds.at(-1)?.feedback || {})) {
    for (const previous of task.corrections || []) {
      if (merge.files.includes(previous.source) || pending.some(p=>p.source===previous.source && p.label===previous.label)) continue;
      pending.push({...previous,role});
      lines.push('- **Source inchangée** · '+previous.source+' — '+previous.label+' reste à corriger.');
    }
  }
  if (!pending.length) return {lines,status:partial?'partial':'verified',reason:partial?'Justification mécanique incomplète.':''};
  const tasks={};
  for (const {role,source,label,preuve,objectif} of pending) {
    const path=source.toLowerCase();
    if (owners.has(path) && owners.get(path)!==role) return {...invalid,lines};
    owners.set(path,role);
    const task=tasks[role] ||= {corrections:[]};
    task.corrections.push({source,label,preuve,objectif});
  }
  const control=review.regression;
  if (control && control.responsable!=='aucun') {
    const {responsable:role,source,preuve,objectif}=control;
    if (!roles.includes(role) || ![source,preuve,objectif].every(v=>typeof v==='string' && clean(v)) ||
        !eligible(source,review.fichiers,true) || clean(source)!==source || objectif.length>400 ||
        owners.has(source.toLowerCase())) return {...invalid,lines};
    const task=tasks[role] ||= {corrections:[]};
    task.controle={source,label:'Régression mécanique',preuve:clean(preuve),objectif:clean(objectif)};
    lines.push('- **Contrôle associé** · '+source+' — '+task.controle.objectif);
  }
  for (const task of Object.values(tasks)) {
    const goals=task.controle?[...task.corrections,task.controle]:task.corrections;
    task.critere=goals.map(c=>c.label).join(' · ');
    task.preuve=goals.map(c=>c.preuve).join('\n');
    task.mission=(task.corrections.length?'Corrige la cause dans les sources attribuées.':'Modifie uniquement le contrôle attribué.')+
      ' Prouve les marges avant/après sans assouplir les tests.\n'+goals.map(c=>c.source+' — '+c.objectif).join('\n');
    if (task.mission.length>1800 || Buffer.byteLength(JSON.stringify(task))>16384) return {...invalid,lines};
  }
  return {status:'failed',reason:'Défaut mécanique à corriger dans les sources.',lines,tasks};
}
module.exports={testFile,relevant,plan,worker,instruction,repair,companion,schema,assess};
