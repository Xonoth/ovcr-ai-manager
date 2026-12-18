// Deux processus CLI de test échangent de vrais flux JSONL sans requête réseau.
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { dialog } = require('electron');
const { scenario } = require('./harness');
const tools = require('../../code-tools');
const runner = require('../../chat-runner');
const actual = runner.runChat;
const launches = [], confirmations = [], dirs = [];
let allowed = true;
runner.runChat = (ctx, update) => actual(ctx, update, undefined, async context => {
  const remote = context.remote || randomUUID();
  launches.push({ home: context.home, edit: context.edit, remote, tool: context.tool,
    source:context.source, hasKey:!!context.apiKey, model:context.model, effort:context.effort });
  return { args: ['local.cjs', context.tool, remote], env: tools.environment(process.env, context.tool, context.home) };
});

scenario('Espace Code · conversations directes', {
  seed(dir) {
    const data = path.join(path.dirname(dir),'conversations.json');
    fs.writeFileSync(data,JSON.stringify(['Préparer la présentation','Plan de la documentation'].map(name => ({
      name,uuid:randomUUID(),updated_at:'2026-12-01T10:00:00Z',
      chat_messages:[{sender:'human',text:'Question du Web'},{sender:'assistant',text:'Contenu du Web'}]
    }))));
    for (const project of ['Studio','Boutique','Documentation','Portfolio']) {
      const current = path.join(path.dirname(dir), project);
      dirs.push(current);
      fs.mkdirSync(current);
      fs.writeFileSync(path.join(current, 'local.cjs'), `
        const [, , tool, id] = process.argv;
        const emit = obj => console.log(JSON.stringify(obj));
        let input = '';
        process.stdin.setEncoding('utf8');
        process.stdin.on('data', chunk => { input += chunk; });
        process.stdin.on('end', () => {
          if (tool === 'claude') {
            emit({ type: 'system', subtype: 'init', session_id: id });
            emit({ type:'stream_event', event:{ type:'content_block_delta', delta:{type:'text_delta',text:'Bonjour'} } });
            const result = input.includes('documentation') ? '## Documentation du projet\\n\\nJe te propose de commencer par le **guide de démarrage**. On y présentera les prérequis, l’installation et la première commande à lancer.' : 'Réponse Claude';
            setTimeout(() => emit({ type: 'result', subtype: 'success', result, session_id: id,
              usage:{input_tokens:1250,output_tokens:145} }),160);
            return;
          }
          emit({ type: 'thread.started', thread_id: id });
          emit({ type: 'item.started', item: { type:'command_execution' } });
          const answer = input.includes('Console') ? '<b>texte brut</b>' : '## Organisation du projet\\n\\nLe point d’entrée est **main.js**. Les vues sont regroupées dans \\x60renderer/\\x60.\\n\\n\\x60\\x60\\x60js\\nconst projet = "Studio";\\n\\x60\\x60\\x60';
          setTimeout(() => {
            const next=input.includes('[[AI_NEXT]]')?'\\n\\n[[AI_NEXT]] Peux-tu tester le démarrage de Studio ?\\n':'';
            emit({ type: 'item.completed', item: { type: 'agent_message', text: answer+next } });
            emit({ type: 'turn.completed' });
          }, input.startsWith('Attendre') ? 35000 : input.startsWith('Décris') ? 2650 : 400);
        });
      `);
    }
  },
  beforeWindow() {
    tools.models = async ({tool}) => ({
      autoEfforts:['low','medium','high'],
      options:tool === 'codex'
        ? [{id:'gpt-6.2-sol',label:'GPT-6.2-Sol',efforts:['low','medium','high','xhigh']},
          {id:'gpt-6.1-terra',label:'GPT-6.1 Terra',efforts:['medium','high']}]
        : [{id:'opus',label:'Opus',efforts:['low','high','max']},{id:'sonnet',label:'Sonnet',efforts:['low','high']},
          {id:'haiku',label:'Haiku',efforts:[]}]
    });
    tools.usage = async ctx => ({ at:Date.now(), rows:[
      {name:'5 h',percent:ctx.tool === 'claude' ? 32 : 14,reset:Date.now()+6500000},
      {name:'7 jours',percent:48,reset:Date.now()+189000000}
    ] });
    tools.detect = async () => ({ codex: process.env.OVCR_TEST_NODE, claude: process.env.OVCR_TEST_NODE });
    const connected = new Set();
    tools.status = async ctx => ctx.tool === 'codex' || connected.has(ctx.home) ? 'subscription' : 'signedOut';
    tools.claudeSession = async ctx => ({ auth:await tools.status(ctx),account:ctx.home,
      hint:[...connected].indexOf(ctx.home) === 0 ? 'stu…@example.org' : 'per…@example.org' });
    tools.launch = async (ctx,done) => {
      if (ctx.action === 'login') connected.add(ctx.home);
      else connected.delete(ctx.home);
      setTimeout(() => done(true),100);
    };
    dialog.showOpenDialog = async (_win,opts) => ({ canceled:false, filePaths:[opts.properties.includes('openFile')
      ? path.join(path.dirname(require('electron').app.getPath('userData')),'conversations.json') : dirs.shift()] });
    dialog.showMessageBox = async (_win, opts) => { confirmations.push(opts); return { response: allowed ? 0 : 1, checkboxChecked: true }; };
    dialog.showMessageBoxSync = () => 1;
  }
}, async ({ win, js, check, waitFor, consoleErrors, userData, delay }) => {
  const when = (code, label) => waitFor(() => js(code), 8500, label);
  const idle = () => when('!codeSpace.hasAttribute("aria-busy")','repos');
  const click = async selector => { await js('document.querySelector('+JSON.stringify(selector)+').click();true'); await idle(); };
  const set = (id, value) => js(id + '.value='+JSON.stringify(value)+';'+id+'.dispatchEvent(new Event("input",{bubbles:true}));true');
  const send = async text => { await set('chatPrompt',text); await click('#chatSend'); };
  const chooseModel = async value => {
    await when('!chatModel.disabled && [...chatModel.options].some(o=>o.value==='+JSON.stringify(value)+')','liste des modèles');
    await js('chatModel.value='+JSON.stringify(value)+';chatModel.dispatchEvent(new Event("change"));true');
  };
  const chooseEffort = async value => {
    await when('!chatEffort.disabled && [...chatEffort.options].some(o=>o.value==='+JSON.stringify(value)+')','niveaux de raisonnement');
    await js('chatEffort.value='+JSON.stringify(value)+';chatEffort.dispatchEvent(new Event("change"));true');
  };
  const history = (p,id = null,source = 'subscription') => js('ovcr.chat.history('+JSON.stringify(p.id)+','+JSON.stringify(id)+','+JSON.stringify(source)+')');
  const select = async p => {
    await click('[data-profile="'+p.id+'"]');
    await when('chatIdentity.textContent.includes('+JSON.stringify(p.name)+')','profil '+p.name);
  };
  const profiles = [];
  for (const [tool,name] of [['codex','Personnel'],['codex','Agence'],['claude','Claude Pro · Studio'],['claude','Claude Pro · Perso']]) {
    const { id } = await js('ovcr.code.add('+JSON.stringify(tool)+','+JSON.stringify(name)+')');
    await js('ovcr.code.project('+JSON.stringify(id)+',null)');
    profiles.push({id,name});
  }
  const [a,b,c,d] = profiles;
  win.setContentSize(1320,840);
  await click('#btnCodeSpace');
  await when('chatIdentity.textContent.includes("Personnel")','initialisation');
  check('vue chat par défaut sans terminal', await js('!codeChat.hidden && codeDeck.hidden && !document.querySelector(".xterm")'));
  if (process.env.OVCR_CHAT_CAPTURE) {
    await delay(260);
    fs.writeFileSync(path.join(process.env.OVCR_CHAT_CAPTURE,'welcome.png'),(await win.webContents.capturePage()).toPNG());
  }
  await chooseEffort('medium');
  await chooseModel('gpt-6.2-sol');
  check('choix compatible conservé depuis le modèle automatique',await js('chatEffort.value==="medium" && chatModel.nextElementSibling===chatEffort'));
  await chooseEffort('xhigh');
  allowed = false;
  await send('Décris la structure du projet');
  check('refus sans dépense ni perte du texte', !launches.length && await js('chatPrompt.value.startsWith("Décris")'));
  allowed = true;
  await js('chatPrompt.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true,cancelable:true}));true');
  await idle();
  await when('!!chatFeed.querySelector(".chat-working")','envoi direct');
  check('modèle Codex appliqué et verrouillé pendant une réponse',launches[0].model==='gpt-6.2-sol' && await js('chatModel.disabled'));
  check('raisonnement Codex pris en compte et verrouillé pendant la réponse',launches[0].effort==='xhigh' && await js('chatEffort.disabled'));
  await when('!!chatFeed.querySelector(".chat-working") && /En cours · [1-9]/.test(chatFeed.querySelector(".chat-elapsed")?.textContent)','durée en direct');
  check('aucune suggestion durant le travail',await js('chatNext.hidden'));
  await select(b);
  check('raisonnement indépendant sur le second profil',await js('!chatEffort.value'));
  await chooseEffort('low');
  await set('chatPrompt','Brouillon réservé à Agence');
  await waitFor(async () => !(await history(a)).active);
  check('une réponse en arrière-plan ne traverse pas les profils', await js('!chatFeed.textContent.includes("Organisation") && !chatThreads.querySelector(".chat-thread") && chatPrompt.value.includes("Agence")'));
  const tid = (await history(a)).threads[0].id;
  check('identifiant du premier profil rejeté par le deuxième', !(await history(b,tid)).ok);
  await select(a);
  await when('!!chatFeed.querySelector("pre")','réponse avec code');
  check('lecture seule, une réponse et un bloc de code', !launches[0].edit && await js('chatFeed.querySelector("pre").textContent.includes("Studio")'));
  check('durée du tour enregistrée après changement de profil',(await history(a,tid)).turns[0].durationMs>=2000 &&
    await js('chatFeed.querySelector(".chat-elapsed").textContent.includes("Durée")'));
  await when('!chatNext.hidden && !chatPrompt.value && chatPrompt.placeholder.includes("tester le démarrage")','suggestion contextuelle');
  check('suggestion exclue du texte de la réponse',await js('!chatFeed.textContent.includes("AI_NEXT") && !chatFeed.textContent.includes("tester le démarrage")'));
  if (process.env.OVCR_CHAT_CAPTURE) {
    await delay(260);
    fs.writeFileSync(path.join(process.env.OVCR_CHAT_CAPTURE,'conversation.png'),(await win.webContents.capturePage()).toPNG());
  }
  const key=(name,shift=false)=>js('chatPrompt.dispatchEvent(new KeyboardEvent("keydown",{key:"'+name+'",shiftKey:'+shift+',bubbles:true,cancelable:true}))');
  check('Maj + Tab conserve la navigation',await key('Tab',true) && await js('!chatPrompt.value'));
  check('Tab insère uniquement le brouillon',!(await key('Tab')) && await js('chatNext.hidden && chatPrompt.value==="Peux-tu tester le démarrage de Studio ?"') && launches.length===1);
  check('Tab ne remplace jamais un brouillon',await key('Tab') && await js('chatPrompt.value.includes("tester le démarrage")'));
  await set('chatPrompt','');
  check('Échap masque la suggestion et libère Tab',!(await key('Escape')) && await js('chatNext.hidden && !chatPrompt.value') && await key('Tab'));
  await chooseModel('gpt-6.1-terra');
  check('niveau indisponible remis sur Auto avec explication',await js('!chatEffort.value && chatNotice.textContent.includes("Auto") && !chatEffort.querySelector("[value=xhigh]")'));
  await chooseEffort('medium');
  // Perdre seulement la notification finale. L'écran doit retrouver le bon
  // tour, même si la progression comportait déjà une partie de la réponse.
  const deliver=win.webContents.send;
  let dropped=0;
  win.webContents.send=function(channel,...args) {
    if (channel==='chat:event' && args[0]===a.id && args[3]?.type==='done') { dropped++; return; }
    return deliver.call(this,channel,...args);
  };
  try {
    await send('Console');
    await when('chatFeed.textContent.includes("<b>texte brut</b>") && !chatFeed.querySelector(".chat-working")','rattrapage du deuxième message');
    check('notification perdue, deuxième réponse affichée sans renvoi',dropped===1 && launches.length===2);
  } finally { win.webContents.send=deliver; }
  check('contexte réutilisé sans nouvelle confirmation', launches.length === 2 && launches[1].remote === launches[0].remote && confirmations.length === 2);
  check('changement du modèle Codex, ancien modèle conservé sur la réponse',launches[1].model==='gpt-6.1-terra'
    && await js('chatFeed.querySelector(".chat-model").textContent==="GPT-6.2-Sol" && chatModel.value==="gpt-6.1-terra"'));
  check('réponse non interprétée comme HTML', await js('!chatFeed.querySelector("b")'));
  check('niveau propre à chaque réponse Codex',launches[1].effort==='medium'
    && await js('[...chatFeed.querySelectorAll(".chat-effort")].map(x=>x.textContent).join("|")==="Raisonnement · Très élevé|Raisonnement · Moyen"'));
  await click('#chatRename');
  await set('chatRenameText','Architecture privée');
  await click('#chatSaveTitle');
  await when('chatTitle.textContent === "Architecture privée"','titre');
  await click('#newChat');
  await when('!!chatFeed.querySelector(".chat-welcome")','nouvelle discussion');
  check('un nouveau fil ne reprend aucune suggestion',await js('chatNext.hidden && !chatPrompt.placeholder.includes("tester le démarrage")'));
  check('retour au modèle automatique pour un nouveau fil',await js('chatModel.value===""'));
  check('nouveau fil sans effort imposé',await js('!chatEffort.value'));
  await js('chatAccess.value="edit";chatAccess.dispatchEvent(new Event("change"));true');
  await send('Attendre');
  await when('!!chatFeed.querySelector(".chat-working")','réponse lente');
  check('arrêt distinct de la file sans texte à envoyer',await js('!chatStop.hidden && !chatStop.disabled && chatSend.disabled'));
  await click('#chatStop');
  await when('chatFeed.textContent.includes("Réponse arrêtée")','annulation');
  check('nouvelle discussion indépendante et autorisation des modifications', launches[2].edit && launches[2].remote !== launches[0].remote && confirmations.length === 3);
  await js('window.confirm = () => true;true');
  await click('#chatDelete');
  await when('chatTotal.textContent === "1"','suppression');
  await select(b);
  check('brouillon distinct retrouvé', await js('chatPrompt.value === "Brouillon réservé à Agence"'));
  check('niveau du brouillon retrouvé',await js('chatEffort.value==="low"'));
  await select(c);
  check('Claude Pro proposé sans clé API', await js('chatSource.value==="subscription" && !chatSource.hidden && chatKeyBar.hidden && chatKeyToggle.hidden && chatAuth.textContent==="Se connecter"'));
  await click('.chat-welcome button');
  await when('chatAuth.textContent === "Connecté" && !chatAuth.disabled','compte C');
  check('compte connecté identifiable', await js('chatIdentity.textContent.includes("stu…@example.org")'));
  await chooseModel('sonnet');
  await chooseEffort('high');
  await send('Comment organiser la documentation ?');
  await when('chatFeed.textContent.includes("guide de démarrage") && !chatSource.disabled','abonnement C');
  check('envoi direct avec l’abonnement Claude', !launches[3].hasKey && launches[3].source === 'subscription' && confirmations.at(-1).detail.includes('abonnement Claude'));
  check('modèle Claude du profil', launches[3].model==='sonnet' && await js('chatModel.value==="sonnet" && !chatModel.textContent.includes("GPT")'));
  await when('chatMeters.textContent.includes("32 %") && chatMeters.textContent.includes("48 %")','limites de Claude');
  check('compteurs et jetons du tour',await js('chatMeters.querySelectorAll("progress").length===2 && chatTokens.textContent.includes("395") && !chatSync.hidden'));
  if (process.env.OVCR_CHAT_CAPTURE) {
    await delay(260);
    fs.writeFileSync(path.join(process.env.OVCR_CHAT_CAPTURE,'claude.png'),(await win.webContents.capturePage()).toPNG());
  }
  await set('chatPrompt','Brouillon du studio');
  await select(d);
  check('second compte sans connexion ni brouillon hérité',await js('chatAuth.textContent==="Se connecter" && !chatPrompt.value && !chatThreads.querySelector(".chat-thread")'));
  await click('#chatAuth');
  await when('chatAuth.textContent === "Connecté" && !chatAuth.disabled','compte D');
  check('modèle indépendant entre les deux abonnements',await js('chatModel.value===""'));
  check('raisonnement Claude indépendant entre abonnements',launches[3].effort==='high' && await js('chatEffort.value===""'));
  await send('Mon portfolio');
  await when('chatFeed.textContent.includes("Réponse Claude") && !chatSource.disabled','abonnement D');
  check('deux sessions Claude distinctes',launches[3].home !== launches[4].home && launches[3].remote !== launches[4].remote && !(await history(d,(await history(c)).threads[0].id)).ok);
  await select(c);
  check('historique et brouillon du premier abonnement retrouvés',await js('chatPrompt.value==="Brouillon du studio" && chatFeed.textContent.includes("guide de démarrage") && !chatFeed.textContent.includes("portfolio")'));
  await chooseModel('opus');
  check('conservation du niveau compatible chez Claude',await js('chatEffort.value==="high"'));
  await chooseEffort('max');
  await send('Continuer');
  await when('chatFeed.textContent.includes("Réponse Claude") && !chatSource.disabled','suite Claude C');
  check('reprise du fil par le premier abonnement avec Opus',launches[5].remote === launches[3].remote && !launches[5].hasKey && launches[5].model==='opus');
  await js('chatSource.value="api";chatSource.dispatchEvent(new Event("change"));true');
  await when('!chatKeyBar.hidden && !chatThreads.querySelector(".chat-thread")','historique API indépendant');
  check('choix de modèle distinct en mode API',await js('chatModel.value===""'));
  await chooseModel('haiku');
  check('niveau désactivé si non pris en charge en mode API',await js('chatEffort.disabled && !chatEffort.value'));
  check('compteurs et import masqués en mode API',await js('chatUsage.hidden && chatSync.hidden'));
  await send('Bonjour');
  check('aucun envoi par API sans clé', launches.length === 6 && await js('!chatKeyBar.hidden'));
  const fakeKey = 'sk-ant-api03-' + 'x'.repeat(40);
  await set('chatApiKey',fakeKey);
  await click('#chatSaveKey');
  await when('chatKeyToggle.textContent.includes("Retirer")','clé temporaire');
  await click('#chatSend');
  await when('chatFeed.textContent.includes("Réponse Claude") && !chatSource.disabled','réponse structurée Claude');
  check('modèle et facturation distincts en mode API', launches[6].model === 'haiku' && confirmations.at(-1).detail.includes('facturés séparément'));
  await js('chatSource.value="subscription";chatSource.dispatchEvent(new Event("change"));true');
  await when('chatFeed.querySelectorAll(".chat-turn").length === 2','retour à l’abonnement');
  check('choix restauré au retour sur l’abonnement',await js('chatModel.value==="opus"'));
  check('niveau restauré au retour sur l’abonnement',launches[5].effort==='max' && launches[6].effort==='' && await js('chatEffort.value==="max"'));
  await chooseModel('sonnet');
  await chooseEffort('low');
  await waitFor(async () => (await history(c,(await history(c)).threads[0].id)).effort==='low');
  check('historique par mode et clé cachée en mode abonnement',launches[6].hasKey && await js('chatKeyBar.hidden && chatKeyToggle.hidden && !chatFeed.textContent.includes("Bonjour")'));
  check('cumul des jetons de la discussion active',await js('chatTokens.textContent.replace(/\\s/g,"").includes("2790")'));
  const encrypted = fs.readFileSync(path.join(userData,'code-chat-'+a.id+'.dat'),'utf8');
  check('aucun message dans le fichier brut', !encrypted.includes('Architecture') && !encrypted.includes('Console'));
  win.setContentSize(1000,600);
  await delay(200);
  check('vue compacte sans débordement', await js('codeChat.scrollWidth === codeChat.clientWidth && codeSpace.scrollHeight === codeSpace.clientHeight'));
  const ready = new Promise(resolve => win.webContents.once('did-finish-load',resolve));
  win.webContents.reload();
  await ready;
  await when('!!document.querySelector("#accountsList > *")','rechargement');
  await click('#btnCodeSpace');
  await when('!!document.querySelector(".chat-thread")','historique');
  await click('.chat-thread');
  await when('chatFeed.querySelectorAll(".chat-turn").length === 2','historique retrouvé');
  check('modèle Codex restauré après rechargement',await js('chatModel.value==="gpt-6.1-terra"'));
  check('niveau Codex restauré après rechargement',await js('chatEffort.value==="medium"'));
  check('historique rechargé sans nouvel envoi', launches.length === 7 && (await history(a,tid)).turns.length === 2);
  check('clé Claude oubliée au rechargement', !(await history(c,null,'api')).hasKey);
  await select(d);
  check('second historique Claude après rechargement',await js('chatSource.value==="subscription" && chatTotal.textContent==="1" && chatThreads.textContent.includes("portfolio")'));
  await select(c);
  check('premier historique Claude après rechargement',await js('chatSource.value==="subscription" && chatTotal.textContent==="1" && chatThreads.textContent.includes("documentation")'));
  await click('#chatThreads .chat-thread');
  await when('chatFeed.querySelectorAll(".chat-turn").length===2 && !chatModel.disabled','modèle après rechargement');
  check('choix Claude enregistré sans nouvel envoi',await js('chatModel.value==="sonnet"') && launches.length===7);
  check('niveau Claude enregistré sans nouvel envoi',await js('chatEffort.value==="low"') && launches.length===7);
  await click('#chatSync');
  await click('[data-origin="web"]');
  await click('#chatImportScan');
  await when('chatImportList.childElementCount===2','aperçu Web');
  check('import Web sur sélection explicite',await js('chatImportApply.disabled && chatImportOwner.textContent.includes("Studio")'));
  await click('#chatImportList input');
  if (process.env.OVCR_CHAT_CAPTURE) {
    await delay(240);
    fs.writeFileSync(path.join(process.env.OVCR_CHAT_CAPTURE,'import.png'),(await win.webContents.capturePage()).toPNG());
  }
  await click('#chatImportApply');
  await when('!chatImport.open && chatFeed.textContent.includes("Contenu du Web")','historique Web');
  check('pas de sélecteur sur une copie en lecture seule',await js('chatModel.hidden && chatEffort.hidden'));
  check('copie Web lisible et sans envoi',await js('chatTotal.textContent==="2" && chatPrompt.readOnly && chatSend.disabled && chatThreads.textContent.includes("Claude.ai")') && launches.length===7);
  await click('#chatNotice button');
  await when('chatPrompt.value.includes("Question du Web") && chatPrompt.value.includes("Contenu du Web")','brouillon préparé');
  check('suite dans un brouillon modifiable sans lancement', !await js('chatPrompt.readOnly') && launches.length===7);
  await select(d);
  check('import et brouillon absents du deuxième profil', await js('chatTotal.textContent==="1" && !chatPrompt.value.includes("Question du Web")'));
  check('aucune erreur de console', !consoleErrors.length, consoleErrors);
});
