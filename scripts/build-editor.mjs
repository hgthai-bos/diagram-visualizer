import { engineeringFonts } from "./engineering-fonts.mjs";
import { cp } from "node:fs/promises";
import { join } from "node:path";
import { build } from "vite";
import { dist, getSupportedFills, root, sdkRoot } from "../lib/project.mjs";
import style from "../lib/standard.mjs";

const supportedFills = await getSupportedFills();
for (const fill of [style.fill, style.paddingFill, "solid"]) {
  if (!supportedFills.includes(fill)) throw new Error(`Unsupported Excalidraw style token: ${fill}`);
}
await build({
  root,
  configFile: false,
  publicDir: false,
  plugins: [engineeringFonts()],
  build: {
    outDir: dist,
    emptyOutDir: true,
    rolldownOptions: { input: [join(root, "index.html"), join(root, "engine.html")] },
    reportCompressedSize: false,
  },
});
await cp(join(sdkRoot, "dist", "prod", "fonts"), join(dist, "fonts"), { recursive: true });
