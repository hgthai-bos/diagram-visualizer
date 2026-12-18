import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseSuppliedSource } from "./source-core.mjs";

export function sourceGraph(input) {
  return parseSuppliedSource(input, (python) => {
    const result = spawnSync(process.env.DIAGRAM_PYTHON ?? (process.platform === "win32" ? "python" : "python3"),
      ["-I", fileURLToPath(new URL("./source.py",import.meta.url))],
      {input: JSON.stringify(python), encoding:"utf8", timeout:8000, windowsHide:true});
    if (result.status !== 0) throw new Error("Unable to parse supplied Python. Check syntax and DIAGRAM_PYTHON.");
    return JSON.parse(result.stdout);
  });
}
