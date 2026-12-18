import {edges} from "./standard.mjs";
import {rectangle,overlaps,crosses,faceHint} from "./orthogonal-routing.mjs";

const eps=.01;
export const relationId=(edge,index)=>edge.id??"flow-"+(index+1);
const contains=(outer,box)=>box.left>=outer.left-eps && box.right<=outer.right+eps &&
  box.top>=outer.top-eps && box.bottom<=outer.bottom+eps;
const boxOf=e=>rectangle(e.x,e.y,e.width,e.height);
const inset=b=>({left:b.left+eps,top:b.top+eps,right:b.right-eps,bottom:b.bottom-eps});
const centerDist=(box,[x,y])=>Math.min(
  Math.hypot(Math.min(Math.abs(x-box.left),Math.abs(x-box.right)),Math.max(0,box.top-y,y-box.bottom)),
  Math.hypot(Math.min(Math.abs(y-box.top),Math.abs(y-box.bottom)),Math.max(0,box.left-x,x-box.right)));
export function segments(points){
  return points.slice(1).map((b,i)=>{
    const a=points[i],h=Math.abs(a[1]-b[1])<eps;
    const axis=+!h,lo=Math.min(a[axis],b[axis]),hi=Math.max(a[axis],b[axis]);
    return {a,b,h,lo,hi,pos:a[1-axis],length:hi-lo};
  });
}

