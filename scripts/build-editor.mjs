import { cp } from "node:fs/promises";
import { join } from "node:path";
import { build } from "vite";
import { dist, getSupportedFills, root, sdkRoot } from "../lib/project.mjs";
import style from "../lib/standard.mjs";

const supportedFills = await getSupportedFills();
for (const fill of [style.fill, style.paddingFill, "solid"]) {
  if (!supportedFills.includes(fill)) throw new Error(`Unsupported Excalidraw style token: ${fill}`);
}
let localFallbacks = 0;
await build({
  root,
  configFile: false,
  publicDir: false,
  plugins: [{
    name: "excalidraw-local-font-fallback",
    transform(code, id) {
      if (!id.includes("/@excalidraw/excalidraw/dist/prod/") || !code.includes('"ASSETS_FALLBACK_URL"')) return;
      return code.replace(/"ASSETS_FALLBACK_URL",`https:\/\/esm\.sh\/[^\r\n]*?\/dist\/prod\/`/g, () => {
        localFallbacks++;
        return '"ASSETS_FALLBACK_URL",window.location.origin + "/"';
      });
    },
    buildEnd() {
      if (localFallbacks !== 1) throw new Error("Review the pinned SDK font fallback before serving it locally.");
    },
  }],
  build: {
    outDir: dist,
    emptyOutDir: true,
    rolldownOptions: { input: [join(root, "index.html"), join(root, "engine.html")] },
    reportCompressedSize: false,
  },
});
await cp(join(sdkRoot, "dist", "prod", "fonts"), join(dist, "fonts"), { recursive: true });
