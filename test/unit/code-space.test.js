const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const fake = require('../helpers/fake-electron');
const { createCodeSpace } = require('../../code-space');
const { environment, argumentsFor, terminalArguments, parseStatus, launch } = require('../../code-tools');
const { failureDetails } = require('../../code-terminal');

function fixture(t) {
  fake.reset();
  const base = fake.useTempUserData();
  t.after(() => fake.cleanup());
  const root = path.join(base, 'data');
  fs.mkdirSync(root);
  const local = path.join(base, 'démo [1] & essai');
  fs.mkdirSync(local);
  const calls = [];
  const ctx = {
    root, local, calls, file: path.join(root, 'code-space.dat'), folder: local,
    status: 'subscription', accept: true, ready: true
  };
  const make = () => createCodeSpace({
    root, storage: fake.electron.safeStorage, keyReady: async () => ctx.ready,
    choose: async () => ctx.folder,
    confirm: async () => ctx.accept,
    openEditor: async () => true,
    notify: (...args) => ctx.notify?.(...args),
    output: (...args) => ctx.output?.(...args),
    session: async (args, output, done) => {
      if (ctx.fail) throw new Error('test');
      const call = { ...args, done, output, received: [] };
      calls.push(call);
      if (ctx.earlyExit) done(false, ctx.earlyExit);
      return {
        write(text) { call.received.push(text); },
        resize(cols, rows) { call.size = [cols, rows]; },
        ack(size) { call.ack = size; },
        stop() { call.stopped = true; done(true); }
      };
    },
    tools: {
      detect: async () => ({ codex: process.execPath, claude: process.execPath }),
      status: async () => ctx.status,
      launch: async (args, done) => {
        if (ctx.fail) throw new Error('test');
        calls.push({ ...args, done });
      }
    }
  });
  return { ctx, space: make(), make };
}

test('5 profils, réouverture et reprise dans le bon dossier sans transfert de note', async t => {
  const { ctx, space, make } = fixture(t);
  const ids = await Promise.all(['codex','claude','codex','claude','codex'].map((tool,i) => space.add(tool,'Compte ' + i)));
  assert.equal(new Set(ids.map(p=>p.id)).size, 5);
  for (const { id } of ids) assert.ok((await space.project(id, null)).ok);
  const before = await space.list();
  assert.equal(before.projects.length, 1);
  const project = before.projects[0].id;
  await space.note(ids[1].id, project, 'Privée');
  const next = make();
  const after = await next.list();
  assert.deepEqual(after.profiles.map(p => p.notes.length), [0,1,0,0,0]);
  assert(!fs.readFileSync(ctx.file, 'utf8').includes('Compte'));
  assert.equal(ctx.calls.length, 0);
  for (const { id } of ids.reverse()) {
    assert.ok((await next.run(id, project, 'resume')).ok);
    const call = ctx.calls.at(-1);
    assert.ok(call.home.includes(id));
    assert.equal(call.cwd, ctx.local);
    call.done(true);
  }
  assert.equal(new Set(ctx.calls.map(x => x.home)).size, 5);
  assert.ok((await next.forget(project)).ok);
  assert.ok((await next.list()).profiles.every(p=>!p.projectId && !p.notes.length));
  assert.ok(fs.existsSync(ctx.local));
});

test('refus des paramètres inventés, des doublons et des profils archivés', async t => {
  const { space, ctx } = fixture(t);
  await space.list();
  for (const tool of ['constructor', null, 'shell', 'cmd.exe']) assert.equal((await space.add(tool,'A')).error, 'invalid');
  for (const name of ['', ' ', '\n', 'x'.repeat(61)]) assert.equal((await space.add('codex',name)).error, 'invalid');
  const { id } = await space.add('codex','Perso');
  assert.equal((await space.add('codex','perso')).error, 'duplicate');
  assert.equal((await space.project(id,ctx.local)).error, 'invalid');
  assert.equal((await space.run(id,null,'status')).error, 'invalid');
  assert.equal((await space.run(id,null,'login --help')).error, 'invalid');
  assert.equal((await space.run(id,null,'start')).error, 'folder');
  assert.ok((await space.rename(id,'Studio')).ok);
  assert.ok((await space.archive(id,true)).ok);
  assert.equal((await space.run(id,null,'login')).error, 'invalid');
  assert.equal((await space.check(id)).error, 'invalid');
  assert.equal(ctx.calls.length, 0);
});

