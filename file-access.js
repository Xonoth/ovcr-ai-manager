// ===== Accès aux fichiers locaux (explorateur + éditeur intégré) =====
//
// Toutes les opérations sur le disque demandées par l'interface passent par
// ce module, côté processus PRINCIPAL. Le renderer ne touche jamais au disque
// lui-même et n'est jamais cru sur parole :
//   - un dossier ne devient accessible qu'après avoir été choisi par
//     l'utilisateur dans la boîte « Choisir un dossier » (racines autorisées) ;
//   - chaque chemin reçu est normalisé, puis résolu (realpath : liens
//     symboliques / jonctions suivis) et doit rester DANS une racine autorisée
//     (aucune traversée « ..\ », aucun lien qui pointe en dehors) ;
//   - lecture : fichiers réguliers uniquement, 20 Mo max, binaires refusés,
//     fichiers non UTF-8 ouverts en lecture seule (les réenregistrer en UTF-8
//     les abîmerait) ;
//   - écriture : seulement un fichier OUVERT au préalable dans l'éditeur
//     (impossible de créer ou d'écraser un fichier arbitraire), 20 Mo max.

const { dialog } = require('electron');
const path = require('path');
const fsp = require('fs').promises;
const { createHash, randomUUID } = require('node:crypto');
const { renameWithRetry } = require('./atomic-file');
const digest = data => createHash('sha256').update(data).digest('hex');

// Taille max d'un fichier ouvrable/enregistrable dans l'éditeur. Au-delà, lire
// le fichier entier en mémoire + le transférer par IPC figerait main ET renderer.
const MAX_EDITABLE_FILE_BYTES = 20 * 1024 * 1024; // 20 Mo
const MAX_PATH_LENGTH = 4096;
const MAX_ROOTS = 32;
const MAX_TRACKED_FILES = 2000;
const MAX_LISTED_ENTRIES = 5000;
const BINARY_SNIFF_BYTES = 8000;
const IGNORED_NAMES = new Set(['node_modules', '.git', '.next', 'dist', 'build', '.cache']);

const IS_WIN = process.platform === 'win32';
const keyOf = p => (IS_WIN ? p.toLowerCase() : p);

// Racines choisies par l'utilisateur pendant cette session (chemins réels).
const roots = [];
// Fichiers ouverts dans l'éditeur : chemin réel -> empreinte de la version lue.
const editableFiles = new Map();

function remember(map, key, fingerprint) {
  map.delete(key);
  map.set(key, fingerprint);
  if (map.size > MAX_TRACKED_FILES) map.delete(map.keys().next().value);
}

// Contrôle de forme d'un chemin venu du renderer, puis normalisation.
// Renvoie null si le chemin est refusé d'office.
function normalizeInput(p) {
  if (typeof p !== 'string' || p.length === 0 || p.length > MAX_PATH_LENGTH) return null;
  if (p.includes('\0')) return null;
  if (!path.isAbsolute(p)) return null;
  // Espaces de noms de périphériques Windows (\\?\, \\.\) : jamais légitimes ici.
  if (IS_WIN && /^[\\/]{2}[?.][\\/]/.test(p)) return null;
  return path.resolve(p); // résout « . », « .. », séparateurs multiples
}

function isInside(root, target) {
  const rel = path.relative(root, target);
  if (rel === '') return true;
  if (path.isAbsolute(rel)) return false; // autre lecteur
  return rel !== '..' && !rel.startsWith('..' + path.sep);
}

// Chemin normalisé + réel (liens suivis) d'une cible, à condition qu'elle
// soit dans une racine autorisée. null sinon (inexistant, hors racine…).
async function resolveAllowed(p) {
  const normalized = normalizeInput(p);
  if (!normalized) return null;
  let real;
  try { real = await fsp.realpath(normalized); } catch (_) { return null; }
  const ok = roots.some(root => isInside(root, real));
  return ok ? { normalized, real } : null;
}

async function selectFolder(parentWindow) {
  const options = { properties: ['openDirectory'] };
  const result = parentWindow
    ? await dialog.showOpenDialog(parentWindow, options)
    : await dialog.showOpenDialog(options);
  if (result.canceled || result.filePaths.length === 0) return null;
  const chosen = path.resolve(result.filePaths[0]);
  let real;
  try { real = await fsp.realpath(chosen); } catch (_) { return null; }
  if (!await authorizeFolder(real)) return null;
  return chosen;
}

// Appel interne après choix ou confirmation native, jamais depuis un IPC
// prenant un chemin à autoriser. Vérifier à nouveau les jonctions.
async function authorizeFolder(real) {
  if (!normalizeInput(real) || path.relative(real, await fsp.realpath(real)) || !(await fsp.stat(real)).isDirectory()) return false;
  if (!roots.some(r => keyOf(r) === keyOf(real))) {
    roots.push(real);
    if (roots.length > MAX_ROOTS) roots.shift();
  }
  return true;
}

