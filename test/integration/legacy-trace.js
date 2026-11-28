// Intégration — trace d'une 1.0.4 jamais migrée (legacy-trace.js, phase 3
// P5 bis), sur le VRAI localStorage de Chromium : une page file:// (l'ancienne
// interface) écrit les clés de la 1.0.4, puis la recherche les retrouve dans
// les fichiers leveldb, base ouverte par l'app, avant et après compactage.
// En développement, le fuse GrantFileProtocolExtraPrivileges est encore
// actif : une page file:// peut toujours écrire son localStorage.

const path = require('path');
const fs = require('fs');
const { session } = require('electron');
const { scenario, ROOT, openOldFilePage } = require('./harness');
const T = require(path.join(ROOT, 'legacy-trace.js'));
const fixtures = require(path.join(ROOT, 'test', 'fixtures', 'legacy-1.0.4.js'));

const dbFiles = userData => {
  try { return fs.readdirSync(path.join(userData, T.DB_DIR)).filter(n => /\.(log|ldb)$/.test(n)); } catch (_) { return []; }
};

scenario('Trace 1.0.4 : nom de clé retrouvé dans le vrai localStorage', {}, async ({ js, check, userData, tmp, consoleErrors }) => {
  // L'interface (app://) a déjà écrit ses préférences : aucune trace.
  await js('localStorage.setItem("ide_w", "400px"); true');
  await session.defaultSession.flushStorageData();
  const before = await T.findLegacyAccountsTrace(userData);
  check('profil sans 1.0.4 (préférences app:// écrites) : aucune trace', before.found === false && before.files > 0 && !before.error, before);

  // Ancienne interface file:// : comptes de la 1.0.4 (données fictives).
  const old = await openOldFilePage(tmp);
  await old.js(`localStorage.setItem('ai_accounts', ${JSON.stringify(fixtures.ai_accounts)}); localStorage.setItem('ai_accounts_backup', ${JSON.stringify(fixtures.ai_accounts_backup)}); true`);
  await session.defaultSession.flushStorageData();
  const found = await T.findLegacyAccountsTrace(userData);
  check('clés 1.0.4 écrites : trace trouvée, base ouverte par l\'app', found.found === true && !found.error, { found, files: dbFiles(userData) });

  // Beaucoup d'écritures : Chromium vide son journal dans des tables
  // compressées (.ldb). La trace doit y rester visible.
  for (let i = 0; i < 8; i++) {
    await old.js(`localStorage.setItem('remplissage', '${i}' + 'x'.repeat(900000)); true`);
    await session.defaultSession.flushStorageData();
  }
  const tables = dbFiles(userData).filter(n => n.endsWith('.ldb'));
  console.log(`  · fichiers leveldb après remplissage : ${dbFiles(userData).join(', ')}`);
  const inTables = tables.some(n => fs.readFileSync(path.join(userData, T.DB_DIR, n)).includes(T.LEGACY_KEY));
  check('après compactage : tables .ldb créées, trace dans une table compressée', tables.length > 0 && inTables, dbFiles(userData));
  check('après compactage : trace toujours trouvée', (await T.findLegacyAccountsTrace(userData)).found === true);

  // Lecture seule : le localStorage n'a pas bougé et reste lisible.
  check('lecture seule : comptes 1.0.4 intacts', await old.js('localStorage.getItem("ai_accounts")') === fixtures.ai_accounts);
  check('lecture seule : préférences de l\'interface intactes', await js('localStorage.getItem("ide_w")') === '400px');
  old.close();
  check('aucune erreur dans la console de l\'interface', consoleErrors.length === 0, consoleErrors);
});
