// ===== Trace d'une 1.0.4 jamais migrée (phase 3, P5 bis) =====
//
// Jusqu'en 1.0.4, les comptes vivaient dans le localStorage de l'interface,
// alors chargée en file:// (clés ai_accounts, ai_accounts_backup). Les versions
// 1.1.0 à 1.9.0 les migraient au premier lancement vers accounts.json. Depuis
// la 1.10.0, le fuse GrantFileProtocolExtraPrivileges est coupé : plus aucune
// page file:// ne peut lire ce localStorage, la migration n'est plus possible
// (il faut passer d'abord par la 1.9.0).
//
// Danger : un profil 1.0.4 qui lance directement la 1.10.0 voit une liste vide.
// S'il ajoutait un compte, accounts.json serait créé, et une 1.9.0 lancée
// ensuite ne migrerait plus rien (elle ne migre que si la liste est vide).
// Ce module repère donc, SANS RIEN INTERPRÉTER NI MODIFIER, la présence du nom
// de clé « ai_accounts » dans les fichiers leveldb du localStorage
// (<userData>/Local Storage/leveldb). Vérifié avec Electron 45.3.2 : le nom de
// clé reste lisible tel quel dans le journal (.log) comme dans les tables
// compressées (.ldb) après compactage.
//
// Limites, assumées (ce n'est qu'un garde-fou) :
//   - une clé effacée laisse une trace jusqu'au compactage suivant : sans
//     conséquence, la recherche n'a lieu que si aucun fichier de comptes
//     n'existe (une migration réussie en crée toujours un) ;
//   - l'interface en app:// n'écrit jamais de clé « ai_accounts ».

const path = require('path');

const LEGACY_KEY = 'ai_accounts';
const DB_DIR = path.join('Local Storage', 'leveldb');
const DB_FILE = /^\d+\.(log|ldb|sst)$/i;
const MAX_FILE_BYTES = 32 * 1024 * 1024;   // un localStorage réel pèse quelques Ko
const MAX_TOTAL_BYTES = 128 * 1024 * 1024;

// Renvoie { found, files, error? } : `found` vrai si une trace a été vue.
// Ne lève jamais : un dossier absent ou illisible = pas de trace (error dit pourquoi).
async function findLegacyAccountsTrace(userDataDir, {
  fsp = require('fs').promises,
  maxFileBytes = MAX_FILE_BYTES,
  maxTotalBytes = MAX_TOTAL_BYTES
} = {}) {
  const dir = path.join(userDataDir, DB_DIR);
  let names;
  try { names = await fsp.readdir(dir); } catch (err) {
    return { found: false, files: 0, error: err.code === 'ENOENT' ? undefined : (err.code || err.message) };
  }
  const needle = Buffer.from(LEGACY_KEY, 'latin1');
  let total = 0, files = 0;
  for (const name of names.filter(n => DB_FILE.test(n)).sort()) {
    const p = path.join(dir, name);
    let buf;
    try {
      const st = await fsp.stat(p);
      if (!st.isFile() || st.size > maxFileBytes || total + st.size > maxTotalBytes) continue;
      total += st.size;
      buf = await fsp.readFile(p);
    } catch (_) { continue; } // fichier disparu entre-temps (compactage) ou verrouillé
    files++;
    if (buf.indexOf(needle) !== -1) return { found: true, files };
  }
  return { found: false, files };
}

module.exports = { findLegacyAccountsTrace, LEGACY_KEY, DB_DIR, MAX_FILE_BYTES, MAX_TOTAL_BYTES };
