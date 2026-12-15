// Le nom choisi par l'utilisateur ne sert qu'à l'affichage. Aucun chemin
// local ni argument du programme ne provient de la pièce jointe.
const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const MB=1024*1024;
function parse(uri,limit) {
  if (typeof uri!=='string' || uri.length>4*Math.ceil(limit/3)+32) return null;
  const match=uri.match(/^data:image\/(jpeg|png);base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!match) return null;
  const bytes=Buffer.from(match[2],'base64');
  if (bytes.length>limit || bytes.length<24 || bytes.toString('base64')!==match[2]) return null;
  if (match[1]==='png') {
    if (bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a' || bytes.toString('ascii',12,16)!=='IHDR' ||
        bytes.subarray(-8).toString('hex')!=='49454e44ae426082') return null;
    for (const pos of [16,20]) if (!bytes.readUInt32BE(pos) || bytes.readUInt32BE(pos)>2048) return null;
  } else if (bytes.readUIntBE(0,3)!==0xffd8ff || bytes.readUInt16BE(bytes.length-2)!==0xffd9) return null;
  return {type:'image/'+match[1],bytes};
}

function readImages(input=[]) {
  if (!Array.isArray(input) || input.length>4) return null;
  const images=[],labels=[];
  let total=0;
  for (const item of input) {
    if (typeof item?.name!=='string' || !item.name.trim() || item.name.length>96 ||
        /[\\/:*?"<>|\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(item.name)) return null;
    const image=parse(item.data,3*MB);
    if (!image || (total+=image.bytes.length)>8*MB) return null;
    const thumb=parse(item.thumb,24*1024);
    if (thumb?.type!=='image/jpeg') return null;
    images.push(image);
    labels.push({name:item.name,thumb:item.thumb});
  }
  return {images,labels};
}

// Les miniatures les plus récentes restent visibles. Ne pas saturer le chat.
function trimThumbnails(data,previews=2*MB) {
  const turns=data.threads.flatMap(t=>t.turns.filter(m=>m.images?.length || m.localRuns?.length));
  let remaining=MB;
  for (const m of turns.sort((a,b)=>b.at-a.at)) {
    for (const item of (m.localRuns || []).slice().reverse()) {
      if (!item.thumb) continue;
      if (item.thumb.length>previews) delete item.thumb;
      else previews-=item.thumb.length;
    }
    for (const image of m.images || []) {
      if (!image.thumb) continue;
      if (image.thumb.length>remaining) delete image.thumb;
      else remaining-=image.thumb.length;
    }
  }
}

function claudeInput({text,images}) {
  const content=images.map(({type,bytes})=>({type:'image',source:{
    type:'base64',media_type:type,data:bytes.toString('base64')
  }}));
  content.push({type:'text',text});
  return JSON.stringify({type:'user',message:{role:'user',content},parent_tool_use_id:null})+'\n';
}

// Les images et le schéma de réponse de Codex sont des fichiers temporaires
// privés au profil, hors du projet et de ses copies.
function codexFiles() {
  const paths=[];
  async function write(folder,suffix,bytes) {
    if (path.relative(folder,await fs.realpath(folder))) throw new Error('folder');
    const file=path.join(folder,'aim-chat-'+randomUUID()+suffix);
    const handle=await fs.open(file,'wx',0o600);
    paths.push(file);
    try {await handle.writeFile(bytes);}
    finally {await handle.close();}
    return file;
  }
  async function stage(folder,images) {
    const files=[];
    for (const {type,bytes} of images) files.push(await write(folder,type==='image/png'?'.png':'.jpg',bytes));
    return files;
  }
  function schema(folder,value) {
    return write(folder,'.schema.json',JSON.stringify(value));
  }
  async function clear() {
    await Promise.allSettled(paths.map(file=>fs.unlink(file)));
  }
  return {stage,schema,clear};
}
async function cleanLeftovers(folder) {
  for (const name of await fs.readdir(folder)) {
    if (/^aim-chat-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.(png|jpg|schema\.json)$/.test(name)) {
      await fs.unlink(path.join(folder,name)).catch(()=>{});
    }
  }
}

module.exports={readImages,trimThumbnails,claudeInput,codexFiles,cleanLeftovers};
