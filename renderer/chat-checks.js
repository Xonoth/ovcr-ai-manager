(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const el=(tag,cls,text='')=>{
    const item=document.createElement(tag);
    item.className=cls;
    item.textContent=text;
    return item;
  };
  function init({api,changed,save}) {
    const commands=$('checksCommand'),attempts=$('checksRetries'),reviewer=$('checksReviewer');
    const choices=new Map();
    const key=v=>[v.id,v.source,v.projectId,...(v.state?.squad?[v.threadId]:[])].join('/');
    function selection(v) {
      if (!v) return;
      const saved=v.state?.squad?.checks;
      const choice=choices.get(key(v));
      if (choice && choice.base===JSON.stringify(saved)) return choice.settings;
      if (saved) return {runner:saved.runner,retries:saved.retries,reviewer:saved.reviewer};
    }
    function reflect() {
      attempts.disabled=!commands.value;
      if (!commands.value) attempts.value='0';
      const n=Number(attempts.value);
      $('checksDetail').textContent=(commands.value?(n?'Jusqu’à '+(n+1)+' exécutions et '+n+' correction'+(n>1?'s':'')+'. ':'Une exécution sans correction. '):'')+
        (reviewer.value?'Une revue si des changements de texte sont détectés.':'');
      $('checksSave').textContent=commands.value || reviewer.value?'Activer les vérifications':'Désactiver les vérifications';
    }
    function bar(view) {
      const c=selection(view);
      const button=$('projectChecks');
      button.textContent=c?.runner?(c.reviewer?'Tests + revue':c.retries?'Tests + correction':'Tests'):c?.reviewer?'Revue croisée':'Vérifications';
      button.classList.toggle('active',!!c);
      button.title=c?'Actif en modification et après fusion automatique, y compris en équipe persistante':'Configurer les tests et la revue croisée';
    }
    async function open(view) {
      $('checksPane').hidden=true;
      const r=await api.chat.checks(view.id,view.projectId);
      if (!r.ok) return r;
      const c=selection(view);
      commands.replaceChildren(new Option('Aucun test automatique',''),...r.commands.map(o=>new Option(o.label,o.id)));
      commands.value=r.commands.some(o=>o.id===c?.runner)?c.runner:'';
      attempts.value=String(c?.retries || 0);
      reviewer.replaceChildren(new Option('Sans revue croisée',''),...r.profiles.map(o=>new Option(o.label+(o.busy?' · occupé':''),o.id)));
      reviewer.value=r.profiles.some(o=>o.id===c?.reviewer)?c.reviewer:'';
      $('checksOther').textContent=r.profiles.length?
        'Le profil choisi utilise son abonnement en lecture seule. Il reçoit un extrait des différences, sans historique de chat ni journaux de test.':
        'Ajoutez un profil '+(view.tool==='claude'?'Codex':'Claude Code')+' connecté pour activer la revue croisée.';
      $('checksPane').hidden=false;
      reflect();
      $('checksSave').onclick=()=>{
        const settings=commands.value || reviewer.value?
          {runner:commands.value,retries:Number(attempts.value),reviewer:reviewer.value}:undefined;
        choices.set(key(view),{base:JSON.stringify(view.state?.squad?.checks),settings});
        bar(view);
        save();
      };
      return r;
    }
    for (const field of [commands,attempts,reviewer]) field.onchange=()=>{changed();reflect();};
    $('checksClear').onclick=()=>{
      commands.value=reviewer.value='';
      reflect();
      $('checksSave').click();
    };
    return {bar,open,selection,reset:view=>choices.delete(key(view))};
  }
  function report(target,checks,problem,markdown,pending) {
    target.replaceChildren();
    target.hidden=!checks;
    if (!checks) return;
    if (checks.command) {
      const runs=checks.runs;
      const title=el('strong','checks-title','Tests · '+checks.command);
      target.append(title);
      for (const [i,r] of runs.entries()) {
        const details=el('details','checks-run');
        const outcome=r.error?(r.error==='testsFailed' && r.code!=null?'Échec · code '+r.code:problem(r.error)):'Réussi';
        const header=el('summary',r.error?'failed':'passed','Essai '+(i+1)+' · '+outcome+' · '+((r.ms || 0)/1000).toFixed(1).replace('.',',')+' s');
        details.append(header,el('pre','',r.log || 'Aucune sortie.'));
        target.append(details);
        if (r.fix) target.append(el('div','checks-fix','Correction '+(i+1)+' · '+r.fix));
      }
    }
    if (checks.verdict) target.append(el('div',checks.verdict.status==='verified'?'passed':'checks-note',
      'Bilan du coordinateur · '+checks.verdict.label+(checks.verdict.reason?' · '+checks.verdict.reason:'')));
    if (checks.reviewer) {
      target.append(el('strong','checks-title','Revue croisée · '+checks.reviewer));
      if (checks.review) {
        const text=el('div','chat-reply checks-review');
        markdown(text,checks.review);
        target.append(el('small','',checks.files+' fichier'+(checks.files>1?'s':'')+(checks.partial?' · Extrait partiel':'')),text);
      }
    }
    if (checks.skipped) target.append(el('div','checks-note',({
      noChanges:'Aucun changement de texte à relire.',noDiff:'Différences indisponibles. La revue a été ignorée.',
      team:'Vérifications suspendues. Terminez d’abord la comparaison des copies.'
    })[checks.skipped]));
    if (!pending && checks.error) target.append(el('div','failed',problem(checks.error)));
    if (checks.reviewError && checks.reviewError!==checks.error) target.append(el('div','failed',problem(checks.reviewError)));
  }
  OVCR.chatChecks={init,report};
})();
