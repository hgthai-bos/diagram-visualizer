import { z } from "zod";
import { digest } from "../semantic/normalize.mjs";

const trace = z.strictObject({
  runId: z.string().min(1), unit:z.enum(["ns","us","ms","s"]),
  events:z.array(z.strictObject({
    id:z.string(), label:z.string().min(1), lane:z.enum(["host","accelerator","transfer"]),
    start:z.number().nonnegative(),duration:z.number().positive(),
    after:z.array(z.string()).optional(), inferredAfter:z.array(z.string()).optional(),
  })).min(1).max(80),
});

export function traceGraph({trace: raw, ...base}) {
  const {runId, unit, events} = trace.parse(raw);
  const evidence = [], relationships = [];
  const components = events.map(({after=[],inferredAfter=[], ...ev}) => {
    const ref = "ev-" + digest(ev.id).slice(0,14);
    evidence.push({id:ref,kind:"runtime",runId,event:ev.id});
    for (const from of [...after,...inferredAfter]) {
      const prev = events.find(e=>e.id===from);
      if (!prev || prev.id === ev.id || prev.start + prev.duration > ev.start) throw new Error("Invalid predecessor " + from);
      const inferred = inferredAfter.includes(from);
      relationships.push({from,to:ev.id,kind:"execution_flow",label:"after",
        status:inferred?"inferred":"runtime",evidence:[ref]});
    }
    const type = {host:"host-cpu",accelerator:"compute",transfer:"dma"}[ev.lane];
    return {...ev,type,status:"runtime",evidence:[ref]};
  });
  return {...base,version:2,family:"runtime-timeline",
    architecture:{id:base.id,scope:"execution",level:"event",...base.architecture,runId,unit,contentHash:digest(JSON.stringify(raw))},
    assumptions:[...base.assumptions ?? [],"Only explicit predecessor links are observed. The timeline alone cannot establish causality."],
    components,relationships,evidence};
}
