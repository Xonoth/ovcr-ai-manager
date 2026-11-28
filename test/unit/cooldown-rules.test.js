// Tests unitaires — cooldowns de la 1.12.0 (renderer/cooldowns.js) : règle par
// service (durée ou heure fixe), moment du marquage, changements d'heure et
// d'horloge, compatibilité avec la 1.11.0 (copie conforme dans test/fixtures).
//
// Fuseau imposé : Europe/Paris (changements d'heure réels).
process.env.TZ = 'Europe/Paris';

const test = require('node:test');
const assert = require('node:assert/strict');
const CD = require('../../renderer/cooldowns');
const OLD = require('../fixtures/cooldowns-1.11.0');

const MIN = 60 * 1000;
const H = 60 * MIN;
const D = 24 * H;
const at = iso => Date.parse(iso);
const info = (sid, markedAt, rules) => {
  const rule = CD.ruleFor(sid, rules);
  return { rule, markedAt, maxSpan: CD.maxSpanOf(rule) };
};

test('règles par défaut : 5 h pour Claude et Gemini, heure fixe pour Meshy et Ideogram, 24 h ailleurs', () => {
  assert.deepEqual(CD.defaultRule('claude'), { kind: 'duration', minutes: 300 });
  assert.deepEqual(CD.defaultRule('gemini'), { kind: 'duration', minutes: 300 });
  assert.deepEqual(CD.defaultRule('meshy'), { kind: 'monthly', day: 1, time: '00:00', tz: 'UTC' });
  assert.deepEqual(CD.defaultRule('ideogram'), { kind: 'weekly', weekday: 6, time: '00:00', tz: 'UTC' });
  for (const sid of ['chatgpt', 'zeta', 'perplexity', 'grok', 'leonardo', 'suno', 'aistudio', 'qwen', 'deepseek', 'elevenlabs']) {
    assert.deepEqual(CD.defaultRule(sid), { kind: 'duration', minutes: 1440 }, sid);
  }
  assert.deepEqual(CD.defaultRule('service-inconnu'), { kind: 'duration', minutes: 1440 });
  assert.equal(Object.keys(CD.SERVICE_DEFAULTS).length, 14);
  for (const sid of Object.keys(CD.SERVICE_DEFAULTS)) assert.ok(CD.SERVICE_DEFAULTS[sid].note.length > 5, sid);
});

test('règle remplacée par l\'utilisateur : prise en compte ; invalide -> défaut du service', () => {
  assert.deepEqual(CD.ruleFor('claude', { claude: { kind: 'duration', minutes: 120 } }), { kind: 'duration', minutes: 120 });
  assert.deepEqual(CD.ruleFor('claude', { claude: { kind: 'duration', minutes: 2 } }), CD.defaultRule('claude'), 'moins de 5 min refusé');
  assert.deepEqual(CD.ruleFor('claude', { claude: { kind: 'daily', time: '25:00', tz: 'UTC' } }), CD.defaultRule('claude'));
  assert.deepEqual(CD.ruleFor('claude', null), CD.defaultRule('claude'));
});

