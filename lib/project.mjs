import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("../", import.meta.url));
export const outputRoot = join(root, "output");
export const dist = join(root, "dist", "team");
export const sdkRoot = join(root, "node_modules", "@excalidraw", "excalidraw");

let fills;

async function readSupportedFills() {
  const declarations = await readFile(join(sdkRoot, "dist", "types", "excalidraw", "element", "types.d.ts"), "utf8");
  const declaration = declarations.match(/^export type FillStyle = ([^;]+);/m);
  if (!declaration) throw new Error("The installed Excalidraw SDK no longer declares FillStyle at the pinned API location.");
  return [...declaration[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]);
}

export function getSupportedFills() {
  fills ??= readSupportedFills();
  return fills;
}

export async function readJson(path) {
  return JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/, ""));
}
