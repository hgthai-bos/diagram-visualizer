import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import {chromium} from "playwright-core";
import {sandbox,fixture,tool} from "../local/host.mjs";
import {withEngine} from "../../lib/browser.mjs";
import {layoutSemantic} from "../../lib/semantic-layout.mjs";
import {getSupportedFills} from "../../lib/project.mjs";
import {parseSpec} from "../../lib/spec.mjs";
import sample from "../../templates/team/host-device.json" with {type:"json"};

const launch=process.env.EXCALIDRAW_BROWSER ? {executablePath:process.env.EXCALIDRAW_BROWSER}:
  {channel:process.platform==="win32"?"msedge":"chrome"};
const identity="synthetic-editor";
const pointer=({diagramId,revision})=>({diagramId,revision});
const ids=scene=>scene.elements.map(e=>e.id).sort();
const signature=e=>JSON.stringify([e.id,e.type,e.originalText||e.text,e.containerId,
  e.startBinding?.elementId,e.endBinding?.elementId,e.strokeStyle,e.strokeColor,e.backgroundColor,
  e.roughness,e.fillStyle,e.fontFamily]);
const summary=scene=>scene.elements.map(signature).sort();
const round=n=>Math.round(n*10)/10;

test("browser editing, parity with the local compiler, profile change, history and three export formats",{timeout:150000},async t=>{
  await mkdir("build",{recursive:true});
  const mf=await sandbox();
  const host=await fixture(mf,identity);
  let b,p;
  t.after(async()=>{await b?.close();host.close();await mf.dispose()});
  const run=(name,args)=>tool(mf,identity,name,args,host.url);
  const timings=[],issues=[];
  const button=(name)=>p.getByRole("button",{name,exact:true});
  async function ready(){
    await p.locator("canvas.interactive").first().waitFor();
    await p.waitForFunction(()=>document.querySelector(".topbar button.primary:not(:disabled)")&&
      !document.body.innerText.includes("Loading scene…")&&!document.querySelector(".stage>[role=alert]"));
    await p.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});
  }
  async function save(){
    const wait=p.waitForResponse(r=>r.url().endsWith("/api/save_native"));
    await button("Save revision").click();
    const response=await wait;
    const value=await response.json();
    assert.ok(response.ok(),JSON.stringify(value));
    await p.locator(".topbar .name small").filter({hasText:"Revision "+value.version+" · Saved"}).waitFor();
    const row=await p.evaluate(async ref=>await (await fetch("/api/get_diagram",{method:"POST",
      headers:{"content-type":"application/json","x-diagram-client":"editor"},body:JSON.stringify(ref)})).json(),pointer(value));
    return {...value,scene:row.document.scene};
  }
  async function generate(profile,state){
    const start=performance.now();
    const record=await run("generate_diagram",{spec:sample,profile});
    const mcpMs=round(performance.now()-start);
    await p.goto(record.editorUrl);
    await ready();
    timings.push({profile,state,mcpMs,toEditableMs:round(performance.now()-start)});
    assert.equal(await button(profile==="TECHNICAL"?"Technical":"Sketch").getAttribute("aria-pressed"),"true");
    await p.waitForTimeout(250);
    await p.screenshot({path:"build/editor-"+profile.toLowerCase()+".png"});
    const row=await save();
    assert.deepEqual(summary(row.scene),summary(expected[profile]));
    return row;
  }
  const expected=await withEngine(async api=>{
    const layout=await layoutSemantic(parseSpec(sample),api.measure,await getSupportedFills());
    const scenes={};
    for(const profile of ["SKETCH","TECHNICAL"])scenes[profile]=await api.compile(layout.elements,profile);
    return scenes;
  });
  b=await chromium.launch({...launch,headless:true,chromiumSandbox:true});
  p=await b.newPage({viewport:{width:1440,height:892},serviceWorkers:"block",acceptDownloads:true});
  p.setDefaultTimeout(15000);
  p.on("pageerror",e=>issues.push(e.message));
  p.on("request",r=>{const url=new URL(r.url());if(![host.url,"null"].includes(url.origin))issues.push(url.origin)});
  p.on("response",r=>{if(r.status()>=400)issues.push(r.status()+" "+new URL(r.url()).pathname)});
  p.on("dialog",dialog=>dialog.accept());
  try{
    const first=await generate("SKETCH","fresh browser");
    // Exercise Excalidraw's own viewport controls before opening the next document.
    const picture=()=>p.locator("canvas.static").first().evaluate(el=>el.toDataURL());
    const original=await picture();
    await button("Zoom in").click();
    await p.waitForTimeout(300);
    assert.ok(await picture()!==original,"Zoom changed the canvas");
    await button("Fit canvas").click();
    await p.waitForTimeout(300);
    const fit=await picture();
    const box=await p.locator("canvas.interactive").first().boundingBox();
    await p.mouse.move(box.x+220,box.y+260);
    await p.mouse.down({button:"middle"});
    await p.mouse.move(box.x+285,box.y+310,{steps:8});
    await p.mouse.up({button:"middle"});
    await p.waitForTimeout(300);
    assert.ok(await picture()!==fit,"Pan changed the canvas");
    assert.ok((await p.locator(".topbar .name small").innerText()).includes("Saved"));
    const before=await generate("SKETCH","repeat navigation");
    assert.deepEqual(ids(first.scene),ids(before.scene));
    const canvas=p.locator("canvas.interactive").first();
    await canvas.click({position:{x:120,y:235},force:true});
    await p.keyboard.press("Control+a");
    await p.keyboard.press("Shift+ArrowRight");
    await p.keyboard.press("Escape");
    await p.locator(".topbar .name small").filter({hasText:"Unsaved"}).waitFor();
    const moved=await save();
    assert.deepEqual(ids(moved.scene),ids(before.scene));
    const shifted=moved.scene.elements.find(e=>e.type==="rectangle"&&before.scene.elements.find(o=>o.id===e.id).x!==e.x);
    assert.ok(shifted,"The keyboard moved an actual native shape");
    await p.reload();await ready();
    const saved=await run("get_diagram",{diagramId:moved.diagramId});
    assert.equal(saved.elements.find(e=>e.id===shifted.id).x,shifted.x);
    await button("Review layout").click();
    await p.getByRole("heading",{name:"Layout review"}).waitFor();
    await p.locator("dialog").getByRole("button",{name:"Close"}).click();
    const review=await run("get_diagram",{diagramId:moved.diagramId,mode:"review"});
    assert.equal(review.review.scope,"Last saved native elements");
    assert.equal(review.review.metrics.bindingErrors,0);
    assert.equal(review.revision,saved.revision);
    assert.deepEqual(review.elements,saved.elements);
    const heading=saved.elements.find(e=>e.text===sample.title);
    const pending=await run("update_diagram",{...pointer(saved),changes:[{id:heading.id,set:{text:"Edited pipeline"}}]});
    assert.equal(pending.state,"apply_on_open");
    await p.goto(pending.editorUrl);await ready();
    const edited=await save();
    assert.equal(edited.scene.elements.find(e=>e.id===heading.id).text,"Edited pipeline");
    assert.equal(edited.scene.elements.find(e=>e.id===shifted.id).x,shifted.x);
    await button("Technical").click();
    await p.waitForFunction(()=>document.querySelector(".switch [aria-pressed=true]")?.textContent==="Technical");
    await ready();
    const styled=await save();
    assert.deepEqual(ids(styled.scene),ids(before.scene));
    assert.equal(styled.scene.elements.find(e=>e.id===shifted.id).x,shifted.x);
    assert.equal(styled.scene.elements.find(e=>e.id===shifted.id).roughness,0);
    assert.equal(styled.scene.elements.find(e=>e.id===heading.id).text,"Edited pipeline");
    await button("Revision history").click();
    await p.locator("button.version").filter({hasText:"Revision 1"}).click();
    await button("Open latest").waitFor();await ready();
    await button("Revision history").click();await button("Restore as new revision").click();
    await button("Save revision").waitFor();await ready();
    const reverted=await run("get_diagram",{diagramId:styled.diagramId});
    assert.equal(reverted.version,styled.version+1);
    assert.equal(reverted.profile,"SKETCH");
    assert.equal(reverted.elements.find(e=>e.id===heading.id).text,sample.title);
    assert.equal(reverted.elements.find(e=>e.id===shifted.id).x,before.scene.elements.find(e=>e.id===shifted.id).x);
    const technical=await generate("TECHNICAL","same browser");
    const sizes={};
    for(const format of ["svg","png","excalidraw"]){
      const data=await run("export_diagram",{...pointer(technical),format});
      assert.equal(new URL(data.downloadUrl).searchParams.get("revision"),technical.revision);
      const download=p.waitForEvent("download");
      if(format==="png")await p.goto(data.downloadUrl);
      else{
        await button("Export").click();
        await p.locator(".export .menu button").filter({hasText:new RegExp("^"+format+"$","i")}).click();
      }
      const file=await download;
      assert.ok(file.suggestedFilename().endsWith("."+format));
      const buf=await readFile(await file.path());
      sizes[format]=buf.length;
      if(format==="png"){
        assert.equal(buf.subarray(0,8).toString("hex"),"89504e470d0a1a0a");
        sizes.pngDimensions=[buf.readUInt32BE(16),buf.readUInt32BE(20)];
        assert.ok(Math.max(...sizes.pngDimensions)>1200);
      }else if(format==="svg"){
        assert.ok(buf.toString().includes("<svg")&&buf.toString().includes("<path"));
      }else assert.deepEqual(ids(JSON.parse(buf.toString())),ids(technical.scene));
      await ready();
    }
    assert.deepEqual(issues,[]);
    const metrics={browser:b.version(),timings,elements:technical.scene.elements.length,sizes};
    console.log(JSON.stringify(metrics));
    await writeFile("build/metrics.json",JSON.stringify(metrics,null,2));
  }catch(e){
    console.error("Browser diagnostics",issues,(await p.locator("body").innerText()).slice(0,700));
    await p.screenshot({path:"build/failure.png"});
    throw e;
  }
});

