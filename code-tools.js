// Outils interactifs de l’Espace Code. Aucune commande, option libre ou
// variable d’environnement n'est acceptée depuis la page Electron.
const path = require('node:path');
const fs = require('node:fs/promises');
const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');
const { createHash } = require('node:crypto');
const execute = promisify(execFile);

const ACTIONS = {
  codex: { login: ['login'], logout: ['logout'], status: ['login', 'status'], start: [], resume: ['resume'] },
  claude: { login: ['auth', 'login'], logout: ['auth', 'logout'], status: ['auth', 'status'], start: [], resume: ['--resume'] }
};

function argumentsFor(tool, action) {
  if (!Object.hasOwn(ACTIONS, tool) || !Object.hasOwn(ACTIONS[tool], action)) throw new Error('action');
  return [...ACTIONS[tool][action]];
}

// Liste positive. Ne jamais hériter des clés API, du profil d’un autre client,
// de ses endpoints, de NODE_OPTIONS ou d'un contexte de session de l'éditeur.
function environment(source, tool, home) {
  const allowed = /^(SystemRoot|windir|SystemDrive|ComSpec|Path|PATHEXT|TEMP|TMP|USERPROFILE|APPDATA|LOCALAPPDATA|USERNAME|USERDOMAIN|HOMEDRIVE|HOMEPATH|ProgramData|ProgramW6432|ProgramFiles(\(x86\))?|CommonProgramFiles(\(x86\))?|PUBLIC|COMPUTERNAME|PROCESSOR_ARCHITECTURE|NUMBER_OF_PROCESSORS|OS|LANG)$/i;
  const env = Object.fromEntries(Object.entries(source).filter(([key]) => allowed.test(key)));
  if (tool === 'codex') env.CODEX_HOME = home;
  if (tool === 'claude') env.CLAUDE_CONFIG_DIR = home;
  return env;
}

const powershell = () => path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const psArgs = ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command'];
const hidden = { windowsHide: true, timeout: 12000, maxBuffer: 32768, shell: false };

// Sous Windows, le chemin du socket du serveur partagé de Codex peut
// dépasser la limite AF_UNIX dans un profil dédié. Le serveur intégré
// travaille dans le même CODEX_HOME, sans dépendre de ce socket.
async function terminalArguments({ tool, action, exe, home, neutral, preferMxc, duoChoice }, run = execute) {
  if (action !== 'start' && action !== 'resume') throw new Error('action');
  const args = argumentsFor(tool, action);
  if (action==='start' && duoChoice) {
    const {validModel,validEffort}=require('./chat-probe');
    const {model,effort}=duoChoice;
    if (model) {
      if (!validModel(model)) throw new Error('model');
      args.push('--model',model);
    }
    if (effort) {
      if (!validEffort(effort)) throw new Error('effort');
      if (tool==='codex') args.push('-c','model_reasoning_effort="'+effort+'"');
      else args.push('--effort',effort);
    }
  }
  if (tool !== 'codex') return args;
  const options = { ...hidden, timeout: 4000, cwd: neutral, env: environment(process.env, tool, home) };
  async function probe(command) {
    try {
      const { stdout, stderr } = await run(exe, command, options);
      return stdout + '\n' + stderr;
    } catch { return ''; }
  }
  const help = await probe(['--help']);
  if (/^\s*--no-daemon(?:\s|$)/m.test(help)) args.unshift('--no-daemon');
  // Préférence limitée à cette invocation. Codex garde la décision finale
  // selon la disponibilité de MXC et les règles de la machine.
  if (preferMxc === true && /^\s*--enable(?:\s|$)/m.test(help)) {
    const features = await probe(['features', 'list']);
    if (/^[ \t]*prefer_mxc[ \t]+(?:under development|experimental|stable)[ \t]+false[ \t]*\r?$/m.test(features)) {
      args.unshift('--enable', 'prefer_mxc');
    }
  }
  return args;
}

async function firstExecutable(files) {
  for (const file of files) {
    try {
      const actual = await fs.realpath(file);
      if (path.extname(actual).toLowerCase() === '.exe' && (await fs.stat(actual)).isFile()) return actual;
    } catch { /* installation absente, essayer l’emplacement suivant */ }
  }
  return null;
}

