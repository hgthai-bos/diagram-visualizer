import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join, relative, sep } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { outputRoot, readJson, root } from "../lib/project.mjs";
import { profiles } from "../lib/standard.mjs";

const client = new Client({name:"team-gallery",version:"1.0.0"});
const transport = new StdioClientTransport({command:process.execPath,args:[join(root,"scripts/mcp-server.mjs")],
  env: Object.fromEntries(["EXCALIDRAW_BROWSER","DIAGRAM_PYTHON","EXCALIDRAW_EDITOR_PORT"].filter(k=>process.env[k]).map(k=>[k,process.env[k]]))});
const escape = s => s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll('"',"&quot;");
const suffix = randomUUID().slice(0,7);
const gallery = join(outputRoot,"gallery-"+suffix);
const inputs = ["host-device","address-map","tile-shards","model-path","control-loop"].map(id=>["deep","templates/team/"+id+".json"]);
if (process.argv.includes("--adapters")) inputs.push(["source","fixtures/source.json"],["trace","fixtures/trace.json"]);
const rows = [], panels = [];
await client.connect(transport);
try {
  await mkdir(gallery,{recursive:true});
  for (const [mode,path] of inputs) {
    const spec = await readJson(join(root,path));
    let first;
    for (const profile of Object.keys(profiles)) {
      const outputName = "gallery-"+suffix+"-"+spec.id+"-"+profile.toLowerCase();
      const response = await client.callTool({name:"generate_diagram",arguments:{spec,mode,profile,outputName,formats:["svg","png"]}},undefined,{timeout:120000});
      if (response.isError) {console.error(spec.id,profile,response.content[0].text);process.exitCode=1;continue;}
      const result = response.structuredContent;
      assert.ok(result.editorUrl && !result.exportError, result.exportError ?? result.previewError);
      const native = await readJson(result.files[spec.id+".excalidraw"]);
      const canonical = await readJson(result.files["diagram-spec.json"]);
      const signature = {canonical, elements:native.elements.map(e=>[e.id,e.type,e.text,e.startBinding?.elementId,e.endBinding?.elementId])};
      if (first) assert.deepEqual(signature,first);
      first = signature;
      const links = Object.entries(result.files).map(([name,file]) =>
        '<a href="'+relative(gallery,file).split(sep).join("/")+'">'+escape(name.split(".").at(-1))+'</a>').join(" · ");
      const image = relative(gallery,result.files[spec.id+".png"]).split(sep).join("/");
      panels.push('<article><h2>'+escape(spec.title)+' · '+profile+'</h2><a href="'+escape(result.editorUrl)+'">Edit locally</a> · '+links+
        '<a href="'+image+'"><img src="'+image+'" alt="'+escape(spec.title)+'"></a><details><summary>Reopen from the terminal</summary><pre>'+escape(result.previewCommand)+'</pre></details></article>');
      rows.push({id:spec.id,profile,...result});
      console.log(spec.id,profile,result.elements);
    }
  }
  await writeFile(join(gallery,"gallery.json"),JSON.stringify(rows,null,2),{flag:"wx"});
  await writeFile(join(gallery,"index.html"),'<!doctype html><html lang="en"><meta charset="utf-8"><title>Engineering diagrams · Local gallery</title>'+
    '<style>body{max-width:1540px;margin:2em auto;padding:0 1em;font:16px system-ui;color:#1e293b;background:#f2f5f8}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,530px),1fr));gap:16px}article{background:white;padding:24px;border-radius:12px;min-width:0}h2{font-size:18px}img{display:block;width:100%;height:320px;object-fit:contain;margin:12px 0}a{color:#155e75}pre{white-space:pre-wrap;overflow-wrap:anywhere}</style>'+
    '<h1>Engineering diagrams</h1><p>Local comparison gallery · Select an image to inspect its native resolution. Use the command below it to reopen a saved scene after restart.</p><main>'+
    panels.join("")+'</main></html>',{flag:"wx"});
  console.log(gallery);
} finally {await client.close();}
