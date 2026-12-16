import { basename, dirname, join } from "node:path";
import { readJson } from "./project.mjs";
import style from "./standard.mjs";

export async function sceneForPreview({ sourcePath, scene }) {
  // The sidecar identifies the toolkit's former implicit groups by their authored IDs.
  const spec = await readJson(join(dirname(sourcePath), "diagram-spec.json")).catch(() => null);
  if (spec?.version !== 1 || spec.id !== basename(sourcePath, ".excalidraw") || !Array.isArray(spec.components)) return scene;

  const generatedGroups = new Map();
  const entries = [...spec.components];
  while (entries.length) {
    const entry = entries.pop();
    if (entry?.kind === "group" && Array.isArray(entry.children)) entries.push(...entry.children);
    if (["tiled-tensor", "grid", "legend"].includes(entry?.kind)) {
      generatedGroups.set(`group-${entry.id}`, entry);
    }
  }

  const elements = scene.elements.map((element) => {
    const groups = element.groupIds ?? [];
    const retained = groups.filter((group) => !generatedGroups.has(group));
    if (retained.length === groups.length) return element;
    const tile = element.type === "rectangle" && element.backgroundColor === "transparent" &&
      groups.some((group) => {
        const entry = generatedGroups.get(group);
        return entry?.kind === "tiled-tensor" && element.id.startsWith(`${entry.id}-tile-border-`);
      });
    return { ...element, groupIds: retained, ...(tile && { backgroundColor: style.tileFill }) };
  });
  return { ...scene, elements };
}
