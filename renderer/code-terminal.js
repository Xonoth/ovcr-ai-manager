// Chaque instance capture définitivement le profil et le jeton du processus.
// Changer de vue n'instancie pas de terminal et ne change jamais le destinataire.
(function () {
  'use strict';
  function create({ client, profile, label, directory, deck, activate, settings, tell }) {
    const { id, sessionId: token, name, tool } = profile;
    const pane = document.createElement('section');
    pane.hidden = true;
    pane.className = 'code-session ' + tool;
    pane.dataset.session = id;
    pane.setAttribute('aria-label', label + ' · ' + name);
    pane.innerHTML = `
      <header class="code-session-head">
        <span class="code-dot"></span>
        <div class="code-session-title"><strong></strong><small></small></div>
        <button class="tb" data-session-action="settings" title="Projet, éditeur et note de reprise">Projet et notes</button>
        <button class="tb" data-session-action="stop" title="Terminer cette session">Arrêter</button>
      </header>
      <div class="code-screen"></div>
      <div class="code-composer">
        <textarea rows="2" maxlength="16000" aria-label="Brouillon de la session" spellcheck="false"></textarea>
        <div class="code-row">
          <small>Ctrl + Entrée pour insérer · Validez dans le terminal</small>
          <button class="btn btn--primary" data-session-action="insert" disabled>Insérer <span aria-hidden="true">↗</span></button>
        </div>
      </div>`;
    const screen = pane.querySelector('.code-screen');
    const draft = pane.querySelector('textarea');
    const insert = pane.querySelector('[data-session-action="insert"]');
    const stop = pane.querySelector('[data-session-action="stop"]');
    const title = pane.querySelector('strong');
    title.textContent = title.title = label + ' · ' + name;
    pane.querySelector('small').textContent = directory.split(/[\\/]/).pop();
    pane.querySelector('small').title = directory;
    draft.placeholder = 'Préparer un message pour ' + name + '…';
    deck.append(pane);

    const term = new window.Terminal({
      fontFamily: '"JetBrains Mono", Consolas, monospace', fontSize: 13, lineHeight: 1.15,
      cols: 100, rows: 30, scrollback: 3000, cursorBlink: true, cursorStyle: 'bar',
      logLevel: 'off', allowProposedApi: false, allowTransparency: false,
      linkHandler: { activate() {} },
      theme: {
        background: '#0b0817', foreground: '#eae5fa', cursor: '#b997ff',
        selectionBackground: '#674d9a99', blue: '#92a7ff', green: '#52d9b2', red: '#ff8297',
        yellow: '#edb585', magenta: '#c4a2ff', cyan: '#66d0ef', brightBlack: '#9387ae'
      }
    });
    let disposed = false;
    const fit = new window.FitAddon.FitAddon();
    term.loadAddon(fit);
    term.open(screen);
    function send(text) {
      if (disposed) return;
      if (text.length > 65536) return tell('Texte trop long pour le terminal. Réduisez le collage.', true);
      client.input(id, token, text).then(ok => {
        if (!ok && !disposed) tell('Saisie refusée. Vérifiez que la session est encore active.', true);
      });
    }
    term.onData(send);
    term.onResize(({ cols, rows }) => client.resize(id, token, cols, rows));
    term.attachCustomKeyEventHandler(event => {
      if (event.ctrlKey && event.key.toLowerCase() === 'c' && term.hasSelection()) return false;
      return true;
    });
    screen.addEventListener('focusin', () => client.focus(true));
    screen.addEventListener('focusout', () => client.focus(false));
    pane.addEventListener('focusin', () => activate(id));
    pane.addEventListener('pointerdown', () => activate(id));
    pane.querySelector('[data-session-action="settings"]').onclick = () => settings(id);
    stop.onclick = async () => {
      if (!window.confirm('Arrêter la session ' + label + ' · ' + name + ' ? Le brouillon sera perdu.')) return;
      stop.disabled = true;
      if (!await client.stop(id, token)) stop.disabled = false;
    };
    draft.oninput = () => { insert.disabled = !draft.value.trim(); };
    insert.onclick = () => {
      if (!draft.value.trim() || disposed) return;
      if (/[\x00-\x08\x0b-\x1f\x7f]/.test(draft.value)) return tell('Retirez les caractères de contrôle du brouillon.', true);
      if (draft.value.includes('\n') && !term.modes.bracketedPasteMode) {
        return tell('Ce terminal ne permet pas encore le collage multiligne. Insérez une seule ligne à la fois.', true);
      }
      term.paste(draft.value);
      draft.value = '';
      insert.disabled = true;
      term.focus();
    };
    draft.onkeydown = event => {
      if (event.ctrlKey && event.key === 'Enter') { event.preventDefault(); insert.click(); }
    };
    function adapt() {
      if (!disposed && screen.clientWidth && screen.clientHeight) fit.fit();
    }
    const observer = new ResizeObserver(adapt);
    observer.observe(screen);
    document.fonts.ready.then(adapt);
    return {
      pane, token,
      attach() { client.ack(id, token, 0); },
      focus() { adapt(); term.focus(); },
      write(text) {
        term.write(text, () => { if (!disposed) client.ack(id, token, text.length); });
      },
      dispose() {
        disposed = true;
        observer.disconnect();
        if (screen.contains(document.activeElement)) client.focus(false);
        term.dispose();
        pane.remove();
      }
    };
  }
  OVCR.codeTerminal = { create };
})();
