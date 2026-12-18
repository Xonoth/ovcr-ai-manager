// Recherche de Codex et Claude Code dans de faux dossiers Windows.
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const os=require('node:os');
const {locate,candidates}=require('../../code-locate');

function machine(t,extra={}) {
  const base=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'ovcr-outils-')));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const env={USERPROFILE:path.join(base,'moi'),LOCALAPPDATA:path.join(base,'moi','Local'),APPDATA:path.join(base,'moi','Roaming'),
    ProgramFiles:path.join(base,'Program Files'),Path:'',...extra};
  const put=(file,size=1200000)=>{
    const full=path.isAbsolute(file)?file:path.join(base,file);
    fs.mkdirSync(path.dirname(full),{recursive:true});
    fs.writeFileSync(full,'');
    fs.truncateSync(full,size);
    return full;
  };
  return {base,env,put};
}
const winget='moi/Local/Microsoft/WinGet/Packages/';
const source='_Microsoft.Winget.Source_8wekyb3d8bbwe/';
const npm='moi/Roaming/npm/node_modules/';

for (const [tool,label,file] of [
  ['claude','installateur officiel','moi/.local/bin/claude.exe'],
  ['claude','winget',winget+'Anthropic.ClaudeCode'+source+'claude.exe'],
  ['claude','winget pour toute la machine','Program Files/WinGet/Links/claude.exe'],
  ['claude','npm',npm+'@anthropic-ai/claude-code/bin/claude.exe'],
  ['codex','installateur officiel','moi/Local/Programs/OpenAI/Codex/bin/codex.exe'],
  ['codex','winget',winget+'OpenAI.Codex'+source+'codex-x86_64-pc-windows-msvc.exe'],
  ['codex','npm actuel',npm+'@openai/codex/node_modules/@openai/codex-win32-x64/vendor/x86_64-pc-windows-msvc/bin/codex.exe'],
  ['codex','npm, paquet au même niveau',npm+'@openai/codex-win32-x64/vendor/x86_64-pc-windows-msvc/bin/codex.exe'],
  ['codex','ancien npm',npm+'@openai/codex/vendor/x86_64-pc-windows-msvc/codex/codex.exe']
]) test(tool+' trouvé · '+label,{skip:process.platform!=='win32'},async t=>{
  const {env,put}=machine(t);
  assert.equal(await locate(tool,env),null);
  const exe=put(file);
  assert.equal(await locate(tool,env),exe);
  assert.equal(await locate(tool==='claude'?'codex':'claude',env),null);
});

test('npm incomplet : le faux claude.exe cède la place au programme de la plateforme',{skip:process.platform!=='win32'},async t=>{
  const {env,put}=machine(t);
  put(npm+'@anthropic-ai/claude-code/bin/claude.exe',1078);
  assert.equal(await locate('claude',env),null);
  const real=put(npm+'@anthropic-ai/claude-code/node_modules/@anthropic-ai/claude-code-win32-x64/claude.exe');
  assert.equal(await locate('claude',env),real);
});

test('dossier npm personnalisé et outil portable trouvés par le PATH',{skip:process.platform!=='win32'},async t=>{
  const {base,env,put}=machine(t);
  const node=path.join(base,'nvm4w','nodejs'),tools=path.join(base,'Mes outils');
  env.Path='"'+node+'";'+tools+';';
  put(path.join(node,'claude.cmd'),90);
  const claude=put(path.join(node,'node_modules','@anthropic-ai','claude-code','bin','claude.exe'));
  const codex=put(path.join(tools,'codex.exe'));
  assert.equal(await locate('claude',env),claude);
  assert.equal(await locate('codex',env),codex);
});

test('PATH : entrées relatives, réseau, Store et application de bureau ignorées',{skip:process.platform!=='win32'},async t=>{
  const {base,env,put}=machine(t);
  const desktop=path.join(env.LOCALAPPDATA,'AnthropicClaude');
  env.Path=['.','node_modules\\.bin','\\\\serveur\\outils',path.join(env.LOCALAPPDATA,'Microsoft','WindowsApps'),desktop].join(';');
  put(path.join(desktop,'claude.exe'));
  assert.equal(await locate('claude',env),null);
  const list=candidates('claude',env);
  assert(list.every(file=>file.toLowerCase().startsWith(base.toLowerCase())));
  assert(!list.some(file=>file.includes('AnthropicClaude') || file.includes('WindowsApps')));
});

test('l’installation officielle passe avant une copie du PATH',{skip:process.platform!=='win32'},async t=>{
  const {base,env,put}=machine(t);
  env.Path=path.join(base,'autre');
  put('autre/claude.exe');
  const native=put('moi/.local/bin/claude.exe');
  assert.equal(await locate('claude',env),native);
});

test('environnement incomplet sans erreur',async()=>{
  assert.equal(await locate('claude',{}),null);
  assert.equal(await locate('codex',{Path:'C:\\'}),null);
});
