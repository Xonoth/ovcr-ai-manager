// Une seule ligne facultative à la fin de la réponse. Aucune invocation
// supplémentaire du fournisseur, aucune commande ni validation automatique.
const marker='[[AI_NEXT]]';
const instruction='Si une suite utile se dégage, termine ta réponse par une ligne séparée commençant par '+marker+
  ' suivie du prochain message que l’utilisateur pourrait écrire, dans sa langue, concret et lié au travail restant (140 caractères maximum). '+
  'Pas de secret, commande, permission ni engagement. Omets cette ligne pour une réponse à format imposé.';
function safe(text) {
  if (typeof text!=='string') return '';
  const value=text.trim();
  if (!value || value.length>180 || /^[/@!#<\x60]/.test(value) || value.includes(marker) ||
      /[\x00-\x1f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]|(?:sk-|ghp_)[\w-]{12,}/.test(value)) return '';
  return value;
}
function split(text,stream=false) {
  const trimmed=text.trimEnd();
  const pos=trimmed.lastIndexOf('\n');
  if (pos<0) return {answer:text};
  const line=trimmed.slice(pos+1).trimStart();
  if (line.startsWith(marker) || stream && line && marker.startsWith(line)) {
    const answer=text.slice(0,pos).trimEnd();
    if (answer) return {answer,followUp:safe(line.slice(marker.length))};
  }
  return {answer:text};
}
function fromHistory(turns) {
  const last=turns.at(-1);
  if (!last || last.pending || last.automation) return '';
  const file=last.actions?.slice().reverse().find(a=>a.file && ['edit','write'].includes(a.kind))?.file ||
    last.merge?.files?.[0] || last.files?.[0];
  const target=typeof file==='string' && /^[\p{L}\d_. /-]{1,70}$/u.test(file)?' dans '+file:'';
  if (last.checks?.error) return 'Analyse les vérifications en échec'+target+' et propose une correction ciblée.';
  if (last.error) return ['cancelled','interrupted'].includes(last.error)
    ?'Vérifie ce qui a déjà été fait et reprends à partir de la dernière étape terminée.':'';
  if (safe(last.followUp)) return last.followUp.trim();
  const task=safe(last.tasks?.find(t=>t.state!=='done')?.text);
  if (task && task.length<=110) return 'Poursuis la tâche « '+task+' » et vérifie le résultat.';
  if (last.mode==='plan') return 'Détaille la première étape du plan et les tests à prévoir'+target+'.';
  if (last.mode==='review') return 'Propose un correctif pour le problème prioritaire'+target+' et un test de régression.';
  const render=last.localRuns?.find(r=>r.image && r.state==='done');
  if (render) return 'Vérifie le dernier rendu et propose les ajustements de lumière et de cadrage prioritaires.';
  const offer=last.answer?.slice(-500).match(/(?:si tu veux,?\s*)?je (?:peux|pourrais) (?:aussi |maintenant )?([^\n!?]{8,125})[.!?]\s*$/i);
  if (offer && safe(offer[1])) return 'Peux-tu '+offer[1].trim()+' ?';
  if (target) return 'Vérifie les changements'+target+' et ajoute les tests de régression manquants.';
  if (!last.answer) return '';
  const topic=turns.slice(-3).map(t=>t.question).join(' ').toLowerCase();
  if (/\b(blender|bpy|3d|glb|gltf)\b|\.blend\b/.test(topic)) return 'Vérifie la scène Blender et prépare un rendu de contrôle avant l’export.';
  if (/\b(git|commit|branche|merge)\b/.test(topic)) return 'Examine les différences Git et signale les fichiers à vérifier avant le commit.';
  if (/\b(interface|css|responsive|mobile|fenêtre)\b/.test(topic)) return 'Teste cette interface sur une petite fenêtre et repère les éléments coupés ou qui se chevauchent.';
  if (/\b(test|tests|bug|erreur)\b/.test(topic)) return 'Ajoute un test qui reproduit le problème et vérifie que la correction tient.';
  if (last.crew?.persistent && !last.merge) return 'Quelles tâches l’équipe devrait-elle traiter en priorité maintenant ?';
  if (last.crew) return 'Vérifie les changements intégrés par les agents et résume les points restant à traiter.';
  return 'Quelle est la prochaine étape concrète pour poursuivre ce travail ?';
}
module.exports={instruction,marker,split,fromHistory};
