// Tests unitaires — workflow d'intégration continue (phase 3, P9).
//
// Le workflow tourne sur les machines de GitHub : on ne peut pas le lancer
// ici. On vérifie au moins qu'il garde les règles décidées (actions épinglées,
// jeton en lecture seule, aucun secret) et qu'il lance bien les tests prévus.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const pkg = require('../../package.json');

const yml = fs.readFileSync(path.join(__dirname, '..', '..', '.github', 'workflows', 'ci.yml'), 'utf8');
const lines = yml.split(/\r?\n/).filter(l => !/^\s*#/.test(l));
const runs = lines.map(l => l.match(/^\s*run:\s*(.+?)\s*$/)).filter(Boolean).map(m => m[1]);

test('actions épinglées par empreinte de commit (40 caractères hexadécimaux)', () => {
  const uses = lines.map(l => l.match(/^\s*(?:-\s*)?uses:\s*(\S+)/)).filter(Boolean).map(m => m[1]);
  assert.ok(uses.length >= 2, 'checkout et setup-node attendus');
  for (const u of uses) assert.match(u, /^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/, u);
});

test('jeton GitHub en lecture seule, non gardé, aucun secret', () => {
  assert.match(yml, /^permissions:\s*\r?\n\s+contents:\s*read\s*$/m);
  assert.equal(lines.filter(l => /^\s+\w[\w-]*:\s*write\b/.test(l)).length, 0, 'aucune permission en écriture');
  assert.match(yml, /persist-credentials:\s*false/);
  assert.ok(!/secrets\./.test(yml), 'aucun secret utilisé');
  assert.ok(!/pull_request_target/.test(yml), 'pas de pull_request_target');
});

test('machine Windows, durée bornée', () => {
  assert.match(yml, /runs-on:\s*windows-latest/);
  assert.match(yml, /timeout-minutes:\s*\d+/);
});

test('lance les tests décidés (P9, + test:sign en P4), et pas test:perf', () => {
  assert.deepEqual(runs, [
    'npm ci',
    'npm run lint',
    'npm test',
    'npm run test:electron',
    'npm run test:fuses',
    'npm run test:cookies',
    'npm run test:sign',
    'npm run test:zip'
  ]);
  for (const r of runs) {
    const name = r.replace(/^npm (run )?/, '');
    if (name !== 'ci') assert.ok(pkg.scripts[name], `script absent de package.json : ${name}`);
  }
});
