import {layoutSemantic} from "./semantic-layout.mjs";
import {layoutDiagram} from "./layout.mjs";
import {validateScene} from "./validate.mjs";

// Both clients compile through this path. A saved native scene never enters
// the search. Reuse font measurements if native geometry needs another pass.
export async function compileGraph(spec,api,fills,profile,mode="fast",time=(_,fn)=>fn()){
  let measurements;
  const measure=labels=>measurements??=time("textMeasurementMs",()=>api.measure(labels));
  const full=mode!=="fast";
  let best;
  for(let pass=0;pass<2;pass++){
    const minVariant=pass?best.layout.quality.chosen+1:0;
    let layout;
    try{
      layout=await time("layoutMs",()=>spec.version===2?
        layoutSemantic(spec,measure,fills,{mode,minVariant}):layoutDiagram(spec,fills));
    }catch(error){
      if(!best)throw error;
      break;
    }
    const scene=await time("compileMs",()=>api.compile(layout.elements,profile));
    const counts=await time("validationMs",()=>validateScene(scene,fills,layout,{
      checkCollisions:full,reportCollisions:true
    }));
    const score=(counts.quality?.score??0)+counts.collisions.length*1e6;
    if(!best||score<best.score)best={layout,scene,counts,score};
    if(spec.version!==2||(!counts.collisions.length&&!counts.quality.hard))break;
  }
  if(best.counts.collisions.length)throw Error("Text collisions detected. "+best.counts.collisions.join(", "));
  return best;
}
