import { parseArgs } from "node:util";
import { generateDiagram } from "../lib/artifacts.mjs";
import { readJson } from "../lib/project.mjs";

try {
  const { positionals: [spec, output, ...rest], values } = parseArgs({
    allowPositionals: true, options: { profile: { type: "string", default: "SKETCH" }, mode: { type: "string", default: "fast" }, format: { type: "string", multiple: true } },
  });
  if (!spec || rest.length) throw new Error("Usage: npm run generate -- <spec.json> [new-output-dir] [--mode fast|standard|deep|source|trace] [--profile SKETCH|TECHNICAL] [--format svg] [--format png]");
  const result = await generateDiagram(await readJson(spec), output, {
    profile: values.profile.toUpperCase(), mode: values.mode.toLowerCase(), formats: values.format, preview: true,
    onPreview: ({ editorUrl }) => console.log(`Open ${editorUrl} to edit and save the scene.`),
  });
  console.log(`Generated ${result.elements} editable elements in ${result.output}`);
  console.log(result.previewCommand);
  if (result.previewError) console.error(result.previewError);
  if (result.exportError) throw new Error(result.exportError);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