test('ni écriture en clair ni remplacement d’un stockage illisible', async t => {
  const { space, ctx } = fixture(t);
  ctx.ready = false;
  assert.equal((await space.add('codex','A')).error, 'key');
  assert.equal(fs.existsSync(ctx.file),false);
  ctx.ready = true;
  fs.writeFileSync(ctx.file, 'illisible');
  assert.equal((await space.list()).error,'unreadable');
  assert.equal((await space.add('codex','A')).error,'unreadable');
  assert.equal(fs.readFileSync(ctx.file,'utf8'),'illisible');
});

test('état abîmé ou absent repris depuis la copie de secours, fichier d’origine conservé', async t => {
  const { space, ctx, make } = fixture(t);
  const { id } = await space.add('codex','Perso');
  assert.ok((await space.project(id,null)).ok);
  assert.ok((await space.add('claude','Dernier')).ok);
  assert.equal((await space.list()).restored, undefined);
  const damaged = fs.readFileSync(ctx.file,'utf8').slice(0,30);
  fs.writeFileSync(ctx.file, damaged);
  const next = make();
  const view = await next.list();
  assert.equal(view.ok, true);
  assert.equal(view.restored, true);
  assert.deepEqual(view.profiles.map(p=>p.name), ['Perso']);
  assert.equal(view.projects[0].dir, ctx.local);
  const kept = fs.readdirSync(ctx.root).filter(n=>n.endsWith('.damaged'));
  assert.equal(kept.length, 1);
  assert.equal(fs.readFileSync(path.join(ctx.root,kept[0]),'utf8'), damaged);
  assert.ok((await next.add('claude','Suite')).ok);
  fs.unlinkSync(ctx.file);
  assert.equal((await make().list()).restored, true);
});

test('copie de secours : accords et tâches non réactivés, version plus récente intacte', async t => {
  const { space, ctx, make } = fixture(t);
  const storage = fake.electron.safeStorage;
  const open = async file => JSON.parse((await storage.decryptStringAsync(Buffer.from(fs.readFileSync(file,'utf8'),'base64'))).result);
  const seal = async data => (await storage.encryptStringAsync(JSON.stringify(data))).toString('base64');
  const { id } = await space.add('codex','Perso');
  assert.ok((await space.project(id,null)).ok);
  const data = await open(ctx.file), hash = 'a'.repeat(64), thread = randomUUID();
  data.projects[0].software = [{file:process.execPath,kind:'node',hash,shared:true,conversations:[hash]}];
  data.projects[0].scriptGrants = [{id:randomUUID(),thread,scope:hash,installation:hash,profiles:[id,randomUUID()],path:null,signature:null}];
  fs.writeFileSync(ctx.file+'.bak', await seal(data));
  fs.writeFileSync(ctx.file, '');
  assert.equal((await make().list()).restored, true);
  const [project] = (await open(ctx.file)).projects;
  assert.equal(project.scriptGrants, undefined);
  assert.equal(project.software[0].shared, true);
  assert.equal(project.software[0].conversations, undefined);
  const future = await seal({...data,version:2});
  fs.writeFileSync(ctx.file, future);
  assert.equal((await make().list()).error, 'unreadable');
  assert.equal(fs.readFileSync(ctx.file,'utf8'), future);
});

test('pas de projet interne ni de jonction substituée après le choix', async t => {
  const { space, ctx } = fixture(t);
  await space.list();
  const { id } = await space.add('codex','A');
  ctx.folder = ctx.root;
  assert.equal((await space.project(id,null)).error,'folder');
  ctx.folder = ctx.local;
  await space.project(id,null);
  const project = (await space.list()).projects[0].id;
  fs.rmdirSync(ctx.local);
  fs.symlinkSync(ctx.root,ctx.local,process.platform === 'win32' ? 'junction' : 'dir');
  assert.equal((await space.run(id,project,'start')).error,'folder');
  assert.equal((await space.editor(id,project)).error,'folder');
  assert.equal(ctx.calls.length,0);
});

