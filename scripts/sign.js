// Signature Authenticode du build (phase 3, P4) : DERNIÈRE étape de npm run dist.
//
// Pourquoi en dernier : scripts/fuses.js réécrit des octets du .exe. Une
// signature posée avant (par exemple par l'option windowsSign du packager)
// ne correspondrait plus au fichier. Rien ne doit modifier un .exe ou une DLL
// après cette étape.
//
// Sans certificat configuré, le script ne fait RIEN (build non signé, comme
// jusqu'ici) et le dit. Le certificat est décrit par des variables
// d'environnement, JAMAIS par un fichier du dépôt :
//
//   OVCR_SIGN_CERT_FILE      fichier .pfx / .p12 (hors du dépôt)
//   OVCR_SIGN_CERT_PASSWORD  son mot de passe (facultatif)
//     ou
//   OVCR_SIGN_CERT_SHA1      empreinte d'un certificat du magasin Windows de
//                            l'utilisateur (« Personnel ») : jeton matériel,
//                            Certum SimplySign, etc. La clé ne quitte pas le
//                            magasin ni le jeton.
//   OVCR_SIGN_TIMESTAMP_URL  serveur d'horodatage RFC 3161 (défaut : DigiCert).
//                            L'horodatage garde la signature valable après
//                            l'expiration du certificat : il est OBLIGATOIRE.
//   OVCR_SIGN_SIGNTOOL       autre signtool.exe (défaut : celui fourni avec
//                            @electron/windows-sign, signé par Microsoft).
//   OVCR_SIGN_TEST=1         certificat de TEST (auto-signé, non reconnu par
//                            Windows) : réservé à npm run test:sign. Accepte
//                            une chaîne non approuvée et n'horodate pas (pas
//                            de réseau). Une signature de test n'enlève PAS
//                            l'avertissement SmartScreen.
//
// Toute autre variable OVCR_SIGN_* est refusée (faute de frappe : le build
// partirait sinon non signé sans qu'on le voie).
//
// Fichiers signés : tous les .exe, .dll et .node du dossier de l'app, SAUF
// ceux qui portent déjà une signature valable d'un autre éditeur
// (d3dcompiler_47.dll est signé par Microsoft) : ils sont laissés tels quels.
// Un fichier dont la signature existante est cassée (HashMismatch, etc.)
// arrête tout : il a été modifié.
//
// Après la signature, chaque fichier est relu par Windows
// (Get-AuthenticodeSignature) : signature valable, même certificat partout,
// horodatée. Sinon : code 1.
//
// Usage : node scripts/sign.js [dossier de l'app]          (défaut : build de dist/)
//         node scripts/sign.js --check [dossier de l'app]  (relecture seule, rien n'est signé)

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const DEFAULT_APP_DIR = path.join(ROOT, 'dist', '[OVCR] AI Manager-win32-x64');
const DESCRIPTION = '[OVCR] AI Manager';
const DEFAULT_TIMESTAMP_URL = 'http://timestamp.digicert.com';
// signtool.exe fourni avec @electron/windows-sign (dépendance de
// @electron/packager) ; selon la manière dont npm range les paquets, il peut
// être à la racine de node_modules ou sous le packager.
const VENDORED_SIGNTOOL = [
  path.join(ROOT, 'node_modules', '@electron', 'windows-sign', 'vendor', 'signtool.exe'),
  path.join(ROOT, 'node_modules', '@electron', 'packager', 'node_modules', '@electron', 'windows-sign', 'vendor', 'signtool.exe')
];

const ENV = Object.freeze({
  CERT_FILE: 'OVCR_SIGN_CERT_FILE',
  CERT_PASSWORD: 'OVCR_SIGN_CERT_PASSWORD',
  CERT_SHA1: 'OVCR_SIGN_CERT_SHA1',
  TIMESTAMP_URL: 'OVCR_SIGN_TIMESTAMP_URL',
  SIGNTOOL: 'OVCR_SIGN_SIGNTOOL',
  TEST: 'OVCR_SIGN_TEST'
});

const PE_RE = /\.(exe|dll|node)$/i;

// --- Configuration (fonction pure, testée par test/unit/sign.test.js) --------

