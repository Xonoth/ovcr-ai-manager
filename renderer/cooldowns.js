// ===== Cooldowns : règles par service, états et libellés (fonctions pures) =====
//
// Chargé en script classique par index.html (window.OVCRCooldowns), testable
// sous Node (test/unit/cooldowns.test.js) et utilisé par le processus
// principal pour valider les règles enregistrées (cooldown-rules-store.js).
//
// Un cooldown est TOUJOURS marqué à la main par l'utilisateur : l'app ne
// détecte pas, et ne prétend pas détecter, l'épuisement réel d'un quota.
//
// Données d'un compte :
//   cooldowns[sid]       échéance, en millisecondes depuis l'époque Unix (UTC) ;
//                        0 = rien de marqué. Seule donnée connue des versions
//                        ≤ 1.11.0, qui la gardent telle quelle.
//   cooldownStarts[sid]  (1.12.0) moment du marquage, même unité. Facultatif :
//                        une version ≤ 1.11.0 le supprime à son premier
//                        enregistrement (champ inconnu) ; l'échéance, elle,
//                        reste. Sans lui, l'heure du marquage est « non
//                        enregistrée » et la cohérence se juge sur la durée
//                        maximale de la règle du service.
// Timestamps UTC : insensibles aux fuseaux et aux changements d'heure (« dans
// 5 h » = 5 vraies heures). Les règles à heure fixe (« chaque samedi à 00:00
// UTC ») sont calculées dans leur fuseau, changements d'heure compris.
//
// Règles (une par service ; défaut ci-dessous, modifiable par l'utilisateur) :
//   { kind: 'duration', minutes }              N minutes après le marquage
//   { kind: 'daily',   time: 'HH:MM', tz }     prochaine occurrence de l'heure
//   { kind: 'weekly',  weekday, time, tz }     weekday : 0 = dimanche … 6 = samedi
//   { kind: 'monthly', day, time, tz }         day 1-31 (dernier jour du mois s'il
//                                              est plus court)
//   tz : 'UTC', 'America/Los_Angeles' ou 'local' (heure de l'ordinateur).
// Une règle ne dit JAMAIS ce que le service accorde réellement : c'est un
// rappel. Les libellés le disent.
//
// États :
//   unknown      rien de marqué (ou terminé depuis plus de 24 h) : l'app ne
//                sait pas si le quota est disponible ;
//   active       marqué épuisé, échéance à venir ;
//   ended        échéance passée depuis moins de 24 h (« terminé à 14:05 ») ;
//   inconsistent impossible pour un marquage : moment du marquage dans le
//                futur, ou (sans moment enregistré) échéance plus lointaine que
//                ce que la règle du service permet -> l'horloge de
//                l'ordinateur a reculé, ou donnée invalide. Signalé, jamais
//                corrigé en silence.

