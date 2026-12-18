// Étendue des checkpoints. Un fichier que l'on ne peut pas enregistrer est
// suivi par sa taille et sa date : son changement est signalé, jamais ignoré.
// Il ne prive pas le reste du projet de point de restauration.
const fs=require('node:fs/promises');
const path=require('node:path');
const {isUtf8}=require('node:buffer');
const {goodPath}=require('./code-duo');
const MB=1024*1024;
const limits={file:512*1024,lines:20000,snapshot:32*MB,files:20000,folder:2000,depth:64};

// Dépendances, caches et fichiers de travail. Ni lus, ni comparés.
const never=/^(?:\.git|\.hg|\.svn|node_modules|bower_components|\.venv|venv|__pycache__|\.cache|\.next|\.nuxt|\.svelte-kit|\.turbo|\.parcel-cache|\.gradle|\.vs|\.idea|\.pytest_cache|\.mypy_cache|\.ruff_cache|\.tox|\.terraform|\.yarn|\.pnpm-store|coverage|AI-(?:Duo|Agents)-.*|\.DS_Store|Thumbs\.db|desktop\.ini|\.(?:duo|ovcr)-.*\.tmp)$/i;
const generated=/^(?:dist|build|target)$/i;
const built=/\.(?:min\.(?:js|css)|map)$/i;
const binary=/\.(?:png|jpe?g|gif|webp|ico|bmp|tiff?|psd|avif|exr|hdr|dds|tga|blend\d*|fbx|glb|stl|usd[cz]|abc|pdf|zip|7z|rar|gz|tar|jar|mp[34]|m4a|wav|ogg|flac|mov|avi|mkv|webm|woff2?|ttf|otf|eot|exe|dll|so|dylib|node|wasm|class|pyc|o|lib|pdb|sqlite3?|db|dat|bin)$/i;
// Les versions sont chiffrées sur ce PC, mais une clé n'a rien à y faire.
const source=/\.(?:[cm]?[jt]sx?|css|s[ac]ss|less|styl|html?|vue|svelte|astro|py|rb|go|rs|java|kts?|cs|fs|vb|cpp|cc|c|hpp|h|php|swift|dart|luau?|sql|gd|ex|exs)$/i;
const keyFile=/^(?:id_(?:rsa|ed25519|ecdsa|dsa).*|\.envrc|\.git-credentials|\.htpasswd|\.dockercfg|\.docker|\.kube|.*\.(?:key|crt|kdbx|keystore|jks|ppk))$/i;
const unsafe=/[\\/:*?"<>|\x00-\x1f\u202a-\u202e\u2066-\u2069]|[. ]$|^(?:con|nul|prn|aux|com[0-9]|lpt[0-9])(?:\.|$)/i;
const privateFolder=/^(?:secrets?|credentials?|passwords?)$/i;
const privateFile=/^(?:secrets?|credentials?|auth|tokens?|passwords?)(?:\.|$)/i;
// Sans ces fichiers, un point ne décrit pas tout le texte modifié.
const blocking=new Set(['size','budget','unreadable','limit']);

function reason(name) {
  const parts=name.split('/'),file=parts.at(-1);
  if (parts.some(p=>generated.test(p))) return 'generated';
  if (parts.some(p=>keyFile.test(p)) || !source.test(file) &&
    (privateFile.test(file) || parts.slice(0,-1).some(p=>privateFolder.test(p)))) return 'protected';
  if (!goodPath(name)) return parts.some(p=>unsafe.test(p))?'name':'protected';
  if (built.test(file)) return 'generated';
  if (binary.test(file)) return 'binary';
}
const restorable=name=>typeof name==='string' && name.length<=480 && !name.split('/').some(p=>never.test(p)) && !reason(name);

function content(bytes) {
  if (!bytes) return 'size';
  if (bytes.includes(0) || !isUtf8(bytes)) return 'binary';
  if (bytes.length>limits.file) return 'size';
  let count=0;
  for (let i=bytes.indexOf(10);i!==-1;i=bytes.indexOf(10,i+1)) if (++count>limits.lines) return 'size';
}

async function head(file) {
  const handle=await fs.open(file,'r');
  try {
    const {bytesRead,buffer}=await handle.read(Buffer.alloc(8192),0,8192,0);
    return buffer.subarray(0,bytesRead);
  } finally {await handle.close();}
}

// Inventaire sans lecture du contenu, hors identification des gros fichiers.
async function list(dir) {
  const files=new Map(),ignored=new Set(),casing=new Set();
  let limited=false;
  async function inspect(name,entry) {
    const target=path.join(dir,name);
    const info=await fs.lstat(target).catch(e=>e.code==='ENOENT'?null:{unreadable:true});
    if (!info) return;
    if (info.unreadable) return {key:'?',why:'unreadable',size:0};
    const item={key:info.size+':'+info.mtimeMs,size:info.size,why:reason(name)};
    if (entry.isSymbolicLink() || info.isSymbolicLink() || !info.isFile() || info.nlink!==1) item.why='link';
    else if (!item.why && info.size>limits.file) {
      const start=await head(target).catch(()=>null);
      item.why=!start?'unreadable':start.includes(0)?'binary':'size';
    }
    return item;
  }
  async function visit(sub,depth,local) {
    const current=path.join(dir,sub);
    let entries;
    try {
      // Un dossier remplacé par une jonction pendant le parcours mènerait hors du projet.
      const info=await fs.lstat(current);
      if (!info.isDirectory() || info.isSymbolicLink() || path.relative(current,await fs.realpath(current))) throw Error('link');
      entries=await fs.readdir(current,{withFileTypes:true});
    } catch (e) {
      if (!sub) throw e;
      if (e.code!=='ENOENT') files.set(sub+'/',{key:'?',why:e.message==='link'?'link':'unreadable',size:0});
      return;
    }
    entries.sort((a,b)=>a.name<b.name?-1:1);
    const plain=[],folders=[];
    for (const entry of entries) {
      const name=sub?sub+'/'+entry.name:entry.name;
      if (never.test(entry.name)) ignored.add(name);
      else if (entry.isDirectory()) folders.push([name,entry]);
      else plain.push([name,entry]);
    }
    for (let i=0;i<plain.length;i+=64) {
      const batch=plain.slice(i,i+64);
      const items=await Promise.all(batch.map(([name,entry])=>inspect(name,entry)));
      for (let k=0;k<items.length;k++) {
        const item=items[k],name=batch[k][0];
        if (!item) continue;
        if (files.size>=limits.files) {limited=true;return;}
        if (local && ++local.count>limits.folder) {local.over=true;return;}
        if (casing.has(name.toLowerCase()) && !item.why) item.why='name';
        casing.add(name.toLowerCase());
        files.set(name,item);
      }
    }
    for (const [name,entry] of folders) {
      if (limited || local?.over) return;
      if (depth>=limits.depth || name.length>480) {ignored.add(name);continue;}
      // Une sortie de compilation ou un dossier privé volumineux n'épuise pas
      // l'inventaire du code. Au-delà du plafond, le dossier n'est pas suivi.
      const aside=!local && (generated.test(entry.name) || !goodPath(name));
      const counter=aside?{count:0}:local;
      await visit(name,depth+1,counter);
      if (aside && counter.over) {
        for (const inner of [...files.keys(),...ignored]) if (inner.startsWith(name+'/')) {files.delete(inner);ignored.delete(inner);}
        ignored.add(name);
      }
    }
  }
  await visit('',0);
  return {files,ignored,limited};
}

// Les petits fichiers d'abord : le code passe avant les jeux de données.
function plan(files) {
  const picked=[];
  let total=0;
  for (const [name,item] of [...files].filter(([,f])=>!f.why).sort((a,b)=>a[1].size-b[1].size)) {
    if (total+item.size>limits.snapshot) item.why='budget';
    else {total+=item.size;picked.push(name);}
  }
  return picked;
}

const plural=(n,one,many)=>n+' '+(n>1?many:one);
const words={binary:['image ou binaire','images ou binaires'],protected:['fichier protégé','fichiers protégés'],
  size:['texte trop volumineux','textes trop volumineux'],budget:['texte au-delà de 32 Mio au total','textes au-delà de 32 Mio au total'],
  link:['lien','liens'],name:['nom non pris en charge','noms non pris en charge'],unreadable:['élément illisible','éléments illisibles'],
  generated:['fichier généré','fichiers générés']};

// Ce que l'utilisateur doit savoir avant d'autoriser l'écriture.
async function coverage(dir) {
  const {files,ignored,limited}=await list(dir);
  const saved=plan(files).length,groups=new Map(),hard=[];
  for (const [name,{why}] of files) {
    if (!why) continue;
    if (!groups.has(why)) groups.set(why,[]);
    groups.get(why).push(name);
    if (blocking.has(why)) hard.push(name);
  }
  const lines=[(limited?'Attention, plus de '+limits.files+' fichiers. Le checkpoint sera incomplet · ':'Checkpoint · ')+
    plural(saved,'fichier texte restaurable','fichiers texte restaurables')+'.'];
  // Les plus importants en premier, avec des noms pour situer le risque.
  const order=['unreadable','budget','size','link','name','protected','binary','generated'].filter(why=>groups.has(why));
  if (order.length) {
    lines.push('Signalés mais non restaurables s’ils changent · '+order.map(why=>{
      const names=groups.get(why);
      return plural(names.length,...words[why])+' ('+names.slice(0,2).join(', ')+(names.length>2?'…':'')+')';
    }).join(', ')+'. Faites une copie de ceux qui comptent.');
  }
  if (ignored.size) lines.push('Non suivis · '+[...ignored].slice(0,4).join(', ')+(ignored.size>4?'…':'')+'.');
  // Un accord déjà donné ne vaut plus si une partie du texte sort du point.
  return {saved,limited,text:lines.join('\n'),risk:(limited?'limit\n':'')+hard.sort().join('\n')};
}
module.exports={list,plan,content,reason,restorable,blocking,coverage,limits};
