// Les branches sont locales et dédiées à la session. Pas de checkout :
// le même scan contrôlé alimente les copies simples et les arbres Git.
const fs=require('node:fs/promises');
const path=require('node:path');
const {client,executable}=require('./project-git');
function create({original,container,...dirs},overlap) {
  const created=[];
  let git,head;
  async function prepare(id,keys,excluded) {
    try {
      const exe=await executable(original,overlap);
      const run=dir=>{
        const cmd=client(exe,dir);
        return args=>cmd(['-c','core.hooksPath='+path.join(container,'.hooks-disabled'),...args]);
      };
      git=run(original);
      const root=(await git(['rev-parse','--show-toplevel'])).trimEnd();
      if (!root || path.relative(original,root)) throw new Error();
      head=(await git(['rev-parse','--verify','HEAD^{commit}'])).trim();
      if (!/^[\da-f]{40,64}$/.test(head) || (await git(['ls-files','-u'])).length) throw new Error();
      const tracked=(await git(['ls-tree','-r','--name-only','-z',head])).split('\0').filter(Boolean);
      const hidden=tracked.filter(name=>name.split('/').some(part=>excluded.test(part)));
      for (const key of keys) {
        const dir=dirs[key],branch='codex/ai-'+id.slice(0,12)+'-'+key;
        if (path.dirname(dir)!==container) throw new Error();
        await git(['worktree','add','--no-checkout','-b',branch,dir,head]);
        created.push({dir,branch});
        // L'index de la branche suit le commit, y compris si le projet
        // comporte des changements locaux non enregistrés dans Git.
        const local=run(dir);
        await local(['read-tree',head]);
        // Les fichiers exclus du scan ne doivent pas apparaître comme
        // des suppressions dans l'index propre au nouvel arbre.
        for (let i=0;i<hidden.length;i+=20) await local(['update-index','--skip-worktree','--',...hidden.slice(i,i+20)]);
      }
    } catch {throw Object.assign(new Error('worktree'),{duoError:'duoWorktree'});}
  }
  async function cancel() {
    // Réservé à la préparation interrompue, avant de lancer un agent.
    let ok=true;
    for (const {dir,branch} of created.reverse()) {
      try {
        if (path.dirname(dir)!==container || path.relative(dir,await fs.realpath(dir))) throw new Error();
        await git(['worktree','remove','--force',dir]);
        await git(['update-ref','-d','refs/heads/'+branch,head]);
      } catch {ok=false;}
    }
    return ok;
  }
  return {prepare,cancel};
}
module.exports={create};
