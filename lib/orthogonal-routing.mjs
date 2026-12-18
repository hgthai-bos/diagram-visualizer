const opposite = { left: "right", right: "left", top: "bottom", bottom: "top" };
const horizontal = (side) => side === "left" || side === "right";
const same = (a, b) => a[0] === b[0] && a[1] === b[1];
const contains = (outer, inner) => outer !== inner && outer.left <= inner.left && outer.right >= inner.right &&
  outer.top <= inner.top && outer.bottom >= inner.bottom;

export function rectangle(x, y, width, height, margin = 0) {
  return { left: x - margin, right: x + width + margin, top: y - margin, bottom: y + height + margin };
}

export function overlaps(a, b) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

export function crosses(a, b, box) {
  if (a[1] === b[1]) {
    return a[1] > box.top && a[1] < box.bottom && Math.min(a[0], b[0]) < box.right && Math.max(a[0], b[0]) > box.left;
  }
  return a[0] > box.left && a[0] < box.right && Math.min(a[1], b[1]) < box.bottom && Math.max(a[1], b[1]) > box.top;
}

function valid(points, obstacles) {
  return points.slice(1).every((point, i) => obstacles.every((box) => !crosses(points[i], point, box)));
}

export function compact(points) {
  const path = [];
  for (const point of points) {
    if (path.length && same(point, path.at(-1))) continue;
    if (path.length > 1) {
      const [a, b] = path.slice(-2);
      const straight = (axis) => a[axis] === b[axis] && b[axis] === point[axis] &&
        (b[1 - axis] - a[1 - axis]) * (point[1 - axis] - b[1 - axis]) >= 0;
      if (straight(0) || straight(1)) path.pop();
    }
    path.push(point);
  }
  return path;
}

function port(box, side, offset = 0) {
  const isHorizontal = horizontal(side);
  const [low, high] = isHorizontal ? [box.top, box.bottom] : [box.left, box.right];
  const margin=Math.min(12,(high-low)/2);
  const crossAxis = Math.max(low + margin, Math.min(high - margin,(low + high) / 2 + offset));
  const face = box[side];
  const outward = face + (side === "left" || side === "top" ? -16 : 16);
  return isHorizontal ? [[face, crossAxis], [outward, crossAxis]] : [[crossAxis, face], [crossAxis, outward]];
}

function visibilityPath(s, t, obstacles) {
  const axes = [
    [s[0], t[0], ...obstacles.flatMap(({ left, right }) => [left, right])],
    [s[1], t[1], ...obstacles.flatMap(({ top, bottom }) => [top, bottom])],
  ].map((values) => [...new Set(values)].sort((a, b) => a - b));
  const [xs, ys] = axes;
  if (xs.length * ys.length > 100_000) return null;
  const width = xs.length;
  const index = ([x, y]) => ys.indexOf(y) * width + xs.indexOf(x);
  const start = index(s);
  const goal = index(t);
  const previous = new Map([[start, null]]);
  const queue = [start];
  for (let q = 0; q < queue.length; q++) {
    const current = queue[q];
    if (current === goal) {
      const path = [];
      for (let next = goal; next !== null; next = previous.get(next)) path.push([xs[next % width], ys[Math.floor(next / width)]]);
      return path.reverse();
    }
    const i = current % width;
    const j = Math.floor(current / width);
    const point = [xs[i], ys[j]];
    for (const [di, dj] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      const x = i + di;
      const y = j + dj;
      const next = y * width + x;
      if (x < 0 || x >= width || y < 0 || y >= ys.length || previous.has(next)) continue;
      if (!valid([point, [xs[x], ys[y]]], obstacles)) continue;
      previous.set(next, current);
      queue.push(next);
    }
  }
  return null;
}

export const faceHint=name=>({__proto__:null,north:"top",south:"bottom",east:"right",west:"left",top:"top",bottom:"bottom",
  left:"left",right:"right"})[name?.split("-")[0]];
const mean=(box,h)=>h?(box.top+box.bottom)/2:(box.left+box.right)/2;

