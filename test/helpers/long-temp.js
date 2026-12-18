// Dossier temporaire des tests sous sa forme longue.
//
// Windows peut donner TEMP en noms courts (C:\Users\RUNNER~1\…), c'est le cas
// sur les machines de GitHub. L'app compare chaque dossier à son chemin réel
// et refuse les deux écritures comme s'il s'agissait d'un lien : les tests
// doivent donc partir du chemin réel. fs.realpathSync garde les noms courts,
// seule la version native les étend.
//
// Chargé avant les tests ; les processus lancés ensuite héritent de TEMP.

const fs = require('fs');
const os = require('os');

const real = fs.realpathSync.native(os.tmpdir());
if (process.platform === 'win32') process.env.TEMP = process.env.TMP = real;
else process.env.TMPDIR = real;
