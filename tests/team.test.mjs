import { test } from "node:test";
import assert from "node:assert/strict";
import { join, relative, resolve, sep } from "node:path";
import { randomUUID } from "node:crypto";
import { readFile, rm } from "node:fs/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { sourceGraph } from "../lib/adapters/source.mjs";
import { traceGraph } from "../lib/adapters/trace.mjs";
import { parseSpec } from "../lib/spec.mjs";
import { edges, layouts, library, profiles, tokens } from "../lib/standard.mjs";
import { withEngine } from "../lib/browser.mjs";
import { startPreviewServer } from "../lib/preview-server.mjs";
import { getSupportedFills, outputRoot, readJson, root } from "../lib/project.mjs";
import { layoutSemantic } from "../lib/semantic-layout.mjs";
import { validateScene } from "../lib/validate.mjs";
import { architectureContext } from "../lib/architecture-context.mjs";

const shared = {version:2,id:"example",title:"Input path",family:"data-flow"};
const fixture = name => readJson(join(root,"fixtures",name+".json"));
const template = name => readJson(join(root,"templates/team",name+".json"));

test("EN and VI chains normalize to one scoped graph across aliases and order", () => {
  const prompts = [
    "Draw data from Device DRAM via DMA to L1 memory.",
    "Show the flow from off-chip DRAM through DMA engine to L1 SRAM",
    "Vẽ luồng dữ liệu từ bộ nhớ DRAM qua bộ DMA đến bộ nhớ L1",
    "Mô tả đường truyền từ DRAM qua DMA sang L1",
  ];
  const graphs = prompts.map(flow => parseSpec({...shared,flow}));
  const first = graphs[0];
  for (const g of graphs) assert.deepEqual(g, first);
  const graph = structuredClone(first);
  graph.components.reverse();
  graph.relationships.reverse();
  assert.deepEqual(parseSpec(graph),first);
  assert.deepEqual(first.components.map(n=>n.id),["dma","dram","l1-sram"]);
  graph.architecture.level = "detail";
  assert.notEqual(parseSpec(graph).components[0].qualifiedId,first.components[0].qualifiedId);
  assert.equal(Object.keys(layouts).length,13);
  assert.equal(Object.keys(profiles).length,2);
});

test("registry, ports, scope and evidence guard against inconsistent input", async () => {
  for (const [id,node] of Object.entries(library)) {
    assert.ok(tokens.colors[node.semantic],id);
    assert.ok(["rectangle","container"].includes(node.shape));
  }
  const graph = await template("host-device");
  const invalid = fn => {const v=structuredClone(graph);fn(v);assert.throws(()=>parseSpec(v));};
  invalid(g=>g.components[0].semantic="error");
  invalid(g=>g.components[0].color="green");
  invalid(g=>g.relationships[0].targetPort="wrong");
  invalid(g=>g.components[0].parent="host");
  invalid(g=>g.relationships[0].status="runtime");
  invalid(g=>g.relationships[0].kind="bidirectional_data");
  invalid(g=>g.relationships[0].to="missing");
  invalid(g=>g.components[0].ports=["out","out"]);
  invalid(g=>g.components[1].components[0].id="host");
  invalid(g=>g.relationships[0].kind="unknown-edge");
  invalid(g=>g.standardVersion="0.0.0");
  invalid(g=>g.relationships[0].evidence=["missing"]);
  const cache = join(root,"fixtures/cache.json");
  const pins = {example:"v1"};
  const identity = (await fixture("cache")).entries.working.evidence.sha256;
  assert.equal((await architectureContext("working",pins,cache)).claims,undefined);
  assert.equal((await architectureContext("working",pins,cache,{example:"a".repeat(64)})).claims,undefined);
  assert.ok((await architectureContext("working",pins,cache,{example:identity})).claims.length);
  assert.equal((await architectureContext("example",{example:"v1"},cache)).status,"verified-pinned-snapshot");
});

