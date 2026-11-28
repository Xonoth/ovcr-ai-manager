// COPIE CONFORME de la validation des comptes de la 1.11.0 (accounts-store.js,
// git show main@25abfe3 : sanitizeAccount et ses constantes), pour vérifier ce
// qu'une version plus ancienne garde des données de la 1.12.0 quand elle les
// relit puis les enregistre. Ne pas modifier.

const MAX_SERVICES = 64;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const SERVICE_ID = /^[a-z0-9_-]{1,40}$/;
const COLOR = /^#[0-9a-fA-F]{3,8}$/;

const isPlainObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v, max) => (v == null ? '' : String(v)).slice(0, max);

// Normalise un compte. strict = données à ENREGISTRER (venues du renderer) :
// un profil invalide fait refuser l'enregistrement (le profil désigne la
// partition de cookies : on ne le « répare » jamais en silence). En lecture,
// on reste tolérant pour ne jamais perdre un compte existant.
function sanitizeAccount(a, index, strict) {
  if (!isPlainObject(a)) return strict ? { error: 'compte invalide' } : null;

  let id = typeof a.id === 'string' ? a.id : '';
  if (!id || id.length > 100 || CONTROL_CHARS.test(id)) {
    if (strict) return { error: 'identifiant invalide' };
    // Déterministe (même fichier -> même id à chaque lecture) : la validation
    // d'une migration compare les ids avant/après.
    id = `acc_restored_${index}`;
  }

  const profile = typeof a.profile === 'string' ? a.profile : (a.profile == null ? '' : String(a.profile));
  if (strict && (!profile || profile.length > 200 || CONTROL_CHARS.test(profile))) return { error: 'profil invalide' };

  const services = Array.isArray(a.services)
    ? [...new Set(a.services.filter(s => typeof s === 'string' && SERVICE_ID.test(s)))].slice(0, MAX_SERVICES)
    : undefined; // absent : la migration du renderer rattache tous les services

  let cooldowns;
  if (isPlainObject(a.cooldowns)) {
    cooldowns = {};
    for (const [k, v] of Object.entries(a.cooldowns).slice(0, MAX_SERVICES)) {
      if (!SERVICE_ID.test(k)) continue;
      cooldowns[k] = typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0;
    }
  }

  const acc = { id, name: text(a.name, 200), email: text(a.email, 320), profile };
  if (typeof a.color === 'string' && COLOR.test(a.color)) acc.color = a.color;
  if (services) acc.services = services;
  if (cooldowns) acc.cooldowns = cooldowns;
  return { account: acc };
}

module.exports = { sanitizeAccount };
