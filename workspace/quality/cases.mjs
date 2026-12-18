// Synthetic fixtures only. Explicit IDs stabilize the comparison across all renderers.
const node=(id,label,layer,type="compute",options={})=>({id,label,type,...(layer==null?{}:{layer}),...options});
const edge=(id,from,to,label,kind="data_flow",ports={})=>({id,from,to,kind,...label&&{label},...ports});
const graph=(id,title,components,relationships,direction="LR")=>({version:2,id,title,family:"data-flow",direction,components,relationships});
const branchNames=["Blue","Green","Red"];
export const cases=[
 graph("branches","Three-channel colour pipeline",[
  node("source","Sensor",0,"io"),
  ...branchNames.map((c,i)=>node("input-"+i,c+" plane",1,"sram")),
  ...[...branchNames].reverse().map((c,i)=>node("stage-"+i,c+" gain",2)),
  node("merge","RGB output",3,"io")],
  branchNames.flatMap((_,i)=>[edge("read-"+i,"source","input-"+i),edge("gain-"+i,"input-"+i,"stage-"+(2-i)),edge("write-"+i,"stage-"+(2-i),"merge")])),
 graph("fan","Parallel feature extraction",[
  node("pixels","Input tensor",0,"dram"),...["Gradient","Texture","Colour","Motion"].map((label,i)=>node("kernel-"+i,label,1)),
  node("mix","Feature fusion",2),node("out","Vector",3,"sram")],
  [...[0,1,2,3].flatMap(i=>[edge("input-"+i,"pixels","kernel-"+i),edge("join-"+i,"kernel-"+i,"mix")]),edge("result","mix","out","Store")],"TB"),
 graph("feedback","Command queue and completion",[
  node("issue","Host CPU",0,"host-cpu"),node("cmd","Command FIFO",1,"sram"),
  node("fetch","Dispatcher",2,"dispatcher"),node("execute","Compute",3),node("status","Completion",4,"sync-unit")],
  [edge("a","issue","cmd","Submit","control_flow"),edge("b","cmd","fetch","Read"),edge("c","fetch","execute","Launch","control_flow"),
   edge("d","execute","status","Done","synchronization"),edge("e","status","issue","Interrupt","feedback"),edge("f","execute","cmd","Credits","feedback")]),
 graph("ports","DMA channels and register control",[
  node("host","Host bridge",0,"io",{ports:["data-a","data-b","control"]}),
  node("dma","DMA controller",1,"dma",{ports:["rx-a","rx-b","config","store-a","store-b"]}),
  node("ram","Scratchpad",2,"sram",{ports:["bank-a","bank-b"]})],
  [edge("a","host","dma","Read A","data_flow",{sourcePort:"data-a",targetPort:"rx-a"}),
   edge("b","host","dma","Read B","data_flow",{sourcePort:"data-b",targetPort:"rx-b"}),
   edge("c","host","dma","Configure","control_flow",{sourcePort:"control",targetPort:"config"}),
   edge("d","dma","ram","Bank A","data_flow",{sourcePort:"store-a",targetPort:"bank-a"}),
   edge("e","dma","ram","Bank B","data_flow",{sourcePort:"store-b",targetPort:"bank-b"})]),
 graph("nested","Accelerator memory paths",[
  node("driver","Runtime",0,"software"),node("chip","Accelerator",1,"group",{direction:"LR",components:[
   node("dispatcher","Queue",0,"dispatcher"),
   node("cluster","Processing cluster",1,"group",{components:[
    node("unit-a","Vector core",0,"vector-engine"),node("unit-b","Matrix core",0),node("scratch","Shared SRAM",1,"sram")]})]}),
  node("dram","Device DRAM",2,"dram")],
  [edge("a","driver","dispatcher","Submit","control_flow"),edge("b","dispatcher","unit-a"),edge("c","dispatcher","unit-b"),
   edge("d","unit-a","scratch"),edge("e","unit-b","scratch"),edge("f","scratch","dram","Write back"),edge("g","dram","driver","Ready","feedback")]),
 graph("labels","Streaming inference with a calibration side input",[
  node("capture","Input window and circular buffer",0,"host-memory"),node("weights","Per-channel calibration coefficients",0,"dram"),
  node("norm","Normalisation and dynamic range estimation",1),node("apply","Scale, saturate and accumulate",2),
  node("write","Output feature map storage",3,"sram")],
  [edge("a","capture","norm","Overlapping sample window"),edge("b","norm","apply","Normalised intermediate representation"),
   edge("c","weights","apply","Calibration parameters","dependency"),edge("d","apply","write","Quantised activations")]),
];

// Additional search tests stay separate from the six matched release cases.
export function completeBipartite(size,direction="LR"){
 const inputs=["m","n","o"].slice(0,size),outputs=["x","y","z"].slice(0,size);
 return graph("stress-"+size+"-"+direction.toLowerCase(),size+" × "+size+" crossbar",
  [...inputs.map((id,i)=>node(id,"Source "+(i+1),0,"io")),
    ...outputs.map((id,i)=>node(id,"Bank "+(i+1),1,"sram"))],
  inputs.flatMap(from=>outputs.map(to=>edge(from+to,from,to))),direction);
}
