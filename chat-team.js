// Les sous-agents lisent le projet ou écrivent chacun dans leur propre copie.
// Seul l’agent principal reprend la session, avec les rapports des participants.
const {bridge} = require('./studio-mcp');
const roles = {
  explore:{label:'Exploration',task:'Repère les fichiers pertinents, les dépendances et les points d’entrée.'},
  review:{label:'Relecture',task:'Repère les erreurs possibles, les régressions et les cas limites. Cite les fichiers concernés.'},
  tests:{label:'Tests',task:'Étudie les tests existants et propose les vérifications prioritaires et les cas manquants.'}
};
const validRoles = values => Array.isArray(values) && values.length<=3 && new Set(values).size===values.length
  && values.every(value=>typeof value==='string' && Object.hasOwn(roles,value));
const labels = values=>values.map(value=>roles[value].label);
const work = {
  explore:'Implémente les fonctionnalités demandées dans le code principal.',
  review:'Corrige les défauts, cas limites et problèmes de robustesse liés à la demande.',
  tests:'Crée ou adapte les tests couvrant la demande.'
};
const validMissions = (agents,values)=>values && typeof values==='object' && !Array.isArray(values)
  && Object.entries(values).every(([role,value])=>agents.includes(role) && typeof value==='string'
    && value.length<=400 && !/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(value));

function parsePlan(answer) {
  if (typeof answer!=='string' || answer.length>5000) return null;
  const raw=answer.trim().replace(/^\x60{3}(?:json)?\s*([\s\S]*?)\s*\x60{3}$/i,'$1');
  try {
    const plan=JSON.parse(raw);
    if (!validMissions(Object.keys(roles),plan) || !Object.keys(plan).length || Object.values(plan).some(v=>!v.trim())) return null;
    return plan;
  } catch {return null;}
}
function planningPrompt(text,excerpt) {
  return 'Tu es l’agent principal de cette discussion. Analyse le projet en lecture seule et répartis la demande entre un à trois sous-agents. '
    +'Ils travailleront en parallèle sur des copies indépendantes du même état initial. Désigne un seul responsable par fichier. '
    +'Définis des interfaces communes si nécessaire. Pour chaque rôle utile, précise les fichiers, le travail et les vérifications. '
    +'Ne modifie rien toi-même. Ne délègue pas par un autre outil. '
    +'Réponds uniquement par un objet JSON avec les clés utiles parmi "explore" (implémentation), "review" (correctifs), "tests" (tests). '
    +'Chaque valeur est une seule ligne de 400 caractères maximum. Ne donne aucune autre clé. '
    +'Exemple {"explore":"Créer la vue dans src/gallery.js","tests":"Couvrir la vue dans test/gallery.test.js"}'
    +'\nExtraits de la discussion\n'+JSON.stringify(excerpt)+'\nDemande principale\n'+text;
}