// Assign the two ends independently. A named pin gets one stable coordinate per
// face. Anonymous pins follow the transverse order of their opposite endpoints.
export function allocatePorts(jobs,variant){
  const faces=new Map(),feedback=new Map(),pins=new Map();
  for(const job of jobs){
    const {from,to,edge,direction}=job;
    const a=from.box,b=to.box;
    const horizontalFlow=direction==="LR";
    const reverse=horizontalFlow?b.right<a.left:b.bottom<a.top;
    const sameLayer=horizontalFlow?a.right>b.left&&b.right>a.left:a.bottom>b.top&&b.bottom>a.top;
    const side=horizontalFlow?(b.top>a.top?"bottom":"top"):(b.left>a.left?"right":"left");
    const normal=horizontalFlow?(reverse?"left":"right"):(reverse?"top":"bottom");
    let start=sameLayer?side:normal,end=opposite[start];
    const feedbackEdge=edge.kind==="feedback"||reverse;
    if(feedbackEdge||from===to){
      const k=direction+"/"+job.parentId;
      if(!feedback.has(k))feedback.set(k,[]);
      const family=feedback.get(k);
      job.lane=family.length;family.push(job);
      start=end=horizontalFlow?"bottom":"right";
      if(variant%3===2&&job.lane%2)start=end=opposite[start];
      if(from===to)start=normal;
    }else if(job.bypass&&!sameLayer&&!edge.sourcePort&&!edge.targetPort){
      // Escape to the outer face only at an extreme of the transverse axis.
      // Do not move an assigned hardware pin or reverse a semantic edge.
      const low=horizontalFlow?"top":"left",high=opposite[low];
      const toward=mean(b,horizontalFlow)>mean(a,horizontalFlow)?high:low;
      if(b[toward]===job.extent[toward]&&mean(b,horizontalFlow)!==mean(a,horizontalFlow)){
        start=opposite[normal];
        end=toward;
      }
    }
    function assignFace(node,pin,side){
      if(!pin)return side;
      const id=node.node.id+"/"+pin;
      if(!pins.has(id))pins.set(id,faceHint(pin)??side);
      return pins.get(id);
    }
    job.start=assignFace(from,edge.sourcePort,start);
    job.end=assignFace(to,edge.targetPort,end);
    for(const [key,role,item,other,pin] of [["start","out",from,to,edge.sourcePort],["end","in",to,from,edge.targetPort]]){
      const side=job[key],id=item.node.id+"/"+side;
      if(!faces.has(id))faces.set(id,new Map());
      const slots=faces.get(id), name=pin??(role+"/"+job.id);
      if(!slots.has(name))slots.set(name,{box:item.box,side,pin,name,ends:[],pos:0,priority:job.priority});
      const slot=slots.get(name);
      slot.ends.push({job,key});slot.pos+=mean(other.box,horizontal(side));
    }
  }
  for(const family of feedback.values()){
    // The longest enclosing interval must run outside the shorter loops.
    family.sort((a,b)=>a.dist-b.dist||a.index-b.index).forEach((job,i)=>{job.lane=i});
  }
  for(const slots of faces.values()){
    const all=[...slots.values()];
    // Sort by transverse position first, then permute named slots only.
    // Mixing both comparisons in a single sort would be non-transitive.
    all.sort((a,b)=>a.pos/a.ends.length-b.pos/b.ends.length||a.name.localeCompare(b.name,"en"));
    const named=all.filter(a=>a.pin).sort((a,b)=>a.priority-b.priority||a.name.localeCompare(b.name,"en"));
    let next=0;
    for(const [i,slot] of all.entries())if(slot.pin)all[i]=named[next++];
    const {side,box}=all[0];
    const length=horizontal(side)?box.bottom-box.top:box.right-box.left;
    const step=all.length===1?0:Math.min(48,Math.max(0,(length-32)/(all.length-1)));
    all.forEach(({ends},i)=>{
      for(const {job,key} of ends)job[key+"Offset"]=(i-(all.length-1)/2)*step;
    });
  }
}

export function orthogonalRoute(job,obstacles,score,variant){
  const {from:{box:source},to:{box:target},start,end,startOffset,endOffset}=job;
  const [a,s]=port(source,start,startOffset),[b,t]=port(target,end,endOffset);
  if(!valid([a,s],obstacles)||!valid([t,b],obstacles))return null;
  const expanded=box=>({left:box.left-9,right:box.right+9,top:box.top-9,bottom:box.bottom+9});
  const blocks=obstacles.slice();
  if(!contains(source,target))blocks.push(expanded(source));
  if(!contains(target,source))blocks.push(expanded(target));
  let best,minimum=Infinity;
  const seen=new Set();
  const consider=(middle,extra=0)=>{
    const points=compact(middle);
    if(!valid(points,blocks))return;
    const path=compact([a,...points,b]);
    const key=path.join(";");
    if(seen.has(key))return;
    seen.add(key);
    const cost=score(path)+extra;
    if(cost<minimum){minimum=cost;best=path}
  };
  const routeX=(x,penalty)=>consider([s,[x,s[1]],[x,t[1]],t],penalty);
  const routeY=(y,penalty)=>consider([s,[s[0],y],[t[0],y],t],penalty);
  const exterior=job.lane!==undefined&&start===end;
  if(exterior){
    const gap=42+job.lane*44+variant*5;
    const sign=["left","top"].includes(start)?-1:1;
    const outer=job.extent[start]+sign*gap;
    (horizontal(start)?routeX:routeY)(outer,0);
    if(best)return best;
  }
  // An obstacle-free elbow and centre channel are cheap. Nearby tracks allow
  // other branches to pass without covering a previous connector.
  const viaX=horizontal(start);
  const trial=(axis,via)=>{
    const mid=(s[axis]+t[axis])/2;
    const bias=(variant%2?-1:1)*(s[1-axis]<=t[1-axis]?1:-1);
    for(const delta of [0,14,-14,28,-28])via(mid+delta*bias,Math.abs(delta)*.1);
    via(s[axis],6);via(t[axis],6);
  };
  if(viaX){trial(0,routeX);trial(1,routeY)}else{trial(1,routeY);trial(0,routeX)}
  if(!best||minimum>Math.abs(a[0]-b[0])+Math.abs(a[1]-b[1])+120){
    const xs=new Set(),ys=new Set();
    for(const r of blocks){
      xs.add(r.left-6);xs.add(r.right+6);ys.add(r.top-6);ys.add(r.bottom+6);
    }
    function nearest(set,mid,via){
      const coords=[...set].sort((x,y)=>Math.abs(x-mid)-Math.abs(y-mid));
      for(const v of coords.slice(0,18))via(v,12);
    }
    nearest(xs,(s[0]+t[0])/2,routeX);nearest(ys,(s[1]+t[1])/2,routeY);
  }
  if(!best){
    const via=visibilityPath(s,t,blocks);
    if(via)consider(via);
  }
  return best??null;
}
