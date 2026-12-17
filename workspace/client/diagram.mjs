import "../../web/engine.mjs";
import {renderExport,serialize,asScene} from "../../web/sdk.mjs";
import {applyProfile} from "../../lib/profile-edit.mjs";
import {layoutSemantic} from "../../lib/semantic-layout.mjs";
import {validateScene, validateExports} from "../../lib/validate.mjs";
import fills from "virtual:engineering-fills";

const engine=window.engineeringVisualization;
const equal=(a,b)=>a===b || (a && b && typeof a==="object" && typeof b==="object" &&
  Object.keys(a).length===Object.keys(b).length && Object.keys(a).every(k=>Object.hasOwn(b,k)&&equal(a[k],b[k])));
export async function request(action,args={}) {
  const res=await fetch("/api/"+action,{method:"POST",headers:{"content-type":"application/json","x-diagram-client":"editor"},
    body:JSON.stringify(args),credentials:"same-origin",cache:"no-store"});
  const value=await res.json();
  if(!res.ok)throw Error(value.error || "Could not read this revision.");
  return value;
}

export async function changeStyle(scene,spec,profile){
  const layout=await layoutSemantic(spec,engine.measure,fills);
  return (await applyProfile(scene,layout,profile,engine,equal)).scene;
}

export async function materialize(doc) {
  let scene=doc.scene;
  if(!scene){
    const layout=await layoutSemantic(doc.spec,engine.measure,fills);
    scene=await engine.compile(layout.elements,doc.profile);
    validateScene(scene,fills,layout,{checkCollisions:false});
  }else if(doc.profile!==doc.nativeProfile) {
    scene=await changeStyle(scene,doc.spec,doc.profile);
  }
  if(doc.changes.length)scene={...scene,elements:await engine.patch(scene.elements,doc.changes)};
  return asScene(scene);
}

export function snapshot(api) {
  const elements=api.getSceneElementsIncludingDeleted();
  return asScene({type:"excalidraw",version:2,source:"Excalidraw",elements,files:api.getFiles(),
    appState:{viewBackgroundColor:api.getAppState().viewBackgroundColor}});
}
export async function download(scene,name,format){
  const types={excalidraw:"application/json",svg:"image/svg+xml",png:"image/png"};
  if(!Object.hasOwn(types,format))throw Error("Unknown file type.");
  const result=format==="excalidraw" ? serialize(scene.elements.filter(e=>!e.isDeleted),scene.appState,{}) :
    await renderExport(scene,format);
  if(format==="svg")validateExports(result);
  const blob=result instanceof Blob ? result : new Blob([result],{type:types[format]});
  const a=document.createElement("a");
  a.download=name+"."+format;a.href=URL.createObjectURL(blob);
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),15000);
}
