// Build an offline gallery from the explicit fixture inventory. Exclude test
// databases, developer paths, server configuration and intermediate runs.
import {readFile,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {chromium} from "playwright-core";
import assert from "node:assert/strict";
import {zipSync,unzipSync} from "fflate";

const dir=resolve("build/layout"),read=path=>readFile(resolve(dir,path));
const {rows,files,stress}=JSON.parse(await read("metrics.json"));
const data=JSON.stringify({rows,stress}).replaceAll("<","\\u003c");
const html=(await readFile(new URL("./review.html",import.meta.url),"utf8")).replace("__ROWS__",()=>data);
await writeFile(resolve(dir,"index.html"),html);
const browser=await chromium.launch({headless:true,chromiumSandbox:true,...process.env.EXCALIDRAW_BROWSER?
  {executablePath:process.env.EXCALIDRAW_BROWSER}:{channel:process.platform==="win32"?"msedge":"chrome"}});
try {
  const errors=[],links=new Set();
  const p=await browser.newPage({viewport:{width:1440,height:980}});
  p.setDefaultTimeout(5500);
  p.on("pageerror",e=>errors.push(e.message));
  p.on("requestfailed",r=>errors.push(r.failure()?.errorText));
  p.on("request",r=>{if(!r.url().startsWith("file:"))errors.push("Unexpected network access")});
  await p.goto(pathToFileURL(resolve(dir,"index.html")).href);
  assert.deepEqual(errors,[]);
  let combos=0;
  for(const profile of ["TECHNICAL","SKETCH"]){
    await p.getByRole("button",{name:profile,exact:true}).click();
    for(const route of ["site","local"])for(const ref of ["before","elk"]){
      await p.locator("#route").selectOption(route);
      await p.locator("#ref").selectOption(ref);
      assert.equal(await p.locator("section").count(),6);
      assert.equal(await p.locator(".art img").count(),ref==="before"?11:12);
      await p.evaluate(()=>Promise.all([...document.querySelectorAll(".art img")].map(img=>img.decode())));
      for(const path of await p.locator("a").evaluateAll(as=>as.map(a=>a.getAttribute("href"))))links.add(path);
      if(!combos)await p.screenshot({path:resolve(dir,"gallery-desktop.png")});
      combos++;
    }
  }
  await p.locator("#route").selectOption("site");
  await p.locator("#ref").selectOption("before");
  await p.locator("#jump").selectOption("ports");
  await p.locator("#ports .art").click();
  await p.locator("dialog[open] img").evaluate(el=>el.decode());
  await p.locator("#scale").click();
  assert.equal(await p.locator("#scale").innerText(),"Fit");
  await p.keyboard.press("Escape");
  await p.setViewportSize({width:390,height:844});
  await p.evaluate(()=>window.scrollTo(0,0));
  await p.screenshot({path:resolve(dir,"gallery-mobile.png")});
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
  assert.deepEqual(errors.filter(e=>e!=="net::ERR_ABORTED"),[]);
  for(const path of links)if(path!=="#")await read(path);
  console.log("Validated",combos,"profile, renderer and baseline combinations.",links.size,"unique links including report and page top.");
}finally{await browser.close()}
if(process.argv.includes("--zip")){
  const contents={};
  for(const path of [...files,"index.html","metrics.json","REPORT.md","gallery-desktop.png","gallery-mobile.png"]){
    assert.match(path,/^(?:(?:before|after|elk-final|stress)\/[A-Za-z0-9-]+\.(?:svg|png|excalidraw|json)|replay\/results\.json|index\.html|metrics\.json|REPORT\.md|gallery-(?:mobile|desktop)\.png)$/);
    contents[path]=await read(path);
  }
  const zip=zipSync(contents,{level:5});
  const unpacked=unzipSync(zip);
  for(const [name,bytes] of Object.entries(contents))assert.ok(bytes.equals(unpacked[name]));
  await writeFile(resolve(dir,"layout-review.zip"),zip);
  console.log("Verified review archive",Object.keys(contents).length,"files,",zip.length,"bytes.");
}
