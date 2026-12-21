// Le contenu du DOM peut être en avance sur la surface que capture Electron.
// Attendre le dessin du fil demandé et écarter une capture traversant une navigation.
async function captureChat({win,js,waitFor},profile,turn,full=false) {
  const ready='!codeSpace.hasAttribute("aria-busy") && !chatFeed.hasAttribute("aria-busy")'+
    ' && !codeChat.hidden && !codeChat.classList.contains("is-switching") && !document.hidden'+
    ' && codeProfiles.querySelector("[data-profile][aria-pressed=true]")?.dataset.profile==='+JSON.stringify(profile)+
    ' && (chatFeed.lastElementChild?.dataset.turn||null)==='+JSON.stringify(turn);
  return waitFor(async()=>{
    const box=await js('(()=>{if(!('+ready+'))return null;const b=chatScroll.getBoundingClientRect();'+
      'return {x:Math.ceil(b.left),y:Math.ceil(b.top),width:Math.floor(b.width)-1,height:Math.floor(b.height)-1}})()');
    if (!box || !win.isVisible() || win.isMinimized()) return;
    const image=await win.webContents.capturePage(full?undefined:box);
    if (!image.isEmpty() && await js(ready)) return image;
  },8000,'image du profil et du tour sélectionnés');
}
module.exports={captureChat};
