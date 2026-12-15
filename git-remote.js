// Les URL et la configuration brute restent dans le processus principal.
// L'interface ne désigne qu'un dépôt par sa position dans l'état vérifié.
const path=require('node:path');
function reject(code) {throw Object.assign(new Error(code),{gitError:code});}
const plain=value=>value && !/[\x00-\x1f\u007f\u202a-\u202e\u2066-\u2069\uFFFD]/.test(value);
const remoteName=name=>/^[a-zA-Z0-9_][a-zA-Z0-9._-]{0,119}$/.test(name) && !name.includes('..');
function config(git) {
  return git(['config','--null','--get-regexp',
    '^(remote\\..*\\.(url|pushurl|fetch|mirror)|branch\\..*\\.(remote|merge)|url\\..*\\.(insteadof|pushinsteadof))$'],[0,1]);
}
function list(raw,branch) {
  const values=new Map(),names=new Set();
  for (const pair of raw.split('\0')) {
    if (!pair) continue;
    const i=pair.indexOf('\n'),key=i<0?pair:pair.slice(0,i);
    const match=/^remote\.(.+)\.url$/.exec(key);
    if (match && remoteName(match[1])) names.add(match[1]);
    if (!values.has(key)) values.set(key,[]);
    values.get(key).push(i<0?'':pair.slice(i+1));
  }
  const get=key=>values.get(key) || [];
  const upstream=get('branch.'+branch+'.remote').at(-1);
  const merges=get('branch.'+branch+'.merge');
  return [...names].sort().map(name=>{
    const tracked=upstream===name && merges.length>0;
    const ref=tracked?merges[0]:'refs/heads/'+branch;
    const mirror=get('remote.'+name+'.mirror').at(-1);
    const target=ref.startsWith('refs/heads/') && plain(ref) && (!tracked || merges.length===1)?ref.slice(11):'';
    const blocked=!target || (mirror!==undefined && !/^(?:false|no|off|0)$/i.test(mirror));
    return {name,target,tracked,blocked,setup:!upstream && !merges.length};
  });
}
async function counts(git,state) {
  if (!state.head || !state.branch || !state.remotes.length || state.remotes.length>12) return;
  // Pas de fetch lors de la consultation. Ces chiffres datent du dernier échange.
  await Promise.all(state.remotes.map(async r=>{
    if (r.blocked) return;
    try {
      const ref='refs/remotes/'+r.name+'/'+r.target;
      const out=await git(['rev-list','--left-right','--count',state.head+'...'+ref,'--']);
      const match=/^(\d+)\s+(\d+)$/.exec(out.trim());
      if (match) {
        r.ahead=Number(match[1]);r.behind=Number(match[2]);
        if (r.ahead && r.behind) r.tip=(await git(['rev-parse','--verify',ref+'^{commit}'])).trim();
      }
    } catch { /* Premier envoi ou référence de suivi absente. */ }
  }));
}
function destination(raw) {
  const url=raw.replace(/\r?\n$/,'');
  if (!plain(url) || url.length>2048 || url!==url.trim()) reject('gitRemote');
  if (path.isAbsolute(url) && !/^[\\/]{2}/.test(url)) return url;
  if (/^(https|ssh|file):\/\//i.test(url)) {
    try {
      const u=new URL(url);
      if (u.protocol==='file:' && u.host || url.includes('\\')) reject('gitRemote');
      return u.protocol+'//'+u.host+u.pathname;
    } catch {reject('gitRemote');}
  }
  // Forme SSH de type git@serveur:groupe/projet.git.
  const scp=/^(?:[^@\s/:]+@)?([a-z0-9_.-]+):([^:/][^?#]*)$/i.exec(url);
  if (scp && !scp[1].startsWith('-')) return scp[1]+':'+scp[2];
  reject('gitRemote');
}
// Seule l'association initiale à origin accepte une adresse saisie.
// Les transferts suivants utilisent exclusivement la configuration relue par Git.
function link(address) {
  if (typeof address!=='string' || address.length>1024 || !plain(address) ||
      !/^(?:(?:https:\/\/|ssh:\/\/(?:git@)?)[a-zA-Z0-9][a-zA-Z0-9.-]*(?::\d{1,5})?\/|git@[a-zA-Z0-9][a-zA-Z0-9.-]*:)(?:[\p{L}\p{N}_.~+/-]|%20)+$/u.test(address) ||
      /(?:^|\/)\.{1,2}(?:\/|$)/.test(address)) reject('gitAddress');
  if (!address.startsWith('git@')) {
    try {new URL(address);} catch {reject('gitAddress');}
  }
  return {args:['remote','add','origin',address],
    detail:'Relier ce projet au dépôt origin ?\n\n'+address+'\n\nL’adresse sera enregistrée dans la configuration Git de ce projet. Aucun transfert ne sera lancé.'};
}
async function prepare(git,state,type,index) {
  const r=state.remotes[index],push=type==='push';
  if (!Number.isInteger(index) || !r) reject('invalid');
  if (!state.head || !state.branch || !state.branches.includes(state.branch) || !plain(state.branch)) reject('gitBranch');
  if (r.blocked) reject('gitRemote');
  if (!push && state.files.length) reject('gitPullDirty');
  const src='refs/heads/'+state.branch,ref='refs/heads/'+r.target;
  const local='refs/remotes/'+r.name+'/'+r.target;
  try {
    await git(['check-ref-format',ref]);
    await git(['check-ref-format',local]);
  } catch {reject('gitRemote');}
  if ((await git(['symbolic-ref','-q',local],[0,1])).trim()) reject('gitRemote');
  const url=await git(['remote','get-url',...(push?['--push']:[]),'--all',r.name]);
  const address=destination(url);
  const pair=r.name+'/'+r.target;
  const detail=(push?'Publier les commits de '+state.branch+' vers '+pair+' ?':
    'Récupérer '+pair+' dans '+state.branch+' ?')+'\n\n'+address+'\n\n'+
    (push?'Tous les commits de la branche jusqu’à '+state.head.slice(0,12)+' seront publiés. Les modifications non validées restent locales.'+
      (r.setup?'\nCette branche suivra '+pair+'.':''):
      'Les fichiers du projet seront mis à jour uniquement si Git peut avancer sans fusionner les historiques.');
  const args=push?
    ['push','--porcelain','--no-force','--no-follow-tags','--recurse-submodules=no',...(r.setup?['--set-upstream']:[]),
      '--',r.name,src+':'+ref]:
    ['fetch','--no-tags','--no-prune','--no-prune-tags','--no-recurse-submodules','--no-write-fetch-head','--refmap=',
      '--',r.name,ref+':'+local];
  return {args,detail,local};
}
async function advance(git,local) {
  const id=(await git(['rev-parse','--verify',local+'^{commit}'])).trim();
  if (!/^[0-9a-f]{40,64}$/.test(id)) reject('gitRemote');
  await git(['merge','--ff-only','--no-autostash','--no-overwrite-ignore','--no-edit','--',id]);
}
module.exports={config,list,counts,prepare,advance,link};
