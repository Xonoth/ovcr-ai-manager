const fs=require('node:fs/promises');
const path=require('node:path');
const {scan}=require('./code-duo');
const software=require('./local-software');
const tests=require('./project-tests');

async function inspect(dir,copies) {
  const report={files:0,bytes:0,large:0,largest:'',biggest:0,excluded:[],sensitive:[],current:'',copies};
  try {
    report.skipped=(await scan(dir,[],null,report)).skipped;
    report.current='';
  } catch (e) {report.error=e.duoError || 'duoIo';}
  const disk=await fs.statfs(path.dirname(dir)).catch(()=>null);
  report.available=disk?disk.bavail*disk.bsize:null;
  report.needed=copies?report.bytes*(copies+1):0;
  if (!report.error && report.available!==null && report.available<report.needed) report.error='projectDisk';
  return report;
}

function describe(r) {
  const size=Math.ceil(r.needed/1048576);
  return 'Projet · '+r.files+' fichier(s) · '+size+' Mio estimés avec sauvegarde pour '+r.copies+' copie(s).'+
    (r.skipped?'\nÉléments exclus · '+r.excluded.slice(0,4).join(', ')+(r.skipped>4?'…':''):'')+
    (r.sensitive.length?'\nAttention, fichiers potentiellement sensibles inclus · '+r.sensitive.join(', '):'');
}
function create({operation,projectReady,tools,states,backup,context,info,running}) {
  return operation(async(data,id,projectId,change)=>{
    const p=data.profiles.find(x=>x.id===id && !x.archived);
    const project=data.projects.find(x=>x.id===projectId && p?.projectId===projectId);
    if (!p || !project) return {ok:false,error:'folder'};
    if (change?.action!=='inspect') return backup(data,p,project,change);
    const {dir}=project,{copies}=change;
    if (!Number.isInteger(copies) || copies<0 || copies>4) return {ok:false,error:'invalid'};
    if (!await projectReady(dir)) return {ok:false,error:'folder'};
    const report=await inspect(dir,copies);
    const exists=async name=>!!(await fs.lstat(path.join(dir,name)).catch(()=>null));
    const hints=[];
    if (await exists('package.json') && !await exists('node_modules')) hints.push('Projet Node.js sans node_modules local. Vérifiez les dépendances avant les tests.');
    if (await exists('requirements.txt') && !await exists('.venv')) hints.push('Dépendances Python détectées. Aucun environnement .venv local.');
    if (await exists('.gitignore')) hints.push('La copie applique les exclusions d’AI Manager. Les règles .gitignore ne sont pas interprétées.');
    const paths=await tools.detect();
    const clients=await Promise.all(['codex','claude'].map(async tool=>{
      const profiles=data.profiles.filter(q=>q.tool===tool && !q.archived);
      let version;
      const candidate=profiles.find(q=>!running.has(q.id));
      if (candidate && paths[tool] && tools.version && await projectReady(dir,paths[tool])) {
        const ctx=await context(candidate);
        if (ctx?.exe===paths[tool]) version=await tools.version(ctx).catch(()=>null);
      }
      return {tool,installed:!!paths[tool],version,
        profiles:await Promise.all(profiles.map(async q=>({name:q.name,status:states.get(q.id),...await info(q)})))};
    }));
    const programs=[];
    for (const entry of project.software || []) {
      const hash=await software.fingerprint(entry.file).catch(()=>null);
      programs.push({name:path.basename(entry.file),ok:!!hash && hash===entry.hash,shared:entry.shared});
    }
    const commands=await tests.discover(dir).catch(()=>[]);
    const versions=await tools.fileVersions?.((project.software || []).map(e=>e.file)).catch(()=>[]);
    programs.forEach((entry,i)=>{entry.version=versions?.[i];});
    return {ok:true,report,hints,programs,git:await exists('.git'),tests:commands.map(x=>x.label),clients};
  });
}
module.exports={inspect,create,describe};
