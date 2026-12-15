const http = require('node:http');
async function serverFixture() {
  const calls=[];
  const server=http.createServer(async(req,res)=>{
    if (req.method==='DELETE') {res.writeHead(204);return res.end();}
    let body='';
    for await (const chunk of req) body+=chunk;
    const {id,method,params}=JSON.parse(body);
    if (method==='notifications/initialized') {res.writeHead(202);return res.end();}
    let result;
    if (method==='initialize') {
      result={protocolVersion:params.protocolVersion,capabilities:{tools:{}}};
      res.setHeader('Mcp-Session-Id','session');
    } else if (req.headers['mcp-session-id']!=='session') {
      res.writeHead(403);
      return res.end();
    } else if (method==='tools/list') {
      result={tools:[
        {name:'rechercher',description:'Rechercher dans les guides du projet.'},
        {name:'lire_page',description:'Consulter une page de documentation par son identifiant.'}
      ].map(tool=>({...tool,inputSchema:{type:'object',properties:{}}}))};
    } else if (method==='tools/call') {
      calls.push(params);
      result={content:[{type:'text',text:'Documentation du projet'}]};
    }
    const message=JSON.stringify({id,jsonrpc:'2.0',result});
    if (method==='tools/list') {
      res.setHeader('Content-Type','text/event-stream');
      return res.end(': ping\n\ndata: '+message+'\n\n');
    }
    res.setHeader('Content-Type','application/json');
    res.end(message);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return {url:'http://127.0.0.1:'+server.address().port+'/mcp',calls,
    close:()=>{server.close();server.closeAllConnections();}};
}
module.exports={serverFixture};
