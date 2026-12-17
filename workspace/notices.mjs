import {readFile,unlink,writeFile} from "node:fs/promises";
import {join} from "node:path";

// The old Liberation Sans file in this SDK has ambiguous distribution metadata.
// Drop the optional registration as well as the file. Never silently patch a new SDK.
export function hostedFonts(){
  let removed=0;
  return {name:"hosted-fonts",transform(code,id){
    if(!id.includes("/@excalidraw/excalidraw/dist/prod/")||!code.includes("LiberationSans-Regular.woff2"))return;
    return code.replace(/,\w+\("Liberation Sans",\.\.\.\w+\)/g,()=>{removed++;return ""});
  },buildEnd(){
    if(removed!==1)throw Error("Check Excalidraw's font registry against the approved set");
  }};
}

export const allowedFamilies=["Assistant","Cascadia","ComicShanns","Excalifont","Lilita","Nunito","Virgil","Xiaolai"];
const permitted=new Set(["MIT","ISC","Apache-2.0","(MPL-2.0 OR Apache-2.0)","BSD-3-Clause","BSD-2-Clause",
  "CC0-1.0","0BSD","(MIT AND Zlib)"]);
const missingManifest=new Set(["fuzzy","khroma"]);

export async function assembleNotices(root,server,client){
  const dependency=(...names)=>readFile(join(root,"../node_modules",...names),"utf8");
  const supplemental=await readFile(join(root,"SUPPLEMENTAL-NOTICES.txt"),"utf8");
  for(const section of ["Excalidraw 0.18.1","Radix UI primitives","HarfBuzz","Brotli","WOFF2","UNICODE LICENSE V3",
    "SIL OPEN FONT LICENSE Version 1.1","Comic Shanns","Cascadia Code"]){
    if(!supplemental.includes(section))throw Error("Missing notice for "+section);
  }
  const fastdom=(await dependency("fastdom","README.md")).split("## License").at(-1).trim();
  const zlib=(await dependency("pako","lib/zlib/deflate.js")).split("const {")[0].replace("'use strict';","").trim();
  const extra=await dependency("es-toolkit","NOTICE");
  if(!fastdom.includes("Wilson Page")||!zlib.includes("This notice may not be removed")||!extra.includes("Lodash"))
    throw Error("Review vendor notices");
  const sections=[supplemental,zlib,extra],delivered=new Set();
  for(const directory of [server,client]){
    const file=join(directory,"license.json");
    const packages=JSON.parse(await readFile(file,"utf8"));
    if(!packages.length)throw Error("Empty license inventory");
    for(const p of packages){
      const label=p.name+"@"+p.version;
      if(delivered.has(label))continue;
      const license=p.identifier??(missingManifest.has(p.name)?"MIT":null);
      if(!permitted.has(license))throw Error("Review license of "+label);
      const covered=p.name.startsWith("@radix-ui/")||p.name==="@excalidraw/excalidraw";
      const body=p.text || (covered?"See the supplemental notices above.":p.name==="fastdom"?fastdom:null);
      if(!body || /[a-z]:[/\\]Users[/\\]/i.test(body))throw Error("Review missing or nonportable license of "+label);
      sections.push(label+"   "+(license==="(MPL-2.0 OR Apache-2.0)"?"Apache-2.0":license)+"\n\n"+body.trim());
      delivered.add(label);
    }
    await unlink(file);
  }
  console.log("Reviewed bundled packages",delivered.size);
  await writeFile(join(client,"third-party-notices.txt"),sections.join("\n\n\n")+"\n");
}
