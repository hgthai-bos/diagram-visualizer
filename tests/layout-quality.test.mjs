import {test} from "node:test";
import assert from "node:assert/strict";
import {withEngine} from "../lib/browser.mjs";
import {parseSpec} from "../lib/spec.mjs";
import {getSupportedFills} from "../lib/project.mjs";
import {compileGraph} from "../lib/compile-graph.mjs";
import {layoutSemantic} from "../lib/semantic-layout.mjs";
import {layoutQuality,segments,interference,routeCost} from "../lib/layout-quality.mjs";
import {cases,completeBipartite} from "../workspace/quality/cases.mjs";

const measure=async inputs=>inputs.map(({text})=>({text,width:text.length*8,height:18}));
const signature=scene=>scene.elements.map(e=>[e.id,e.type,e.text,e.points,e.startBinding?.elementId,e.endBinding?.elementId]);

test("six graphs retain native IDs, ports, geometry, bindings and labels in either profile",{timeout:100000},async()=>{
  const fills=await getSupportedFills();
  await withEngine(async api=>{
    for(const raw of cases){
      const spec=parseSpec(raw),copy=structuredClone(spec);
      const a=await compileGraph(spec,api,fills,"SKETCH");
      const b=await compileGraph(spec,api,fills,"TECHNICAL","standard");
      assert.deepEqual(spec,copy);
      assert.deepEqual(signature(a.scene),signature(b.scene));
      for(const {scene,counts} of [a,b]){
        assert.equal(counts.quality.hard+counts.quality.conflicts,0,raw.id+" "+counts.quality.findings);
        assert.ok(!scene.elements.some(e=>e.type==="image"));
        assert.deepEqual(counts.collisions,[]);
        const get=id=>scene.elements.find(e=>e.id===id);
        for(const link of spec.relationships){
          const element=get(link.id);
          assert.equal(element.startBinding.elementId,link.from);
          assert.equal(element.endBinding.elementId,link.to);
          assert.equal(element.customData?.sourcePort,link.sourcePort);
          assert.equal(element.customData?.targetPort,link.targetPort);
        }
        if(raw.id==="ports"){
          assert.equal(new Set(["a","b","c"].map(id=>get(id).y)).size,3);
          assert.equal(counts.quality.metrics.bends,0);
        }
        if(raw.id==="feedback"){
          const maxY=id=>Math.max(...get(id).points.map(p=>get(id).y+p[1]));
          assert.ok(maxY("e")>maxY("f"));
        }
      }
    }
  });
});

test("flow aliases, pin directions, input reordering and search budgets are deterministic",async()=>{
  const fills=await getSupportedFills();
  const en=cases.find(s=>s.id==="feedback"),vi=structuredClone(en);
  const names={feedback:"phản hồi",data_flow:"luồng dữ liệu",control_flow:"điều khiển",synchronization:"đồng bộ"};
  for(const e of vi.relationships)e.kind=names[e.kind];
  vi.components.reverse();vi.relationships.reverse();
  assert.deepEqual(parseSpec(en),parseSpec(vi));
  const pins=parseSpec({...en,components:[
    {id:"one",type:"dma",ports:["south-write"]},{id:"two",type:"sram",ports:["south-in"]}],
    relationships:[{id:"bus",from:"one",to:"two",sourcePort:"south-write",targetPort:"south-in",kind:"data_flow"}]});
  const native=(await layoutSemantic(pins,measure,fills)).elements;
  const [one,two,bus]=["one","two","bus"].map(id=>native.find(e=>e.id===id));
  assert.equal(bus.y,one.y+one.height);
  assert.equal(bus.y+bus.points.at(-1)[1],two.y+two.height);
  for(const direction of ["LR","TB"]){
    const result=await layoutSemantic(parseSpec(completeBipartite(2,direction)),measure,fills);
    assert.deepEqual(result.quality.attempts.map(a=>a.conflicts),[1,0]);
    assert.equal(result.quality.chosen,1);
  }
  // K3,3 is nonplanar. Exhaust the search and disclose the remaining crossings.
  const dense=parseSpec(completeBipartite(3));
  for(const [mode,budget] of [["fast",3],["standard",5],["deep",7]]){
    const first=await layoutSemantic(dense,measure,fills,{mode});
    assert.deepEqual(first,await layoutSemantic(dense,measure,fills,{mode}));
    const {attempts,score,conflicts}=first.quality;
    assert.equal(attempts.length,budget);
    assert.equal(score,Math.min(...attempts.map(a=>a.score)));
    assert.ok(conflicts>0);
  }
});

test("quality review distinguishes crossing, shared ink, near lanes and damaged native elements",()=>{
  const base=segments([[0,0],[100,0]]);
  const perpendicular=segments([[20,-10],[20,10]]);
  const overlap=segments([[90,0],[30,0]]);
  assert.equal(interference(base,perpendicular).crossings,1);
  assert.equal(interference(base,overlap).shared,60);
  assert.equal(interference(base,segments([[100,0],[100,10]])).crossings,0);
  assert.equal(interference(base,segments([[10,6],[40,6]])).crowded,1);
  assert.ok(routeCost(base,[overlap])>routeCost(base,[perpendicular]));
  const spec={components:[{id:"a",components:[{id:"child"}]},{id:"b"},{id:"intruder"}],
    relationships:[{id:"flow",from:"a",to:"b",kind:"data_flow"}]};
  const rect=(id,x,y)=>({type:"rectangle",id,x,y,width:40,height:40});
  const scene={elements:[rect("a",0,0),rect("child",20,20),rect("b",200,0),rect("intruder",150,0),
    {...rect("a-caption",40,16),type:"text"},{...rect("note",40,16),type:"text"},
    {id:"flow",x:40,y:20,type:"arrow",points:[[0,0],[40,0],[40,30],[60,30],[60,0],[130,0],[135,1],[140,1]]}]};
  const before=structuredClone(scene);
  const {metrics}=layoutQuality(spec,scene);
  assert.deepEqual(scene,before);
  for(const key of ["clipped","nodeHits","excessBends","nonOrthogonal","labelCollisions","endpointErrors","bindingErrors"])
    assert.ok(metrics[key]>0,key);
  scene.elements.find(n=>n.id==="b").x=170;
  assert.ok(layoutQuality(spec,scene).metrics.componentOverlaps>0);
});