test('normalizeRule / normalizeRules : champs connus seulement, entrées invalides écartées et comptées', () => {
  assert.deepEqual(CD.normalizeRule({ kind: 'weekly', weekday: 6, time: '00:00', tz: 'UTC', extra: 1 }), { kind: 'weekly', weekday: 6, time: '00:00', tz: 'UTC' });
  assert.equal(CD.normalizeRule({ kind: 'weekly', weekday: 7, time: '00:00', tz: 'UTC' }), null);
  assert.equal(CD.normalizeRule({ kind: 'monthly', day: 0, time: '00:00', tz: 'UTC' }), null);
  assert.equal(CD.normalizeRule({ kind: 'daily', time: '08:00', tz: 'Europe/Paris' }), null, 'fuseau hors liste');
  assert.equal(CD.normalizeRule({ kind: 'daily', time: '8:00', tz: 'UTC' }), null);
  assert.equal(CD.normalizeRule({ kind: 'duration', minutes: 31 * 1440 + 1 }), null);
  assert.equal(CD.normalizeRule({ kind: 'duration', minutes: 1.5 }), null);
  assert.equal(CD.normalizeRule('24h'), null);
  const r = CD.normalizeRules({ claude: { kind: 'duration', minutes: 60 }, 'Pas Un Id': { kind: 'duration', minutes: 60 }, grok: { kind: '?' } });
  assert.deepEqual(r, { rules: { claude: { kind: 'duration', minutes: 60 } }, dropped: 2 });
  assert.deepEqual(CD.normalizeRules([1, 2]), { rules: {}, dropped: 1 });
  assert.deepEqual(CD.normalizeRules(undefined), { rules: {}, dropped: 0 });
  assert.equal(CD.sameRule({ kind: 'duration', minutes: 300 }, CD.defaultRule('claude')), true);
  assert.equal(CD.sameRule({ kind: 'duration', minutes: 301 }, CD.defaultRule('claude')), false);
});

test('durées différentes : échéance = marquage + durée du service', () => {
  const now = at('2026-11-28T15:00:00Z');
  assert.equal(CD.newEnd(now, CD.defaultRule('claude')) - now, 5 * H);
  assert.equal(CD.newEnd(now, CD.defaultRule('chatgpt')) - now, 24 * H);
  assert.equal(CD.newEnd(now, { kind: 'duration', minutes: 90 }) - now, 90 * MIN);
  assert.equal(CD.newEnd(now, { kind: 'duration', minutes: 3 * 1440 }) - now, 3 * D);
  assert.equal(CD.newEnd(now) - now, 24 * H, 'sans règle : 24 h comme avant');
});

test('durée et changement d\'heure : 5 vraies heures à travers la nuit du 25 octobre', () => {
  const marked = at('2026-10-25T00:30:00Z'); // 02:30 à Paris (heure d'été), une demi-heure avant le recul
  const end = CD.newEnd(marked, CD.defaultRule('claude'));
  assert.equal(end - marked, 5 * H);
  assert.equal(new Date(end).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }), '06:30', '02:30 + 5 h avec une heure reculée');
});

test('heure fixe UTC : Ideogram (samedi 00:00 UTC) et Meshy (1er du mois 00:00 UTC)', () => {
  const sat = CD.defaultRule('ideogram'), first = CD.defaultRule('meshy');
  assert.equal(CD.nextReset(sat, at('2026-11-28T15:00:00Z')), at('2026-12-05T00:00:00Z'), 'samedi après-midi -> samedi suivant');
  assert.equal(CD.nextReset(sat, at('2026-11-27T23:59:00Z')), at('2026-11-28T00:00:00Z'), 'vendredi soir -> le lendemain');
  assert.equal(CD.nextReset(sat, at('2026-11-28T00:00:00Z')), at('2026-12-05T00:00:00Z'), 'pile à l\'heure : la suivante');
  assert.equal(CD.nextReset(first, at('2026-11-28T15:00:00Z')), at('2026-12-01T00:00:00Z'));
  assert.equal(CD.nextReset(first, at('2026-12-31T23:30:00Z')), at('2027-01-01T00:00:00Z'), 'changement d\'année');
  assert.equal(CD.nextReset({ kind: 'monthly', day: 31, time: '00:00', tz: 'UTC' }, at('2027-02-10T00:00:00Z')), at('2027-02-28T00:00:00Z'), 'mois court : dernier jour');
  assert.equal(CD.nextReset({ kind: 'monthly', day: 29, time: '00:00', tz: 'UTC' }, at('2028-02-10T00:00:00Z')), at('2028-02-29T00:00:00Z'), 'année bissextile');
});

