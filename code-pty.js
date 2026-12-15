// Entrée privée du processus utilitaire. Seul le processus principal transmet
// le binaire et les options. Aucun shell intermédiaire, aucune journalisation.
const path = require('node:path');
const port = process.parentPort;
let terminal, pending = 0, paused = false;
function start({ exe, cwd, args, env }) {
  // Le worker Windows de node-pty et ses binaires requièrent un vrai chemin.
  const pty = require(__dirname.endsWith('app.asar')
    ? path.join(__dirname + '.unpacked', 'node_modules', 'node-pty') : 'node-pty');
  terminal = pty.spawn(exe, args, {
    cwd, env, cols: 100, rows: 30, name: 'xterm-256color',
    useConpty: true, useConptyDll: true
  });
  terminal.onExit(({ exitCode }) => {
    // Conserver le code natif, y compris les codes d'exception Windows.
    port.postMessage({ type: 'exit', code: Number.isInteger(exitCode) ? exitCode : null });
    process.exit(exitCode >= 0 && exitCode <= 255 ? exitCode : 1);
  });
  terminal.onData(text => {
    pending += text.length;
    if (!paused && pending >= 256 * 1024) {
      paused = true;
      terminal.pause();
    }
    port.postMessage({ type: 'output', text });
  });
  port.postMessage({ type: 'ready' });
}

port.on('message', ({ data }) => {
  try {
    switch (data.type) {
      case 'start': return start(data);
      case 'write': return terminal.write(data.text);
      case 'resize': return terminal.resize(data.cols, data.rows);
      case 'stop': return terminal.kill();
      case 'ack':
        pending = Math.max(0, pending - data.size);
        if (paused && pending < 64 * 1024) {
          paused = false;
          terminal.resume();
        }
    }
  } catch {
    port.postMessage({ type: 'failure', stage: data.type });
    process.exit(1);
  }
});
