// Première utilisation du chat : outil officiel, compte, projet. Une seule
// action à la fois. Les boutons passent par les commandes existantes de
// l'Espace Code, rien n'est installé ni connecté sans un clic.
(function () {
  'use strict';
  const install = {
    codex: 'powershell -ExecutionPolicy ByPass -c "irm https://chatgpt.com/codex/install.ps1 | iex"',
    claude: 'irm https://claude.ai/install.ps1 | iex'
  };
  const offers = {
    codex: 'La connexion s’ouvre dans votre navigateur. Utilisez votre compte ChatGPT.',
    claude: 'La connexion s’ouvre dans votre navigateur. Un abonnement Claude payant est nécessaire, l’offre gratuite ne comprend pas Claude Code.'
  };

  // Renvoie null dès que tout est prêt. Après un redémarrage, l'état d'un
  // compte Codex est « unchecked » : ne pas redemander une connexion à un
  // profil qui a déjà des discussions.
  function steps({ p, state, dir, installed, api }) {
    const connecting = p.running === 'login';
    const signedOut = connecting || state.blocked === 'signedOut' || p.tool === 'codex' &&
      (p.auth === 'signedOut' || p.auth === 'unchecked' && !state.threads.length);
    const list = [{ id: 'tool', done: installed }];
    if (!api) list.push({ id: 'account', done: installed && !signedOut, connecting });
    list.push({ id: 'project', done: dir });
    if (list.every(step => step.done)) return null;
    // Compte différent ou état illisible : le message dédié reste prioritaire.
    if (installed && state.blocked && !signedOut) return null;
    list.find(step => !step.done).active = true;
    return list;
  }

  function draw(area, list, { p, label, el, button, copyButton }) {
    const command = (text, cmd) => {
      const b = button(text, 'btn btn--primary', () => {});
      b.dataset.code = cmd;
      return b;
    };
    const content = {
      tool: ['Installer ' + label, box => {
        box.append(el('p', '', 'Copiez cette commande officielle, ouvrez PowerShell dans le menu Démarrer, collez et validez. La détection reprend à votre retour.'));
        const line = el('div', 'setup-command');
        line.append(el('code', '', install[p.tool]), copyButton(install[p.tool]));
        const row = el('div', 'setup-actions');
        const page = command('Page officielle', 'install-page');
        page.className = 'btn';
        row.append(command('J’ai terminé l’installation', 'refresh'), page);
        box.append(line, row);
      }],
      account: ['Connecter votre compte', (box, step) => {
        if (step.connecting) {
          box.append(el('p', '', 'Terminez la connexion dans la fenêtre qui vient de s’ouvrir. Cette page se met à jour toute seule.'));
          return;
        }
        box.append(el('p', '', offers[p.tool]), command('Se connecter', 'login'));
      }],
      project: ['Choisir un dossier de projet', box => {
        box.append(el('p', '', 'Choisissez un dossier de confiance. ' + label + ' travaille à partir de ses fichiers, en lecture seule par défaut.'),
          command('Choisir un dossier', 'chat-folder'));
      }]
    };
    area.classList.add('is-setup');
    const left = list.filter(step => !step.done).length;
    area.append(el('h3', '', 'Préparer ' + label),
      el('p', '', p.name + ' · ' + (left > 1 ? 'encore ' + left + ' étapes' : 'dernière étape')));
    const ol = el('ol', 'setup-steps');
    list.forEach((step, i) => {
      const [title, fill] = content[step.id];
      const row = el('li', step.done ? 'done' : step.active ? 'active' : '');
      row.dataset.step = step.id;
      if (step.active) row.setAttribute('aria-current', 'step');
      const mark = el('span', 'setup-mark', step.done ? '✓' : String(i + 1));
      mark.setAttribute('role', 'img');
      mark.setAttribute('aria-label', step.done ? 'Étape terminée' : 'Étape ' + (i + 1));
      const body = el('div', '');
      body.append(el('strong', '', title));
      if (step.active) fill(body, step);
      row.append(mark, body);
      ol.append(row);
    });
    area.append(ol);
  }
  OVCR.chatSetup = { steps, draw, install };
})();