// Renvoie { mode: 'none' } ou { mode: 'pfx' | 'store', ... }. Lève une erreur
// si la configuration est incomplète ou contradictoire.
function readConfig(env, { exists = fs.existsSync } = {}) {
  const known = new Set(Object.values(ENV));
  const unknown = Object.keys(env).filter(k => /^OVCR_SIGN_/i.test(k) && !known.has(k));
  if (unknown.length) throw new Error('variable(s) de signature inconnue(s) : ' + unknown.join(', ') + ' (attendu : ' + [...known].join(', ') + ')');

  const get = name => {
    const v = env[name];
    return typeof v === 'string' && v.trim() !== '' ? v.trim() : null;
  };
  const certFile = get(ENV.CERT_FILE);
  // Le mot de passe n'est pas « nettoyé » : des espaces peuvent en faire partie.
  const password = typeof env[ENV.CERT_PASSWORD] === 'string' && env[ENV.CERT_PASSWORD] !== '' ? env[ENV.CERT_PASSWORD] : null;
  // Une empreinte copiée depuis certmgr.msc contient des espaces et parfois
  // une marque de sens invisible (U+200E) : on les retire avant de vérifier.
  const rawSha1 = get(ENV.CERT_SHA1);
  const sha1 = rawSha1 ? rawSha1.replace(/[\s\u200E\u200F:]/g, '').toUpperCase() : null;
  const timestampUrl = get(ENV.TIMESTAMP_URL);
  const signtool = get(ENV.SIGNTOOL);
  const testRaw = get(ENV.TEST);

  if (!certFile && !sha1) {
    const others = [ENV.CERT_PASSWORD, ENV.TIMESTAMP_URL, ENV.SIGNTOOL, ENV.TEST].filter(n => env[n] != null && env[n] !== '');
    if (others.length) throw new Error(others.join(', ') + ' défini(s) sans certificat (' + ENV.CERT_FILE + ' ou ' + ENV.CERT_SHA1 + ')');
    return { mode: 'none' };
  }
  if (certFile && sha1) throw new Error(ENV.CERT_FILE + ' et ' + ENV.CERT_SHA1 + ' sont exclusifs : choisir l\'un des deux');
  if (password != null && !certFile) throw new Error(ENV.CERT_PASSWORD + ' ne sert qu\'avec ' + ENV.CERT_FILE);
  if (testRaw != null && testRaw !== '1') throw new Error(ENV.TEST + ' vaut 1 ou n\'est pas défini (reçu : ' + JSON.stringify(testRaw) + ')');
  const test = testRaw === '1';

  if (certFile) {
    if (!/\.(pfx|p12)$/i.test(certFile)) throw new Error(ENV.CERT_FILE + ' doit être un fichier .pfx ou .p12 : ' + certFile);
    if (!exists(certFile)) throw new Error('certificat introuvable : ' + certFile);
    if (isInside(ROOT, path.resolve(certFile))) {
      throw new Error('le certificat ne doit pas être dans le dossier du projet (risque de le committer) : ' + certFile);
    }
  }
  if (sha1 && !/^[0-9A-F]{40}$/.test(sha1)) throw new Error(ENV.CERT_SHA1 + ' doit être une empreinte SHA-1 de 40 caractères hexadécimaux');
  if (timestampUrl && !/^https?:\/\/[^\s]+$/i.test(timestampUrl)) throw new Error(ENV.TIMESTAMP_URL + ' doit être une adresse http(s) : ' + timestampUrl);
  if (signtool && !exists(signtool)) throw new Error('signtool introuvable : ' + signtool);

  return {
    mode: certFile ? 'pfx' : 'store',
    certFile: certFile ? path.resolve(certFile) : null,
    password,
    sha1,
    // Test : pas d'horodatage (aucun réseau) sauf adresse donnée explicitement.
    timestampUrl: timestampUrl || (test ? null : DEFAULT_TIMESTAMP_URL),
    signtool,
    test
  };
}

function isInside(parent, child) {
  const rel = path.relative(parent, child);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function signtoolPath(config, { exists = fs.existsSync } = {}) {
  if (config.signtool) return config.signtool;
  const found = VENDORED_SIGNTOOL.find(p => exists(p));
  if (!found) throw new Error('signtool.exe introuvable (paquet @electron/windows-sign absent ?) ; le désigner par ' + ENV.SIGNTOOL);
  return found;
}

// Arguments de signtool, SHA-256 seulement (SHA-1 n'est plus accepté par
// Windows pour la signature de code). Pas de /a : le certificat est toujours
// désigné explicitement, jamais « le meilleur trouvé ».
function signtoolArgs(config, files) {
  const args = ['sign', '/fd', 'sha256', '/d', DESCRIPTION];
  if (config.timestampUrl) args.push('/tr', config.timestampUrl, '/td', 'sha256');
  if (config.mode === 'pfx') {
    args.push('/f', config.certFile);
    if (config.password != null) args.push('/p', config.password);
  } else {
    args.push('/s', 'My', '/sha1', config.sha1);
  }
  return [...args, ...files];
}

// Pour les journaux : jamais le mot de passe.
function maskArgs(args) {
  return args.map((a, i) => (i > 0 && args[i - 1] === '/p' ? '***' : a));
}

// --- Fichiers et lecture des signatures --------------------------------------

function listTargets(appDir) {
  const out = [];
  const walk = dir => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (ent.isFile() && PE_RE.test(ent.name)) out.push(full);
    }
  };
  walk(appDir);
  return out.sort();
}