test('un seul terminal par profil et protection des dossiers imbriqués', async t => {
  const { ctx, space } = fixture(t);
  const a = (await space.add('codex','A')).id;
  const b = (await space.add('codex','B')).id;
  const c = (await space.add('claude','A')).id;
  await space.project(a,null);
  ctx.folder = path.join(ctx.local,'sous-dossier');
  fs.mkdirSync(ctx.folder);
  await space.project(c,null);
  const [x,y] = (await space.list()).projects;
  const results = await Promise.all([space.run(a,x.id,'start'),space.run(a,null,'login'),space.run(c,y.id,'resume')]);
  assert.deepEqual(results.map(r=>r.ok), [true,false,false]);
  assert.equal((await space.archive(a,true)).error,'busy');
  assert.equal((await space.forget(x.id)).error,'busy');
  assert.equal((await space.project(a,y.id)).error,'busy');
  assert.equal((await space.check(a)).error,'busy');
  ctx.calls[0].done(true);
  assert.ok((await space.run(c,y.id,'resume')).ok);
  assert.equal((await space.run(b,null,'login')).error, 'connected');
  ctx.status = 'signedOut';
  assert.ok((await space.run(b,null,'login')).ok);
  assert.ok(ctx.calls[2].cwd.includes(b));
  assert.equal(ctx.calls[2].cwd,ctx.calls[2].neutral);
  assert.equal(space.isIdle(),true);
});

test('deux profils du même outil, sorties avant montage, jetons périmés et arrêt ciblé', async t => {
  const { ctx, space } = fixture(t);
  const outputs = [];
  ctx.output = (...args) => outputs.push(args);
  const { id: a } = await space.add('codex','A');
  const { id: b } = await space.add('codex','B');
  await space.project(a,null);
  ctx.folder = path.join(path.dirname(ctx.local), 'second');
  fs.mkdirSync(ctx.folder);
  await space.project(b,null);
  const [x,y] = (await space.list()).projects;
  assert.ok((await space.run(a,x.id,'start')).ok);
  assert.ok((await space.run(b,y.id,'start')).ok);
  const [one,two] = (await space.list()).profiles.map(p => p.sessionId);
  assert.notEqual(one, two);
  const [first,second] = ctx.calls;
  first.output('initial');
  second.output('autre');
  assert.deepEqual(outputs, []);
  assert.equal(space.ack(b,one,0), false);
  assert.ok(space.ack(a,one,0));
  assert.deepEqual(outputs, [[a,one,'initial']]);
  assert.ok(space.ack(a,one,7));
  assert.equal(first.ack, 7);
  for (const bad of [null, {}, '', 'x'.repeat(65537)]) assert.equal(space.input(a,one,bad),false);
  for (const bad of [0, -4, 2.5, '2', 1001, NaN]) assert.equal(space.resize(a,one,bad,25),false);
  assert.ok(space.resize(a,one,80,25));
  assert.deepEqual(first.size,[80,25]);
  assert.equal(space.input(a,two,'X'),false);
  assert.equal(space.stop(b,one),false);
  assert.ok(space.input(b,two,'abc'));
  assert.deepEqual(first.received,[]);
  assert.deepEqual(second.received,['abc']);
  assert.ok(space.stop(a,one));
  assert.ok(first.stopped && !second.stopped);
  assert.ok((await space.run(a,x.id,'resume')).ok);
  first.output('sortie obsolète');
  first.done(false);
  assert.equal(space.input(a,one,'ancien'),false);
  assert.equal(space.stop(a,one),false);
  assert.equal(outputs.length,1);
  assert.ok((await space.list()).profiles[0].sessionId);
  space.reset();
  assert.ok(ctx.calls.every(c => c.stopped));
  assert.ok(!space.hasSessions());
});

test('refus de facturation inattendue, annulation et libération après erreur de lancement', async t => {
  const { ctx, space } = fixture(t);
  const { id } = await space.add('claude','A');
  await space.project(id,null);
  const project = (await space.list()).projects[0].id;
  for (const value of ['other','unknown','signedOut']) {
    ctx.status = value;
    assert.equal((await space.run(id,project,'start')).error, value);
  }
  ctx.status = 'subscription';
  ctx.accept = false;
  assert.equal((await space.run(id,project,'start')).error,'cancelled');
  ctx.accept = true;
  ctx.fail = true;
  assert.equal((await space.run(id,project,'start')).error,'launch');
  ctx.fail = false;
  assert.ok((await space.run(id,project,'start')).ok);
  assert.equal(ctx.calls.length,1);
});