// Count interior crossings separately from collinear reuse. One touch at a
// common endpoint is harmless. Long parallel runs less than 8 px apart crowd the ink.
export function interference(path,other){
  let crossings=0,shared=0,crowded=0;
  for(const a of path)for(const b of other){
    if(a.h!==b.h){
      if(a.lo+eps<b.pos && b.pos<a.hi-eps && b.lo+eps<a.pos && a.pos<b.hi-eps)crossings++;
      continue;
    }
    const span=Math.min(a.hi,b.hi)-Math.max(a.lo,b.lo);
    if(span<=eps)continue;
    const gap=Math.abs(a.pos-b.pos);
    if(gap<eps)shared+=span;
    else if(gap<8&&span>12)crowded++;
  }
  return {crossings,shared,crowded};
}
export function routeCost(path,existing){
  let penalty=path.reduce((v,s)=>v+s.length,0)+27*(path.length-1);
  for(const other of existing){
    const {crossings,shared,crowded}=interference(path,other);
    penalty+=crossings*350+(shared?1200+shared*6:0)+crowded*125;
  }
  return penalty;
}
export function layoutQuality(spec,scene,{planned=false}={}){
  const byId=new Map(scene.elements.filter(e=>!e.isDeleted).map(e=>[e.id,e]));
  const metrics={nodeHits:0,crossings:0,sharedPairs:0,sharedPixels:0,labelCollisions:0,bindingErrors:0,
    endpointErrors:0,nonOrthogonal:0,excessBends:0,congestion:0,componentOverlaps:0,clipped:0,bends:0,length:0};
  const findings=[],crossingEdges=new Set();
  function report(key,detail){
    metrics[key]++;
    if(findings.length<40)findings.push(key+" · "+detail);
  }
  const nodes=[],owners=new Map(),timeline=spec.layout==="timeline";
  function collect(node,ancestors=[]){
    const shape=byId.get(node.id);
    owners.set(node.id+"-caption",node.id);
    const entry={id:node.id,box:shape&&boxOf(shape),ancestors};
    if(!shape)report("clipped",node.id+" missing");
    else {
      const parent=ancestors.at(-1);
      if(parent?.box&&!contains(parent.box,entry.box))report("clipped",node.id+" outside "+parent.id);
      for(const peer of nodes){
        if(peer.box&&!ancestors.includes(peer)&&overlaps(inset(peer.box),entry.box))
          report("componentOverlaps",peer.id+" / "+node.id);
      }
    }
    nodes.push(entry);
    for(const child of node.components??node.regions??[])collect(child,[...ancestors,entry]);
  }
  spec.components.forEach(n=>collect(n));
  const index=new Map(nodes.map(n=>[n.id,n]));
  const paths=[],pinPositions=new Map(),arrowheads=new Map();
  for(const [i,edge] of spec.relationships.entries()){
    const id=relationId(edge,i),el=byId.get(id);
    if(!el?.points?.length){report("bindingErrors",id+" missing");continue;}
    const pts=el.points.map(([x,y])=>[x+el.x,y+el.y]);
    const line=segments(pts);
    if(line.some(s=>Math.abs(s.a[0]-s.b[0])>eps&&!s.h))report("nonOrthogonal",id);
    const rule=edges[edge.kind],directed=rule.arrow!=="none";
    if((el.type==="arrow")!==directed||!!el.endArrowhead!==directed||!!el.startArrowhead!==(rule.arrow==="both"))
      report("bindingErrors",id+" arrowheads");
    const excluded=new Set();
    for(const [which,nodeId,point] of [["start",edge.from,pts[0]],["end",edge.to,pts.at(-1)]]){
      const node=index.get(nodeId);
      if(node?.box){
        node.ancestors.forEach(p=>excluded.add(p));
        if(centerDist(node.box,point)>3)report("endpointErrors",id+" "+which+" off "+nodeId);
        const key=which==="start"?"sourcePort":"targetPort",pin=edge[key],face=faceHint(pin);
        if(pin){
          const previous=pinPositions.get(nodeId+"/"+pin);
          if((face&&Math.abs(node.box[face]-point[+(face==="top"||face==="bottom")])>3)||
             (previous&&Math.hypot(point[0]-previous[0],point[1]-previous[1])>3))
            report("endpointErrors",id+" inconsistent "+pin);
          if(el.customData?.[key]!==pin)report("bindingErrors",id+" missing "+pin);
          pinPositions.set(nodeId+"/"+pin,point);
        }
        if(el[which+"Arrowhead"]){
          const heads=arrowheads.get(nodeId)??[];
          if(heads.some(q=>Math.hypot(point[0]-q[0],point[1]-q[1])<20))report("congestion",id+" heads at "+nodeId);
          heads.push(point);arrowheads.set(nodeId,heads);
        }
      }
      if(!planned && directed && edge.from!==edge.to && (el[which+"Binding"]?.elementId!==nodeId ||
        !byId.get(nodeId)?.boundElements?.some(b=>b.id===id)))report("bindingErrors",id+" "+which+" / "+nodeId);
    }
    for(const n of nodes){
      if(!n.box||excluded.has(n))continue;
      if(line.some(s=>crosses(s.a,s.b,inset(n.box))))report("nodeHits",id+" / "+n.id);
    }
    for(const other of paths){
      const conflict=interference(line,other.line);
      const pair=other.id+" / "+id;
      if(conflict.shared){report("sharedPairs",pair);metrics.sharedPixels+=conflict.shared;}
      if(conflict.crowded)report("congestion",pair);
      if(conflict.crossings){
        report("crossings",pair);metrics.crossings+=conflict.crossings-1;
        if(planned){crossingEdges.add(other.id);crossingEdges.add(id)}
      }
    }
    const bends=line.length-1;
    if(bends>4)report("excessBends",id+" has "+bends+" bends");
    metrics.bends+=bends;metrics.length+=line.reduce((n,s)=>n+s.length,0);
    paths.push({id,line});
  }
  const labels=[];
  for(const e of byId.values()){
    if(e.type!=="text"||!Number.isFinite(e.width))continue;
    const box=boxOf(e),owner=index.get(owners.get(e.id));
    if(!timeline&&owner?.box&&!contains(owner.box,box))report("clipped",e.id);
    for(const n of nodes){
      if(!n.box||owner===n||owner?.ancestors.includes(n))continue;
      if(overlaps(box,inset(n.box))&&!contains(n.box,box))report("labelCollisions",e.id+" / "+n.id);
      else if(!owner&&!n.id.endsWith("-caption")&&contains(n.box,box)&&
        !nodes.some(c=>c.ancestors.includes(n))&&!e.id.startsWith(n.id+"-"))report("labelCollisions",e.id+" inside "+n.id);
    }
    for(const p of paths)if(p.line.some(s=>crosses(s.a,s.b,box)))report("labelCollisions",e.id+" / "+p.id);
    for(const l of labels)if(overlaps(box,l.box))report("labelCollisions",e.id+" / "+l.id);
    labels.push({id:e.id,box});
  }
  metrics.length=Math.round(metrics.length*10)/10;
  metrics.sharedPixels=Math.round(metrics.sharedPixels*10)/10;
  const hard=metrics.nodeHits+metrics.labelCollisions+metrics.clipped+metrics.bindingErrors+
    metrics.endpointErrors+metrics.nonOrthogonal+metrics.componentOverlaps;
  const conflicts=metrics.crossings+metrics.sharedPairs+metrics.congestion+metrics.excessBends;
  const score=hard*1e6+metrics.sharedPairs*12000+metrics.sharedPixels*5+metrics.crossings*2500+
    metrics.congestion*500+metrics.excessBends*200+metrics.bends*14+metrics.length/24;
  return {metrics,findings,hard,conflicts,...planned&&{crossingEdges:[...crossingEdges]},score:Math.round(score*10)/10};
}
