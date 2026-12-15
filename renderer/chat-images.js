(function () {
  'use strict';
  const $=id=>document.getElementById(id);
  const MB=1024*1024;
  const node=(tag,cls,text='')=>{
    const item=document.createElement(tag);
    item.className=cls;
    item.textContent=text;
    return item;
  };
  function picture(uri,name) {
    const img=node('img','');
    img.src=uri;
    img.alt=name;
    return img;
  }

  // Réencoder une image statique sur l'appareil, sans chemin ni métadonnées EXIF.
  function render(bitmap,size,thumbnail=false) {
    const ratio=Math.min(1,size/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*ratio));
    canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
    const ctx=canvas.getContext('2d');
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    if (!thumbnail) {
      const png=canvas.toDataURL('image/png');
      if (png.length<=4*MB+22) return png;
    }
    ctx.globalCompositeOperation='destination-over';
    ctx.fillStyle='white';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    return canvas.toDataURL('image/jpeg',thumbnail ? .72 : .91);
  }
  async function prepare(file) {
    if (!['image/png','image/jpeg','image/webp'].includes(file.type)) throw new Error('Choisissez une image PNG, JPEG ou WebP.');
    if (!file.size || file.size>20*MB) throw new Error('Chaque image doit peser au plus 20 Mio avant préparation.');
    const bitmap=await createImageBitmap(file).catch(()=>null);
    if (!bitmap) throw new Error('Impossible de lire cette image. Vérifiez le fichier.');
    try {
      const name=file.name.replace(/[\\/:*?"<>|\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,'_').trim().slice(0,96) || 'Capture';
      let data=render(bitmap,2048);
      if (data.length>4*MB+22) data=render(bitmap,1536);
      if (data.length>4*MB+22 || !data.startsWith('data:image/')) throw new Error('Image trop lourde. Recadrez-la avant de la joindre.');
      let thumb=render(bitmap,224,true);
      if (thumb.length>32768) thumb=render(bitmap,128,true);
      return {data,name,thumb};
    } finally { bitmap.close(); }
  }
  function history(question,items) {
    if (!items?.length) return;
    const strip=node('div','chat-pictures chat-sent-pictures');
    for (const {thumb,name} of items) {
      const card=node('div','chat-picture');
      if (thumb) card.append(picture(thumb,name));
      card.append(node('span','',name));
      card.title=name+(thumb?' · Miniature enregistrée':'');
      strip.append(card);
    }
    question.append(strip);
  }
  function init({notice,changed}) {
    const root=$('codeChat'),box=$('chatPrompt').closest('.chat-box'),strip=$('chatImages'),
      picker=$('chatImageInput'),button=$('chatImageAttach'),viewer=$('chatImageDialog');
    const drafts=new Map(),pending=new Set();
    let key,locked=true,picking;
    const current=()=>drafts.get(key) || [];
    const size=items=>items.reduce((sum,item)=>sum+item.data.length,0);
    const busy=()=>pending.has(key);
    function inspect(item) {
      $('chatImageTitle').textContent=item.name;
      $('chatImageView').replaceChildren(picture(item.data,item.name));
      viewer.showModal();
    }
    $('chatImageClose').onclick=()=>viewer.close();
    viewer.onclose=()=>{
      if (viewer.open) return;
      $('chatImageView').replaceChildren();
      $('chatImageTitle').textContent='';
    };
    function draw() {
      strip.replaceChildren();
      button.disabled=!key || locked || busy() || current().length>=4;
      strip.hidden=!busy() && !current().length;
      for (const item of current()) {
        const card=node('div','chat-picture');
        const preview=node('button','chat-picture-open');
        preview.title='Agrandir '+item.name;
        preview.append(picture(item.thumb,''),node('span','',item.name));
        preview.onclick=()=>inspect(item);
        const remove=node('button','chat-picture-remove','×');
        remove.title='Retirer '+item.name;
        remove.setAttribute('aria-label',remove.title);
        remove.disabled=locked || busy();
        remove.onclick=()=>{
          drafts.set(key,current().filter(x=>x!==item));
          if (!current().length) drafts.delete(key);
          draw();
          changed();
          $('chatPrompt').focus();
        };
        card.append(preview,remove);
        strip.append(card);
      }
      if (busy()) strip.append(node('small','','Préparation des images…'));
    }
    async function add(files) {
      if (!key || locked || busy() || !files.length) return;
      if (files.length+current().length>4) return notice('Vous pouvez joindre jusqu’à 4 images à ce message.');
      const owner=key;
      pending.add(owner);
      draw();
      changed();
      try {
        const next=[...current()];
        for (const file of files) {
          const item=await prepare(file);
          next.push(item);
          if (owner!==key || locked) return;
          if (size(next)>Math.floor(8*MB*4/3)) throw new Error('Réduisez les images ou envoyez-les en plusieurs messages. Limite de 8 Mio par envoi.');
        }
        let total=size(next);
        for (const [k,items] of drafts) if (k!==key) total+=size(items);
        if (total>40*MB) throw new Error('Retirez des images de vos autres brouillons pour libérer de la mémoire.');
        drafts.set(owner,next);
        notice();
        $('chatPrompt').focus();
      } catch (e) {
        if (key===owner) notice(e.message || 'Impossible de préparer cette image.');
      } finally {
        pending.delete(owner);
        if (key===owner) {draw();changed();}
      }
    }
    button.onclick=()=>{picking=key;picker.click();};
    picker.onchange=()=>{
      const files=Array.from(picker.files);
      picker.value='';
      if (picking===key) add(files);
      picking=null;
    };
    root.addEventListener('paste',event=>{
      const files=Array.from(event.clipboardData?.files || []).filter(file=>file.type.startsWith('image/'));
      if (!files.length || !box.contains(event.target)) return;
      event.preventDefault();
      add(files);
    });
    function hasFiles(e) {return e.dataTransfer?.types.includes('Files');}
    root.addEventListener('dragover',e=>{
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect=locked?'none':'copy';
      if (!locked) box.classList.add('receiving-images');
    });
    root.addEventListener('dragleave',e=>{
      if (!root.contains(e.relatedTarget)) box.classList.remove('receiving-images');
    });
    root.addEventListener('drop',e=>{
      box.classList.remove('receiving-images');
      if (!hasFiles(e)) return;
      e.preventDefault();
      add(Array.from(e.dataTransfer.files));
    });
    return {current,busy,reset(next,previous){
      if (next && previous && next!==previous && !drafts.has(next) && drafts.has(previous)) {
        drafts.set(next,drafts.get(previous));
        drafts.delete(previous);
      }
      if (next!==key && viewer.open) viewer.close();
      key=next;
      box.classList.remove('receiving-images');
      draw();
    },controls(disabled){
      if (locked===disabled) return;
      locked=disabled;
      draw();
    },clear(owner){
      drafts.delete(owner);
      if (owner===key) draw();
    }};
  }
  OVCR.chatImages={init,history};
})();