test("every defined connector maps to its declared native direction and dash", async () => {
  const fills = await getSupportedFills();
  const measure = async labels => labels.map(({text}) => ({text,width:Math.min(70,text.length * 6),height:18}));
  for (const [kind, rule] of Object.entries(edges)) {
    const graph = parseSpec({...shared, components:[{type:"dram"},{type:"sram"}],
      evidence:[{id:"ref",kind:"source",path:"link.md",line:1,revision:"fixture-1"}],
      relationships:[{id:"link",from:"dram",to:"sram",kind,label:"test",
        ...(kind==="bidirectional_data" && {status:"source",evidence:["ref"],verified:true})}]});
    const layout = await layoutSemantic(graph,measure,fills);
    const link = layout.elements.find(e=>e.id==="link");
    assert.equal(link.strokeStyle,rule.pattern);
    assert.equal(link.strokeWidth,rule.width);
    assert.equal(link.type,rule.arrow==="none"?"line":"arrow");
    assert.equal(Boolean(link.startArrowhead),rule.arrow==="both");
    assert.equal(Boolean(link.endArrowhead),rule.arrow!=="none");
  }
});

test("SOURCE attributes static Python and C++ calls and withholds unresolved facts", async () => {
  const input = await fixture("source");
  const g = parseSpec(sourceGraph(input));
  assert.deepEqual(parseSpec(g),g);
  const refs = new Map(g.evidence.map(e=>[e.id,e]));
  assert.ok(g.evidence.every(e=>e.kind==="source" && e.revision===input.source.revision));
  const calls = g.relationships.filter(e=>e.label==="calls");
  assert.equal(calls.length,3);
  for (const [path,line,status] of [["app.py",3,"source"],["app.py",6,"unknown"],["worker.cpp",3,"source"]]) {
    const call = calls.find(e=>refs.get(e.evidence[0]).path===path && refs.get(e.evidence[0]).line===line);
    assert.equal(call.status,status);
  }
  assert.equal(g.relationships.filter(e=>e.kind==="dependency").length,2);
  assert.ok(g.components.some(n=>n.label==="Worker contract"));
  assert.ok(!JSON.stringify(g).includes("def main"));
  input.source.files["app.py"]+="\n# local edit";
  assert.notEqual(sourceGraph(input).architecture.contentHash,g.architecture.contentHash);
  g.architecture.revision="different";
  assert.throws(()=>parseSpec(g),/Stale/);
});

test("TRACE distinguishes recording, inference, chronology and mixed evidence", async () => {
  const input = await fixture("trace");
  const g = parseSpec(traceGraph(input));
  assert.deepEqual(g.components.map(n=>n.lane),["host","transfer","accelerator"]);
  assert.equal(g.relationships.find(e=>e.to==="copy").status,"runtime");
  assert.equal(g.relationships.find(e=>e.to==="execute").status,"inferred");
  assert.ok(g.evidence.every(e=>e.kind==="runtime"));
  const wrong=structuredClone(g);
  wrong.evidence[0].runId="other";
  assert.throws(()=>parseSpec(wrong),/Mixed/);
  g.components[0].status="source";
  assert.throws(()=>parseSpec(g),/matching evidence/);
  input.trace.events[1].start=0;
  assert.throws(()=>traceGraph(input),/predecessor/);
});

test("both profiles preserve facts, native IDs, text, arrow bindings, proportional timing and colors", {timeout:100000}, async()=>{
  const fills=await getSupportedFills();
  await withEngine(async api=>{
    for(const input of [...await Promise.all(["host-device","tile-shards","address-map","model-path","control-loop"].map(template)),
      sourceGraph(await fixture("source")), traceGraph(await fixture("trace"))]){
      const g=parseSpec(input);
      const layout=await layoutSemantic(g,api.measure,fills);
      let first;
      for(const profile of Object.keys(profiles)){
        const scene=await api.compile(layout.elements,profile);
        validateScene(scene,fills,layout);
        const el=new Map(scene.elements.map(e=>[e.id,e]));
        const signature=scene.elements.map(e=>[e.id,e.text,e.type,e.startBinding?.elementId,e.endBinding?.elementId]);
        if(first) assert.deepEqual(signature,first);
        first=signature;
        function check(n){
          const node=el.get(n.id);
          assert.equal(node.backgroundColor.toLowerCase(),tokens.colors[library[n.type].semantic].toLowerCase());
          assert.equal(node.roughness,profiles[profile].roughness);
          assert.equal(node.fillStyle,profiles[profile].fill);
          assert.equal(Boolean(node.roundness),profile==="SKETCH");
          n.components?.forEach(check);
        }
        g.components.forEach(check);
        for (const e of g.relationships) {
          const line=el.get(e.id);
          const rule=["inferred","unknown"].includes(e.status)?edges.unverified:edges[e.kind];
          assert.equal(line.strokeStyle,rule.pattern);
          assert.equal(line.startBinding?.elementId,e.from);
          assert.equal(line.endBinding?.elementId,e.to);
        }
        if (g.layout==="timeline") assert.ok(Math.abs(el.get("copy").width/el.get("submit").width - 4/3)<1e-8);
      }
    }
  });
});

