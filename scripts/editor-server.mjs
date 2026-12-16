import { rename, writeFile } from "node:fs/promises";
import { editorPortFile } from "../lib/editor-client.mjs";
import { startPreviewServer } from "../lib/preview-server.mjs";

try {
  const requested = Number(process.argv[2]);
  const site = await startPreviewServer(requested);
  if (requested === 0) {
    const temporary = editorPortFile + "." + process.pid;
    try {
      await writeFile(temporary, new URL(site.origin).port, {flag:"wx"});
      await rename(temporary, editorPortFile);
    } catch (error) {
      await site.close();
      throw error;
    }
  }
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => void site.close({ drain: true }));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
