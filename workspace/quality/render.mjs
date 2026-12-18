// Run from workspace/. All network traffic stays on the synthetic loopback fixture.
import {mkdir,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {isDeepStrictEqual} from "node:util";
import {chromium} from "playwright-core";
import {withEngine} from "../../lib/browser.mjs";
import {getSupportedFills} from "../../lib/project.mjs";
import {parseSpec} from "../../lib/spec.mjs";
import {existsSync} from "node:fs";
import {layoutSemantic} from "../../lib/semantic-layout.mjs";
import {validateScene} from "../../lib/validate.mjs";
import {fixture,tool,sandbox} from "../local/host.mjs";
import {cases,completeBipartite} from "./cases.mjs";

// The unmodified baseline checkout predates the shared compileGraph entry point.
// Copy only this harness and cases.mjs into that checkout for a comparison.
const compileModule=new URL("../../lib/compile-graph.mjs",import.meta.url);
async function legacy(spec,api,fills,profile,mode,time){
  const layout=await time("layoutMs",()=>layoutSemantic(spec,api.measure,fills));
  const scene=await api.compile(layout.elements,profile);
  const counts=validateScene(scene,fills,layout,{checkCollisions:mode!=="fast",reportCollisions:true});
  return {layout,scene,counts};
}
const compileGraph=existsSync(compileModule)?(await import(compileModule.href)).compileGraph:legacy;
const [phase="trial",mode="fast",selection="all"]=process.argv.slice(2);
if(!/^[a-z0-9-]+$/.test(phase))throw Error("Invalid run folder");
if(!["fast","standard","deep"].includes(mode))throw Error("Use a supplied-graph mode.");
await mkdir("build/layout",{recursive:true});
const dir=join("build/layout",phase);
await mkdir(dir,{recursive:false});
const fills=await getSupportedFills();
const summary=[],json=x=>JSON.stringify(x,null,2);
const now=()=>performance.now(), elapsed=t=>Math.round((now()-t)*10)/10;
async function save(prefix,scene,rendered){
  await writeFile(prefix+".excalidraw",json(scene));
  if(rendered){
    await writeFile(prefix+".png",Buffer.from(rendered.png,"base64"));
    await writeFile(prefix+".svg",rendered.svg);
  }
}
const env=await sandbox();
const principal="layout-pilot";
const host=await fixture(env,principal);
let browser;
try{
 browser=await chromium.launch({headless:true,chromiumSandbox:true,...process.env.EXCALIDRAW_BROWSER?
   {executablePath:process.env.EXCALIDRAW_BROWSER}:{channel:process.platform==="win32"?"msedge":"chrome"}});
 const page=await browser.newPage({viewport:{width:1600,height:925},serviceWorkers:"block"});
 page.setDefaultTimeout(11000);
 page.on("dialog",d=>d.accept());
 page.on("pageerror",e=>console.warn("Browser error",e.message.slice(0,130)));
 const remote=new Set();
 page.on("request",r=>{let origin=new URL(r.url()).origin;if(![host.url,"null"].includes(origin))remote.add(origin)});
 const rpc=(name,args)=>tool(env,principal,name,args,host.url);
 await withEngine(async api=>{
  const sample=selection==="stress"?[completeBipartite(2),completeBipartite(2,"TB"),completeBipartite(3)]:
    cases.filter(s=>selection==="all"||selection.split(",").includes(s.id));
  for(const spec of sample){
   await writeFile(join(dir,spec.id+".json"),json(spec));
   const parsed=parseSpec(spec);
   for(const profile of ["SKETCH","TECHNICAL"]){
    const base=join(dir,spec.id+"-"+profile);
    const rec={case:spec.id,profile,mode};
    const local=now();
    try{
      const norm=parseSpec(spec);
      const {layout,scene,counts:data}=await compileGraph(norm,api,fills,profile,mode,async (stage,fn)=>{
        const t=now(),result=await fn();
        rec[stage]=(rec[stage]??0)+elapsed(t);
        if(stage==="layoutMs")rec.localLayoutMs=elapsed(local);
        return result;
      });
      rec.localReadyMs=elapsed(local);
      rec.localTextFindings=data.collisions??[];
      rec.trials=layout.quality?.attempts;
      rec.choice=layout.quality?.chosen;
      await save(base+"-local",scene,await api.render(scene));
    }catch(e){rec.localError=e.message.slice(0,155)}
    const started=now();
    try{
      const row=await rpc("generate_diagram",{spec,profile,mode});
      rec.rpcMs=elapsed(started);
      await page.goto(row.editorUrl,{waitUntil:"domcontentloaded"});
      await page.waitForFunction(()=>document.querySelector(".stage>[role=alert]")||
        (document.querySelector("canvas.interactive")&&document.querySelector(".topbar .primary:not(:disabled)")&&
        !document.body.innerText.includes("Loading scene…")));
      const error=await page.locator(".stage>[role=alert]").allTextContents();
      if(error.length)throw Error(error[0]);
      await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});
      rec.hostReadyMs=elapsed(started);
      const graph=await rpc("get_diagram",{diagramId:row.diagramId});
      rec.sameGraph=isDeepStrictEqual(parsed,graph.spec);
      await page.screenshot({path:base+"-editor.png"});
      const reply=page.waitForResponse(r=>r.url()===host.url+"/api/save_native");
      await page.getByRole("button",{name:"Save revision",exact:true}).click();
      const response=await reply;
      if(!response.ok())throw Error("Native save failed "+response.status());
      const scene=await page.evaluate(async diagramId=>{
        const res=await fetch("/api/get_diagram",{method:"POST",headers:{"content-type":"application/json","x-diagram-client":"editor"},
          body:JSON.stringify({diagramId})});return (await res.json()).document.scene;
      },row.diagramId);
      const rendered=await page.evaluate(scene=>window.engineeringVisualization.render(scene),scene);
      rec.png=[rendered.width,rendered.height];
      await save(base+"-site",scene,rendered);
    }catch(e){
      rec.siteError=e.message.slice(0,155);
      await page.screenshot({path:base+"-error.png"});
    }
    summary.push(rec);
    console.log(spec.id,profile,rec.localError||rec.localReadyMs,rec.siteError||rec.hostReadyMs,rec.sameGraph);
    await writeFile(join(dir,"results.json"),json(summary));
   }
  }
 });
 if(remote.size)throw Error("Unexpected browser request: "+[...remote].join(", "));
}finally{await browser?.close();host.close();await env.dispose()}
