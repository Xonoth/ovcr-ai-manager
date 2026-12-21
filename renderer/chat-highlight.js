// Coloration à la demande dans un worker. Aucune URL ne provient du message.
'use strict';
self.Prism={manual:true,disableWorkerMessageHandler:true};
const components='../node_modules/prismjs/components/';
self.importScripts(components+'prism-core.min.js');
const languages=new Set('markup css clike javascript typescript json python lua bash powershell c cpp csharp sql diff yaml'.split(' '));
const requires={javascript:'clike',typescript:'javascript',c:'clike',cpp:'c',csharp:'clike'};
const aliases=new Map(Object.entries({
  js:'javascript',ts:'typescript',html:'markup',xml:'markup',svg:'markup',py:'python',
  luau:'lua',sh:'bash',shell:'bash',ps1:'powershell',cs:'csharp','c#':'csharp','c++':'cpp',yml:'yaml'
}));
function load(name) {
  if (!languages.has(name)) return null;
  if (!self.Prism.languages[name]) {
    if (requires[name]) load(requires[name]);
    self.importScripts(components+'prism-'+name+'.min.js');
  }
  return self.Prism.languages[name];
}
self.onmessage=({data:{language,text}})=>{
  try {
    const grammar=load(aliases.get(language)||language);
    // Les jetons ne contiennent que des types et du texte, jamais de HTML.
    self.postMessage(grammar ? self.Prism.tokenize(text,grammar) : null);
  } catch {
    self.postMessage(null);
  }
};