test('heure fixe, heure du Pacifique : minuit selon l\'heure d\'été ou d\'hiver de Los Angeles', () => {
  const pt = { kind: 'daily', time: '00:00', tz: 'America/Los_Angeles' };
  assert.equal(CD.nextReset(pt, at('2026-07-01T12:00:00Z')), at('2026-07-02T07:00:00Z'), 'été : UTC−7');
  assert.equal(CD.nextReset(pt, at('2026-11-28T15:00:00Z')), at('2026-11-29T08:00:00Z'), 'hiver : UTC−8');
  // Fin de l'heure d'été le dimanche 1er novembre 2026 (02:00 -> 01:00) : la journée dure 25 h.
  assert.equal(CD.nextReset(pt, at('2026-10-31T12:00:00Z')), at('2026-11-01T07:00:00Z'));
  assert.equal(CD.nextReset(pt, at('2026-11-01T07:00:00Z')), at('2026-11-02T08:00:00Z'), '25 vraies heures plus tard');
  // Début de l'heure d'été le dimanche 8 mars 2026 : la journée dure 23 h.
  assert.equal(CD.nextReset(pt, at('2026-03-08T08:00:00Z')), at('2026-03-09T07:00:00Z'), '23 vraies heures plus tard');
  assert.ok(at('2026-11-02T08:00:00Z') - at('2026-11-01T07:00:00Z') <= CD.maxSpanOf(pt), 'dans la marge d\'une règle quotidienne');
});

test('heure fixe, heure de l\'ordinateur (Europe/Paris) : changements d\'heure', () => {
  const local = { kind: 'daily', time: '00:00', tz: 'local' };
  // Nuit du 24 au 25 octobre 2026 : passage à l'heure d'hiver.
  assert.equal(CD.nextReset(local, at('2026-10-24T12:00:00Z')), at('2026-10-24T22:00:00Z'), 'minuit heure d\'été (UTC+2)');
  assert.equal(CD.nextReset(local, at('2026-10-24T22:00:00Z')), at('2026-10-25T23:00:00Z'), 'minuit suivant, heure d\'hiver (UTC+1)');
  const weekly = { kind: 'weekly', weekday: 1, time: '09:00', tz: 'local' };
  assert.equal(CD.nextReset(weekly, at('2026-03-28T12:00:00Z')), at('2026-03-30T07:00:00Z'), 'lundi 09:00 après le passage à l\'heure d\'été');
});

test('libellés courts et longs des règles', () => {
  assert.equal(CD.ruleShort(CD.defaultRule('claude')), '5h');
  assert.equal(CD.ruleShort(CD.defaultRule('chatgpt')), '24h');
  assert.equal(CD.ruleShort({ kind: 'duration', minutes: 90 }), '1h30');
  assert.equal(CD.ruleShort({ kind: 'duration', minutes: 3 * 1440 }), '3j');
  assert.equal(CD.ruleShort(CD.defaultRule('ideogram')), 'sem.');
  assert.equal(CD.ruleShort(CD.defaultRule('meshy')), 'mois');
  assert.equal(CD.ruleShort({ kind: 'daily', time: '00:00', tz: 'UTC' }), 'jour');
  assert.equal(CD.ruleLong(CD.defaultRule('ideogram')), 'chaque samedi à 00:00 UTC');
  assert.equal(CD.ruleLong(CD.defaultRule('meshy')), 'le 1er de chaque mois à 00:00 UTC');
  assert.equal(CD.ruleLong({ kind: 'daily', time: '00:00', tz: 'America/Los_Angeles' }), 'chaque jour à 00:00 heure du Pacifique');
  assert.equal(CD.ruleLong({ kind: 'duration', minutes: 300 }), '5 h après le marquage');
  assert.match(CD.ruleLong({ kind: 'monthly', day: 31, time: '00:00', tz: 'UTC' }), /dernier jour du mois/);
  assert.equal(CD.durationText(45), '45 min');
  assert.equal(CD.durationText(90), '1 h 30');
});

