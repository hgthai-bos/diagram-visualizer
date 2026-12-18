// Keep sibling subtrees intact. Edges between descendants count at their
// nearest common container, so a leaf can influence the order of entire groups.
export const priority=kind=>({data_flow:0,execution_flow:0,physical_link:0,bidirectional_data:0,
  control_flow:1,synchronization:1,dependency:2,annotation:2,unverified:2,feedback:3})[kind]??1;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
export function layeredBuckets(children,relations,variant=0){
  const owner=new Map();
  function visit(item,root){
    owner.set(item.node.id,root);
    for(const child of item.children)visit(child,root);
  }
  for(const item of children)visit(item,item);
  const links=[],incoming=new Map(children.map(c=>[c,[]]));
  for(const edge of relations){
    const a=owner.get(edge.from),b=owner.get(edge.to);
    if(!a||!b||a===b||edge.kind==="feedback")continue;
    const link={a,b,p:priority(edge.kind)};
    links.push(link);incoming.get(b).push(link);
  }
  const pending=new Set(children),rank=new Map(),buckets=new Map();
  while(pending.size){
    const candidates=[...pending].map(node=>{
      const all=incoming.get(node);
      const strongest=Math.min(2,...all.map(l=>l.p));
      const parents=all.filter(l=>l.p===strongest);
      const waiting=parents.filter(l=>pending.has(l.a));
      // Prefer breaking a weak ordering constraint when a cycle was not marked.
      return {node,parents,wait:waiting.length*(4-strongest)};
    });
    candidates.sort((a,b)=>a.wait-b.wait);
    const {node,parents}=candidates[0];
    const n=node.node.layer??(links.length?Math.max(0,...parents.filter(l=>rank.has(l.a)).map(l=>rank.get(l.a)+1)):rank.size);
    pending.delete(node);rank.set(node,n);
    if(!buckets.has(n))buckets.set(n,[]);
    buckets.get(n).push(node);
  }
  const rows=[...buckets.keys()].sort((a,b)=>a-b).map(k=>buckets.get(k));
  if(!links.length||rows.every(row=>row.length<2))return rows;
  const neighbors=new Map(children.map(node=>[node,[]]));
  for(const {a,b,p} of links){
    const w=[6,2,1][p];
    neighbors.get(a).push({peer:b,w}); neighbors.get(b).push({peer:a,w});
  }
  const positions=new Map();
  const refresh=row=>row.forEach((item,i)=>positions.set(item,(i+.5)/row.length));
  rows.forEach(refresh);
  const useful=links.filter(l=>rank.get(l.a)<rank.get(l.b));
  function cost(){
    let score=0;
    for(const [i,e] of useful.entries()){
      score+=Math.abs(positions.get(e.a)-positions.get(e.b))*(3-e.p);
      for(let j=0;j<i;j++){
        const f=useful[j];
        if(rank.get(e.a)===rank.get(f.a)&&rank.get(e.b)===rank.get(f.b)&&
          (positions.get(e.a)-positions.get(f.a))*(positions.get(e.b)-positions.get(f.b))<0)
          score+=100*(4-Math.max(e.p,f.p));
      }
    }
    return score;
  }
  let best=rows.map(row=>row.slice()),minimum=cost();
  for(let sweep=0;sweep<4;sweep++){
    const forward=(sweep+variant)%2===0;
    for(const row of forward?rows:rows.slice().reverse()){
      if(row.length<2)continue;
      const barycenter=new Map();
      for(const item of row){
        let sum=0,total=0;
        for(const {peer,w} of neighbors.get(item)){
          if((forward?1:-1)*(rank.get(item)-rank.get(peer))<=0)continue;
          sum+=positions.get(peer)*w;total+=w;
        }
        barycenter.set(item,total?sum/total:positions.get(item));
      }
      row.sort((a,b)=>barycenter.get(a)-barycenter.get(b)||positions.get(a)-positions.get(b)||cmp(a.node.id,b.node.id));
      refresh(row);
    }
    const value=cost();
    if(value<minimum){minimum=value;best=rows.map(row=>row.slice())}
  }
  return best;
}

// Reserve real space on the relevant faces for fan-outs and parallel labels.
export function channelDemand(spec,metrics,items){
  const sides=new Map(),pairs=new Map();
  for(const [i,e] of spec.relationships.entries()){
    const key=JSON.stringify([e.from,e.to]);
    const parallel=pairs.get(key)??[];
    parallel.push(i);pairs.set(key,parallel);
    for(const [id,end] of [[e.from,"out"],[e.to,"in"]]){
      const k=id+"/"+end;
      sides.set(k,(sides.get(k)??0)+1);
    }
  }
  for(const item of items.values()){
    const id=item.node.id;
    const degree=Math.max(sides.get(id+"/out")??0,sides.get(id+"/in")??0,1);
    // Two 22 px arrowheads should still have whitespace between their wings.
    item.faceSpan=32+(degree-1)*26;
  }
  for(const ids of pairs.values()){
    if(ids.length<2)continue;
    const e=spec.relationships[ids[0]];
    const pitch=Math.max(22,...ids.map(i=>metrics[i].height+26));
    for(const id of [e.from,e.to]){
      const item=items.get(id);
      item.faceSpan=Math.max(item.faceSpan,36+(ids.length-1)*pitch);
    }
  }
}
