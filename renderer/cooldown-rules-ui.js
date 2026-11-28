// ===== [OVCR] AI Manager — règles de cooldown par service (renderer/cooldown-rules-ui.js) =====
//
// 1.12.0. Deux fenêtres :
//   - « Durées de cooldown » (bouton de l'en-tête des comptes) : la règle de
//     chaque service (durée après le marquage, ou remise à zéro à heure fixe),
//     avec la règle publiée par le service et un retour au défaut. Ne change
//     que les PROCHAINS marquages : les cooldowns en cours gardent leur
//     échéance. Enregistré par le main (cooldown-rules-store.js), qui valide.
//   - « Échéance du cooldown » (clic droit sur un bouton de cooldown) : saisir
//     l'heure de remise à zéro indiquée par le service lui-même, ou annuler.
// Les libellés ne prétendent jamais connaître le quota réel.
//
// Ne fait rien au chargement : app.js appelle OVCR.cooldownRulesUi.init().
// Définit window.openCooldownRules et window.openCooldownEnd.

(function () {
  'use strict';

  const KIND_LABELS = [
    ['duration', 'Durée après le marquage'],
    ['daily', 'Chaque jour à heure fixe'],
    ['weekly', 'Chaque semaine'],
    ['monthly', 'Chaque mois']
  ];
  const UNITS = [['min', 'minutes', 1], ['h', 'heures', 60], ['d', 'jours', 1440]];

  // ctx : { api, SERVICES, CD, renderAccounts, cdInfo(acc, sid), setCooldownEnd(accId, svcId, end) }.
  function init({ api, SERVICES, CD, renderAccounts, cdInfo, setCooldownEnd }) {
    const { showToast } = OVCR;
    const state = OVCR.state;

    const el = (tag, cls, text) => {
      const e = document.createElement(tag);
      if (cls) e.className = cls;
      if (text != null) e.textContent = text;
      return e;
    };
    const option = (value, label, selected) => {
      const o = el('option', null, label);
      o.value = String(value);
      if (selected) o.selected = true;
      return o;
    };

    // Fenêtre modale construite à la volée (même forme que transfer-ui.js).
    // buttons : [{ key, label, primary, danger, onClick(close, btn) }]. Échap ferme.
    function openDialog(id, title, body, buttons, cls) {
      const old = document.getElementById(id);
      if (old) old.remove();
      const overlay = el('div', 'modal-overlay open');
      overlay.id = id;
      const box = el('div', 'modal modal--transfer' + (cls ? ' ' + cls : ''));
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.appendChild(el('div', 'modal__title', title));
      body.forEach(node => box.appendChild(node));
      const actions = el('div', 'modal__actions');
      const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey, true); };
      const onKey = e => { if (e.key === 'Escape') close(); };
      document.addEventListener('keydown', onKey, true);
      for (const b of buttons) {
        const btn = el('button', 'btn' + (b.primary ? ' btn--primary' : '') + (b.danger ? ' btn--danger-text' : ''), b.label);
        btn.dataset.cdr = b.key;
        btn.addEventListener('click', () => b.onClick(close, btn));
        actions.appendChild(btn);
      }
      box.appendChild(actions);
      overlay.appendChild(box);
      document.body.appendChild(overlay);
      return overlay;
    }

    // ------------------------------------------------ Durées de cooldown --

    // Ligne d'un service : contrôles de la règle. read() -> règle ou null (invalide).
    function ruleRow(svc, current) {
      const row = el('div', 'cdr-row');
      row.dataset.svc = svc.id;
      const head = el('div', 'cdr-head');
      head.appendChild(el('span', 'cdr-name', svc.name));
      const badge = el('span', 'cdr-badge', 'modifiée');
      head.appendChild(badge);
      const reset = el('button', 'btn cdr-reset', 'Défaut');
      reset.type = 'button';
      reset.title = `Revenir à la règle par défaut : ${CD.ruleLong(CD.defaultRule(svc.id))}`;
      head.appendChild(reset);
      row.appendChild(head);
      const info = CD.SERVICE_DEFAULTS[svc.id];
      row.appendChild(el('div', 'cdr-note', `Règle publiée (relevée le ${CD.NOTES_CHECKED}) : ${info ? info.note : 'non publié.'}`));

      const controls = el('div', 'cdr-controls');
      const kind = el('select', 'form-input cdr-kind');
      kind.setAttribute('aria-label', `Type de règle pour ${svc.name}`);
      KIND_LABELS.forEach(([v, l]) => kind.appendChild(option(v, l)));
      const amount = el('input', 'form-input cdr-amount');
      amount.type = 'number'; amount.min = '1'; amount.step = '1';
      amount.setAttribute('aria-label', 'Durée');
      const unit = el('select', 'form-input cdr-unit');
      UNITS.forEach(([v, l]) => unit.appendChild(option(v, l)));
      const weekday = el('select', 'form-input cdr-weekday');
      CD.WEEKDAYS.forEach((d, i) => weekday.appendChild(option(i, d)));
      const day = el('input', 'form-input cdr-day');
      day.type = 'number'; day.min = '1'; day.max = '31'; day.step = '1';
      day.setAttribute('aria-label', 'Jour du mois');
      const dayLabel = el('span', 'cdr-text', 'le');
      const time = el('input', 'form-input cdr-time');
      time.type = 'time';
      time.setAttribute('aria-label', 'Heure');
      const atLabel = el('span', 'cdr-text', 'à');
      const tz = el('select', 'form-input cdr-tz');
      CD.TIMEZONES.forEach(z => tz.appendChild(option(z, CD.TZ_LABELS[z])));
      [kind, amount, unit, dayLabel, day, weekday, atLabel, time, tz].forEach(n => controls.appendChild(n));
      row.appendChild(controls);
      const preview = el('div', 'cdr-preview');
      row.appendChild(preview);

      function write(rule) {
        kind.value = rule.kind;
        if (rule.kind === 'duration') {
          const [u, , f] = rule.minutes % 1440 === 0 && rule.minutes >= 2880 ? UNITS[2] : rule.minutes % 60 === 0 ? UNITS[1] : UNITS[0];
          amount.value = String(rule.minutes / f);
          unit.value = u;
        } else {
          time.value = rule.time;
          tz.value = rule.tz;
          if (rule.kind === 'weekly') weekday.value = String(rule.weekday);
          if (rule.kind === 'monthly') day.value = String(rule.day);
        }
        if (rule.kind !== 'duration') { if (!amount.value) { amount.value = '24'; unit.value = 'h'; } }
        else { if (!time.value) time.value = '00:00'; if (!day.value) day.value = '1'; }
        refresh();
      }

      function read() {
        const k = kind.value;
        if (k === 'duration') {
          const f = (UNITS.find(u => u[0] === unit.value) || UNITS[1])[2];
          const n = Number(amount.value);
          return CD.normalizeRule({ kind: k, minutes: Math.round(n * f) });
        }
        const base = { kind: k, time: time.value, tz: tz.value };
        if (k === 'weekly') base.weekday = Number(weekday.value);
        if (k === 'monthly') base.day = Number(day.value);
        return CD.normalizeRule(base);
      }

      function refresh() {
        const k = kind.value;
        const show = (n, on) => { n.hidden = !on; };
        show(amount, k === 'duration'); show(unit, k === 'duration');
        show(weekday, k === 'weekly'); show(dayLabel, k === 'monthly'); show(day, k === 'monthly');
        show(atLabel, k !== 'duration'); show(time, k !== 'duration'); show(tz, k !== 'duration');
        const r = read();
        row.classList.toggle('cdr-row--invalid', !r);
        badge.hidden = !r || CD.sameRule(r, CD.defaultRule(svc.id));
        preview.textContent = r
          ? `Rappel ${CD.reminderText(r, Date.now())}.`
          : `Règle invalide : durée de ${CD.MIN_DURATION_MIN} minutes à 31 jours, ou heure au format HH:MM.`;
      }

      [kind, amount, unit, weekday, day, time, tz].forEach(n => {
        n.addEventListener('input', refresh);
        n.addEventListener('change', refresh);
      });
      reset.addEventListener('click', () => write(CD.defaultRule(svc.id)));
      write(current);
      return { row, read, svc };
    }

    window.openCooldownRules = function () {
      const readOnly = state.cooldownRulesStatus === 'newer';
      const intro = el('div', 'modal__desc transfer__info',
        'Rappel utilisé quand vous cliquez « Épuiser ». L\'app ne connaît pas le quota réel des services : '
        + 'ces règles ne sont que des rappels, à ajuster selon ce que chaque service vous affiche. '
        + 'Un changement vaut pour les prochains marquages : les cooldowns en cours gardent leur échéance. '
        + 'Pour un cooldown précis, un clic droit sur son bouton permet de saisir l\'heure indiquée par le service.');
      const nodes = [intro];
      if (readOnly) nodes.push(el('div', 'form-warning', 'Ces règles ont été enregistrées par une version plus récente de l\'application : lecture seule.'));
      const list = el('div', 'cdr-list');
      const rows = SERVICES.map(svc => ruleRow(svc, CD.ruleFor(svc.id, state.cooldownRules)));
      rows.forEach(r => list.appendChild(r.row));
      nodes.push(list);

      openDialog('cooldownRulesModal', 'Durées de cooldown', nodes, [
        { key: 'cancel', label: 'Annuler', onClick: close => close() },
        {
          key: 'save', label: 'Enregistrer', primary: true,
          onClick: async (close, btn) => {
            if (readOnly) return showToast('Règles en lecture seule (version plus récente de l\'application).', 'warning');
            const overrides = {};
            for (const r of rows) {
              const rule = r.read();
              if (!rule) { r.row.scrollIntoView({ block: 'nearest' }); return showToast(`Règle invalide pour ${r.svc.name}.`, 'error'); }
              if (!CD.sameRule(rule, CD.defaultRule(r.svc.id))) overrides[r.svc.id] = rule;
            }
            // Règles d'un service qui n'existe plus dans cette version : conservées.
            for (const [sid, rule] of Object.entries(state.cooldownRules)) {
              if (!SERVICES.some(s => s.id === sid)) overrides[sid] = rule;
            }
            btn.disabled = true;
            const res = await api.cooldownRules.save(overrides).catch(e => ({ ok: false, error: String(e && e.message) }));
            btn.disabled = false;
            if (!res || !res.ok) return showToast('Enregistrement des règles impossible : ' + ((res && res.error) || 'erreur inconnue'), 'error');
            state.cooldownRules = res.rules;
            state.cooldownRulesStatus = 'ok';
            close();
            renderAccounts();
            showToast('Durées de cooldown enregistrées');
          }
        }
      ], 'modal--rules');
    };

    // --------------------------------------------- Échéance d'un cooldown --

    const pad2 = n => String(n).padStart(2, '0');
    // Valeur d'un <input type="datetime-local"> (heure de l'ordinateur), et retour.
    const toLocalInput = ts => {
      const d = new Date(ts);
      return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
    };
    const fromLocalInput = v => {
      const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)$/.exec(v || '');
      return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime() : NaN;
    };

    window.openCooldownEnd = function (accId, svcId) {
      const acc = state.accounts.find(a => a.id === accId);
      const svc = SERVICES.find(s => s.id === svcId);
      if (!acc || !svc) return;
      const now = Date.now();
      const info = cdInfo(acc, svcId);
      const end = acc.cooldowns[svcId];
      const v = CD.view(end, now, info);
      const tracked = v.state === 'active' || v.state === 'inconsistent';

      const nodes = [];
      const status = el('div', 'modal__desc transfer__info');
      // Infobulle du bouton, sans ses consignes de clic (« Cliquer… », « Clic droit… »).
      status.textContent = `Compte « ${acc.name} ». ${v.title.replace(/ Cliqu.*$/, '').replace(/ Clic droit.*$/, '')}`;
      nodes.push(status);
      const group = el('div', 'form-group cdr-end');
      const label = el('label', 'form-label', 'Remise à zéro indiquée par le service (heure de l\'ordinateur)');
      label.htmlFor = 'cooldownEndInput';
      const input = el('input', 'form-input');
      input.id = 'cooldownEndInput';
      input.type = 'datetime-local';
      input.value = toLocalInput(v.state === 'active' ? end : CD.newEnd(now, info.rule));
      input.min = toLocalInput(now);
      input.max = toLocalInput(now + CD.MAX_SPAN_MS - 24 * 3600 * 1000);
      group.appendChild(label);
      group.appendChild(input);
      nodes.push(group);
      nodes.push(el('div', 'transfer__note', `Règle de ${svc.name} : ${CD.ruleLong(info.rule)}. L'app ne vérifie pas cette heure auprès du service : c'est un rappel.`));

      const buttons = [{ key: 'close', label: 'Fermer', onClick: close => close() }];
      if (tracked || v.state === 'ended') {
        buttons.push({
          key: 'clear', label: 'Annuler le cooldown', danger: true,
          onClick: close => { if (setCooldownEnd(accId, svcId, 0)) { close(); showToast(`Cooldown ${svc.name} annulé`); } }
        });
      }
      buttons.push({
        key: 'save', label: tracked ? 'Modifier l\'échéance' : 'Marquer épuisé jusqu\'à cette heure', primary: true,
        onClick: close => {
          const ts = fromLocalInput(input.value);
          if (!CD.isValidManualEnd(ts, Date.now())) return showToast('Heure invalide : elle doit être dans le futur, à moins de 31 jours.', 'error');
          if (setCooldownEnd(accId, svcId, ts)) { close(); showToast(`Cooldown ${svc.name} : fin prévue ${CD.formatClock(ts, Date.now())}`); }
        }
      });
      openDialog('cooldownEndModal', `Échéance du cooldown — ${svc.name}`, nodes, buttons);
      input.focus();
    };
  }

  OVCR.cooldownRulesUi = { init };
})();
