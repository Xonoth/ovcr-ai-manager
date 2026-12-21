// Rendu commun au fil, aux comparaisons et aux comptes rendus.
// Marked sert uniquement de lexer. Même le HTML est inséré comme texte.
(function () {
  'use strict';
  function el(tag,cls,text) {
    const node=document.createElement(tag);
    if (cls) node.className=cls;
    if (text!==undefined) node.textContent=text;
    return node;
  }

  function paint(parent,parts) {
    for (const part of parts) {
      if (typeof part==='string') parent.append(part);
      else {
        const span=el('span','token '+part.type);
        if (Array.isArray(part.content)) paint(span,part.content);
        else span.textContent=part.content;
        parent.append(span);
      }
    }
  }

  // Un seul travail à la fois. Un ancien profil ou un extrait déjà modifié
  // ne doit ni retarder le nouveau fil ni recevoir une coloration périmée.
  const queue=new Map();
  let worker,busy=false;
  function highlightNext() {
    if (busy) return;
    for (const [code,job] of queue) {
      queue.delete(code);
      if (!code.isConnected) continue;
      busy=true;
      const timer=setTimeout(abort,2000);
      function end() {
        clearTimeout(timer);
        // Le worker peut rester inactif longtemps après un changement de profil.
        // Libérer sa référence au dernier bloc et au fil qui le contient.
        if (worker) worker.onmessage=worker.onerror=null;
        busy=false;
        queueMicrotask(highlightNext);
      }
      function abort() {
        worker?.terminate();
        worker=null;
        end();
      }
      try {
        worker??=new Worker('renderer/chat-highlight.js');
        worker.onerror=abort;
        worker.onmessage=({data})=>{
          if (data && code.isConnected && code.textContent===job.text) {
            const colored=document.createDocumentFragment();
            paint(colored,data);
            if (colored.textContent===job.text) code.replaceChildren(colored);
          }
          end();
        };
        worker.postMessage(job);
      } catch { abort(); }
      return;
    }
  }

  function create(copyButton) {
    const live=new WeakMap();
    function codeBlock(token,old) {
      const language=(token.lang||'').trim().split(/\s+/,1)[0].slice(0,40);
      let card=old;
      if (!card || card.dataset.language!==language) {
        card=el('div','chat-code');
        card.dataset.language=language;
        const bar=el('div','chat-code-bar');
        const pre=el('pre'),code=el('code');
        const wrap=el('button','chat-wrap','Retour à la ligne');
        wrap.type='button';
        wrap.setAttribute('aria-pressed','false');
        wrap.onclick=()=>wrap.setAttribute('aria-pressed',String(card.classList.toggle('is-wrapped')));
        const copy=copyButton(()=>code.textContent);
        copy.title='Copier le code';
        copy.setAttribute('aria-label',copy.title);
        bar.append(el('span','',language||'Code'),wrap,copy);
        pre.append(code);
        card.append(bar,pre);
      }
      const code=card.querySelector('code');
      if (code.textContent!==token.text) {
        code.textContent=token.text;
        if (language && token.text.length<=16000) {
          queue.set(code,{language:language.toLowerCase(),text:token.text});
          queueMicrotask(highlightNext);
        }
      }
      return card;
    }

    function link(parent,token) {
      // Aucun chargement de ressource distante ou de fichier local.
      let url;
      try { url=new URL(token.href); } catch { /* Chemin relatif. */ }
      const path=/^[a-z]:[\\/]/i.test(token.href) || (!url && /^(?:[./\\]|[\w-]+[./\\])/.test(token.href));
      if (!path && (!url || !['https:','http:'].includes(url.protocol))) {
        parent.append(token.raw);
        return;
      }
      const label=el(path?'code':'span','chat-link');
      if (token.text) inline(label,token.tokens);
      else label.textContent=path ? token.href : url.hostname;
      const copy=copyButton(token.href,path?'Copier le chemin':'Copier le lien');
      copy.title=token.href;
      copy.setAttribute('aria-label',path?'Copier le chemin de '+label.textContent:'Copier le lien vers '+url.hostname);
      parent.append(label,copy);
    }

    function inline(parent,tokens) {
      for (const t of tokens) {
        switch (t.type) {
          case 'strong': case 'em': case 'del': {
            const node=el(t.type);
            inline(node,t.tokens);
            parent.append(node);
            break;
          }
          case 'br': parent.append(el('br')); break;
          case 'codespan': parent.append(el('code','',t.text)); break;
          case 'link': case 'image': link(parent,t); break;
          case 'checkbox': break; // La case est dessinée par l'élément de liste.
          default: parent.append(t.text??t.raw);
        }
      }
      return parent;
    }

    function table(token) {
      const scroller=el('div','chat-table'),grid=el('table');
      function row(cells,header=false) {
        const tr=el('tr');
        for (const cell of cells) {
          const td=el(header?'th':'td');
          if (header) td.scope='col';
          if (cell.align) td.style.textAlign=cell.align;
          tr.append(inline(td,cell.tokens));
        }
        return tr;
      }
      grid.createTHead().append(row(token.header,true));
      const body=grid.createTBody();
      for (const cells of token.rows) body.append(row(cells));
      scroller.append(grid);
      return scroller;
    }

    function list(token) {
      const node=el(token.ordered?'ol':'ul');
      if (token.ordered) node.start=token.start;
      for (const item of token.items) {
        const li=el('li');
        if (item.task) {
          li.className='chat-task';
          const box=el('input');
          box.type='checkbox';
          box.checked=!!item.checked;
          box.disabled=true;
          li.append(box);
        }
        children(li,item.tokens);
        node.append(li);
      }
      return node;
    }

    function block(t,old) {
      switch (t.type) {
        case 'heading': return inline(el('h'+t.depth,'chat-heading'),t.tokens);
        case 'list': return list(t);
        case 'blockquote': return children(el('blockquote'),t.tokens);
        case 'hr': return el('hr');
        case 'table': return table(t);
        case 'code': return codeBlock(t,old);
        case 'continuation': return inline(el('div','chat-line chat-continuation'),t.tokens);
        case 'paragraph': return inline(el('div','chat-line'),t.tokens);
        case 'text': if (t.tokens) return inline(el('div','chat-line'),t.tokens); break;
      }
      return el('div','chat-literal',t.raw);
    }
    function children(parent,tokens) {
      for (const t of tokens) {
        if (!['space','def','checkbox'].includes(t.type)) parent.append(block(t));
      }
      return parent;
    }

    // Les mises à jour contiennent toute la réponse. Conserver les lignes
    // identiques et les commandes des blocs en cours de rédaction.
    function* pieces(tokens) {
      for (const token of tokens) {
        if (token.type==='space'||token.type==='def') continue;
        if (token.type!=='paragraph') { yield token; continue; }
        let line={type:'paragraph',tokens:[],raw:''};
        for (const t of token.tokens) {
          if (t.type==='br') {
            yield line;
            line={type:'continuation',tokens:[],raw:''};
          } else {
            line.tokens.push(t);
            line.raw+=t.raw;
          }
        }
        yield line;
      }
    }

    return function markdown(target,text,streaming=false) {
      target.classList.add('chat-markdown');
      // Le lexer complète chaque rangée d'un tableau jusqu'à la largeur de
      // l'en-tête. Borner également cette expansion avant de créer les cellules.
      const lines=text.length<=80000 && text.split('\n',2501);
      if (lines && lines.length<=2500 && !lines.some(line=>line.length>=129 && line.split('|',130).length===130)) {
        try {
          const tokens=window.marked.lexer(text,{gfm:true,breaks:true});
          const links=JSON.stringify(tokens.links);
          target.classList.remove('chat-plain');
          let cursor=target.firstChild;
          const tail=document.createDocumentFragment();
          for (const t of pieces(tokens)) {
            const prev=live.get(cursor);
            if (prev?.type===t.type && prev.raw===t.raw && prev.links===links) {
              cursor=cursor.nextSibling;
              continue;
            }
            const node=block(t,prev?.type===t.type ? cursor : null);
            if (streaming) live.set(node,{type:t.type,raw:t.raw,links});
            if (cursor) {
              if (node!==cursor) cursor.replaceWith(node);
              cursor=node.nextSibling;
            } else tail.append(node);
          }
          while (cursor) {
            const next=cursor.nextSibling;
            cursor.remove();
            cursor=next;
          }
          target.append(tail);
          return;
        } catch { /* Le texte original reste lisible même si le format est invalide. */ }
      }
      target.classList.add('chat-plain');
      target.textContent=text;
    };
  }
  OVCR.chatMarkdown={create};
})();
