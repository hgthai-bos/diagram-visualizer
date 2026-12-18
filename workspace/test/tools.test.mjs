import {after,before,test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {sandbox,tool,rpc,fixture} from "../local/host.mjs";
import {parseSpec} from "../../lib/spec.mjs";
import {library,edges,profiles,tokens} from "../../lib/standard.mjs";
import {traceGraph} from "../../lib/adapters/trace.mjs";
import {parseSuppliedSource} from "../../lib/adapters/source-core.mjs";

const site="https://example.chatgpt.site";
const names=["generate_diagram","get_diagram","update_diagram","save_revision",
  "export_diagram","list_my_diagrams","get_visual_standard"];
const spec={id:"transfer",title:"Memory transfer",version:2,flow:"From DRAM through DMA to L1"};
let mf;
before(async()=>{mf=await sandbox()});
after(async()=>{await mf?.dispose()});
function post(path,user,data={},extra={}){
  return mf.dispatchFetch(site+path,{method:"POST",headers:{origin:site,"content-type":"application/json",
    "x-diagram-client":"editor",...(user?{"oai-authenticated-user-id":user}:{}),...extra},body:JSON.stringify(data)});
}
const create=()=>tool(mf,"alice","generate_diagram",{spec});

test("layout modes preserve evidence grants, ownership and revision boundaries",async()=>{
  const user="quality-validation";
  for(const mode of ["fast","standard","deep"]){
    const doc=await tool(mf,user,"generate_diagram",{spec,mode});
    assert.equal(doc.mode,mode);
    const review={...pointer(doc),mode:"review"};
    const result=await tool(mf,user,"get_diagram",review);
    assert.equal(result.review.scope,"Specification only");
    assert.equal(result.revision,doc.revision);
    await assert.rejects(tool(mf,"someone-else","get_diagram",review),/not found/);
    await assert.rejects(tool(mf,user,"generate_diagram",{mode,spec,evidenceId:doc.diagramId}));
    for(const key of ["source","trace","evidence"]){
      await assert.rejects(tool(mf,user,"generate_diagram",{mode,spec:{...spec,[key]:[{}]}}));
    }
  }
  for(const mode of ["source","trace","review"])await assert.rejects(tool(mf,user,"generate_diagram",{mode,spec}));
});
const pointer=({diagramId,revision})=>({diagramId,revision});

test("stateless MCP discovery exposes exactly the approved tools and the existing standard",async()=>{
  assert.deepEqual((await rpc(mf,"alice","server/discover")).supportedVersions,["2026-07-28"]);
  const {tools}=await rpc(mf,"alice","tools/list");
  assert.deepEqual(tools.map(t=>t.name).sort(),[...names].sort());
  const generation=tools.find(t=>t.name==="generate_diagram");
  assert.equal(generation.inputSchema.properties.mode.default,"standard");
  assert.match(generation.description,/Default standard/);
  for(const {inputSchema,annotations} of tools){
    assert.equal(inputSchema.additionalProperties,false);
    assert.equal(annotations.openWorldHint,false);
  }
  const standard=await tool(mf,"alice","get_visual_standard");
  for(const [name,value] of Object.entries({components:library,edges,profiles,tokens}))assert.deepEqual(standard[name],value);
  for(const name of ["exec","read_file","authorize","save_native","constructor"])await assert.rejects(tool(mf,"alice",name),/Unknown tool/);
});

test("all browser, asset and MCP operations require identity and browser writes require the editor origin",async()=>{
  for(const name of names){
    const r=await post("/mcp",null,{jsonrpc:"2.0",id:2,method:"tools/call",params:{name}});
    assert.equal(r.status,401);
  }
  for(const name of [...names,"history","authorize","save_native"]){
    assert.equal((await post("/api/"+name,null)).status,401);
    assert.equal((await post("/api/"+name,"alice",{}, {origin:"https://outside.invalid"})).status,403);
  }
  assert.equal((await mf.dispatchFetch(site+"/")).status,401);
  assert.equal((await post("/mcp","alice",{}, {origin:"https://outside.invalid"})).status,403);
  assert.equal((await post("/api/list_my_diagrams","alice",{},{"x-diagram-client":""})).status,403);
  assert.equal((await post("/mcp","alice",{text:"x".repeat(128001)})).status,413);
  const signedOut=await fixture(mf,null);
  try{assert.equal((await fetch(signedOut.url,{headers:{"oai-authenticated-user-id":"alice"}})).status,401)}
  finally{signedOut.close()}
});

test("the approved asset set exposes notices to the owner and keeps deployment metadata private",async()=>{
  const headers={"oai-authenticated-user-id":"alice"};
  const path=site+"/third-party-notices.txt";
  assert.equal((await mf.dispatchFetch(path)).status,401);
  const response=await mf.dispatchFetch(path,{headers});
  assert.equal(response.status,200);
  const contents=await response.text();
  for (const label of ["Excalidraw 0.18.1","SIL OPEN FONT LICENSE","Copyright (c) 2022 WorkOS",
    "Brotli","HarfBuzz","es-toolkit","Apache License","nanoid@3.3.20","nanoid@5.1.16","zod@4.6.7"]){
    assert.ok(contents.includes(label),"Missing "+label);
  }
  for(const url of ["/.openai/hosting.json","/server/index.js","/fonts/Liberation/LiberationSans-Regular.woff2"]){
    assert.equal((await mf.dispatchFetch(site+url,{headers})).status,404);
  }
});

test("English and Vietnamese chains and three synthetic templates match local normalization",async()=>{
  const vi={...spec,flow:"Vẽ luồng dữ liệu từ DRAM qua DMA đến L1"};
  const templates=await Promise.all(["host-device","tile-shards","model-path"].map(async name=>
    JSON.parse(await readFile("../templates/team/"+name+".json","utf8"))));
  const normalized=[];
  for(const sample of [spec,vi,...templates]){
    const created=await tool(mf,"alice","generate_diagram",{spec:sample});
    assert.equal(created.profile,"SKETCH");assert.equal(created.mode,"standard");
    const saved=await tool(mf,"alice","get_diagram",pointer(created));
    assert.deepEqual(saved.spec,parseSpec(sample));
    normalized.push(saved.spec);
  }
  assert.deepEqual(normalized[0],normalized[1]);
  for(const data of [{spec,owner:"bob"},{spec,mode:"source"},{spec,mode:"trace"},{spec:{...spec,source:"path"}},
      {spec:{...spec,evidence:[{}]}},{spec:{...spec,version:1}},{spec,path:"example.cpp"}])
    await assert.rejects(tool(mf,"alice","generate_diagram",data));
});

test("a second synthetic user cannot look up, list, modify, restore, save or export another user's record",async()=>{
  const ref=pointer(await create());
  const scene={type:"excalidraw",version:2,elements:[{id:"box",type:"rectangle",x:0,y:0,width:10,height:10,angle:0,fillStyle:"solid"}]};
  const save={...ref,profile:"SKETCH",scene};
  for(const [name,args] of Object.entries({get_diagram:ref,update_diagram:{...ref,profile:"TECHNICAL"},
    export_diagram:{...ref,format:"png"},save_revision:{...ref,restoreRevision:ref.revision}})){
    await assert.rejects(tool(mf,"bob",name,args),/not found/);
    assert.equal((await post("/api/"+name,"bob",args)).status,404);
  }
  assert.equal((await post("/api/save_native","bob",save)).status,404);
  assert.deepEqual((await (await post("/api/history","bob",{diagramId:ref.diagramId})).json()).items,[]);
  assert.deepEqual((await tool(mf,"bob","list_my_diagrams")).items,[]);
  for(const extra of [{link:"https://example.invalid"},{type:"image"},{fileId:"no"}]){
    const blocked={...save,scene:{...scene,elements:[{...scene.elements[0],...extra}]}};
    assert.equal((await post("/api/save_native","alice",blocked)).status,400);
  }
  assert.equal((await post("/api/save_native","alice",save)).status,200);
  assert.equal((await post("/api/save_native","alice",save)).status,409);
});

test("two concurrent writers produce one successor, and restoring a revision is append-only",async()=>{
  const ref=pointer(await create());
  const both=await Promise.allSettled([1,2].map(()=>tool(mf,"alice","save_revision",ref)));
  assert.equal(both.filter(v=>v.status==="fulfilled").length,1);
  assert.match(both.find(v=>v.status==="rejected").reason.message,/newer revision/);
  const changed=await tool(mf,"alice","update_diagram",{...pointer(both.find(v=>v.value).value),profile:"TECHNICAL"});
  assert.equal(changed.version,2);
  const restored=await tool(mf,"alice","save_revision",{...pointer(changed),restoreRevision:ref.revision});
  assert.equal(restored.version,3);assert.equal(restored.profile,"SKETCH");
  assert.equal((await tool(mf,"alice","get_diagram",pointer(changed))).profile,"TECHNICAL");
  const history=await tool(mf,"alice","get_diagram",pointer(restored));
  assert.deepEqual(history.history.map(v=>v.version),[3,2,1,0]);
});

test("browser consent binds SOURCE and TRACE to the caller, mode, selected data and 15-minute validity window",async()=>{
  const title="Synthetic evidence";
  const base={id:"evidence-view",title};
  const source={revision:"example-1",files:{"task.cpp":"void launch() {} // synthetic-private-comment"}};
  const trace={runId:"example-1",unit:"ms",events:[{id:"init",label:"Prepare",lane:"host",start:0,duration:2},
    {id:"work",label:"Compute",lane:"accelerator",start:2,duration:1,after:["init"]}]};
  for(const [mode,payload] of Object.entries({source,trace})){
    const request={title,mode,payload};
    assert.equal((await post("/api/authorize","alice",request)).status,400);
    const grant=await (await post("/api/authorize","alice",{...request,confirmed:true})).json();
    assert.ok(grant.evidenceId,JSON.stringify(grant));
    assert.ok(Math.abs(grant.expires-Date.now()-900000)<5000);
    const args={mode,evidenceId:grant.evidenceId};
    await assert.rejects(tool(mf,"bob","generate_diagram",args),/Authorize/);
    await assert.rejects(tool(mf,"alice","generate_diagram",{...args,mode:mode==="source"?"trace":"source"}),/Authorize/);
    const row=await tool(mf,"alice","generate_diagram",args);
    const result=await tool(mf,"alice","get_diagram",pointer(row));
    const expected=mode==="source"?parseSuppliedSource({...base,source}):traceGraph({...base,trace});
    assert.deepEqual(result.spec,parseSpec(expected));
    assert.ok(!JSON.stringify(result).includes("synthetic-private-comment"));
  }
  for(const name of ["sample.py","nested/entry.c","../entry.cpp","file.exe"]){
    const r=await post("/api/authorize","alice",{title,mode:"source",confirmed:true,payload:{revision:"1",files:{[name]:"void run() {}"}}});
    assert.equal(r.status,400);
  }
});
