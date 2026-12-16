import { spawnSync } from "node:child_process";
import { posix } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { digest } from "../semantic/normalize.mjs";

const source = z.strictObject({
  revision: z.string().trim().min(1), files: z.record(z.string().min(1), z.string().max(200000)),
});
function cpp(text) {
  const lines = text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, s => s.replace(/[^\n]/g," ")).split("\n");
  const records = [];
  let fn, depth = 0;
  for (let i=0; i<lines.length; i++) {
    let line = lines[i];
    const header = line.match(/^\s*#\s*include\s*["<]([^">]+)/);
    if (header) { records.push(["import", header[1], i+1]); continue; }
    line = line.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g," ");
    const def = !fn && line.match(/^\s*[\w:*&<> ]+\s+(\w+)\s*\([^;{}]*\)\s*\{/);
    if (def) {
      fn = def[1];
      records.push(["def",fn,i+1]);
      line = line.slice(def[0].length);
      depth = 1;
    }
    if (!fn) continue;
    for (const [,name] of line.matchAll(/([\w:.]+)\s*\(/g)) {
      if (!["if","for","while","switch","return","sizeof"].includes(name)) records.push(["call",name,i+1,fn]);
    }
    depth += (line.match(/\{/g)?.length ?? 0) - (line.match(/\}/g)?.length ?? 0);
    if (depth <= 0) fn = undefined;
  }
  return records;
}

export function sourceGraph({source: raw, ...base}) {
  const {files, revision} = source.parse(raw);
  const paths = Object.keys(files).sort();
  if (!paths.length || paths.length > 32 || JSON.stringify(files).length > 500000) throw new Error("Focus SOURCE on up to 32 files / 500k characters.");
  const python = Object.fromEntries(paths.filter(p => p.endsWith(".py")).map(p => [p,files[p]]));
  let parsed = {};
  if (Object.keys(python).length) {
    const result = spawnSync(process.env.DIAGRAM_PYTHON ?? (process.platform === "win32" ? "python" : "python3"),
      ["-I", fileURLToPath(new URL("./source.py",import.meta.url))],
      {input: JSON.stringify(python), encoding:"utf8", timeout:8000, windowsHide:true});
    if (result.status !== 0) throw new Error("Unable to parse supplied Python. Check syntax and DIAGRAM_PYTHON.");
    parsed = JSON.parse(result.stdout);
  }
  const components = [], relationships = [], evidence = [], assumptions = [
    "Static references only. Calls indicate possible paths. No runtime order or data movement is implied.",
    "Python top-level functions and simple C++ definitions only. Check macros, aliases, nested definitions and dynamic dispatch manually."
  ];
  const defs = new Map(), modules = new Map(), pending = [];
  const idFor = (p,name="") => "code-" + digest(JSON.stringify([p,name])).slice(0,14);
  function cite(path,line) {
    const id = "src-" + digest(JSON.stringify([path,line])).slice(0,14);
    if (!evidence.some(e => e.id === id)) evidence.push({id,kind:"source",path,line,revision});
    return [id];
  }
  for (const path of paths) {
    const id = idFor(path);
    const doc = /\.(md|txt)$/i.test(path);
    if (!doc && !/\.(py|c|cpp|cc|cxx|h|hpp)$/i.test(path)) throw new Error("Unsupported source file " + path);
    const label = doc ? files[path].match(/^#\s+(.+)$/m)?.[1] ?? path : posix.basename(path);
    const row = doc ? Math.max(1,files[path].split("\n").findIndex(l => /^#\s+/.test(l))+1) : 1;
    components.push({id, type:doc?"node":"software", label, status:"source",evidence: cite(path,row)});
    const module = posix.basename(path).replace(/\.py$/,"");
    modules.set(module, modules.has(module) ? null : id);
    const records = doc ? [] : parsed[path] ?? cpp(files[path]);
    for (const [kind,name,line,caller] of records) {
      if (kind !== "def") {pending.push({kind,name,line,caller,path}); continue;}
      const fnId = idFor(path,name);
      if (components.some(n => n.id === fnId)) throw new Error("Ambiguous overload in " + path + ". Narrow the input.");
      components.push({id:fnId, parent:id,type:"function",label:name+"()",status:"source",evidence:cite(path,line),
        ...(name === "main" && {detail:"Entry point"})});
      defs.set(name, defs.has(name) ? null : fnId);
    }
  }
  for (const {path,kind,name,line,caller} of pending) {
    const from = idFor(path,caller || "");
    const ref = cite(path,line);
    const local = idFor(path,name);
    const direct = kind === "import" ? modules.get(posix.basename(name)) :
      components.some(n=>n.id===local) ? local : undefined;
    const candidate = kind === "call" && defs.get(name);
    const to = direct || candidate || idFor("external",name);
    const status = direct ? "source" : candidate ? "inferred" : "unknown";
    if (status === "unknown" && !components.some(n=>n.id === to)) {
      components.push({id:to,type:"unknown",label:name,status,evidence:ref});
      assumptions.push("Unresolved " + name + " at " + path + ":" + line);
    }
    if (from === to) { assumptions.push("Self reference at " + path + ":" + line); continue; }
    const label = kind === "import" ? "imports" : "calls";
    const old = relationships.find(r=>r.from===from && r.to===to && r.label===label);
    if (old) old.evidence = [...new Set([...old.evidence,...ref])];
    else relationships.push({from,to,kind:kind==="import"?"dependency":"execution_flow",label,status,evidence:ref});
  }
  const contentHash = digest(JSON.stringify(paths.map(p=>[p,files[p]])));
  return { ...base,version:2,family:base.family ?? "function-calls",
    architecture:{id:base.id,scope:"static",level:"function",...base.architecture,revision,contentHash},
    components,relationships,evidence,assumptions:[...base.assumptions ?? [],...assumptions] };
}