(function (root) {
  'use strict';

  const MIN = 60 * 1000;
  const HOUR = 60 * MIN;
  const DAY = 24 * HOUR;
  const DURATION_MS = 24 * HOUR;             // durée des versions ≤ 1.11.0, et durée par défaut
  const ENDED_VISIBLE_MS = 24 * HOUR;        // « terminé » affiché pendant 24 h
  const CLOCK_TOLERANCE_MS = 10 * MIN;       // petite dérive d'horloge tolérée
  const MAX_SPAN_MS = 32 * DAY;              // écart maximal marquage -> échéance
  const MIN_DURATION_MIN = 5;
  const MAX_DURATION_MIN = 31 * 24 * 60;
  const SERVICE_ID = /^[a-z0-9_-]{1,40}$/;
  const MAX_RULES = 64;

  const TIMEZONES = ['UTC', 'America/Los_Angeles', 'local'];
  const TZ_LABELS = { 'UTC': 'UTC', 'America/Los_Angeles': 'heure du Pacifique', 'local': 'heure de l\'ordinateur' };
  const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  const KINDS = ['duration', 'daily', 'weekly', 'monthly'];

  const isTs = v => typeof v === 'number' && Number.isFinite(v) && v > 0;
  const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
  const pad2 = n => String(n).padStart(2, '0');

  // ------------------------------------------------------------ Règles --

  const duration = minutes => ({ kind: 'duration', minutes });
  const DEFAULT_RULE = Object.freeze(duration(24 * 60));

  // Règle par défaut de chaque service et règle publiée par le service
  // (relevée sur ses pages officielles le 28/11/2026 ; « non publié » plutôt
  // qu'une estimation). Affichée dans la fenêtre « Durées de cooldown ».
  // À relire quand un service change ses conditions.
  const SERVICE_DEFAULTS = Object.freeze({
    claude: { rule: duration(5 * 60), note: 'Aide de Claude : limite par session, remise à zéro 5 h après le premier message de la session ; nombre de messages non publié.' },
    chatgpt: { rule: duration(24 * 60), note: 'FAQ d\'OpenAI : messages texte « illimités » sous réserve de protections contre les abus ; images, fichiers et analyse de données ont leurs propres limites, non chiffrées. ChatGPT indique quand réessayer.' },
    gemini: { rule: duration(5 * 60), note: 'Aide de Gemini : limites selon la puissance de calcul utilisée, renouvelées toutes les 5 h jusqu\'à un plafond hebdomadaire ; nombres non publiés.' },
    zeta: { rule: duration(24 * 60), note: 'Non publié pour le chat (seuls les forfaits payants et l\'API sont documentés).' },
    perplexity: { rule: duration(24 * 60), note: 'Aide de Perplexity : 3 Pro Search par jour et 1 Research par mois ; mode de remise à zéro non publié.' },
    grok: { rule: duration(24 * 60), note: 'FAQ de xAI : des limites gratuites existent, remises à zéro selon leur propre calendrier ; durée et nombre non publiés.' },
    leonardo: { rule: duration(24 * 60), note: 'Aide de Leonardo : 150 jetons par jour, renouvelés toutes les 24 h à une heure propre au compte (survoler le compteur de jetons).' },
    suno: { rule: duration(24 * 60), note: 'Aide de Suno : jusqu\'à 50 crédits par jour, renouvelés une fois par jour en heure UTC ; heure exacte non publiée.' },
    meshy: { rule: { kind: 'monthly', day: 1, time: '00:00', tz: 'UTC' }, note: 'Aide de Meshy : crédits gratuits remis à zéro le 1er de chaque mois à 00:00 UTC.' },
    aistudio: { rule: duration(24 * 60), note: 'Doc de l\'API Gemini : quotas journaliers remis à zéro à minuit, heure du Pacifique ; rien de publié pour l\'interface web d\'AI Studio.' },
    qwen: { rule: duration(24 * 60), note: 'Non publié (les conditions mentionnent des quotas modifiables).' },
    deepseek: { rule: duration(24 * 60), note: 'Non publié.' },
    ideogram: { rule: { kind: 'weekly', weekday: 6, time: '00:00', tz: 'UTC' }, note: 'Aide d\'Ideogram : crédits gratuits hebdomadaires (comptes éligibles), remis à zéro chaque samedi à 00:00 UTC.' },
    elevenlabs: { rule: duration(24 * 60), note: 'Tarifs d\'ElevenLabs : 10 000 crédits par mois ; date de remise à zéro du forfait gratuit non précisée (abonnements : jour d\'inscription).' }
  });
  const NOTES_CHECKED = '28/11/2026';

  // Règle valide (copie propre, champs connus seulement) ou null.
  function normalizeRule(r) {
    if (!r || typeof r !== 'object' || Array.isArray(r) || !KINDS.includes(r.kind)) return null;
    if (r.kind === 'duration') return isInt(r.minutes, MIN_DURATION_MIN, MAX_DURATION_MIN) ? duration(r.minutes) : null;
    if (typeof r.time !== 'string' || !TIME.test(r.time) || !TIMEZONES.includes(r.tz)) return null;
    if (r.kind === 'daily') return { kind: 'daily', time: r.time, tz: r.tz };
    if (r.kind === 'weekly') return isInt(r.weekday, 0, 6) ? { kind: 'weekly', weekday: r.weekday, time: r.time, tz: r.tz } : null;
    return isInt(r.day, 1, 31) ? { kind: 'monthly', day: r.day, time: r.time, tz: r.tz } : null;
  }

  // Objet { sid: règle } (règles choisies par l'utilisateur). Les entrées
  // invalides sont écartées et comptées : jamais une erreur bloquante, une
  // règle perdue retombe simplement sur le défaut du service.
  function normalizeRules(obj) {
    const rules = {};
    let dropped = 0;
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { rules, dropped: obj == null ? 0 : 1 };
    for (const [sid, r] of Object.entries(obj)) {
      const n = SERVICE_ID.test(sid) && Object.keys(rules).length < MAX_RULES ? normalizeRule(r) : null;
      if (n) rules[sid] = n;
      else dropped++;
    }
    return { rules, dropped };
  }

  const sameRule = (a, b) => JSON.stringify(normalizeRule(a)) === JSON.stringify(normalizeRule(b));
  const defaultRule = sid => (SERVICE_DEFAULTS[sid] ? SERVICE_DEFAULTS[sid].rule : DEFAULT_RULE);
  const ruleFor = (sid, overrides) => (overrides && normalizeRule(overrides[sid])) || defaultRule(sid);

  // ------------------------------------------------- Calcul des échéances --

  const formatters = {};
  function formatterFor(tz) {
    if (!formatters[tz]) {
      formatters[tz] = new Intl.DateTimeFormat('en-US', {
        timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit'
      });
    }
    return formatters[tz];
  }

  // Date et heure murales de l'instant ts dans le fuseau tz.
  function partsIn(ts, tz) {
    const d = new Date(ts);
    if (tz === 'local') return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), h: d.getHours(), mi: d.getMinutes(), s: d.getSeconds() };
    if (tz === 'UTC') return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds() };
    const p = {};
    for (const x of formatterFor(tz).formatToParts(d)) p[x.type] = x.value;
    return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute, s: +p.second };
  }

  // Écart (ms) entre l'heure murale du fuseau et UTC à l'instant ts.
  function offsetAt(ts, tz) {
    const p = partsIn(ts, tz);
    return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(ts / 1000) * 1000;
  }

  // Instant UTC d'une heure murale dans le fuseau tz. Heure inexistante (saut
  // de printemps) : décalée d'une heure ; heure doublée (automne) : la première.
  function wallToTs(y, m, d, h, mi, tz) {
    if (tz === 'local') return new Date(y, m - 1, d, h, mi).getTime();
    const guess = Date.UTC(y, m - 1, d, h, mi);
    if (tz === 'UTC') return guess;
    let t = guess - offsetAt(guess, tz);
    const t2 = guess - offsetAt(t, tz);
    if (t2 !== t) t = Math.min(t, t2);
    return t;
  }

  // Échéance d'un marquage fait à `now` selon `rule` : maintenant + durée, ou
  // prochaine occurrence (strictement future) de l'heure fixe.
  function nextReset(rule, now) {
    const r = normalizeRule(rule) || DEFAULT_RULE;
    if (r.kind === 'duration') return now + r.minutes * MIN;
    const [hh, mm] = r.time.split(':').map(Number);
    const p = partsIn(now, r.tz);
    for (let k = 0; k <= 62; k++) {
      const c = new Date(Date.UTC(p.y, p.m - 1, p.d + k));
      const y = c.getUTCFullYear(), m = c.getUTCMonth() + 1, d = c.getUTCDate();
      if (r.kind === 'weekly' && c.getUTCDay() !== r.weekday) continue;
      if (r.kind === 'monthly' && d !== Math.min(r.day, new Date(Date.UTC(y, m, 0)).getUTCDate())) continue;
      const t = wallToTs(y, m, d, hh, mm, r.tz);
      if (t > now) return t;
    }
    return now + DURATION_MS; // inatteignable (une occurrence existe toujours en 62 jours)
  }

  // Écart maximal entre un marquage et son échéance pour cette règle (une
  // heure de marge pour les changements d'heure des règles à heure fixe).
  function maxSpanOf(rule) {
    const r = normalizeRule(rule) || DEFAULT_RULE;
    if (r.kind === 'duration') return r.minutes * MIN;
    if (r.kind === 'daily') return DAY + HOUR;
    if (r.kind === 'weekly') return 7 * DAY + HOUR;
    return 31 * DAY + HOUR;
  }

  const newEnd = (now, rule) => nextReset(rule || DEFAULT_RULE, now);

  // Échéance saisie à la main (heure indiquée par le service) : dans le
  // futur, et pas plus loin que l'écart maximal autorisé.
  const isValidManualEnd = (end, now) => isTs(end) && end > now && end - now <= MAX_SPAN_MS - CLOCK_TOLERANCE_MS;

  // Moment du marquage utilisable avec cette échéance, sinon null.
  const validMark = (markedAt, end) => (isTs(markedAt) && isTs(end) && markedAt < end && end - markedAt <= MAX_SPAN_MS ? markedAt : null);

  // Ancienne déduction (≤ 1.11.0, durée fixe de 24 h).
  const markedAt = end => end - DURATION_MS;

  // ------------------------------------------------------------ États --

  // info (facultatif) : { markedAt, maxSpan } — moment du marquage enregistré,
  // et écart maximal de la règle du service (si le marquage n'est pas connu).
  // Sans info : règles des versions ≤ 1.11.0 (24 h).
  function state(end, now, info) {
    if (!isTs(end)) return 'unknown';
    const mark = validMark(info && info.markedAt, end);
    if (mark !== null) {
      if (mark - now > CLOCK_TOLERANCE_MS) return 'inconsistent';
    } else {
      const span = Math.max(DURATION_MS, (info && info.maxSpan) || 0);
      if (end - now > span + CLOCK_TOLERANCE_MS) return 'inconsistent';
    }
    if (end > now) return 'active';
    if (now - end <= ENDED_VISIBLE_MS) return 'ended';
    return 'unknown';
  }

  // Le service est-il compté « hors cooldown » ? (un état incohérent reste
  // compté comme épuisé : c'est ce que l'utilisateur avait marqué)
  const isAvailable = (end, now, info) => {
    const s = state(end, now, info);
    return s !== 'active' && s !== 'inconsistent';
  };

  // ---------------------------------------------------------- Libellés --

  // « ⏳ 5h 07m » (à la minute, arrondi bas) ; « ⏳ 3j 04h » au-delà de 48 h.
  function formatRemaining(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(totalSec / 3600);
    if (h >= 48) return `⏳ ${Math.floor(h / 24)}j ${pad2(h % 24)}h`;
    const m = Math.floor((totalSec % 3600) / 60);
    return `⏳ ${h}h ${pad2(m)}m`;
  }

  // Heure locale lisible, avec le jour si ce n'est pas aujourd'hui.
  function formatClock(ts, now) {
    const d = new Date(ts);
    const hm = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diffDays = Math.round((day(d) - day(new Date(now))) / (24 * HOUR));
    if (diffDays === 0) return hm;
    if (diffDays === -1) return `hier ${hm}`;
    if (diffDays === 1) return `demain ${hm}`;
    return `${d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })} ${hm}`;
  }

  // « 5 h », « 24 h », « 1 h 30 », « 3 jours ».
  function durationText(minutes) {
    if (minutes >= 2 * 1440 && minutes % 1440 === 0) return `${minutes / 1440} jours`;
    const h = Math.floor(minutes / 60), m = minutes % 60;
    if (m === 0) return `${h} h`;
    return h ? `${h} h ${pad2(m)}` : `${m} min`;
  }

  // Libellé court du bouton « Épuiser (…) » (la colonne est étroite).
  function ruleShort(rule) {
    const r = normalizeRule(rule) || DEFAULT_RULE;
    if (r.kind === 'duration') {
      const n = r.minutes;
      if (n >= 2 * 1440 && n % 1440 === 0) return `${n / 1440}j`;
      if (n % 60 === 0) return `${n / 60}h`;
      return `${Math.floor(n / 60)}h${pad2(n % 60)}`;
    }
    return { daily: 'jour', weekly: 'sem.', monthly: 'mois' }[r.kind];
  }

  // Description complète d'une règle.
  function ruleLong(rule) {
    const r = normalizeRule(rule) || DEFAULT_RULE;
    if (r.kind === 'duration') return `${durationText(r.minutes)} après le marquage`;
    const at = `à ${r.time} ${TZ_LABELS[r.tz]}`;
    if (r.kind === 'daily') return `chaque jour ${at}`;
    if (r.kind === 'weekly') return `chaque ${WEEKDAYS[r.weekday]} ${at}`;
    return `le ${r.day === 1 ? '1er' : r.day} de chaque mois ${at}${r.day > 28 ? ' (ou le dernier jour du mois)' : ''}`;
  }

  // « dans 5 h » / « chaque samedi à 00:00 UTC, soit 05/12 01:00 ».
  function reminderText(rule, now) {
    const r = normalizeRule(rule) || DEFAULT_RULE;
    if (r.kind === 'duration') return `dans ${durationText(r.minutes)}`;
    return `${ruleLong(r)}, soit ${formatClock(nextReset(r, now), now)}`;
  }

  // Libellé + infobulle du bouton de cooldown, et besoin de confirmation.
  // info (facultatif) : { markedAt, rule, maxSpan }.
  function view(end, now, info) {
    const rule = (info && normalizeRule(info.rule)) || DEFAULT_RULE;
    const maxSpan = (info && info.maxSpan) || maxSpanOf(rule);
    const s = state(end, now, { markedAt: info && info.markedAt, maxSpan });
    const mark = validMark(info && info.markedAt, end);
    const markText = mark !== null ? formatClock(mark, now) : '';
    const rightClick = ' Clic droit : saisir l\'heure de remise à zéro indiquée par le service.';
    switch (s) {
      case 'active':
        return {
          state: s,
          text: formatRemaining(end - now),
          title: `Marqué épuisé (manuellement${mark !== null ? `) ${markText}` : ', heure du marquage non enregistrée)'} — fin prévue ${formatClock(end, now)}. L'app ne lit pas le quota réel. Cliquer pour annuler le cooldown.${rightClick}`,
          confirmToChange: true
        };
      case 'ended':
        return {
          state: s,
          text: `✓ Fini ${formatClock(end, now)}`,
          title: `Cooldown terminé ${formatClock(end, now)}${mark !== null ? ` (marqué ${markText})` : ''}. L'app ne vérifie pas le quota réel. Cliquer pour marquer de nouveau épuisé (rappel ${reminderText(rule, now)}).${rightClick}`,
          confirmToChange: false
        };
      case 'inconsistent':
        return {
          state: s,
          text: '⚠ Échéance incohérente',
          title: mark !== null
            ? `Marqué ${formatClock(mark, now)}, plus tard que l'heure actuelle : l'horloge de l'ordinateur a probablement reculé. Fin enregistrée ${formatClock(end, now)}. Cliquer pour réinitialiser ce cooldown.`
            : `Fin enregistrée ${formatClock(end, now)} : plus de ${durationText(Math.round(Math.max(DURATION_MS, maxSpan) / MIN))} dans le futur. L'horloge de l'ordinateur a probablement changé. Cliquer pour réinitialiser ce cooldown.`,
          confirmToChange: true
        };
      default:
        return {
          state: 'unknown',
          text: `Épuiser (${ruleShort(rule)})`,
          title: `Aucun cooldown suivi : l'app ne connaît pas l'état réel du quota. Cliquer quand le quota est épuisé (rappel ${reminderText(rule, now)}).${rightClick}`,
          confirmToChange: false
        };
    }
  }

  // Libellé court d'une pastille (1.13.0) à partir de view() : « libre »
  // (aucun cooldown marqué : l'app ne connaît pas le quota réel, l'infobulle
  // le dit), « ⏳ 5h 07m », « ✓ 14:05 », « ⚠ Incohérent ».
  function shortText(v) {
    switch (v && v.state) {
      case 'active': return v.text;
      case 'ended': return v.text.replace('✓ Fini ', '✓ ');
      case 'inconsistent': return '⚠ Incohérent';
      default: return 'libre';
    }
  }

  // Signature des états (pour ne refaire le rendu que lors d'un changement
  // d'état : activation, fin, expiration de l'affichage « terminé »).
  // infoFor(acc, sid) (facultatif) : même info que pour state().
  function signature(accounts, now, infoFor) {
    let sig = '';
    for (const acc of accounts) {
      const cds = acc && acc.cooldowns ? acc.cooldowns : {};
      for (const sid of Object.keys(cds)) sig += state(cds[sid], now, infoFor ? infoFor(acc, sid) : undefined)[0];
      sig += '|';
    }
    return sig;
  }

  const api = {
    state, isAvailable, newEnd, markedAt, formatRemaining, formatClock, view, shortText, signature,
    normalizeRule, normalizeRules, sameRule, defaultRule, ruleFor, nextReset, maxSpanOf, validMark, isValidManualEnd,
    durationText, ruleShort, ruleLong, reminderText, partsIn, wallToTs,
    SERVICE_DEFAULTS, NOTES_CHECKED, DEFAULT_RULE, TIMEZONES, TZ_LABELS, WEEKDAYS, KINDS,
    DURATION_MS, ENDED_VISIBLE_MS, CLOCK_TOLERANCE_MS, MAX_SPAN_MS, MIN_DURATION_MIN, MAX_DURATION_MIN
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OVCRCooldowns = api;
})(typeof window !== 'undefined' ? window : globalThis);