// Lit les signatures par Windows lui-même. Les chemins passent par une
// variable d'environnement (JSON) : aucun échappement dans la commande.
const PS_READ = [
  '$ErrorActionPreference = "Stop"',
  '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
  // Pas de @(...) autour de ConvertFrom-Json : en PowerShell 5.1, il emballerait le tableau entier en UN élément.
  '$paths = ConvertFrom-Json $env:OVCR_SIGN_READ_PATHS',
  '$res = @(foreach ($p in $paths) { $p = [string]$p',
  '  $s = Get-AuthenticodeSignature -LiteralPath $p',
  '  [pscustomobject]@{ path = $p; status = [string]$s.Status; thumbprint = $(if ($s.SignerCertificate) { $s.SignerCertificate.Thumbprint } else { $null });',
  '    subject = $(if ($s.SignerCertificate) { $s.SignerCertificate.Subject } else { $null }); timestamped = [bool]$s.TimeStamperCertificate }',
  '})',
  'ConvertTo-Json -InputObject $res -Compress'
].join('\n');

// Environnement d'un powershell.exe (Windows PowerShell 5.1) lancé par Node,
// SANS PSModulePath. Lancé depuis PowerShell 7 (la CI de GitHub, ou un
// terminal pwsh), il hériterait des modules de la 7 : le lecteur Cert: et
// les commandes de sécurité ne se chargent plus (« Cannot find drive 'Cert' »).
// Sans la variable, la 5.1 reprend ses propres chemins.
function powershellEnv(extra = {}) {
  const env = { ...process.env, ...extra };
  for (const k of Object.keys(env)) if (k.toLowerCase() === 'psmodulepath') delete env[k];
  return env;
}

function readSignatures(files) {
  if (!files.length) return [];
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', PS_READ], {
    env: powershellEnv({ OVCR_SIGN_READ_PATHS: JSON.stringify(files) }),
    encoding: 'utf8',
    windowsHide: true,
    timeout: 120000
  });
  if (r.status !== 0) throw new Error('lecture des signatures impossible : ' + (r.stderr || r.error || r.status));
  const list = JSON.parse(r.stdout.trim());
  return (Array.isArray(list) ? list : [list]).map(s => ({ ...s, thumbprint: s.thumbprint ? String(s.thumbprint).toUpperCase() : null }));
}

// --- Décisions (fonctions pures) ---------------------------------------------

// Avant de signer : quels fichiers signer, lesquels laisser (signés par un
// autre éditeur), lesquels refuser (signature cassée = fichier modifié).
function planSigning(before, config) {
  const toSign = [], kept = [], problems = [];
  for (const s of before) {
    const name = path.basename(s.path);
    if (s.status === 'NotSigned') toSign.push(s.path);
    else if (s.status === 'Valid' && config.sha1 && s.thumbprint === config.sha1) toSign.push(s.path); // déjà signé par nous : on re-signe
    else if (s.status === 'Valid') kept.push(s);
    // Signature de test d'un passage précédent (chaîne non approuvée) : re-signée en test seulement.
    else if (config.test && s.status === 'UnknownError') toSign.push(s.path);
    else problems.push(`${name} : signature existante « ${s.status} »${s.subject ? ' (' + s.subject + ')' : ''} : fichier modifié ou signature non reconnue, rien n'est signé`);
  }
  return { toSign, kept, problems };
}