test("the private editor accepts a Vietnamese chain and grants browser-selected synthetic evidence",{timeout:90000},async t=>{
  const mf=await sandbox(),who="synthetic-author";
  const host=await fixture(mf,who);
  let browser;
  t.after(async()=>{await browser?.close();host.close();await mf.dispose()});
  const run=(name,args)=>tool(mf,who,name,args,host.url);
  browser=await chromium.launch({...launch,headless:true,chromiumSandbox:true});
  const p=await browser.newPage({viewport:{width:1320,height:860}});
  p.setDefaultTimeout(15000);
  p.on("dialog",dialog=>dialog.accept());
  const click=name=>p.getByRole("button",{name,exact:true}).first().click();
  const standard=await run("get_visual_standard");
  assert.equal(standard.editorUrl,host.url+"/");
  await p.goto(standard.editorUrl);
  await click("New diagram");
  await p.locator('input[name="title"]').fill("Truyền dữ liệu");
  await p.locator('textarea[name="flow"]').fill("Từ DRAM qua DMA đến L1");
  assert.equal(await p.locator('select[name="mode"]').inputValue(),"standard");
  await p.locator('select[name="mode"]').selectOption("deep");
  await click("Create diagram");
  await p.locator("canvas.interactive").waitFor();
  assert.equal((await run("list_my_diagrams")).items[0].title,"Truyền dữ liệu");
  assert.equal((await run("get_diagram",{diagramId:(await run("list_my_diagrams")).items[0].diagramId})).mode,"deep");
  const files=[
    ["source","example.cpp","void run() {}"],
    ["trace","example.json",JSON.stringify({runId:"demo",unit:"ms",events:[
      {id:"prepare",label:"Prepare",lane:"host",start:0,duration:1},
      {id:"run",label:"Run",lane:"accelerator",start:1,duration:3,after:["prepare"]}]})],
  ];
  for(const [mode,name,body] of files){
    await click("Authorize evidence");
    await click(mode.toUpperCase());
    await p.locator('input[name="title"]').fill(mode+" example");
    if(mode==="source")await p.locator('input[name="revision"]').fill("demo-1");
    await p.locator('input[type="file"][name="files"]').setInputFiles({
      name,mimeType:mode==="source"?"text/plain":"application/json",buffer:Buffer.from(body)});
    await p.locator('input[name="confirmed"]').check();
    await p.locator("dialog button.primary").click();
    const evidenceId=await p.locator("dialog code").innerText();
    const row=await run("generate_diagram",{mode,evidenceId});
    await p.goto(row.editorUrl);
    await p.locator("canvas.interactive").waitFor();
    await p.waitForFunction(()=>!document.body.innerText.includes("Loading scene…"));
    const result=p.waitForResponse(r=>r.url().endsWith("/api/save_native"));
    await click("Save revision");
    assert.equal((await result).status(),200);
    const graph=await run("get_diagram",{diagramId:row.diagramId});
    assert.ok(graph.elementCount>1);
    assert.equal(graph.spec.evidence[0].kind,mode==="trace"?"runtime":"source");
  }
});
