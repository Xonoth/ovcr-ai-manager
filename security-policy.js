// ===== Règles de sécurité pures (sans état, sans Electron) =====
//
// Extraites de main.js (phase 2, lot 0) pour être testées unitairement. La
// logique est IDENTIQUE à celle de la phase 1 : ne pas l'assouplir ici sans
// mettre à jour SECURITY.md et les tests (test/unit/security-policy.test.js).

const appProtocol = require('./app-protocol');

// Origines de confiance : les 14 services + les fournisseurs d'identité courants.
// Sert à deux choses :
//   - une <webview> ne peut être créée QUE vers une de ces origines (https) ;
//   - seules ces origines peuvent ouvrir une popup (connexions OAuth).
// ⚠️ Si un flux de connexion légitime d'un service ouvre une popup vers un
// domaine absent d'ici, elle partira dans le navigateur système — il faudra
// alors ajouter ce domaine ci-dessous. Un nouveau service doit aussi y figurer.
const ALLOWED_POPUP_HOSTS = Object.freeze([
  'claude.ai', 'anthropic.com',
  'chatgpt.com', 'openai.com',
  'gemini.google.com', 'google.com', 'gstatic.com',   // google.com couvre accounts.google.com
  'z.ai', 'chatglm.cn',
  'perplexity.ai',
  'grok.com', 'x.ai', 'x.com',
  'leonardo.ai',   // couvre app.leonardo.ai et auth.leonardo.ai (suffixe)
  'suno.com',      // couvre clerk.suno.com (auth Clerk : Google/Apple/Microsoft/Discord/tél.)
  'discord.com',   // login Discord proposé par Suno
  'meshy.ai',      // login Google (accounts.google.com déjà couvert) ou e-mail
  // 1.11.0 (relevé dans le code des pages de connexion, novembre 2026).
  // Google AI Studio (aistudio.google.com) : déjà couvert par google.com.
  'chat.qwen.ai',       // Qwen ; Google/GitHub/Apple passent par auth.qwen.ai en navigation dans le panneau (pas de popup)
  'chat.deepseek.com',  // DeepSeek ; Google en navigation dans le panneau, Apple en popup (appleid.apple.com, déjà couvert)
  'ideogram.ai',        // Ideogram ; connexion Firebase : Google par ideogram.ai/__/auth/handler
  'ideogram-prod.firebaseapp.com', // popups Firebase d'Ideogram pour Apple, Microsoft et SSO (hôte exact, pas tout firebaseapp.com)
  'elevenlabs.io',      // ElevenLabs ; connexion Firebase (authDomain elevenlabs.io) : popups Google/Apple/SSO
  // Fournisseurs d'identité fréquents pour les connexions tierces (OAuth/SSO).
  'googleusercontent.com', 'microsoftonline.com', 'live.com', 'appleid.apple.com', 'github.com'
]);

function isAllowedHost(urlStr) {
  try {
    const host = new URL(urlStr).hostname.toLowerCase();
    // Autorise le domaine exact OU n'importe quel sous-domaine (ex. accounts.google.com).
    return ALLOWED_POPUP_HOSTS.some(d => host === d || host.endsWith('.' + d));
  } catch (_) {
    return false; // URL non parsable (about:blank, data:, javascript:) -> refusée
  }
}

function isAllowedWebviewSrc(urlStr) {
  try {
    return new URL(urlStr).protocol === 'https:' && isAllowedHost(urlStr);
  } catch (_) {
    return false;
  }
}

// Une webview doit TOUJOURS avoir sa propre partition persistante (un profil
// = un dossier de cookies). Sans partition, elle partagerait la session de
// l'interface elle-même.
function isValidPartition(partition) {
  if (typeof partition !== 'string' || !partition.startsWith('persist:')) return false;
  const profile = partition.slice('persist:'.length);
  return profile.length > 0 && profile.length <= 200 && !/[\u0000-\u001f\u007f]/.test(profile);
}

// N'expose que le host dans les logs : une URL d'auth complète peut contenir des
// tokens OAuth en query string qu'on n'a pas à écrire dans la console.
function hostOf(urlStr) {
  try { return new URL(urlStr).host; } catch (_) { return '(url illisible)'; }
}

// L'URL est-elle exactement l'interface de l'app (hash/query ignorés) ?
// Depuis la 1.9.0 (phase 3, P5) : app://ovcr/index.html (app-protocol.js).
// L'ancienne adresse file://…/index.html n'est PLUS reconnue.
function isAppIndexUrl(urlStr) {
  return appProtocol.isAppIndexUrl(urlStr);
}

// Un appel IPC n'est accepté que du cadre PRINCIPAL de la fenêtre hôte,
// chargé depuis exactement l'interface (app://ovcr/index.html).
function isTrustedSender(event, mainWindow) {
  const frame = event && event.senderFrame;
  return !!mainWindow && !mainWindow.isDestroyed()
    && event.sender === mainWindow.webContents
    && !!frame && !frame.parent
    && isAppIndexUrl(frame.url);
}

// Liens hors liste ouverts dans le navigateur système par un site autorisé
// (audit phase 2, F4) : au plus 5 par minute et par page (webview ou popup).
// Au-delà, le lien est ignoré : un site ne peut pas inonder le navigateur.
const EXTERNAL_OPEN_LIMIT = Object.freeze({ max: 5, windowMs: 60 * 1000 });

// Limiteur à fenêtre glissante : au plus `max` acceptations sur `windowMs`.
// Pur (l'heure est fournie par l'appelant). Renvoie { allowed, firstRefusal } ;
// firstRefusal ne vaut vrai qu'au premier refus d'une série, pour ne tracer
// qu'une ligne dans le journal par rafale.
function createRateLimiter(max, windowMs) {
  const times = [];
  let refusing = false;
  return (now) => {
    while (times.length && now - times[0] >= windowMs) times.shift();
    if (times.length >= max) {
      const firstRefusal = !refusing;
      refusing = true;
      return { allowed: false, firstRefusal };
    }
    refusing = false;
    times.push(now);
    return { allowed: true, firstRefusal: false };
  };
}

module.exports = {
  EXTERNAL_OPEN_LIMIT,
  createRateLimiter,
  ALLOWED_POPUP_HOSTS,
  isAllowedHost,
  isAllowedPopup: isAllowedHost,
  isAllowedWebviewSrc,
  isValidPartition,
  hostOf,
  isAppIndexUrl,
  isTrustedSender
};
