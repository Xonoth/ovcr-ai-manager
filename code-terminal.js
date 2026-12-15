// Un processus utilitaire Electron par terminal. Un arrêt brutal du module
// natif ne doit affecter ni la fenêtre hôte, ni les autres sessions.
const path = require('node:path');
const { stripVTControlCharacters } = require('node:util');
const { environment, terminalArguments } = require('./code-tools');

// Ne transmettre que le diagnostic de fin, jamais le contenu complet du
// terminal. Aucun texte n'est écrit sur disque ou dans les diagnostics.
function failureDetails(tail, code, stage) {
  const text = stripVTControlCharacters(tail).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '');
  const lines = text.split(/[\r\n]+/).map(s => s.trim()).filter(Boolean);
  let reason = 'unknown';
  if (stage) reason = 'terminal';
  else if (/SUN_LEN|socket path (?:is )?too long/i.test(text)) reason = 'socket';
  else if (/failed to (?:open|start|connect to) (?:the )?daemon|app-server-daemon|--no-daemon/i.test(text)) reason = 'daemon';
  else if (/os error 5\b|access (?:is )?denied|permission denied/i.test(text)) reason = 'access';
  else if (/not logged in|please (?:log|sign) in|failed to refresh (?:your )?token/i.test(text)) reason = 'auth';
  else if (/error (?:loading|parsing) config|invalid configuration|TOML parse error/i.test(text)) reason = 'config';
  else if (/no (?:saved )?sessions? found/i.test(text)) reason = 'empty';
  const detail = lines.filter(s => /^(?:error\b|fatal\b|erreur\b|caused by:\s+\S|path must be shorter than SUN_LEN)/i.test(s))
    .slice(-3).map(s => /(?:token|secret|password|api[-_ ]?key|authorization|bearer|cookie|credential)/i.test(s)
      ? 'Détail sensible masqué.'
      : s.replace(/https?:\/\/\S+|\S+@\S+|[\w-]{30,}/gi, '…').slice(0, 320)).join('\n');
  return { code, reason, detail };
}

async function session(ctx, output, done) {
  const { exe, tool, home, cwd } = ctx;
  const { utilityProcess } = require('electron');
  const args = await terminalArguments(ctx);
  const env = { ...environment(process.env, tool, home), TERM: 'xterm-256color', COLORTERM: 'truecolor' };
  return new Promise((resolve, reject) => {
    const child = utilityProcess.fork(path.join(__dirname, 'code-pty.js'), [], {
      serviceName: 'Espace Code', env, stdio: 'ignore'
    });
    let started = false, stopping = false;
    let tail = '', nativeCode, stage;
    let timer = setTimeout(() => child.kill(), 15000);
    function stop() {
      if (stopping) return;
      stopping = true;
      child.postMessage({ type: 'stop' });
      timer = setTimeout(() => child.kill(), 3000);
    }
    child.once('spawn', () => child.postMessage({ type: 'start', exe, cwd, args, env }));
    child.on('message', msg => {
      if (msg.type === 'ready') {
        started = true;
        clearTimeout(timer);
        resolve({
          write: text => child.postMessage({ type: 'write', text }),
          resize: (cols, rows) => child.postMessage({ type: 'resize', cols, rows }),
          ack: size => child.postMessage({ type: 'ack', size }),
          stop
        });
      } else if (msg.type === 'output' && !stopping) {
        tail = (tail + msg.text).slice(-8192);
        output(msg.text);
      } else if (msg.type === 'exit') nativeCode = msg.code;
      else if (msg.type === 'failure') stage = msg.stage;
    });
    child.once('exit', code => {
      clearTimeout(timer);
      if (!started) return reject(new Error('terminal'));
      const exitCode = nativeCode ?? code;
      const success = stopping || (!stage && exitCode === 0);
      done(success, success ? null : failureDetails(tail, exitCode, stage));
    });
  });
}
module.exports = { session, failureDetails };
