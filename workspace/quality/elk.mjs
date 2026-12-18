// Optional, isolated benchmark only. The runtime never imports ELK.
import ELK from "../.local/elk-layout-0.12.2/node_modules/elkjs/lib/elk.bundled.js";
import {mkdir,writeFile} from "node:fs/promises";
import {layoutSemantic} from "../../lib/semantic-layout.mjs";
import {layoutQuality} from "../../lib/layout-quality.mjs";
import {withEngine} from "../../lib/browser.mjs";
import {getSupportedFills} from "../../lib/project.mjs";
import {parseSpec} from "../../lib/spec.mjs";
import {cases} from "./cases.mjs";

const phase=process.argv[2]??"elk-final";
if(!/^[a-z0-9-]+$/.test(phase))throw Error("Invalid run folder");
const elk=new ELK(),dir="build/layout/"+phase;
await mkdir("build/layout",{recursive:true});
await mkdir(dir,{recursive:false});
const results=[],fills=await getSupportedFills();
const opts=direction=>({
 "elk.algorithm":"layered","elk.direction":direction==="LR"?"RIGHT":"DOWN",
 "elk.edgeRouting":"ORTHOGONAL","elk.hierarchyHandling":"INCLUDE_CHILDREN",
 "elk.layered.feedbackEdges":"true","elk.layered.crossingMinimization.strategy":"LAYER_SWEEP",
 "elk.spacing.nodeNode":"46","elk.layered.spacing.nodeNodeBetweenLayers":"94","elk.spacing.edgeEdge":"14",
 "elk.spacing.edgeNode":"14","elk.randomSeed":"1"
});
async function alternative(spec,api){
  // Reuse native measurements and style skeletons only. ELK supplies every node
  // position, container dimension, edge path and edge label position.
  let sizes;
  const base=await layoutSemantic(spec,async inputs=>sizes=await api.measure(inputs),fills);
  const elements=base.elements,byId=new Map(elements.map(e=>[e.id,e]));
  const labels=new Map();
  let next=1;
  const pins=new Map();
  for(const e of spec.relationships){
    for(const [id,pin,source] of [[e.from,e.sourcePort,true],[e.to,e.targetPort,false]]){
      if(!pin)continue;
      if(!pins.has(id))pins.set(id,new Map());
      pins.get(id).set(pin,source);
    }
  }
  const node=(n,direction)=>{
    const e=byId.get(n.id);
    const label=sizes[next++];labels.set(n.id,label);
    const ports=[...(pins.get(n.id)??[])].sort(([a,out],[b,other])=>{
      if(out!==other)return Number(other)-Number(out);
      // ELK orders the perimeter clockwise: west and south run in reverse.
      return a.localeCompare(b,"en")*(out===(direction==="LR")?1:-1);
    }).map(([id,source])=>({
      id:n.id+"."+id,width:0,height:0,
      layoutOptions:{"elk.port.side":direction==="LR"?(source?"EAST":"WEST"):(source?"SOUTH":"NORTH")}
    }));
    return {id:n.id,width:e.width,height:e.height,ports,
      children:n.components?.map(c=>node(c,n.direction??direction)),
      layoutOptions:{...opts(n.direction??direction),"elk.portConstraints":ports.length?"FIXED_ORDER":"FREE",
        "elk.padding":"[top="+(label.height+31)+",left=30,right=30,bottom=30]"}};
  };
  const children=spec.components.map(n=>node(n,spec.direction));
  const links=spec.relationships.map((e,i)=>({
    id:e.id,sources:[e.from+(e.sourcePort?"."+e.sourcePort:"")],targets:[e.to+(e.targetPort?"."+e.targetPort:"")],
    labels:e.label?[{id:e.id+"-caption",text:sizes[next+i].text,width:sizes[next+i].width,height:sizes[next+i].height}]:[]
  }));
  const start=performance.now();
  const layoutOptions=opts(spec.direction);
  // ELK rejects model-order cycle breaking in some compound layers.
  if(!children.some(n=>n.children?.length))layoutOptions["elk.layered.cycleBreaking.strategy"]="MODEL_ORDER";
  const graph=await elk.layout({id:"root",layoutOptions,children,edges:links});
  const elapsed=performance.now()-start;
  const offset=new Map([["root",[28,56+sizes[0].height]]]);
  function place(parent){
    const [ox,oy]=offset.get(parent.id);
    for(const n of parent.children??[]){
      const x=n.x+ox,y=n.y+oy;
      offset.set(n.id,[x,y]);
      Object.assign(byId.get(n.id),{x,y,width:n.width,height:n.height});
      Object.assign(byId.get(n.id+"-caption"),{x:x+n.width/2,y:y+(n.children?.length?12:(n.height-labels.get(n.id).height)/2)});
      place(n);
    }
  }
  place(graph);
  for(const e of graph.edges){
    if(e.sections?.length!==1)throw Error("Expected one section for "+e.id);
    const {startPoint,endPoint,bendPoints=[]}=e.sections[0];
    const [ox,oy]=offset.get(e.container??"root");
    const points=[startPoint,...bendPoints,endPoint].map(p=>[p.x-startPoint.x,p.y-startPoint.y]);
    Object.assign(byId.get(e.id),{x:startPoint.x+ox,y:startPoint.y+oy,points});
    for(const label of e.labels??[])Object.assign(byId.get(label.id),{x:ox+label.x,y:oy+label.y});
  }
  return {elements,elapsed};
}
await withEngine(async api=>{
 for(const raw of cases){
   const spec=parseSpec(raw);
   try{
     const {elements,elapsed}=await alternative(spec,api);
     for(const profile of ["SKETCH","TECHNICAL"]){
       const scene=await api.compile(elements,profile);
       const metrics=layoutQuality(spec,scene);
       const stem=dir+"/"+spec.id+"-"+profile+"-elk";
       await writeFile(stem+".excalidraw",JSON.stringify(scene,null,2));
       const rendered=await api.render(scene);
       await writeFile(stem+".png",Buffer.from(rendered.png,"base64"));
       await writeFile(stem+".svg",rendered.svg);
       results.push({case:spec.id,profile,elapsed,...metrics});
       console.log(spec.id,profile,elapsed.toFixed(1),metrics.hard,metrics.conflicts,metrics.findings.slice(0,1));
     }
   }catch(e){results.push({case:spec.id,error:e.message});console.log(spec.id,e.message.slice(0,150))}
 }
});
await writeFile(dir+"/results.json",JSON.stringify(results,null,2));
