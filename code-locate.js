// Emplacements des programmes officiels de Codex et Claude Code sous Windows.
// Fonctions pures sur l'environnement reçu : aucun lancement, aucun script
// .cmd suivi, aucune recherche dans le projet ouvert.
const path=require('node:path').win32;
const fs=require('node:fs/promises');

// Les vrais programmes dépassent 100 Mo. Écarte les alias vides du Microsoft
// Store et le faux claude.exe de 1 Ko que npm laisse quand son script
// d'installation n'a pas tourné.
const MIN_SIZE=1024*1024;
const WINGET='_Microsoft.Winget.Source_8wekyb3d8bbwe';

// Dossiers du PATH, sans les entrées relatives ni réseau. L'ancienne
// application de bureau Claude porte le même nom de fichier que l'outil.
function searchPath(env) {
  const key=Object.keys(env).find(k=>k.toLowerCase()==='path');
  const dirs=String(key?env[key]:'').split(';').map(d=>d.trim().replace(/^"(.*)"$/,'$1'))
    .filter(d=>/^[a-z]:[\\/]/i.test(d) && !/[\\/](?:WindowsApps|AnthropicClaude)(?:[\\/]|$)/i.test(d));
  return [...new Set(dirs.map(d=>path.normalize(d)))].slice(0,200);
}
function triples(env) {
  const list=[['x64','x86_64-pc-windows-msvc'],['arm64','aarch64-pc-windows-msvc']];
  return /arm64/i.test(env.PROCESSOR_ARCHITECTURE || '')?list.reverse():list;
}
// Un dossier de npm contient node_modules à côté des raccourcis. Les paquets
// propres à la plateforme sont imbriqués ou placés au même niveau selon npm.
function packages(tool,modules,env) {
  if (tool==='claude') {
    const main=path.join(modules,'@anthropic-ai','claude-code');
    return [path.join(main,'bin','claude.exe'),...triples(env).flatMap(([arch])=>[path.join(main,'node_modules'),modules]
      .map(dir=>path.join(dir,'@anthropic-ai','claude-code-win32-'+arch,'claude.exe')))];
  }
  const main=path.join(modules,'@openai','codex');
  return triples(env).flatMap(([arch,triple])=>[main,...[path.join(main,'node_modules'),modules]
    .map(dir=>path.join(dir,'@openai','codex-win32-'+arch))].flatMap(dir=>[
    path.join(dir,'vendor',triple,'bin','codex.exe'),path.join(dir,'vendor',triple,'codex','codex.exe')]));
}
// Les emplacements officiels passent avant le PATH : ils restent trouvés
// même si l'outil a été installé après l'ouverture d'AI Manager.
function candidates(tool,env) {
  const {USERPROFILE,LOCALAPPDATA,APPDATA,ProgramFiles}=env;
  const exe=tool+'.exe',list=[];
  if (tool==='codex' && LOCALAPPDATA) list.push(path.join(LOCALAPPDATA,'Programs','OpenAI','Codex','bin',exe));
  if (USERPROFILE) list.push(path.join(USERPROFILE,'.local','bin',exe));
  if (LOCALAPPDATA) {
    const winget=path.join(LOCALAPPDATA,'Microsoft','WinGet');
    list.push(path.join(winget,'Links',exe));
    const dir=path.join(winget,'Packages',(tool==='claude'?'Anthropic.ClaudeCode':'OpenAI.Codex')+WINGET);
    list.push(...(tool==='claude'?[exe]:[exe,...triples(env).map(([,triple])=>'codex-'+triple+'.exe')]).map(name=>path.join(dir,name)));
  }
  if (ProgramFiles) list.push(path.join(ProgramFiles,'WinGet','Links',exe));
  if (APPDATA) list.push(...packages(tool,path.join(APPDATA,'npm','node_modules'),env));
  for (const dir of searchPath(env)) list.push(path.join(dir,exe),...packages(tool,path.join(dir,'node_modules'),env));
  return [...new Set(list)];
}
async function firstExecutable(files) {
  for (const file of files) {
    try {
      const actual=await fs.realpath(file);
      const info=await fs.stat(actual);
      if (path.extname(actual).toLowerCase()==='.exe' && info.isFile() && info.size>=MIN_SIZE) return actual;
    } catch { /* installation absente, essayer l’emplacement suivant */ }
  }
  return null;
}
const locate=(tool,env=process.env)=>firstExecutable(candidates(tool,env));
module.exports={locate,candidates,firstExecutable};
