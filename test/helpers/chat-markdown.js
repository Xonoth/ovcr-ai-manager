// Exerce les mises à jour IPC puis le chargement du même texte depuis l'historique.
module.exports=async function testMarkdown({win,js,check,when,delay,profile,other,pick,send,finish,capture}) {
  const view=code=>js('(()=>{const r=chatFeed.lastElementChild.querySelector(".chat-reply");return '+code+'})()');
  win.setContentSize(1440,1120);
  await js('Object.defineProperty(navigator,"clipboard",{value:{writeText:async t=>{window.lastCopy=t;}}});true');
  const current=await send('Comment vérifier la vidange du godet sur la chargeuse ?');
  const intro=[
    '## Essai de vidange du godet',
    'Place la chargeuse sur **un terrain plat** et filme la manœuvre de profil.',
    '',
    '| Étape | Action | Résultat attendu |',
    '| :--- | :--- | :--- |',
    '| 1. Chargement | Remplir le godet | La charge reste stable |',
    '| 2. Basculement | Avancer les bras | Le dos du godet atteint la verticale |',
    '| 3. Vidange | Maintenir la butée | Le godet se vide entièrement |',
    '',
    '> Garde la même hauteur de bras pour comparer les deux versions.',
    '',
    '### Exemple de contrôle en Lua',
    'Le test vérifie la quantité de matière restante dans le \x60godet\x60.',
    '',
    '~~~lua'
  ].join('\n')+'\n';
  const code='local function estVide(godet)\n    return godet.volume <= 0.01\nend';
  current.update({answer:intro+'local function estVide(godet)',activity:'thinking'});
  await when('!!chatFeed.lastElementChild.querySelector(".chat-code pre .keyword")','couleurs Lua en cours de rédaction');
  await view('(r.querySelector("h2").dataset.kept="1",r.querySelector(".chat-wrap").click(),true)');
  const answer=intro+code+'\n~~~';
  current.update({answer,activity:'thinking'});
  await when('chatFeed.lastElementChild.querySelector("pre")?.textContent.endsWith("end")','fin du code');
  check('un seul bloc de code, retour à la ligne et titre conservés pendant la rédaction',await view(
    'r.querySelectorAll("pre").length===1 && !!r.querySelector("h2[data-kept]") && r.querySelector(".chat-wrap").getAttribute("aria-pressed")==="true"'));
  await view('(r.querySelector(".chat-code .chat-copy").click(),true)');
  check('copie du dernier code, sans balises ni en-tête',await js('window.lastCopy')===code);
  await finish(current,answer);
  await when('!!chatFeed.lastElementChild.querySelector(".chat-code pre .number")','couleurs Lua après enregistrement');
  check('titres, texte enrichi, citation et tableau structuré',await view(
    '!!r.querySelector("h2") && !!r.querySelector("h3") && !!r.querySelector("strong") && !!r.querySelector("blockquote") && '+
    '!!r.querySelector(".chat-line code") && r.querySelectorAll("th[scope=col]").length===3 && r.querySelectorAll("tbody tr").length===3'));
  await delay(120);
  await capture('markdown');
  await js('chatFeed.lastElementChild.querySelector(".chat-source-button").click();true');
  check('la source est consultable sans renvoyer le message',await view('r.textContent')===answer);
  await js('chatFeed.lastElementChild.querySelector(".chat-source-button").click();true');
  await when('!!chatFeed.lastElementChild.querySelector("pre .keyword")','retour à l’aperçu');
  check('le retour à l’aperçu ne double pas la réponse',await view('r.querySelectorAll("table").length===1 && r.querySelectorAll("pre").length===1 && r.firstChild.nodeName==="H2"'));
  await js('chatFeed.lastElementChild.querySelector(".chat-author .chat-copy").click();true');
  check('copie de la réponse complète au format Markdown original',await js('window.lastCopy')===answer);
  const title='Essai de vidange du godet';
  await pick(other.id);
  await when('!chatFeed.lastElementChild && !codeSpace.hasAttribute("aria-busy")','changement de profil');
  await pick(profile.id);
  await when('!!chatFeed.lastElementChild?.querySelector("pre .keyword")','retour à la réponse enregistrée');
  check('code et tableau restaurés depuis l’historique',await view('r.querySelector("h2").textContent')===title &&
    await view('r.querySelector("pre").textContent')===code && await view('r.querySelectorAll("table").length')===1);

  const steps=await send('Prépare une liste pour comparer deux essais en jeu.');
  const todo=[
    '# Comparaison des essais',
    '3. Charger la **même sauvegarde**.',
    '   - [x] Choisir un terrain plat.',
    '   - [ ] Reprendre la même charge.',
    '4. Filmer la vidange *de profil*.',
    '',
    '---',
    '',
    'Comparer les mesures dans [essais.csv](C:/Chargeuse/essais.csv) et ~~écraser~~ archiver les anciennes valeurs.'
  ].join('\n');
  await finish(steps,todo);
  check('liste numérotée, tâches imbriquées, emphase, séparation et texte barré',await view(
    'r.querySelector("ol")?.start===3 && r.querySelectorAll("ol ul input:disabled").length===2 && '+
    'r.querySelectorAll("input:checked").length===1 && !!r.querySelector("em") && !!r.querySelector("del") && !!r.querySelector("hr")'));
  await capture('liste');
  await view('(r.querySelector("code.chat-link + button").click(),true)');
  check('un chemin de projet reste copiable sans ouvrir le fichier',await js('window.lastCopy')==='C:/Chargeuse/essais.csv');

  win.setContentSize(1024,680);
  const wide=await send('Affiche ces extraits en texte.');
  const row=Array(14).fill('Essai').join('|');
  await finish(wide,[
    '<img src="bad" onerror="window.executed=1">',
    '',
    '[source](https://example.org/doc) ![aperçu](https://example.org/a.png) [ignorer](javascript:alert(1))',
    '',
    '|'+row+'|','|'+Array(14).fill('---:').join('|')+'|','|'+row+'|',
    '',
    '~~~js','const message = "'+'test'.repeat(100)+'";','~~~'
  ].join('\n'));
  await when('!!chatFeed.lastElementChild.querySelector("pre .string")','extrait JavaScript');
  check('HTML littéral, aucune ressource distante insérée ni navigation',await view(
    'r.textContent.includes("<img src=") && !window.executed && !r.querySelector("img,script,a,iframe") && r.querySelectorAll(".chat-link").length===2'));
  await view('(r.querySelector(".chat-link + button").click(),true)');
  check('copie du lien HTTP sans ouverture',await js('window.lastCopy')==='https://example.org/doc');
  check('tableau et code défilent localement dans une petite fenêtre',await view(
    '[".chat-table","pre"].every(s=>r.querySelector(s).scrollWidth>r.querySelector(s).clientWidth) && '+
    'getComputedStyle(r.querySelector("td")).textAlign==="right" && chatScroll.scrollWidth<=chatScroll.clientWidth+1'));
  await view('(r.querySelector(".chat-wrap").click(),true)');
  check('une ligne de code longue se replie sur demande',await view('r.querySelector("pre").scrollWidth<=r.querySelector("pre").clientWidth+1'));
};
