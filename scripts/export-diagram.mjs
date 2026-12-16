import { parseArgs } from "node:util";
import { exportDiagram } from "../lib/artifacts.mjs";

try {
  const { positionals: [scene, output, ...rest], values } = parseArgs({
    allowPositionals: true, options: { format: { type: "string", multiple: true } },
  });
  if (!scene || !output || rest.length) throw new Error("Usage: npm run export -- <scene.excalidraw> <new-output-dir> [--format svg] [--format png]");
  const result = await exportDiagram(scene, output, { formats: values.format });
  console.log(`Exported ${Object.keys(result.files).join(", ")} in ${result.output}`);
  console.log(result.previewCommand);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
