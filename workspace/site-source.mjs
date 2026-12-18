// Create a new local source directory for isolated build checks. No Git or Sites writes.
import {mkdtemp,readFile,writeFile,mkdir,lstat,realpath} from "node:fs/promises";
import {tmpdir} from "node:os";
import {dirname,resolve,join,relative,isAbsolute} from "node:path";
import {fileURLToPath} from "node:url";

const root=await realpath(fileURLToPath(new URL("../",import.meta.url)));
const selection=[
  "workspace/.openai/hosting.json",
  ...["0001_revisions.sql","0002_recent.sql","0003_grants.sql"].map(n=>"workspace/drizzle/"+n),
  "workspace/build.mjs","workspace/notices.mjs","workspace/SUPPLEMENTAL-NOTICES.txt","workspace/index.html","scripts/engineering-fonts.mjs",
  ...["start.mjs","editor.jsx","editor.css","diagram.mjs"].map(n=>"workspace/client/"+n),
  ...["index","inputs","operations","store"].map(n=>"workspace/worker/"+n+".mjs"),
  ...["adapters/source-core","adapters/trace","semantic/normalize","spec","project","standard",
    "layout","orthogonal-routing","layout-quality","layer-order","compile-graph","semantic-layout","tiling","profile-edit","revision","native-scene","validate"]
    .map(n=>"lib/"+n+".mjs"),
  "web/engine.mjs","web/sdk.mjs",
  ...["components","edges","profiles","design-tokens","layouts"].map(n=>"skills/engineering-diagrams/references/"+n+".json"),
  ...["engineering-style","team/host-device","team/tile-shards","team/model-path"].map(n=>"templates/"+n+".json"),
];
const dir=await mkdtemp(join(tmpdir(),"engineering-diagrams-site-"));
async function input(name){
  const path=resolve(root,name);
  const local=relative(root,await realpath(path));
  if(!(await lstat(path)).isFile()||local.startsWith("..")||isAbsolute(local))throw Error("Invalid input "+name);
  return readFile(path,"utf8");
}
async function save(name,txt){
  if(/C:[/\\]+Users[/\\]|[/\\]\.scene-revisions[/\\]|\.codex[/\\]|BEGIN [A-Z ]*PRIVATE KEY|https?:\/\/[^/\s]+:[^/\s]+@/i.test(txt))
    throw Error("Unexpected input for "+name);
  const path=join(dir,name);
  await mkdir(dirname(path),{recursive:true});
  await writeFile(path,txt,{flag:"wx"});
}
for(const name of selection){
  const txt=await input(name);
  if(name.endsWith("hosting.json")){
    const cfg=JSON.parse(txt);
    if(!/^appgprj_[a-z0-9]+$/.test(cfg.project_id)||cfg.d1!=="DB"||
        JSON.stringify(cfg.capabilities)!=='["mcp"]'||Object.keys(cfg).length!==3)throw Error("Check the private Site manifest.");
  }
  await save(name.replace(/^workspace\/(?=drizzle\/|\.openai\/)/,""),txt);
}
const {engines,packageManager,dependencies,devDependencies,overrides}=JSON.parse(await input("package.json"));
const lock=JSON.parse(await input("package-lock.json"));
const name="engineering-diagrams-private-site",version=JSON.parse(await input("workspace/package.json")).version;
const direct=Object.fromEntries(["@excalidraw/excalidraw","react","react-dom","zod"].map(key=>[key,dependencies[key]]));
const meta={name,version,engines,dependencies:direct,devDependencies:{vite:devDependencies.vite}};
const manifest={...meta,packageManager,overrides,type:"module",private:true,scripts:{build:"node workspace/build.mjs --isolated-site"}};
Object.assign(lock,{name,version});
lock.packages[""]=meta;
await save("package.json",JSON.stringify(manifest,null,2)+"\n");
await save("package-lock.json",JSON.stringify(lock,null,2)+"\n");
await save(".gitignore","node_modules/\ndist/\n.sites-runtime/\n.wrangler/\n.env*\n");
console.log(JSON.stringify({dir,files:selection.length+3}));