// Pas de recherche dans le dossier du projet ni d'exécution des scripts .cmd
// de npm. Le chemin de l'application du Store change à chaque mise à jour.
async function detect() {
  if (process.platform !== 'win32') return { codex: null, claude: null };
  const { USERPROFILE, LOCALAPPDATA, APPDATA, SystemRoot } = process.env;
  const bin = path.join(USERPROFILE, '.local', 'bin');
  const claude = await firstExecutable([path.join(bin, 'claude.exe')]);
  const npm = path.join(APPDATA, 'npm', 'node_modules', '@openai', 'codex');
  const vendor = path.join('vendor', 'x86_64-pc-windows-msvc', 'codex', 'codex.exe');
  let codex = await firstExecutable([
    path.join(LOCALAPPDATA, 'Programs', 'OpenAI', 'Codex', 'bin', 'codex.exe'),
    path.join(bin, 'codex.exe'), path.join(npm, vendor),
    path.join(npm, 'node_modules', '@openai', 'codex-win32-x64', vendor)
  ]);
  if (!codex) {
    try {
      const query = "[Console]::OutputEncoding=[Text.Encoding]::UTF8; (Get-AppxPackage -Name OpenAI.Codex | Where-Object PackageFamilyName -eq 'OpenAI.Codex_2p2nqsd0c76g0' | Select-Object -First 1).InstallLocation";
      const { stdout } = await execute(powershell(), [...psArgs, query], {
        ...hidden, cwd: SystemRoot, env: environment(process.env)
      });
      const dir = stdout.trim();
      if (path.isAbsolute(dir) && /^OpenAI\.Codex_[\d.]+_x64__2p2nqsd0c76g0$/i.test(path.basename(dir))) {
        codex = await firstExecutable([path.join(dir, 'app', 'resources', 'codex.exe')]);
      }
    } catch { /* Windows sans Appx ou stratégie bloquant PowerShell */ }
  }
  return { codex, claude };
}

// Le CLI reste seul responsable des secrets. Même en cas d'erreur, ne renvoyer
// ni le texte de la commande, ni la sortie brute, ni un jeton à l'interface.
function parseStatus(tool, home, code, stdout, stderr) {
  if (tool === 'claude') {
    let data;
    try { data = JSON.parse(stdout); } catch { return 'unknown'; }
    if (!data || typeof data.configDirectory !== 'string'
        || path.relative(home, data.configDirectory) !== '') return 'unknown';
    if (code === 1 && data.loggedIn === false) return 'signedOut';
    if (code === 0 && data.loggedIn === true) return data.authMethod === 'claude.ai' ? 'subscription' : 'other';
  } else if (tool === 'codex') {
    const text = (stdout + '\n' + stderr).trim();
    if (code === 1 && /^Not logged in\s*$/im.test(text)) return 'signedOut';
    if (code === 0 && /API key/i.test(text)) return 'other';
    if (code === 0 && /^Logged in using ChatGPT\b/im.test(text)) return 'subscription';
  }
  return 'unknown';
}

// Garder la connexion native du CLI tout en écartant les personnalisations
// du projet. Les mêmes options s'appliquent au contrôle et à chaque tour.
function claudeSubscriptionOptions() {
  return ['--safe-mode', '--restricted', '--strict-mcp-config', '--disable-slash-commands',
    '--settings', JSON.stringify({ forceLoginMethod: 'claudeai', disableAllHooks: true })];
}

async function probeStatus({ tool, exe, home, neutral }, flags = [], run = execute) {
  try {
    const out = await run(exe, [...flags, ...argumentsFor(tool, 'status')], {
      ...hidden, cwd: neutral, env: environment(process.env, tool, home)
    });
    return { code: 0, stdout: out.stdout, stderr: out.stderr };
  } catch (e) {
    return { code: e.code, stdout: e.stdout || '', stderr: e.stderr || '' };
  }
}

async function status(ctx) {
  const { code, stdout, stderr } = await probeStatus(ctx);
  return parseStatus(ctx.tool, ctx.home, code, stdout, stderr);
}

