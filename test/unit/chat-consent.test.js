// Les confirmations restent courtes sans perdre les mentions de sécurité.
const test=require('node:test');
const assert=require('node:assert/strict');
const {detail}=require('../../chat-consent');
const base={action:'chat',tool:'codex',source:'subscription',dir:'C:\\Projets\\Galerie',exe:'C:\\outil.exe',files:[],images:[],agents:[],mode:'chat',edit:false};
const says=(request,...parts)=>{
  const text=detail({...base,...request});
  for (const part of parts) assert(text.includes(part),part+'\n---\n'+text);
  assert(!/undefined|null|\[object|\n{3}/.test(text),text);
  return text;
};

test('Confirmation · une lecture seule tient en quelques lignes',()=>{
  const text=says({},'C:\\Projets\\Galerie','Accès · Lecture seule.','Connexion ChatGPT','bac à sable','Transmis au fournisseur','jusqu’à la fermeture');
  assert(text.length<350 && text.split('\n').length<=6);
});
test('Confirmation · l’accès annoncé correspond à la demande',()=>{
  says({edit:true},'Accès · Lecture et modification');
  says({mode:'plan'},'Lecture seule · préparation d’un plan');
  says({mode:'review'},'Lecture seule · revue du code');
  says({autoTeam:true,folder:'C:\\Copies'},'modifie ce projet automatiquement','suppressions comprises','fichiers non suivis','C:\\Copies');
  says({folder:'C:\\Copies',agents:['Tests']},'écriture dans des copies','Uniquement ce message','Tests');
  says({crew:{persistent:true,detail:'Coordination',roster:[]}},'réponse du coordinateur');
});
test('Confirmation · compte et facturation',()=>{
  says({tool:'claude'},'Abonnement Claude');
  says({tool:'claude',source:'api'},'facturés séparément');
});
test('Confirmation · données jointes et conséquences signalées',()=>{
  says({files:['src/a.js'],images:['Capture.png']},'aucun secret','src/a.js','Capture.png','données visibles');
  says({memory:120,summary:80,branch:{native:false,length:40}},'consignes partagées','120','session séparée','extrait de 40');
  says({tool:'claude',edit:true,interactive:true},'Bash','vos droits','projet de confiance','Uniquement ce message');
  says({edit:true,mission:{steps:4,minutes:20,budget:5000,verify:true}},'4 étapes','20 min','5000 jetons','Dépassement possible','Uniquement cette mission');
  says({tool:'claude',mcp:{url:'http://127.0.0.1:1',tools:['lire'],name:'x'}},'lire','Chaque appel demande votre accord','mode restreint');
  says({edit:true,hooks:'\n\nHooks · node controle.cjs',checks:'Tests · node --test',skill:{name:'revue',prompt:'abc'}},'node controle.cjs','node --test','/revue','un accord à chaque envoi','jusqu’à la fermeture');
});
test('Confirmation · logiciels et accords durables',()=>{
  const crew={persistent:true,detail:'Mission',roster:['@Claude1 · Pro'],offerEdits:true,selectedFiles:['Blender · C:\\blender.exe'],approved:['Python']};
  says({crew,software:'Blender',autoTeam:true,folder:'C:\\Copies'},'droits Windows','hors du projet','réseau','même après redémarrage',
    'Gérer les autorisations','@Claude1','C:\\blender.exe','Déjà autorisés','mémorise aussi les modifications');
  says({crew:{...crew,persistent:false,offerEdits:false},software:'Blender'},'Sélection pour toute la mission · 1','droits Windows');
});
test('Confirmation · terminal, connexion et éditeur',()=>{
  assert(says({action:'login',dir:null},'navigateur','C:\\outil.exe').length<160);
  says({action:'start'},'modifier des fichiers','lancer des commandes','projet de confiance');
  says({action:'editor'},'modification des fichiers');
  says({action:'watch'},'uniquement les sessions de ce compte');
});
