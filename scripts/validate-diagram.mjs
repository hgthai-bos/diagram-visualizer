import { validateDiagram } from "../lib/artifacts.mjs";
import { readJson } from "../lib/project.mjs";

try {
  const [diagram, spec, ...rest] = process.argv.slice(2);
  if (!diagram || rest.length) throw new Error("Usage: npm run validate -- <scene.excalidraw | diagram-spec.json> [diagram-spec.json]");
  const result = await validateDiagram(await readJson(diagram), spec ? await readJson(spec) : undefined);
  console.log(`PASS — ${result.elements} native elements, ${result.labels} labels, ${result.tensors.length} checked tensor layouts`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