async function claudeSession(ctx, run = execute) {
  const { code, stdout, stderr } = await probeStatus(ctx, claudeSubscriptionOptions(), run);
  const auth = parseStatus('claude', ctx.home, code, stdout, stderr);
  if (auth !== 'subscription') return { auth };
  const info = JSON.parse(stdout);
  if (info.apiProvider !== 'firstParty') return { auth: 'other' };
  if (info.projectsDirectory !== undefined && (typeof info.projectsDirectory !== 'string'
      || path.relative(path.join(ctx.home, 'projects'), info.projectsDirectory))) return { auth: 'unknown' };
  // Ne garder ni adresse ni identifiant brut dans les archives et l'IPC.
  const email = typeof info.email === 'string' ? info.email.trim().toLowerCase() : '';
  const identity = email || (typeof info.accountUuid === 'string' && info.accountUuid);
  const account = identity ? createHash('sha256').update(JSON.stringify([ctx.home, identity, info.orgId])).digest('hex') : null;
  const match = /^([a-z0-9._+-]{1,3})[^@]*@([a-z0-9.-]{1,80})$/.exec(email);
  const hint = match ? match[1] + '…@' + match[2] : null;
  return { auth, account, hint };
}

// Une console interactive Windows a besoin de ses propres entrées/sorties.
// Le petit processus masqué ne reçoit que des chemins en variables, jamais
// du code construit depuis ces chemins. Il reste vivant pour suivre la fin
// de la console, sans intercepter les échanges avec l'outil.
const LAUNCH = [
  "$ErrorActionPreference='Stop'",
  '$file=$env:OVCR_PROGRAM', '$dir=$env:OVCR_PROJECT', '$opts=$env:OVCR_OPTIONS',
  '$env:OVCR_PROGRAM=$null', '$env:OVCR_PROJECT=$null', '$env:OVCR_OPTIONS=$null',
  '$params=@{FilePath=$file;WorkingDirectory=[System.Management.Automation.WildcardPattern]::Escape($dir);PassThru=$true;WindowStyle="Normal"}',
  'if($opts){$params.ArgumentList=$opts}',
  '$child=Start-Process @params',
  '[Console]::WriteLine("READY")',
  '$child.WaitForExit()', 'exit $child.ExitCode'
].join('; ');

function launch({ tool, exe, home, cwd, action }, onExit, spawnProcess = spawn) {
  const args = argumentsFor(tool, action);
  return new Promise((resolve, reject) => {
    const child = spawnProcess(powershell(), [...psArgs, LAUNCH], {
      cwd: process.env.SystemRoot, shell: false, windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...environment(process.env, tool, home), OVCR_PROGRAM: exe, OVCR_PROJECT: cwd, OVCR_OPTIONS: args.join(' ') }
    });
    let ready = false;
    let output = '';
    const timer = setTimeout(() => child.kill(), 15000);
    child.stdout.on('data', chunk => {
      if (ready) return;
      output = (output + chunk.toString()).slice(-100);
      if (output.includes('READY')) {
        ready = true;
        clearTimeout(timer);
        resolve();
      }
    });
    child.once('error', () => { clearTimeout(timer); reject(new Error('launch')); });
    child.once('close', code => {
      clearTimeout(timer);
      if (ready) onExit(code === 0, { code });
      else reject(new Error('launch'));
    });
  });
}

async function version({tool,exe,home,neutral}) {
  const result=await execute(exe,['--version'],{...hidden,timeout:4000,cwd:neutral,env:environment(process.env,tool,home)});
  return result.stdout.trim().match(/^\s*(?:codex(?:-cli)?\s+)?v?(\d+\.\d+\.\d+(?:-[\w.-]+)?)/i)?.[1];
}
// Lire les ressources de version Windows sans lancer les programmes du projet.
async function fileVersions(files) {
  if (!files.length || process.platform!=='win32') return [];
  const script='$paths=ConvertFrom-Json $env:OVCR_PROGRAMS; foreach ($f in $paths) {try {$v=[Diagnostics.FileVersionInfo]::GetVersionInfo($f).ProductVersion; [Console]::WriteLine([string]$v)} catch {[Console]::WriteLine("")}}';
  const result=await execute(powershell(),[...psArgs,script],{...hidden,timeout:4500,cwd:process.env.SystemRoot,
    env:{...environment(process.env),OVCR_PROGRAMS:JSON.stringify(files)}});
  return result.stdout.split(/\r?\n/).map(s=>s.match(/^\d+(?:\.\d+){1,4}/)?.[0]);
}
module.exports = { detect, status, launch, argumentsFor, terminalArguments, environment, parseStatus, version, fileVersions,
  claudeSession, claudeSubscriptionOptions, usage: ctx => require('./chat-usage').readUsage(ctx),
  models: ctx => require('./chat-probe').readModels(ctx) };
