// Les chemins et les versions sont relus dans l'index. Le renderer renvoie
// l'indice du fichier et l'empreinte de la copie de travail affichée.
const {isUtf8}=require('node:buffer');
const {createHash}=require('node:crypto');
const {checked,replace}=require('./code-duo');
const limit=512*1024;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
function reject(code) {throw Object.assign(new Error(code),{gitError:code});}
const regular=/^100(?:644|755)$/;
const isId=id=>/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(id);
function mark(files) {
  let total=0;
  for (const f of files) {
    if (!/^(?:DD|AU|UD|UA|DU|AA|UU)$/.test(f.x+f.y)) continue;
    f.conflict=true;
    total++;
  }
  return total;
}
async function start(git,state,action) {
  const {index,type}=action;
  if (!Number.isInteger(index) || !state.branch || !state.head) reject('gitBranch');
  if (state.files.length) reject('gitMergeDirty');
  const distant=type==='mergeRemote';
  const r=state.remotes[index],branch=state.branches[index];
  if (distant?(!r || r.blocked):(!branch || branch===state.branch)) reject('invalid');
  const name=distant?r.name+'/'+r.target:branch;
  const ref=(distant?'refs/remotes/':'refs/heads/')+name;
  const id=(await git(['rev-parse','--verify',ref+'^{commit}'])).trim();
  if (!isId(id) || distant && action.tip!==id) reject('gitChanged');
  return {
    args:['merge','--no-ff','--no-commit','--no-autostash','--no-overwrite-ignore','--no-rerere-autoupdate','--no-edit','--',id],
    detail:'Fusionner '+name+' dans '+state.branch+' ?\n\n'+
      (distant?'Dernière version récupérée de ':'Branche locale ')+name+' · '+id.slice(0,12)+
      '\nGit mettra à jour les fichiers et l’index. Vous pourrez résoudre les conflits et vérifier le résultat avant de créer le commit. Aucun envoi distant.'
  };
}
async function copy(dir,name) {
  return checked(dir,name).catch(()=>reject('gitConflictFile'));
}
async function read(dir,git,state,index) {
  const f=state.files[index];
  if (!Number.isInteger(index) || !f?.conflict) reject('invalid');
  const file=await copy(dir,f.name);
  const items=await git(['ls-files','--unmerged','-z','--',f.name]);
  const stages={};
  for (const row of items.split('\0').filter(Boolean)) {
    const [meta,name]=row.split('\t');
    const [mode,id,stage]=meta.split(' ');
    if (name!==f.name || !regular.test(mode) || !isId(id) || !/^[123]$/.test(stage)) reject('gitConflictFile');
    stages[stage]={id,mode};
  }
  if (!stages[2] && !stages[3]) reject('gitConflictFile');
  const attr=(await git(['check-attr','-z','conflict-marker-size','--',f.name])).split('\0')[2];
  const size=Number(attr)>0?Number(attr):7;
  if (!Number.isInteger(size) || size>100) reject('gitConflictFile');
  const stamp=hash(JSON.stringify([state.token,items,file?.hash,file?.mode,size]));
  return {file,name:f.name,stages,stamp,size};
}
function text(bytes) {
  if (!bytes) return null;
  if (bytes.length>limit || bytes.includes(0) || !isUtf8(bytes)) return false;
  return bytes.toString('utf8');
}
async function inspect(dir,git,state,index) {
  const {name,stages,file,stamp,size}=await read(dir,git,state,index);
  const blob=async stage=>{
    if (!stage) return null;
    if (Number(await git(['cat-file','-s',stage.id]))>limit) return false;
    return text(await git(['cat-file','blob',stage.id]));
  };
  const [ours,theirs,base]=await Promise.all([blob(stages[2]),blob(stages[3]),blob(stages[1])]);
  const working=text(file?.bytes);
  const binary=[ours,theirs,working].includes(false);
  return {ok:true,name,stamp,size,binary,oursMissing:!stages[2],theirsMissing:!stages[3],
    ...(!binary?{ours,theirs,working,base:base===false?null:base}:{})};
}
function marker(value,size) {
  return new RegExp('^(?:<{'+size+'}|>{'+size+'}|[|]{'+size+'}|={'+size+'})(?:[ \\t]|\\r?$)','m').test(value);
}
async function resolution(dir,git,state,action) {
  const data=await read(dir,git,state,action.index);
  const {file,name,stages,stamp,size}=data;
  if (stamp!==action.stamp) reject('gitChanged');
  const {choice,value}=action;
  const remove=choice==='delete',pick=choice==='ours' || choice==='theirs';
  if (remove) {
    if (stages[2] && stages[3]) reject('invalid');
  } else if (pick) {
    if (!stages[choice==='ours'?2:3]) reject('invalid');
  } else {
    if (choice!=='edit' || typeof value!=='string' || value.includes('\0') || Buffer.byteLength(value)>limit ||
        text(file?.bytes)===false) reject('invalid');
    if (marker(value,size)) reject('gitMarkers');
  }
  const label=remove?'Supprimer le fichier':pick?(choice==='ours'?'Garder la version actuelle':'Garder la version entrante'):
    value?'Enregistrer le résultat':'Enregistrer un fichier vide';
  return {detail:label+' et marquer le conflit comme résolu ?\n\n'+name+
    '\n\nLe résultat sera placé dans l’index. Le commit restera à confirmer.',
    async apply() {
      const now=await read(dir,git,state,action.index);
      if (now.stamp!==stamp) reject('gitChanged');
      let expected;
      if (pick) {
        await git(['checkout',choice==='ours'?'--ours':'--theirs','--',name]);
        const written=await copy(dir,name);
        if (!written) reject('gitChanged');
        expected=written.hash;
      } else {
        const original=text(file?.bytes) || '';
        const crlf=original.includes('\r\n') && !/(^|[^\r])\n/.test(original);
        const bytes=remove?null:Buffer.from(value.replace(/\r\n?/g,'\n').replace(/\n/g,crlf?'\r\n':'\n'));
        if (bytes && bytes.length>limit) reject('gitLimit');
        const mode=file?.mode || ((stages[2] || stages[3]).mode==='100755'?0o755:0o644);
        if (file || bytes) await replace(dir,name,bytes?{bytes,mode}:null,file?.hash).catch(()=>reject('gitChanged'));
        expected=bytes?hash(bytes):undefined;
      }
      try {
        const written=await copy(dir,name);
        if (written?.hash!==expected) reject('gitChanged');
        const actual=text(written?.bytes);
        if (actual && marker(actual,size)) reject('gitMarkers');
        await git(['add','-A','--',name]);
      } catch (e) {
        // Ne pas écraser une modification externe survenue pendant l’indexation.
        if (file || expected) await replace(dir,name,file,expected).catch(()=>reject('gitChanged'));
        throw e;
      }
    }};
}
module.exports={mark,start,inspect,resolution,marker};
