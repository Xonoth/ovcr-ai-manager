// Diff de lignes pour la fenêtre de comparaison. Le travail est borné même
// si un fichier généré contient des milliers de lignes identiques.
const split = text => text?.match(/[^\n]*\n|[^\n]+$/g) || [];
function diffLines(before,after,segments) {
  const a=split(before), b=split(after), changes=[];
  let budget=1800000, added=0,removed=0;
  const row=(kind,x,y)=>{
    if (kind==='+') added++;
    if (kind==='-') removed++;
    changes.push({kind,left:kind==='+'?null:x+1,right:kind==='-'?null:y+1,
      text:(kind==='+'?b[y]:a[x]).replace(/\r?\n$/,'')});
  };
  function unique(lines,start,end) {
    const found=new Map();
    for (let i=start;i<end;i++) found.set(lines[i],found.has(lines[i])?-1:i);
    return found;
  }
  // Ancrer les lignes uniques communes dans leur ordre d'apparition.
  function anchors(i,m,j,n) {
    const left=unique(a,i,m), right=unique(b,j,n), best=[];
    for (const [line,x] of left) {
      const y=right.get(line);
      if (x<0 || y===undefined || y<0) continue;
      let lo=0,hi=best.length;
      while (lo<hi) {
        const mid=(lo+hi)>>1;
        if (best[mid].y<y) lo=mid+1;
        else hi=mid;
      }
      best[lo]={x,y,prev:best[lo-1]};
    }
    const result=[];
    for (let p=best.at(-1);p;p=p.prev) result.push(p);
    return result.reverse();
  }
  function section(i,m,j,n,depth) {
    while (i<m && j<n && a[i]===b[j]) row(' ',i++,j++);
    let suffix=0;
    while (i<m && j<n && a[m-1]===b[n-1]) {m--;n--;suffix++;}
    const size=(m-i+1)*(n-j+1);
    if (i<m && j<n && size<=budget) {
      budget-=size;
      const width=n-j+1, start=i, offset=j, scores=new Uint32Array(size);
      const at=(x,y)=>(x-start)*width+y-offset;
      for (let x=m-1;x>=i;x--) for (let y=n-1;y>=j;y--) {
        const k=at(x,y);
        scores[k]=a[x]===b[y]?1+scores[k+width+1]:Math.max(scores[k+width],scores[k+1]);
      }
      while (i<m && j<n) {
        if (a[i]===b[j]) row(' ',i++,j++);
        else if (scores[at(i+1,j)]>=scores[at(i,j+1)]) row('-',i++,j);
        else row('+',i,j++);
      }
    } else if (i<m && j<n && depth<6) {
      for (const {x,y} of anchors(i,m,j,n)) {
        section(i,x,j,y,depth+1);
        row(' ',x,y);
        i=x+1;j=y+1;
      }
    }
    while (i<m) row('-',i++,j);
    while (j<n) row('+',i,j++);
    for (let k=0;k<suffix;k++) row(' ',m+k,n+k);
  }
  section(0,a.length,0,b.length,0);
  if (segments) {
    let left=0,right=0,from=0;
    for (let i=0;i<changes.length;) {
      if (changes[i].kind===' ') {left++;right++;i++;continue;}
      const start=left,next=right;
      while (i<changes.length && changes[i].kind!==' ') {
        const change=changes[i++];
        change.block=segments.length;
        if (change.kind==='-') left++;
        else right++;
      }
      segments.push({start,end:left,prefix:a.slice(from,start).join(''),before:a.slice(start,left).join(''),after:b.slice(next,right).join('')});
      from=left;
    }
    segments.push({suffix:a.slice(from).join('')});
  }
  const rows=[];
  for (let i=0;i<changes.length;) {
    if (changes[i].kind!==' ') {rows.push(changes[i++]);continue;}
    const start=i;
    while (changes[i]?.kind===' ') i++;
    const first=start===0 ? 0 : 3, last=i===changes.length ? 0 : 3;
    if (i-start<=first+last+1) rows.push(...changes.slice(start,i));
    else rows.push(...changes.slice(start,start+first),{kind:'gap',count:i-start-first-last},...changes.slice(i-last,i));
  }
  const format=text=>text==null?'Absent':!text?'Vide':(text.includes('\r\n')?'CRLF':'LF')+(text.endsWith('\n')?'':' · Sans saut final');
  return {added,removed,rows,before:format(before),after:format(after)};
}
module.exports={diffLines};
