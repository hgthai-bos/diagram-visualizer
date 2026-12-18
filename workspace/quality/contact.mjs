import {chromium} from "playwright-core";
import {existsSync} from "node:fs";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {writeFile} from "node:fs/promises";
import {cases,completeBipartite} from "./cases.mjs";
const [phase,which="site",profile="TECHNICAL"]=process.argv.slice(2);
if(!/^[a-z0-9-]+$/.test(phase)||!["site","local","elk"].includes(which)||!["SKETCH","TECHNICAL"].includes(profile))throw Error("Invalid inspection options");
const folder=resolve("build/layout",phase);
const file=resolve(folder,"inspection-"+which+"-"+profile);
const browser=await chromium.launch({headless:true,chromiumSandbox:true,...process.env.EXCALIDRAW_BROWSER?{executablePath:process.env.EXCALIDRAW_BROWSER}:{channel:process.platform==="win32"?"msedge":"chrome"}});
try{
 const sample=phase==="stress"?[completeBipartite(2),completeBipartite(2,"TB"),completeBipartite(3)]:cases;
 const html=sample.map(({id})=>{
   const image=id+"-"+profile+"-"+which+".png";
   const name=existsSync(resolve(folder,image))?image:id+"-"+profile+"-error.png";
   return "<figure><figcaption>"+id+"</figcaption>"+(existsSync(resolve(folder,name))?"<img src='"+name+"'>":"No render")+"</figure>";
 }).join("");
 await writeFile(file+".html","<!doctype html><meta charset=utf-8><style>body{background:#d7dfe8;display:grid;grid-template-columns:1fr 1fr;gap:8px;font:14px Segoe UI}figure{background:#fff;margin:0;padding:9px}img{width:100%;height:290px;display:block;object-fit:contain}figcaption{font-weight:bold;color:#1a456f}</style>"+html);
 const p=await browser.newPage({viewport:{width:1580,height:1000}});
 await p.goto(pathToFileURL(file+".html").href);
 await p.screenshot({path:file+".png",fullPage:true});
}finally{await browser.close()}
