// Developer-only harness. Never bundle this file into the Site.
import {createServer} from "node:http";
import {once} from "node:events";
import {readFile,readdir,mkdtemp,mkdir,rm,realpath} from "node:fs/promises";
import {join,resolve,dirname} from "node:path";
import {fileURLToPath} from "node:url";
import {Miniflare} from "miniflare";

export async function sandbox(persist=false) {
  const root=!persist && process.env.DIAGRAM_TEST_DIST
    ? resolve(process.env.DIAGRAM_TEST_DIST)
    : fileURLToPath(new URL("../dist/",import.meta.url));
  const config=JSON.parse(await readFile(join(root,"server/wrangler.json"),"utf8"));
  const temp=resolve(".local");
  await mkdir(temp,{recursive:true});
  const storage=persist || await mkdtemp(join(temp,"test-"));
  const dir=join(root,".openai/drizzle");
  const migrations=await Promise.all((await readdir(dir)).filter(n=>n.endsWith(".sql")).sort()
    .map(async name=>[name,await readFile(join(dir,name),"utf8")]));
  const sql={d1Databases:{DB:"local-test-db"},d1Persist:storage};
  // Run the fixed migration set in a short-lived local Worker, separate from the app.
  const setup=new Miniflare({...sql,ip:"127.0.0.1",cf:false,modules:true,
    bindings:{migrations:JSON.stringify(migrations)},
    script:`export default {async fetch(_,env){
      const db=env.DB;
      await db.prepare("CREATE TABLE IF NOT EXISTS local_applied (name TEXT PRIMARY KEY)").run();
      for (const [name,ddl] of JSON.parse(env.migrations)){
        if (await db.prepare("SELECT 1 FROM local_applied WHERE name=?").bind(name).first())continue;
        await db.batch([db.prepare(ddl),db.prepare("INSERT INTO local_applied VALUES (?)").bind(name)]);
      }
      return new Response("ok");
    }}`});
  try{
    if((await (await setup.dispatchFetch("http://localhost/")).text())!=="ok")throw Error("Migration failed");
  }finally{await setup.dispose()}
  const mf=new Miniflare({
    ip:"127.0.0.1",port:0,cf:false,verbose:false,
    compatibilityDate:config.compatibility_date,compatibilityFlags:config.compatibility_flags,
    modulesRoot:join(root,"server"),
    modules:[{type:"ESModule",path:join(root,"server/index.js")}],
    ...sql,
    assets:{directory:join(root,"client"),binding:"ASSETS",routerConfig:{has_user_worker:true,invoke_user_worker_ahead_of_assets:true}},
    outboundService:()=>new Response("Offline",{status:403}),
  });
  try{
    await mf.ready;
    if (!persist) {
      const dispose=mf.dispose.bind(mf);
      mf.dispose=async()=>{
        await dispose();
        if (dirname(await realpath(storage))===await realpath(temp)) await rm(storage,{recursive:true});
      };
    }
    return mf;
  }catch(e){await mf.dispose();throw e}
}

// Each loopback fixture supplies its own fixed identity. Discard all caller identity headers.
export async function fixture(mf,who) {
  const http=createServer(async(req,res)=>{
    try{
      if(req.headers.host!==address.host || !/^\/(?!\/)/.test(req.url)) {res.writeHead(400).end();return;}
      const url=new URL(req.url,address);
      if(url.origin!==address.origin){res.writeHead(400).end();return;}
      const headers={};
      for(const h of ["origin","content-type","x-diagram-client"])if(req.headers[h])headers[h]=req.headers[h];
      if(who)headers["oai-authenticated-user-id"]=who;
      const chunks=[];let bytes=0;
      for await(const chunk of req){
        bytes+=chunk.length;
        if(bytes>1600000){res.writeHead(413).end();return;}
        chunks.push(chunk);
      }
      const r=await mf.dispatchFetch(url.href,{method:req.method,headers,
        ...(chunks.length?{body:Buffer.concat(chunks)}:{})});
      const h=Object.fromEntries(r.headers);
      delete h["content-encoding"];delete h["content-length"];delete h["transfer-encoding"];
      res.writeHead(r.status,h);res.end(Buffer.from(await r.arrayBuffer()));
    }catch{res.writeHead(500).end("Fixture unavailable");}
  });
  http.listen(0,"127.0.0.1");
  await once(http,"listening");
  const address=new URL("http://127.0.0.1:"+http.address().port);
  return {url:address.origin,close(){http.close();http.closeAllConnections()}};
}
export async function rpc(mf,who,method,params={},origin="https://example.chatgpt.site") {
  const headers={"content-type":"application/json"};
  if(who)headers["oai-authenticated-user-id"]=who;
  const r=await mf.dispatchFetch(origin+"/mcp",{method:"POST",headers,body:JSON.stringify({jsonrpc:"2.0",id:1,method,params})});
  const data=await r.json();
  if(!r.ok||data.error)throw Error(data.error?.message||data.error||"Request failed.");
  if(data.result.isError)throw Error(data.result.content[0].text);
  return data.result;
}
export async function tool(mf,who,name,args={},origin){
  return (await rpc(mf,who,"tools/call",{name,arguments:args},origin)).structuredContent;
}
