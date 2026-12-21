// Tests unitaires — script de construction (scripts/dist.js, audit phase 2, F6).

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const dist = require('../../scripts/dist');
const pkg = require('../../package.json');

// Même règle que @electron/packager : un chemin est exclu si un motif y correspond.
const excluded = p => dist.IGNORE.some(re => p.match(re));

test('F6 : la version vient de package.json, et seulement de là', () => {
  assert.equal(dist.packagerOptions(pkg).appVersion, pkg.version);
  assert.equal(dist.packagerOptions({ version: '9.8.7' }).appVersion, '9.8.7');
  assert.equal(pkg.scripts.dist, 'node scripts/dist.js', 'le script npm ne porte plus de version');
  assert.ok(!/\d+\.\d+\.\d+/.test(pkg.scripts.dist));
});

test('F6 : version absente ou invalide -> refus', () => {
  for (const bad of [undefined, {}, { version: '' }, { version: '1.6' }, { version: '1.6.0-beta' }, { version: 42 }]) {
    assert.throws(() => dist.packagerOptions(bad), /version/, JSON.stringify(bad));
  }
});

test('options identiques à l\'ancienne ligne de commande', () => {
  const o = dist.packagerOptions(pkg);
  assert.equal(o.name, '[OVCR] AI Manager');
  assert.equal(o.platform, 'win32');
  assert.equal(o.arch, 'x64');
  assert.equal(path.basename(o.out), 'dist');
  assert.equal(o.overwrite, true);
  assert.equal(o.prune, true);
  assert.deepEqual(o.asar, { unpack: '**/{monaco-editor,node-pty}/**' });
});

test('exclus du .exe : tests, scripts, documents internes, extras de Monaco', () => {
  for (const p of ['/test', '/test/unit/dist.test.js', '/scripts/dist.js', '/eslint.config.js', '/PHASE-3.md', '/PROJECT_CONTEXT.md',
    '/README.md', '/SECURITY.md', '/TESTS-MANUELS.md', '/THIRD-PARTY-NOTICES.md', '/DISTRIBUTION-LISEZ-MOI.txt', '/.gitignore',
    '/.github', '/.github/workflows/ci.yml', '/audit/PROGRESSION.md',
    '/node_modules/node-pty/src', '/node_modules/node-pty/prebuilds/win32-arm64/conpty.node',
    '/node_modules/node-pty/prebuilds/win32-x64/conpty.pdb', '/node_modules/@xterm/xterm/lib/xterm.js.map',
    '/node_modules/marked/lib/marked.esm.js', '/node_modules/prismjs/plugins', '/node_modules/prismjs/components/prism-lua.js',
    '/node_modules/prismjs/components/prism-unknown.min.js',
    '/node_modules/monaco-editor/esm/vs/x.js', '/node_modules/monaco-editor/dev/vs/x.js', '/node_modules/monaco-editor/min-maps/vs/x.map',
    '/node_modules/monaco-editor/CHANGELOG.md', '/node_modules/monaco-editor/min/vs/editor/editor.main.nls.de.js']) {
    assert.equal(excluded(p), true, p);
  }
});

test('gardés dans le .exe : code de l\'app, interface, licence, Monaco min', () => {
  for (const p of ['/main.js', '/accounts-store.js', '/index.html', '/renderer/app.js', '/assets', '/LICENSE', '/package.json',
    '/node_modules/monaco-editor/min/vs/loader.js', '/node_modules/monaco-editor/min/vs/editor/editor.main.js',
    '/node_modules/node-pty/lib/worker/conoutSocketWorker.js', '/node_modules/node-pty/prebuilds/win32-x64/conpty.node',
    '/node_modules/node-pty/prebuilds/win32-x64/conpty/conpty.dll', '/node_modules/node-pty/prebuilds/win32-x64/conpty/OpenConsole.exe',
    '/node_modules/@xterm/xterm/lib/xterm.js', '/node_modules/@xterm/addon-fit/lib/addon-fit.js',
    '/renderer/chat-markdown.js', '/renderer/chat-highlight.js', '/node_modules/marked/lib/marked.umd.js',
    '/node_modules/prismjs/components/prism-core.min.js', '/node_modules/prismjs/components/prism-lua.min.js',
    '/node_modules/marked/LICENSE', '/node_modules/prismjs/LICENSE',
    '/code-space.js', '/code-pty.js', '/code-terminal.js', '/renderer/code-terminal.js',
    '/chat-runner.js', '/code-chat.js', '/renderer/code-chat.js', '/code-locate.js', '/chat-consent.js', '/renderer/chat-setup.js',
    '/chat-live.js', '/chat-live-codex.js', '/chat-notifications.js', '/renderer/chat-live.js',
    '/project-workbench.js','/project-preview.js','/line-blocks.js','/renderer/workbench.js',
    '/duo-blocks.js','/duo-worktrees.js','/project-server.js','/preview-pilot.js','/renderer/preview-tools.js',
    '/studio-rules.js','/renderer/studio-rules.js',
    '/chat-crew.js','/crew-live.js','/renderer/crew.js',
    '/local-software.js','/renderer/local-software.js',
    '/chat-images.js', '/renderer/chat-images.js', '/chat-revisions.js', '/chat-coverage.js', '/chat-points.js', '/renderer/chat-revisions.js', '/line-diff.js',
    '/chat-queue.js', '/renderer/chat-queue.js',
    '/chat-branches.js', '/renderer/chat-branches.js',
    '/chat-checks.js','/project-tests.js','/renderer/chat-checks.js','/renderer/merge-blocks.js','/chat-checkpoints.js','/chat-mission.js',
    '/project-memory.js','/chat-summary.js','/project-git.js','/git-remote.js','/git-conflicts.js','/renderer/chat-project.js','/renderer/git-conflicts.js',
    '/node_modules/monaco-editor/min/vs/editor/editor.main.nls.js', '/node_modules/monaco-editor/LICENSE', '/renderer/test-mode.js',
    '/renderer/core.js', '/renderer/diagnostics-ui.js', '/renderer/editor.js', '/renderer/panes.js', '/renderer/accounts-ui.js', '/renderer/storage-ui.js', '/renderer/layout.js', '/renderer/transfer-ui.js', '/accounts-transfer.js',
    '/code-space.js', '/code-tools.js', '/renderer/code-space.js',
    '/app-protocol.js', '/legacy-trace.js', '/renderer/cooldowns.js', '/renderer/cooldown-rules-ui.js', '/cooldown-rules-store.js', '/assets/app.css', '/renderer/services-ui.js', '/renderer/palette.js', '/renderer/shortcuts.js', '/app-menu.js']) {
    assert.equal(excluded(p), false, p);
  }
});

test('P4 : la signature est la DERNIÈRE étape, après les fuses (qui réécrivent le .exe)', () => {
  assert.deepEqual([...dist.STEPS], ['fuses.js', 'prune-locales.js', 'sign.js']);
  assert.ok(dist.STEPS.indexOf('sign.js') > dist.STEPS.indexOf('fuses.js'));
  const fs = require('fs');
  for (const s of dist.STEPS) assert.ok(fs.existsSync(path.join(__dirname, '..', '..', 'scripts', s)), s);
  // Pas de signature par le packager (windowsSign) : elle serait cassée par les fuses.
  assert.equal('windowsSign' in dist.packagerOptions(pkg), false);
});
