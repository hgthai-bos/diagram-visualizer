import {readFile,writeFile} from "node:fs/promises";
import {existsSync} from "node:fs";
import {resolve} from "node:path";
import {isDeepStrictEqual} from "node:util";
import assert from "node:assert/strict";
import {parseSpec} from "../../lib/spec.mjs";
import {layoutQuality} from "../../lib/layout-quality.mjs";
import {validateScene,validateExports} from "../../lib/validate.mjs";
import {getSupportedFills} from "../../lib/project.mjs";
import {cases,completeBipartite} from "./cases.mjs";

const base=resolve("build/layout"),files=new Set();
const get=async path=>{
  files.add(path);
  return readFile(resolve(base,path));
};
const json=async path=>JSON.parse(await get(path));
const fills=await getSupportedFills();
const phases=["before","after","elk-final"];
const runs=await Promise.all(phases.map(p=>json(p+"/results.json")));
const rows=[];
const comparable=(scene,geometry)=>scene.elements.map(e=>[
  e.id,e.type,e.text,e.startBinding?.elementId,e.endBinding?.elementId,e.startArrowhead,e.endArrowhead,
  e.customData?.sourcePort,e.customData?.targetPort,
  ...(geometry?[e.x,e.y,e.width,e.height,e.points,e.backgroundColor,e.strokeColor,e.strokeWidth,
    e.strokeStyle,e.roughness,e.fillStyle,e.fontFamily,e.roundness]:[])
]).sort(([a],[b])=>a.localeCompare(b,"en"));

for(const raw of cases){
  const spec=parseSpec(raw);
  for(const phase of ["before","after"])assert.deepEqual(await json(phase+"/"+raw.id+".json"),raw);
  const profiles=new Map();
  for(const profile of ["SKETCH","TECHNICAL"]){
    const row={id:raw.id,profile,title:raw.title,views:{}};
    for(const [index,phase] of phases.entries()){
      const run=runs[index].find(r=>r.case===raw.id&&r.profile===profile);
      assert.ok(run,"Missing result for "+phase+"/"+raw.id);
      const folder=phase+"/"+raw.id+"-"+profile+"-";
      let local;
      for(const path of index===2?["elk"]:["local","site"]){
        const stem=folder+path;
        const key=index===2?"elk":phase+"-"+path;
        const v=row.views[key]={stem,ms:path==="local"?run.localReadyMs:path==="site"?run.hostReadyMs:run.elapsed,
          rpcMs:path==="site"?run.rpcMs:undefined};
        if(path==="site"){
          v.editor=folder+(run.siteError?"error":"editor")+".png";
          await get(v.editor);
        }
        const error=run[path+"Error"]??run.error;
        if(error){v.error=error;continue}
        const scene=await json(stem+".excalidraw");
        const svg=(await get(stem+".svg")).toString(),png=await get(stem+".png");
        validateExports(svg);
        assert.deepEqual([...png.subarray(0,8)],[137,80,78,71,13,10,26,10]);
        v.pixels=[png.readUInt32BE(16),png.readUInt32BE(20)];
        assert.ok(v.pixels.every(px=>px>0));
        if(path==="site")assert.deepEqual(v.pixels,run.png);
        const checks=validateScene(scene,fills,{}, {reportCollisions:true});
        v.elements=checks.elements;
        v.textChecks=checks.collisions;
        Object.assign(v,layoutQuality(spec,scene));
        const semantics=comparable(scene,false);
        if(profile==="SKETCH")profiles.set(key,semantics);
        else v.sameProfileGraph=isDeepStrictEqual(profiles.get(key),semantics);
        if(path==="local")local=scene;
        if(path==="site"){
          v.sameGraph=run.sameGraph;
          v.sameGeometry=!!local&&isDeepStrictEqual(comparable(local,true),comparable(scene,true));
        }
      }
    }
    rows.push(row);
  }
}
const matched=rows.filter(r=>r.views["before-local"].metrics&&r.views["before-site"].metrics);
function median(nums){
  const a=nums.slice().sort((a,b)=>a-b);
  return +((a[Math.floor(a.length/2)]+a[Math.floor((a.length-1)/2)])/2).toFixed(2);
}
const stats=[];
for(const [sample,subset] of [["matched",matched],["all",rows]])for(const k of Object.keys(rows[0].views)){
  const v=subset.map(r=>r.views[k]).filter(v=>v.metrics);
  const totals=Object.fromEntries(Object.keys(v[0].metrics).map(n=>[n,+v.reduce((s,o)=>s+o.metrics[n],0).toFixed(1)]));
  const s={sample,k,success:v.length,attempted:subset.length,median:median(v.map(x=>x.ms)),...totals};
  if(k.endsWith("-site")){
    s.medianRPC=median(v.map(x=>x.rpcMs));
    s.graphMatches=v.filter(x=>x.sameGraph).length;
    s.geometryMatches=v.filter(x=>x.sameGeometry).length;
  }
  stats.push(s);
}
for(const [key,v] of rows.flatMap(r=>Object.entries(r.views))){
  if(v.error){if(!key.startsWith("before-"))throw Error(v.error);continue}
  assert.notEqual(v.sameGraph,false,key+" semantic mismatch");
  assert.notEqual(v.sameGeometry,false,key+" geometry mismatch");
  assert.notEqual(v.sameProfileGraph,false,key+" profile mismatch");
}
// Keep the nonplanar graph out of the matched totals and show its residuals.
const stress=[];
for(const run of await json("stress/results.json")){
  const raw=await json("stress/"+run.case+".json");
  assert.deepEqual(raw,completeBipartite(raw.components.length/2,raw.direction));
  assert.equal(run.sameGraph,true);
  const stem="stress/"+run.case+"-"+run.profile+"-";
  const local=await json(stem+"local.excalidraw"),site=await json(stem+"site.excalidraw");
  assert.deepEqual(comparable(local,true),comparable(site,true));
  const quality=layoutQuality(parseSpec(raw),site);
  assert.equal(quality.hard,0);
  for(const side of ["local","site"]){
    validateExports((await get(stem+side+".svg")).toString());
    await get(stem+side+".png");
  }
  await get(stem+"editor.png");
  stress.push({id:raw.id,title:raw.title,direction:raw.direction,profile:run.profile,stem,
    trials:run.trials,chosen:run.choice,...quality});
}
assert.equal(stress.length,6);
if(existsSync(resolve(base,"replay/results.json"))){
  const replay=await json("replay/results.json");
  assert.equal(replay.length,rows.length);
  for(const row of rows){
    const run=replay.find(r=>r.case===row.id&&r.profile===row.profile);
    assert.equal(run?.sameGraph,true);
    for(const side of ["local","site"]){
      const name=row.id+"-"+row.profile+"-"+side+".excalidraw";
      const actual=JSON.parse(await readFile(resolve(base,"replay",name)));
      assert.deepEqual(comparable(actual,true),comparable(await json("after/"+name),true));
    }
  }
}
await writeFile(resolve(base,"metrics.json"),JSON.stringify({rows,stats,stress,files:[...files].sort()},null,2));
console.table(stats.map(({sample,k,success,median,medianRPC,crossings,sharedPairs,sharedPixels,congestion,bends,length})=>
  ({sample,k,success,median,medianRPC,crossings,sharedPairs,sharedPixels,congestion,bends,length})));
console.log("Success by native scene",rows.flatMap(r=>Object.values(r.views)).filter(v=>v.metrics).length);
