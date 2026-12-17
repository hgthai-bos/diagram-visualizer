import {build} from "vite";
import {allowedFamilies,assembleNotices,hostedFonts} from "./notices.mjs";
import {readFile, writeFile, cp, mkdir, readdir, lstat} from "node:fs/promises";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {engineeringFonts} from "../scripts/engineering-fonts.mjs";
import {sdkRoot, getSupportedFills} from "../lib/project.mjs";

const root=fileURLToPath(new URL(".",import.meta.url));
// A clean Sites source tree keeps the adapter in workspace/ and hosting metadata at its root.
const isolated=process.argv.includes("--isolated-site");
const project=isolated ? fileURLToPath(new URL("../",import.meta.url)) : root;
if(isolated && JSON.parse(await readFile(join(project,"package.json"))).name!=="engineering-diagrams-private-site")
  throw Error("Use the dedicated Site source directory.");
const dest=join(project,"dist");
const fills=await getSupportedFills();
const fillPlugin={
  name:"engineering-sdk-fill-types",
  resolveId(id){if(id==="virtual:engineering-fills")return "\0fills";},
  load(id){if(id==="\0fills")return "export default "+JSON.stringify(fills);},
};
const common={root,configFile:false,publicDir:false,envFile:false,logLevel:"warn",envPrefix:"NO_CLIENT_ENV_"};
const server=join(dest,"server"),client=join(dest,"client");
const cssOrJs=/\.(?:m?js|css)$/;
await build({...common,plugins:[fillPlugin],build:{
  license:{fileName:"license.json"},outDir:server,emptyOutDir:true,target:"es2022",sourcemap:false,
  lib:{entry:join(root,"worker/index.mjs"),formats:["es"],fileName:()=>"index.js"},
  rolldownOptions:{external:["node:crypto","node:path"]},
}});
const code=await readFile(join(server,"index.js"),"utf8");
if (/node:(?:fs|child_process|http|net|process|sqlite)|playwright|\.scene-revisions|\.codex[/\\\\]/.test(code))
  throw Error("Unexpected runtime dependency in Worker");
await build({...common,plugins:[engineeringFonts(),hostedFonts(),fillPlugin],build:{
  license:{fileName:"license.json"},outDir:client,emptyOutDir:true,target:"es2022",sourcemap:false,chunkSizeWarningLimit:5000,
}});
await assembleNotices(root,server,client);
for(const family of allowedFamilies){
  await cp(join(sdkRoot,"dist/prod/fonts",family),join(client,"fonts",family),{recursive:true});
}
const manifest=await readFile(join(project,".openai/hosting.json"),"utf8").catch(e=>{
  if(isolated||e.code!=="ENOENT")throw e;
  console.warn("Local mode only. Site identity is absent.");
  return readFile(join(root,".openai/hosting.template.json"),"utf8");
});
const config=JSON.parse(manifest);
if(Object.keys(config).some(k=>!["project_id","capabilities","d1"].includes(k)) || config.d1!=="DB" ||
   JSON.stringify(config.capabilities)!=='["mcp"]') throw Error("Review the private Worker capabilities.");
await mkdir(join(dest,".openai"),{recursive:true});
await writeFile(join(dest,".openai/hosting.json"),manifest);
const ddl=["0001_revisions.sql","0002_recent.sql","0003_grants.sql"];
if(JSON.stringify((await readdir(join(project,"drizzle"))).sort())!==JSON.stringify(ddl))
  throw Error("Review database migrations before building.");
for(const name of ddl)await cp(join(project,"drizzle",name),join(dest,".openai/drizzle",name));
await writeFile(join(server,"wrangler.json"),JSON.stringify({
  name:"engineering-diagram-toolkit",main:"index.js",compatibility_date:"2026-05-01",
  compatibility_flags:["nodejs_compat"],workers_dev:false,preview_urls:false,
  assets:{directory:"../client",binding:"ASSETS",run_worker_first:true},
  d1_databases:[{binding:"DB",database_name:"local",database_id:"00000000-0000-4000-8000-000000000000"}]
},null,2));
let total=0,files=0;
for(const file of await readdir(dest,{recursive:true})){
  const f=join(dest,file),info=await lstat(f);
  if(info.isDirectory())continue;
  const relative=file.replaceAll("\\","/");
  const fixed=["client/third-party-notices.txt","client/index.html","server/index.js","server/wrangler.json",".openai/hosting.json",
    ...ddl.map(name=>".openai/drizzle/"+name)];
  if(!info.isFile()||(!fixed.includes(relative)&&!/^client\/(assets\/[^/]+\.(css|js|woff2)|fonts\/[^/]+\/[^/]+\.woff2)$/.test(relative)))
    throw Error("Unexpected build file "+file);
  if(relative.startsWith("client/fonts/")&&!allowedFamilies.includes(relative.split("/")[2]))throw Error("Unreviewed font");
  if(cssOrJs.test(file)&&/C:[/\\]+Users[/\\]|\.scene-revisions|\.codex[/\\]/i.test(await readFile(f,"utf8")))
    throw Error("Review build input "+file);
  total+=info.size;files++;
}
console.log({workerBytes:Buffer.byteLength(code),files,bytes:total});
