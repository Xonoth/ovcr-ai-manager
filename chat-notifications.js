// Les toasts ne contiennent ni chemin, ni adresse du compte, ni données du chat.
const fs=require('node:fs/promises');
const path=require('node:path');
const appId=require('./package.json').build.appId;
const bodies={
  permission:'Une autorisation est demandée dans le chat.',
  complete:'Le travail est terminé. Consultez le résultat.',
  attention:'Le travail est en pause. Une décision est attendue.',
  error:'Le travail a rencontré une erreur. Consultez le chat.'
};
function create({app,Notification,shell,dialog,window,platform=process.platform}) {
  const marker=path.join(app.getPath('userData'),'code-alerts.enabled');
  const shortcut=path.join(app.getPath('appData'),'Microsoft','Windows','Start Menu','Programs','AI Manager - Espace Code.lnk');
  const native=platform==='win32';
  if (native) app.setAppUserModelId(appId);
  let enabled=false,failed=false,busy=false;
  const toasts=new Map();
  const ready=fs.readFile(marker,'utf8').then(text=>{enabled=text==='1';},()=>{});
  function dismiss(id) {
    const n=toasts.get(id);
    toasts.delete(id);
    n?.close();
  }
  async function register() {
    if (!native || !app.isPackaged) return true;
    const existing=await fs.lstat(shortcut).catch(e=>{if(e.code!=='ENOENT') throw e;});
    if (existing && (!existing.isFile() || existing.isSymbolicLink() || shell.readShortcutLink(shortcut).appUserModelId!==appId)) return false;
    return shell.writeShortcutLink(shortcut,existing?'update':'create',{
      target:process.execPath,description:'AI Manager · Espace Code',appUserModelId:appId,
      toastActivatorClsid:app.toastActivatorCLSID
    });
  }
  async function settings(value) {
    await ready;
    const state=()=>({enabled,failed});
    if (busy || typeof value!=='boolean' || (value===enabled && !failed)) return state();
    busy=true;
    try {
      if (value) {
        const win=window();
        if (!win || win.isDestroyed()) return state();
        const answer=await dialog.showMessageBox(win,{type:'question',title:'Espace Code',
          message:'Activer les notifications de travail en arrière-plan ?',
          detail:'Pour tous les profils, les alertes indiquent uniquement le fournisseur et le type d’événement.'+
            (native && app.isPackaged?' Un raccourci AI Manager sera enregistré dans le menu Démarrer pour les notifications Windows.':''),
          buttons:['Activer','Annuler'],defaultId:1,cancelId:1,noLink:true});
        if (answer.response!==0 || win.isDestroyed()) return state();
        if (!Notification?.isSupported() || !await register()) return {enabled:false,failed:true};
        await fs.writeFile(marker,'1',{mode:0o600});
      } else {
        await fs.unlink(marker).catch(e=>{if(e.code!=='ENOENT') throw e;});
        for (const id of toasts.keys()) dismiss(id);
      }
      enabled=value;
      failed=false;
      return state();
    } catch {return {enabled,failed:true};}
    finally {busy=false;}
  }
  function event(id,thread,turn,update) {
    if (!enabled) return;
    const win=window(),key=id+'/'+thread;
    if (!win || win.isDestroyed()) return;
    if (update.type==='done' || update.type==='progress' && !update.permissions?.length) dismiss(key);
    if (!Object.hasOwn(bodies,update.alert) || win.isFocused() && !win.isMinimized()) return;
    dismiss(key);
    const source=update.source;
    const fallback=()=>{failed=true;if (!win.isDestroyed()) win.flashFrame(true);};
    try {
      const n=new Notification({title:'AI Manager · '+(update.tool==='claude'?'Claude Code':'Codex'),
        body:bodies[update.alert],timeoutType:'default'});
      if (toasts.size>=12) dismiss(toasts.keys().next().value);
      toasts.set(key,n);
      n.once('failed',fallback);
      n.once('close',()=>{if(toasts.get(key)===n) toasts.delete(key);});
      n.once('click',()=>{
        if (!enabled || win.isDestroyed() || win!==window()) return;
        if (win.isMinimized()) win.restore();
        win.show();
        win.focus();
        win.webContents.send('chat:event',id,thread,turn,{type:'focusChat',source});
      });
      n.show();
    } catch {fallback();}
  }
  return {settings,event};
}
module.exports={create};