test('pas de clé héritée, d’options libres ou de partage de configuration', () => {
  const source = { Path:'a', USERPROFILE:'user', CODEX_HOME:'orig', CODEX_SQLITE_HOME:'sqlite',
    CLAUDE_CONFIG_DIR:'claude', NODE_OPTIONS:'opts', OPENAI_API_KEY:'secret', anthropic_auth_token:'secret',
    CLAUDE_CODE_OAUTH_TOKEN:'token', CODEX_ACCESS_TOKEN:'token', ANTHROPIC_BASE_URL:'url', OVCR_SIGN_PASSWORD:'password' };
  const env = { Path:'a', USERPROFILE:'user' };
  assert.deepEqual(environment(source,'codex','x'), { ...env, CODEX_HOME:'x' });
  assert.deepEqual(environment(source,'claude','y'), { ...env, CLAUDE_CONFIG_DIR:'y' });
  assert.equal(source.CODEX_HOME,'orig');
  assert.deepEqual(argumentsFor('claude','resume'), ['--resume']);
  assert.deepEqual(argumentsFor('codex','resume'), ['resume']);
  assert.deepEqual(argumentsFor('claude','login'), ['auth','login']);
  assert.deepEqual(argumentsFor('codex','start'), []);
  assert.throws(() => argumentsFor('codex','constructor'));
  assert.throws(() => argumentsFor('__proto__','exec'));
});

test('Codex récent lance un serveur dédié par profil pour démarrer et reprendre', async () => {
  const ctx = { tool: 'codex', exe: 'codex.exe', home: 'config', neutral: 'connexion', action: 'start' };
  const help = async (exe, args, options) => {
    assert.equal(exe, ctx.exe);
    assert.deepEqual(args, ['--help']);
    assert.equal(options.env.CODEX_HOME, ctx.home);
    assert.equal(options.cwd, ctx.neutral);
    assert.equal(options.shell, false);
    return { stdout: 'Other options:\n      --no-daemon\r\n           Run without the shared background server' };
  };
  assert.deepEqual(await terminalArguments(ctx, help), ['--no-daemon']);
  ctx.action = 'resume';
  assert.deepEqual(await terminalArguments(ctx, help), ['--no-daemon', 'resume']);
  assert.deepEqual(await terminalArguments(ctx, async () => ({ stdout: '  --no-daemon-unrelated' })), ['resume']);
  assert.deepEqual(await terminalArguments(ctx, async () => { throw new Error('inaccessible'); }), ['resume']);
  assert.deepEqual(await terminalArguments({ ...ctx, tool: 'claude' }, help), ['--resume']);
  await assert.rejects(terminalArguments({ ...ctx, action: 'login' }, help));
});

test('préférence MXC limitée aux sessions Codex compatibles, sans modifier les permissions', async () => {
  const ctx = { tool: 'codex', exe: 'codex.exe', home: 'config', neutral: 'connexion', action: 'start', preferMxc: true };
  const calls = [];
  let feature = 'prefer_mxc                      under development  false\r\n';
  const run = async (exe, args, opts) => {
    calls.push({ exe, args, cwd: opts.cwd, home: opts.env.CODEX_HOME });
    if (args[0] === '--help') return { stdout: '  --enable <FEATURE>\r\n  --no-daemon\r\n' };
    if (feature === null) throw new Error('features absent');
    return { stdout: feature };
  };
  const expected = ['--enable','prefer_mxc','--no-daemon'];
  assert.deepEqual(await terminalArguments(ctx, run), expected);
  assert.deepEqual(calls.map(c => c.args), [['--help'],['features','list']]);
  assert.ok(calls.every(c => c.cwd === ctx.neutral && c.home === ctx.home && c.exe === ctx.exe));
  assert.deepEqual(await terminalArguments({ ...ctx, action: 'resume' }, run), [...expected, 'resume']);
  assert.deepEqual(await terminalArguments({ ...ctx, preferMxc: false }, run), ['--no-daemon']);
  assert.deepEqual(await terminalArguments({ ...ctx, tool: 'claude' }, run), []);
  for (feature of ['prefer_mxc  stable  true','prefer_mxc  removed  false','other_prefer_mxc  stable  false',null]) {
    assert.deepEqual(await terminalArguments(ctx, run), ['--no-daemon']);
  }
});

test('erreur avant le montage de xterm, sans faux succès ni verrou du projet', async t => {
  const { space, ctx } = fixture(t);
  const { id } = await space.add('codex','Test');
  await space.project(id,null);
  const projectId = (await space.list()).projects[0].id;
  const messages = [];
  ctx.notify = (...args) => messages.push(args);
  ctx.earlyExit = { code: 17, reason: 'socket', detail: 'Error: invalid socket' };
  assert.equal((await space.run(id,projectId,'resume')).error, 'ended');
  assert.equal(messages.length, 1);
  assert.equal(messages[0][0], id);
  assert.deepEqual(messages[0][3], { ...ctx.earlyExit, projectId, action: 'resume' });
  assert.equal(space.hasSessions(), false);
  ctx.earlyExit = null;
  assert.ok((await space.run(id,projectId,'start')).ok);
});