test("REVIEW and restyle preserve saved manual changes, conflict guards and bindings over MCP", {timeout:90000}, async()=>{
  const preview=await startPreviewServer(0);
  const name="review-test-"+randomUUID().slice(0,8);
  const client=new Client({name:"review-test",version:"1.0.0"});
  const transport=new StdioClientTransport({command:process.execPath,args:[join(root,"scripts/mcp-server.mjs")],
    env:{EXCALIDRAW_EDITOR_PORT:new URL(preview.origin).port,...(process.env.EXCALIDRAW_BROWSER && {EXCALIDRAW_BROWSER:process.env.EXCALIDRAW_BROWSER})}});
  async function call(tool,args,fail=false){
    const reply=await client.callTool({name:tool,arguments:args});
    assert.equal(Boolean(reply.isError),fail,reply.content[0].text.slice(0,300));
    return reply.structuredContent;
  }
  let history;
  try{
    await client.connect(transport);
    const scene=name+"/host-device.excalidraw";
    const generated=await call("generate_diagram",{spec:await template("host-device"),outputName:name});
    const original=await readFile(generated.files["host-device.excalidraw"]);
    const initial=await call("read_scene",{scene});
    history=initial.historyDirectory;
    await call("patch_scene",{scene,revision:initial.revision,changes:[
      {id:"host",set:{backgroundColor:tokens.colors.error}}
    ]},true);
    const saved=await call("patch_scene",{scene,revision:initial.revision,changes:[
      {id:"host-caption",set:{text:"Manual CPU",x:44}},
      {id:"host",set:{strokeColor:tokens.colors.highlight}}
    ]});
    const review=await call("validate_diagram",{scene,mode:"review"});
    assert.ok(review.findings.includes("host-caption label changed"));
    const next=await call("patch_scene",{scene,revision:saved.revision,profile:"TECHNICAL"});
    assert.equal(next.version,2);
    await call("export_diagram",{scene,revision:saved.revision,outputName:name+"-stale"},true);
    await call("patch_scene",{scene,revision:saved.revision,profile:"SKETCH"},true);
    const final=await call("read_scene",{scene});
    const node=id=>final.elements.find(e=>e.id===id);
    assert.equal(node("host").strokeColor,tokens.colors.highlight);
    assert.equal(node("host").fillStyle,"solid");
    assert.equal(node("host-caption").text,"Manual CPU");
    assert.equal(node("host-caption").x,44);
    assert.equal(node("host").roundness,null);
    assert.deepEqual(final.elements.map(e=>[e.id,e.startBinding,e.endBinding]),initial.elements.map(e=>[e.id,e.startBinding,e.endBinding]));
    assert.deepEqual(await readFile(generated.files["host-device.excalidraw"]),original);
    const again=await call("validate_diagram",{scene,mode:"review"});
    assert.equal(again.profile,"TECHNICAL");
    assert.ok(!again.findings.some(f=>f.includes("fontFamily") || f.includes("roughness")));
  } finally {
    await client.close();await preview.close();
    await rm(preview.state,{force:true});
    const target=resolve(outputRoot,name);
    assert.equal(relative(outputRoot,target),name);
    await rm(target,{recursive:true,force:true});
    if(history && relative(outputRoot,history).startsWith(".scene-revisions"+sep+"host-device-"))
      await rm(history,{recursive:true,force:true});
  }
});
