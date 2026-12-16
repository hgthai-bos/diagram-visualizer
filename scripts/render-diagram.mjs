import { basename } from "node:path";
import { openPreview, stopPreview } from "../lib/editor-client.mjs";
import { startLocalServer } from "../lib/local-server.mjs";
import { readJson } from "../lib/project.mjs";

try {
  const [path, copyPath, ...rest] = process.argv.slice(2);
  if (rest.length || (copyPath && path !== "--copy")) throw new Error("Usage: npm run preview -- [--stop | [--copy] scene.excalidraw]");
  if (path === "--stop") {
    console.log(await stopPreview() ? "Stopped the local editor." : "The local editor is already stopped.");
  } else if (path && path !== "--copy") {
    const preview = await openPreview(path);
    console.log(`Open ${preview.editorUrl} to edit and save the scene.`);
  } else {
    const initial = copyPath && { name: basename(copyPath), scene: await readJson(copyPath) };
    const site = await startLocalServer(initial);
    console.log(`Open ${site.origin} in your browser on this machine. Press Ctrl+C to close the editor server.`);
    process.once("SIGINT", () => void site.close());
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