test('décompte au-delà de 48 h : jours et heures', () => {
  assert.equal(CD.formatRemaining(47 * H + 59 * MIN), '⏳ 47h 59m');
  assert.equal(CD.formatRemaining(48 * H), '⏳ 2j 00h');
  assert.equal(CD.formatRemaining(6 * D + 5 * H + 30 * MIN), '⏳ 6j 05h');
});

test('moment du marquage enregistré : affiché, et un cooldown long n\'est pas « incohérent »', () => {
  const marked = at('2026-11-28T15:00:00Z');
  const end = CD.newEnd(marked, CD.defaultRule('meshy')); // 01/12 00:00 UTC, dans 2 j 9 h
  const i = info('meshy', marked);
  assert.equal(CD.state(end, marked + H, i), 'active');
  const v = CD.view(end, marked + H, i);
  assert.equal(v.text, '⏳ 2j 08h');
  assert.match(v.title, /Marqué épuisé \(manuellement\) 16:00 — fin prévue 01\/12 01:00/);
  assert.match(v.title, /ne lit pas le quota réel/);
});

test('changement d\'horloge : marquage dans le futur -> incohérent ; petite dérive tolérée', () => {
  const marked = at('2026-11-28T15:00:00Z');
  const end = CD.newEnd(marked, CD.defaultRule('claude'));
  const i = info('claude', marked);
  assert.equal(CD.state(end, marked - 2 * H, i), 'inconsistent', 'horloge reculée de 2 h');
  assert.match(CD.view(end, marked - 2 * H, i).title, /plus tard que l'heure actuelle/);
  assert.equal(CD.isAvailable(end, marked - 2 * H, i), false, 'compté épuisé');
  assert.equal(CD.view(end, marked - 2 * H, i).confirmToChange, true);
  assert.equal(CD.state(end, marked - 5 * MIN, i), 'active', 'dérive NTP tolérée');
  assert.equal(CD.state(end, end + 3 * H, i), 'ended', 'horloge avancée : simplement fini plus tôt');
  // Moment du marquage incompatible avec l'échéance : ignoré.
  assert.equal(CD.validMark(end + 1, end), null);
  assert.equal(CD.validMark(end - CD.MAX_SPAN_MS - 1, end), null);
  assert.equal(CD.validMark(marked, end), marked);
});

test('sans moment du marquage : cohérence jugée sur la règle du service', () => {
  const now = at('2026-11-28T15:00:00Z');
  // Échéance à 2 j 9 h : plausible pour Meshy (mensuel), pas pour Claude (5 h, plancher historique de 24 h).
  const end = at('2026-12-01T00:00:00Z');
  assert.equal(CD.state(end, now, info('meshy')), 'active');
  assert.match(CD.view(end, now, info('meshy')).title, /heure du marquage non enregistrée/);
  assert.equal(CD.state(end, now, info('claude')), 'inconsistent');
  assert.match(CD.view(end, now, info('claude')).title, /plus de 24 h dans le futur/);
  // Claude, 20 h restantes sans moment connu : marquage d'une ancienne version (24 h) -> actif.
  assert.equal(CD.state(now + 20 * H, now, info('claude')), 'active');
});

test('cooldowns en cours avant la mise à jour : échéance inchangée, même état qu\'en 1.11.0', () => {
  const marked = at('2026-11-28T10:00:00Z');
  const end = OLD.newEnd(marked); // marqué par la 1.11.0 : +24 h
  assert.equal(CD.markedAt(end), marked, 'moment déduit au premier lancement : exact');
  for (const now of [marked + H, marked + 23 * H, end + H, end + 25 * H]) {
    // Moment déduit à la première ouverture de la 1.12.0 (échéance − 24 h), ou absent.
    for (const mark of [CD.markedAt(end), undefined]) {
      for (const sid of ['claude', 'chatgpt', 'meshy', 'ideogram']) {
        assert.equal(CD.state(end, now, info(sid, mark)), OLD.state(end, now), `${sid} à +${(now - marked) / H} h`);
      }
    }
  }
});

test('version plus ancienne (1.11.0) : ce qu\'elle affiche d\'un cooldown de plus de 24 h', () => {
  const marked = at('2026-11-28T15:00:00Z');
  const end = CD.newEnd(marked, CD.defaultRule('ideogram')); // samedi 05/12 00:00 UTC, dans 6 j 9 h
  const v = OLD.view(end, marked + H);
  assert.equal(v.state, 'inconsistent');
  assert.equal(v.text, '⚠ Échéance incohérente');
  assert.equal(OLD.isAvailable(end, marked + H), false, 'toujours compté épuisé');
  assert.equal(v.confirmToChange, true, 'remis à zéro seulement après deux clics');
  // Dans les dernières 24 h, la 1.11.0 affiche un décompte normal.
  assert.equal(OLD.state(end, end - 23 * H), 'active');
  // Un cooldown de 5 h (Claude) est lu normalement par la 1.11.0.
  const c = CD.newEnd(marked, CD.defaultRule('claude'));
  assert.equal(OLD.state(c, marked + H), 'active');
  assert.equal(OLD.view(c, marked + H).text, '⏳ 4h 00m');
});

test('libellés : jamais de prétention de connaître le quota réel, quel que soit le service', () => {
  const now = at('2026-11-28T15:00:00Z');
  for (const sid of Object.keys(CD.SERVICE_DEFAULTS)) {
    const end = CD.newEnd(now, CD.defaultRule(sid));
    const views = [
      CD.view(0, now, info(sid)), CD.view(end, now + MIN, info(sid, now)),
      CD.view(end, end + H, info(sid, now)), CD.view(end, now - 2 * H, info(sid, now))
    ];
    assert.deepEqual(views.map(v => v.state), ['unknown', 'active', 'ended', 'inconsistent'], sid);
    for (const v of views) {
      assert.doesNotMatch(v.title + v.text, /détect|quota restant|crédits restants/i, sid);
      if (v.state !== 'inconsistent') assert.match(v.title, /quota réel|état réel du quota/, sid);
    }
    assert.match(views[0].text, /^Épuiser \(/);
  }
  assert.match(CD.view(0, now, info('ideogram')).title, /chaque samedi à 00:00 UTC, soit /);
  assert.match(CD.view(0, now, info('claude')).title, /rappel dans 5 h/);
  assert.equal(CD.view(0, now, info('chatgpt')).text, 'Épuiser (24h)');
});

test('échéance saisie à la main : dans le futur, à moins de 31 jours', () => {
  const now = at('2026-11-28T15:00:00Z');
  assert.equal(CD.isValidManualEnd(now + H, now), true);
  assert.equal(CD.isValidManualEnd(now + 30 * D, now), true);
  assert.equal(CD.isValidManualEnd(now, now), false);
  assert.equal(CD.isValidManualEnd(now - H, now), false);
  assert.equal(CD.isValidManualEnd(now + 33 * D, now), false);
  assert.equal(CD.isValidManualEnd(NaN, now), false);
});

test('signature avec règles : un cooldown long ne bascule pas sans cesse', () => {
  const now = at('2026-11-28T15:00:00Z');
  const end = CD.newEnd(now, CD.defaultRule('meshy'));
  const accs = [{ cooldowns: { meshy: end }, cooldownStarts: { meshy: now } }];
  const infoFor = (acc, sid) => info(sid, acc.cooldownStarts[sid]);
  assert.equal(CD.signature(accs, now + H, infoFor), 'a|');
  assert.equal(CD.signature(accs, now + 2 * D, infoFor), 'a|');
  assert.equal(CD.signature(accs, end + 1, infoFor), 'e|');
});
