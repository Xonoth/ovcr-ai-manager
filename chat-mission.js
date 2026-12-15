// Une mission reste dans la session native du profil. L’agent indique son
// état en fin de réponse. Seul un signal explicite peut relancer une étape.
const {randomUUID}=require('node:crypto');
const marker=/(?:^|\n)[ \t]*\[\[AI-MANAGER:(CONTINUE|DONE|BLOCKED)\]\]\s*$/;
function valid(option) {
  return !!option && typeof option==='object' && !Array.isArray(option) &&
    [2,4,6,10,20,40,80].includes(option.steps) && [5,10,20,30,60,120,240].includes(option.minutes) &&
    (option.budget===undefined || [0,25000,50000,100000,250000,500000].includes(option.budget)) &&
    (option.verify===undefined || typeof option.verify==='boolean') &&
    (option.criteria===undefined || typeof option.criteria==='string' && option.criteria.length<=600 && !option.criteria.includes('\0'));
}
function start(option) {
  return {id:randomUUID(),started:Date.now(),step:1,steps:option.steps,minutes:option.minutes,status:'active',
    ...(option.criteria?.trim()?{criteria:option.criteria.trim()}:{}),...(option.verify?{verify:true}:{}),
    ...(option.budget?{budget:option.budget}:{}),spent:0};
}
function instructions(m) {
  return '\nMode autonome AI Manager. Étape '+m.step+' sur '+m.steps+'. '+
    (m.criteria?'Critères de réussite de l’utilisateur\n'+m.criteria+'\nIndique les preuves pour chacun avant de conclure. ':'')+
    (m.budget?'Budget indicatif restant pour les étapes principales · '+Math.max(0,m.budget-m.spent)+' jetons. ':'')+
    'Liste les sous-objectifs et marque les étapes réalisées, restantes et bloquées. Vérifie le résultat avant de poursuivre. '+
    'Reste concentré sur l’objectif initial. Examine le projet, réalise une étape concrète et vérifie ton travail. '+
    'Respecte les changements préexistants. Ne publie rien, ne crée aucun commit, ne lance aucune autre IA et ne contourne pas les permissions. '+
    'Si une action irréversible ou une décision de l’utilisateur est nécessaire, arrête-toi et précise le choix requis. '+
    'Résume en français les changements, les vérifications et ce qui reste à faire. '+
    'Termine par une seule ligne de contrôle exacte. [[AI-MANAGER:DONE]] si l’objectif est atteint, '+
    '[[AI-MANAGER:CONTINUE]] si une nouvelle étape est nécessaire et réalisable, '+
    '[[AI-MANAGER:BLOCKED]] si tu as besoin d’une décision ou si tu ne peux plus avancer.';
}
function display(answer) {return answer.replace(marker,'').trimEnd();}
function outcome(m,turn,task,last,history=[]) {
  m.spent=(m.spent || 0)+(turn.tokens || 0);
  if (task.expired || Date.now()>=m.started+m.minutes*60000) return 'timeout';
  if (task.stopping || turn.error==='cancelled') return 'stopped';
  if (turn.error) return 'failed';
  const flag=turn.answer.match(marker)?.[1];
  const body=display(turn.answer);
  if (!flag || !body.trim() || /\[\[AI-MANAGER:/.test(body)) return 'unclear';
  if (flag==='DONE') return 'done';
  if (flag==='BLOCKED') return 'blocked';
  if (task.pause) return 'paused';
  if (m.budget && !turn.tokens) return 'unmetered';
  if (m.budget && m.spent>=m.budget) return 'budget';
  if (m.step>=m.steps) return 'limit';
  if (last && display(last.answer)===body) return 'stalled';
  const normalize=s=>display(s).toLowerCase().replace(/étape\s+\d+(\s*\/\s*\d+)?/g,'étape').replace(/\s+/g,' ').trim();
  const prior=history.slice(-6,-1).filter(t=>t.mission?.id===m.id);
  if (prior.some(t=>normalize(t.answer)===normalize(body))) return 'stalled';
  return 'continued';
}
function next(previous) {
  const mission={...previous.mission,step:previous.mission.step+1,status:'active'};
  return {id:randomUUID(),at:Date.now(),question:'Poursuis la mission à partir du résultat précédent. Étape '+mission.step+' sur '+mission.steps+'.',
    answer:'',error:'interrupted',model:previous.model,modelLabel:previous.modelLabel,effort:previous.effort,
    ...(previous.memory?{memory:true}:{}),mission};
}
module.exports={start,instructions,outcome,display,next,valid};