function collaborate({launch,context,agents,mcp,previous,compose,update,copies,missions,auto,software,actor}) {
  if (!agents.length && !mcp && !auto && !software) return launch(context,update);
  const control = new AbortController(), live = new Set();
  const reports = agents.map(role=>({role,state:'active'}));
  const actions = () => reports.map(({role,state})=>({kind:'agent',file:roles[role].label,state}));
  let relay, merge, tokens = 0;
  function cancel() {
    control.abort();
    for (const job of live) job.cancel();
  }
  async function run(ctx,report,role) {
    if (control.signal.aborted) return {error:'cancelled'};
    let job,channel;
    try {
      if (software && ctx.edit) {
        const local=software.channel(ctx.cwd,role?actor+' · '+role:actor,control.signal);
        channel=await bridge({local,tools:[...local.tools.keys()],approve:()=>!control.signal.aborted},control.signal);
        if (control.signal.aborted) return {error:'cancelled'};
        ctx={...ctx,relay:channel.url,text:ctx.text+software.instruction};
      }
      // Seul le principal ouvre une session dérivée. Les auxiliaires restent indépendants.
      job = launch(ctx.child && ctx.forkFrom ? {...ctx,forkFrom:null} : ctx,report);
      live.add(job);
      return await job.done;
    } catch { return {error:'launch'}; }
    finally { live.delete(job);await channel?.close(); }
  }
  const done = (async ()=>{
    let result;
    try {
      const excerpt = previous.slice(-3).map(t=>[t.question.slice(0,1000),t.answer.slice(-2000)]);
      if (auto) {
        update({answer:'',activity:'dispatch',actions:[{kind:'agent',file:'Répartition',state:'active'}]});
        const plan=await run({...context,child:true,planner:true,remote:null,edit:false,
          text:planningPrompt(context.text,excerpt)+(software?'\nLogiciels disponibles pour les agents : '+software.names:'')},()=>{});
        if (Number.isSafeInteger(plan.tokens)) tokens+=plan.tokens;
        if (control.signal.aborted || plan.error) return {error:control.signal.aborted?'cancelled':plan.error,tokens};
        missions=parsePlan(plan.answer);
        if (!missions) return {error:'agentPlan',tokens};
        const roles=Object.keys(missions);
        for (const role of roles) reports.push({role,state:'active',mission:missions[role]});
        update({answer:'',activity:'copying',actions:[{kind:'agent',file:'Préparation des copies',state:'active'}]});
        const prepared=await auto.start(roles,control.signal);
        if (!prepared.ok) return {error:prepared.error,tokens};
        copies=prepared.dirs;
      }
      if (reports.length) {
        const status = () => update({answer:'',activity:'agents',actions:actions(),reports:reports.map(r=>({...r}))});
        status();
        await Promise.all(reports.map(async report=>{
          const role = roles[report.role];
          const task = copies ? 'Travaille exclusivement dans ta copie de travail, sous le répertoire courant. '
            +'Ne touche pas au projet original, aux dossiers voisins, aux chemins absolus ou aux services externes. '
            +'Effectue les modifications demandées pour ta mission uniquement. Indique les fichiers modifiés et les limites des vérifications. '
            +'Mission de '+role.label+' — '+(missions[report.role]?.trim() || work[report.role])
            : 'Tu es un sous-agent en lecture seule. '+role.task;
          const text = task+' Travaille sans délégation. '
            +'Réponds au responsable en 4 000 caractères maximum.\nContexte antérieur cité\n'
            + JSON.stringify(excerpt)+'\nDemande principale\n'+context.text;
          const child = await run({...context,remote:null,edit:!!copies,cwd:copies?.[report.role] || context.cwd,child:true,text},()=>{},report.role);
          if (Number.isSafeInteger(child.tokens)) tokens += child.tokens;
          report.state = child.error || !child.answer ? 'error' : 'done';
          if (report.state==='done') report.text = child.answer.slice(0,4800);
          else report.error = child.error || 'provider';
          status();
        }));
        if (reports.every(r=>r.state==='error')) return {error:control.signal.aborted?'cancelled':'agents',reports,actions:actions(),tokens};
      }
      if (control.signal.aborted) return {error:'cancelled',reports,actions:actions(),tokens};
      if (auto) {
        update({answer:'',activity:'merging',reports,actions:actions()});
        merge=await auto.merge(reports,control.signal);
        if (!merge.ok || control.signal.aborted) return {reports,actions:actions(),merge,tokens,
          error:control.signal.aborted?'cancelled':merge.error};
        update({answer:'',activity:'summary',reports,actions:actions(),merge});
      }
      if (mcp) {
        update({answer:'',actions:[...actions(),{kind:'mcp',state:'active'}],activity:'mcp'});
        relay = await bridge(mcp,control.signal);
      }
      const text = compose(reports,mcp?.tools,merge);
      result = await run({...context,text,teamSummary:!!copies,relay:relay?.url},progress=>update({...progress,reports,merge,
        actions:[...actions(),...(progress.actions || [])].slice(-40)}));
    } catch {result = {error:auto?'duoIo':'mcp'};}
    finally { if (relay) await relay.close(); }
    return {...result,...(control.signal.aborted ? {error:'cancelled'} : {}),
      reports,merge,tokens:tokens+(result.tokens || 0),actions:[...actions(),...(result.actions || [])].slice(-40)};
  })();
  return {done,cancel};
}
module.exports = {validRoles,validMissions,labels,collaborate};
