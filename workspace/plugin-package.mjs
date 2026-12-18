import {readFile,writeFile,mkdir,lstat} from "node:fs/promises";
import {resolve,dirname,join} from "node:path";
import {fileURLToPath} from "node:url";
import {zipSync,unzipSync} from "fflate";
import assert from "node:assert/strict";

const here=fileURLToPath(new URL(".",import.meta.url));
const skill="skills/engineering-diagrams/";
const registry=["components.json","edges.json","profiles.json","design-tokens.json","layouts.json","conventions.md","layout-quality.md"];
const build=join(here,process.argv.includes("--layout-candidate")?"build/layout/candidate":"build");
const files={};
for(const name of ["plugin.json",skill+"SKILL.md",...registry.map(n=>skill+"references/"+n)]){
  const path=resolve(here,name.includes("/references/")?"..":"plugin",name);
  assert.ok((await lstat(path)).isFile());
  const bytes=await readFile(path);
  const data=bytes.toString("utf8");
  if(name.endsWith(".json"))JSON.parse(data);
  assert.doesNotMatch(data,/C:[/\\]+Users[/\\]|\.codex[/\\]|appgprj_|BEGIN [A-Z ]*PRIVATE KEY/i);
  files[name]=bytes;
}
for(const match of files[skill+"SKILL.md"].toString().matchAll(/\]\((references\/[^)]+)\)/g))
  assert.ok(files[skill+match[1]],"Missing Skill reference "+match[1]);
const manifest=JSON.parse(files["plugin.json"]);
assert.equal(manifest.name,"engineering-diagrams");
assert.equal(manifest.version,JSON.parse(await readFile(join(here,"package.json"))).version);
assert.ok(!manifest.extensions["com.openai"].apps,"The actual MCP binding belongs to the Site.");
const archive=zipSync(files,{level:9,mtime:new Date(2025,0,1)});
const unpacked=unzipSync(archive);
assert.deepEqual(Object.keys(unpacked).sort(),Object.keys(files).sort());
for(const [name,bytes] of Object.entries(files)){
  assert.ok(bytes.equals(unpacked[name]));
  const path=join(build,"plugin",name);
  await mkdir(dirname(path),{recursive:true});
  await writeFile(path,bytes);
}
await writeFile(join(build,"engineering-diagrams.zip"),archive);
console.log("Skill package for the Sites-created plugin:",Object.keys(files).length,"files,",archive.length,"bytes.");
console.log("No remote binding or upload. Attach the skill to the owner-created plugin after approval.");