async function listDirectory(dirPath) {
  const target = await resolveAllowed(dirPath);
  if (!target) return { ok: false, error: 'denied', entries: [] };
  try {
    const dirents = await fsp.readdir(target.real, { withFileTypes: true });
    const entries = dirents
      .filter(d => d.isFile() && !IGNORED_NAMES.has(d.name))
      .slice(0, MAX_LISTED_ENTRIES)
      .map(d => ({ name: d.name, path: path.join(target.normalized, d.name) }));
    return { ok: true, entries };
  } catch (_) {
    return { ok: false, error: 'unreadable', entries: [] };
  }
}

const utf8Strict = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const utf8Lossy = new TextDecoder('utf-8', { fatal: false, ignoreBOM: true });

async function readFile(filePath) {
  const target = await resolveAllowed(filePath);
  if (!target) return { ok: false, error: 'denied' };
  try {
    const stat = await fsp.stat(target.real);
    if (!stat.isFile()) return { ok: false, error: 'denied' };
    // Garde-fou taille : un gros fichier lu en entier figerait l'app.
    if (stat.size > MAX_EDITABLE_FILE_BYTES) return { ok: false, error: 'too_large', size: stat.size, limit: MAX_EDITABLE_FILE_BYTES };
    const buf = await fsp.readFile(target.real);
    // Octet nul dans le début du fichier : binaire (image, exe, zip…). Ouvert
    // en texte puis enregistré, il serait détruit.
    if (buf.subarray(0, BINARY_SNIFF_BYTES).includes(0)) return { ok: false, error: 'binary' };
    let content;
    let readOnly = false;
    try {
      content = utf8Strict.decode(buf); // ignoreBOM: true -> le BOM est conservé tel quel
    } catch (_) {
      content = utf8Lossy.decode(buf);  // ex. fichier Latin-1 : lisible, pas réenregistrable
      readOnly = true;
    }
    const key = keyOf(target.real);
    if (readOnly) editableFiles.delete(key);
    else remember(editableFiles, key, digest(buf));
    return { ok: true, content, readOnly };
  } catch (_) {
    return { ok: false, error: 'unreadable' };
  }
}

// Le fichier du projet reste complet même si l'écriture est interrompue.
// Nom temporaire unique et création exclusive : un « x.js.tmp » du projet
// n'est jamais écrasé. Un fichier à plusieurs liens physiques est écrit sur
// place, un renommage le séparerait de ses autres noms.
async function writeProjectFile(target, content, stat) {
  if (stat.nlink > 1) return fsp.writeFile(target, content, 'utf-8');
  await fsp.access(target, fsp.constants.W_OK);
  const tmp = path.join(path.dirname(target), '.ovcr-' + randomUUID() + '.tmp');
  try {
    const fh = await fsp.open(tmp, 'wx', stat.mode);
    try {
      await fh.writeFile(content, 'utf-8');
      await fh.sync();
    } finally {
      await fh.close();
    }
    await renameWithRetry(tmp, target);
  } catch (err) {
    await fsp.rm(tmp, { force: true }).catch(() => { /* déjà absent */ });
    throw err;
  }
}

async function saveFile(filePath, content) {
  if (typeof content !== 'string') return { ok: false, error: 'invalid' };
  if (Buffer.byteLength(content, 'utf8') > MAX_EDITABLE_FILE_BYTES) return { ok: false, error: 'too_large' };
  const target = await resolveAllowed(filePath);
  if (!target || !editableFiles.has(keyOf(target.real))) return { ok: false, error: 'denied' };
  try {
    const stat = await fsp.stat(target.real);
    if (!stat.isFile()) return { ok: false, error: 'denied' };
    // Un agent ou un éditeur externe a pu changer le fichier depuis sa lecture.
    const key = keyOf(target.real);
    if (stat.size > MAX_EDITABLE_FILE_BYTES || digest(await fsp.readFile(target.real)) !== editableFiles.get(key)) {
      return { ok: false, error: 'changed' };
    }
    await writeProjectFile(target.real, content, stat);
    remember(editableFiles, key, digest(content));
    return { ok: true };
  } catch (err) {
    console.error('[files] erreur d\'enregistrement :', err.code || err.message);
    return { ok: false, error: 'write_failed' };
  }
}

module.exports = {
  selectFolder, authorizeFolder, listDirectory, readFile, saveFile,
  MAX_EDITABLE_FILE_BYTES,
  _test: { normalizeInput, isInside, roots, editableFiles }
};