// Après la signature : tout est-il conforme ?
function verifySigned(after, kept, config) {
  const problems = [];
  const signed = after.filter(s => !kept.some(k => k.path === s.path));
  const okStatus = config.test ? ['Valid', 'UnknownError'] : ['Valid'];
  for (const s of signed) {
    const name = path.basename(s.path);
    if (!okStatus.includes(s.status)) problems.push(`${name} : statut « ${s.status} » après signature (attendu : ${okStatus.join(' ou ')})`);
    if (!s.thumbprint) problems.push(`${name} : aucun certificat de signature`);
    if (!config.test && !s.timestamped) problems.push(`${name} : signature non horodatée`);
  }
  const prints = [...new Set(signed.map(s => s.thumbprint).filter(Boolean))];
  if (prints.length > 1) problems.push('plusieurs certificats différents : ' + prints.join(', '));
  if (config.sha1 && prints.length === 1 && prints[0] !== config.sha1) problems.push(`signé par ${prints[0]} au lieu de ${config.sha1}`);
  for (const k of kept) {
    const now = after.find(s => s.path === k.path);
    if (!now || now.status !== 'Valid' || now.thumbprint !== k.thumbprint) {
      problems.push(`${path.basename(k.path)} : sa signature d'origine (${k.subject}) a changé`);
    }
  }
  if (!signed.length) problems.push('aucun fichier signé');
  return problems;
}

// --- Programme ---------------------------------------------------------------

function describeList(sigs) {
  return sigs.map(s => `    ${path.basename(s.path)} : ${s.status}${s.subject ? ' — ' + s.subject : ''}${s.timestamped ? ' (horodaté)' : ''}`).join('\n');
}

function signFiles(config, files) {
  const tool = signtoolPath(config);
  const args = signtoolArgs(config, files);
  console.log('[sign] ' + path.basename(tool) + ' ' + maskArgs(args).map(a => (/\s/.test(a) ? `"${a}"` : a)).join(' '));
  const r = spawnSync(tool, args, { encoding: 'utf8', windowsHide: true, timeout: 600000 });
  if (r.status !== 0) {
    const detail = [r.stdout, r.stderr, r.error && r.error.message].filter(Boolean).join('\n').trim();
    throw new Error(`signtool en échec (code ${r.status})` + (detail ? '\n' + detail : ''));
  }
}

function run(argv, env = process.env) {
  const checkOnly = argv.includes('--check');
  const appDir = path.resolve(argv.find(a => !a.startsWith('--')) || DEFAULT_APP_DIR);
  if (!fs.existsSync(appDir) || !fs.statSync(appDir).isDirectory()) {
    console.error('[sign] dossier de l\'app introuvable : ' + appDir);
    return 1;
  }
  const files = listTargets(appDir);
  if (!files.length) {
    console.error('[sign] aucun .exe ni .dll dans ' + appDir);
    return 1;
  }
  if (checkOnly) {
    const sigs = readSignatures(files);
    console.log('[sign] signatures de ' + appDir + ' :\n' + describeList(sigs));
    return 0;
  }

  const config = readConfig(env);
  if (config.mode === 'none') {
    console.log(`[sign] aucun certificat (${ENV.CERT_FILE} ou ${ENV.CERT_SHA1}) : build NON signé`);
    return 0;
  }
  if (config.test) console.log('[sign] certificat de TEST : la signature ne sera pas reconnue par Windows');

  const before = readSignatures(files);
  const plan = planSigning(before, config);
  if (plan.problems.length) {
    console.error('[sign] ÉCHEC :\n  - ' + plan.problems.join('\n  - '));
    return 1;
  }
  if (!plan.toSign.length) {
    console.error('[sign] ÉCHEC : rien à signer (tous les fichiers sont déjà signés par un autre éditeur)');
    return 1;
  }
  signFiles(config, plan.toSign);

  const after = readSignatures(files);
  const problems = verifySigned(after, plan.kept, config);
  if (problems.length) {
    console.error('[sign] ÉCHEC après signature :\n  - ' + problems.join('\n  - ') + '\n' + describeList(after));
    return 1;
  }
  const signed = after.filter(s => plan.toSign.includes(s.path));
  console.log(`[sign] ${signed.length} fichier(s) signé(s) et vérifié(s) par Windows — ${signed[0].subject} (${signed[0].thumbprint})`
    + (plan.kept.length ? '\n[sign] laissés tels quels (déjà signés) : ' + plan.kept.map(k => path.basename(k.path) + ' — ' + k.subject).join(' ; ') : ''));
  return 0;
}

module.exports = {
  ENV, DEFAULT_APP_DIR, DEFAULT_TIMESTAMP_URL, DESCRIPTION, VENDORED_SIGNTOOL,
  readConfig, signtoolPath, signtoolArgs, maskArgs, listTargets, powershellEnv, readSignatures, planSigning, verifySigned, run
};

if (require.main === module) {
  try {
    process.exitCode = run(process.argv.slice(2));
  } catch (err) {
    console.error('[sign] ÉCHEC : ' + (err && err.message || err));
    process.exitCode = 1;
  }
}
