// ===== Règles de cooldown choisies par l'utilisateur (1.12.0) =====
//
// Chaque service a une règle par défaut (renderer/cooldowns.js :
// SERVICE_DEFAULTS) ; l'utilisateur peut la remplacer (fenêtre « Durées de
// cooldown »). Seules les règles REMPLACÉES sont enregistrées ici, dans
// <userData> :
//   cooldown-rules.json       génération courante
//   cooldown-rules.json.bak   génération précédente
// Enveloppe { format, version, savedAt, rules: { sid: règle } }, en clair :
// des durées par service, aucune donnée personnelle.
//
// Fichier À PART du stockage des comptes, et non dans accounts.json :
//   - une version ≤ 1.11.0 ne le connaît pas et ne le réécrit jamais : après
//     un retour arrière puis une remise à jour, les règles sont intactes ;
//   - la charge utile des comptes reste un tableau de comptes (exigence de
//     compatibilité de accounts-store.js) ;
//   - un fichier perdu ou illisible fait seulement revenir aux règles par
//     défaut : aucune échéance de cooldown n'en dépend (elles sont dans les
//     comptes).
// Le processus principal valide chaque règle (normalizeRule) : le renderer
// n'écrit jamais ce fichier lui-même.

const { app } = require('electron');
const path = require('path');
const fsp = require('fs').promises;
const { writeAtomicText, copyAtomic, renameWithRetry, fileStamp } = require('./atomic-file');
const CD = require('./renderer/cooldowns');

const FORMAT = 'ovcr-cooldown-rules';
const VERSION = 1;
const MAIN_FILE = 'cooldown-rules.json';
const BAK_FILE = 'cooldown-rules.json.bak';
const BACKUP_DIR = 'backups';
const MAX_CHARS = 64 * 1024;

const file = name => path.join(app.getPath('userData'), name);

let queue = Promise.resolve();
function serial(fn) {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

// Lecture d'un fichier : { status: 'ok' | 'missing' | 'corrupt' | 'newer', rules, dropped }.
async function readFile(filePath) {
  let text;
  try {
    text = await fsp.readFile(filePath, 'utf8');
  } catch (err) {
    return { status: err.code === 'ENOENT' ? 'missing' : 'corrupt', rules: {} };
  }
  if (text.length > MAX_CHARS) return { status: 'corrupt', rules: {} };
  let env;
  try { env = JSON.parse(text); } catch (_) { return { status: 'corrupt', rules: {} }; }
  if (!env || env.format !== FORMAT || !Number.isInteger(env.version) || env.version < 1) return { status: 'corrupt', rules: {} };
  const { rules, dropped } = CD.normalizeRules(env.rules);
  // Écrit par une version plus récente : les règles comprises servent, mais
  // le fichier n'est jamais réécrit (on perdrait ce qu'on ne comprend pas).
  if (env.version > VERSION) return { status: 'newer', rules, dropped };
  return { status: 'ok', rules, dropped };
}

// { status, rules } — status 'missing' : aucun fichier (premier lancement
// d'une version ≥ 1.12.0). Fichier illisible : la sauvegarde, sinon les
// règles par défaut (status 'corrupt').
function load() {
  return serial(async () => {
    const cur = await readFile(file(MAIN_FILE));
    if (cur.status === 'ok' || cur.status === 'newer') {
      if (cur.dropped) console.warn(`[cooldown-rules] ${cur.dropped} règle(s) invalide(s) ignorée(s) (retour au défaut du service)`);
      return { status: cur.status, rules: cur.rules };
    }
    const bak = await readFile(file(BAK_FILE));
    if (bak.status === 'ok') {
      console.warn(`[cooldown-rules] fichier ${cur.status === 'missing' ? 'absent' : 'illisible'} : règles de la sauvegarde utilisées`);
      return { status: 'ok', rules: bak.rules, fromBackup: true };
    }
    if (cur.status === 'corrupt') console.warn('[cooldown-rules] fichier illisible : règles par défaut');
    return { status: cur.status, rules: {} };
  });
}

// Enregistre les règles remplacées (objet { sid: règle }). Refus si une règle
// est invalide, ou si le fichier vient d'une version plus récente.
function save(rules) {
  const { rules: clean, dropped } = CD.normalizeRules(rules);
  if (dropped) return Promise.resolve({ ok: false, error: 'règle invalide' });
  return serial(async () => {
    const mainPath = file(MAIN_FILE);
    const cur = await readFile(mainPath);
    if (cur.status === 'newer') return { ok: false, error: 'newer_format' };
    if (cur.status === 'ok') {
      await copyAtomic(mainPath, file(BAK_FILE));
    } else if (cur.status === 'corrupt') {
      // Illisible : mis de côté, jamais détruit.
      try { await renameWithRetry(mainPath, `${mainPath.replace(/\.json$/, '')}.unreadable-${fileStamp()}.json`); }
      catch (err) { if (err.code !== 'ENOENT') throw err; }
    }
    const env = { format: FORMAT, version: VERSION, savedAt: new Date().toISOString(), rules: clean };
    await writeAtomicText(mainPath, JSON.stringify(env, null, 2) + '\n');
    return { ok: true, rules: clean };
  }).catch(err => {
    console.error('[cooldown-rules] échec d\'enregistrement :', err.code || err.message);
    return { ok: false, error: 'écriture impossible' };
  });
}

// Copie du fichier actuel dans backups/ (avant un import qui le remplace).
// Nom du fichier créé, ou null s'il n'y avait rien à copier.
function backupCopy(label) {
  return serial(async () => {
    try { await fsp.access(file(MAIN_FILE)); } catch (_) { return null; }
    await fsp.mkdir(file(BACKUP_DIR), { recursive: true });
    const dest = path.join(file(BACKUP_DIR), `${label}-${fileStamp()}.cooldown-rules.json`);
    await copyAtomic(file(MAIN_FILE), dest);
    return path.basename(dest);
  });
}

module.exports = { load, save, backupCopy, FORMAT, VERSION, MAIN_FILE };