test('diagnostic de fin borné, sans séquences de contrôle, conversation, adresse ni jeton', () => {
  const trouble = 'conversation privée\r\n\x1b[31mError: failed to connect to a@b.com\x1b[0m\r\nCaused by:\r\n  path must be shorter than SUN_LEN';
  const report = failureDetails(trouble, 28);
  assert.equal(report.reason, 'socket');
  assert.equal(report.code, 28);
  assert.match(report.detail, /SUN_LEN/);
  assert.doesNotMatch(report.detail, /privée|a@b|31m/);
  assert.doesNotMatch(failureDetails('Error: token abcd\nError: https://site/hidden', 3).detail, /abcd|hidden/);
  assert.ok(failureDetails('Error: ' + 'bla '.repeat(5000), 1).detail.length <= 320);
  assert.equal(failureDetails('Error: failed to open daemon process', 1).reason, 'daemon');
  assert.equal(failureDetails('Error: invalid configuration', 1).reason, 'config');
});

test('vérification prudente du mode de connexion et du dossier de Claude', () => {
  const dir = path.resolve('a');
  const signed = JSON.stringify({ configDirectory:dir, loggedIn:true, authMethod:'claude.ai' });
  assert.equal(parseStatus('claude',dir,0,signed,''),'subscription');
  assert.equal(parseStatus('claude',path.resolve('b'),0,signed,''),'unknown');
  assert.equal(parseStatus('claude',dir,0,signed.replace('claude.ai','api_key'),''),'other');
  assert.equal(parseStatus('claude',dir,0,'inconnu',''),'unknown');
  assert.equal(parseStatus('codex',dir,0,'','Logged in using ChatGPT'),'subscription');
  assert.equal(parseStatus('codex',dir,0,'Logged in using an API key',''),'other');
  assert.equal(parseStatus('codex',dir,1,'','Not logged in'),'signedOut');
  assert.equal(parseStatus('codex',dir,1,'','Error'),'unknown');
});

test('file des opérations : un écran chargé passe, un emballement est refusé', async t => {
  const { space } = fixture(t);
  const screen = await Promise.all(Array.from({ length: 16 }, () => space.list()));
  assert.ok(screen.every(r => r.ok));
  const flood = await Promise.all(Array.from({ length: 60 }, () => space.list()));
  assert.equal(flood.filter(r => r.error === 'busy').length, 20);
  assert.ok((await space.list()).ok);
});

test('Windows : chaque commande PowerShell précise son module', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../code-tools.js'), 'utf8');
  const found = source.match(/[\w.\\]*\b(?:Get|Start|Select|Where|ForEach|Sort|ConvertFrom|ConvertTo|New|Import|Test|Write|Out)-[A-Z]\w+/g);
  assert.ok(found.length >= 5);
  assert.deepEqual(found.filter(name => !name.includes('\\')), []);
});

test('Windows : console interactive, nom du dossier littéral et fin de session', {
  skip: process.platform !== 'win32', timeout: 25000
}, async t => {
  const { ctx } = fixture(t);
  // Node joue le CLI : son seul argument "resume" est un script dans le
  // dossier jetable. Tester le vrai lanceur sans montrer de fenêtre.
  fs.writeFileSync(path.join(ctx.local, 'resume'), `
    require('node:fs').writeFileSync('preuve.json', JSON.stringify({
      home: process.env.CODEX_HOME, dir: process.cwd(), tty: !!process.stdin.isTTY && !!process.stdout.isTTY
    }));
  `);
  const hidden = (file, args, opts) => {
    assert.ok(opts.windowsHide);
    assert.ok(!opts.shell);
    assert.ok(!args.join(' ').includes(ctx.local));
    const cmd = args.map(arg => arg.replace('WindowStyle="Normal"', 'WindowStyle="Hidden"'));
    // Une commande sans nom de module échoue ici au lieu de fouiller tous les modules.
    cmd.push("$PSModuleAutoLoadingPreference='ModuleQualified'; " + cmd.pop());
    return require('node:child_process').spawn(file, cmd, opts);
  };
  let finish;
  const closed = new Promise(resolve => { finish = resolve; });
  await launch({ tool: 'codex', action: 'resume', exe: process.execPath, home: ctx.root, cwd: ctx.local }, finish, hidden);
  assert.ok(await closed);
  const proof = JSON.parse(fs.readFileSync(path.join(ctx.local, 'preuve.json'), 'utf8'));
  assert.deepEqual(proof, { home: ctx.root, dir: ctx.local, tty: true });
});
