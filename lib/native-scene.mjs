export const nativeTypes = new Set(["rectangle", "ellipse", "diamond", "line", "arrow", "text", "freedraw", "frame"]);

export function asScene(data) {
  if (data?.type !== "excalidraw" || data.version !== 2 || !Array.isArray(data.elements)) {
    throw new Error("Choose an Excalidraw v2 scene.");
  }
  if (Object.keys(data.files ?? {}).length || data.elements.some((element) => !nativeTypes.has(element?.type))) {
    throw new Error("Choose a scene that uses native editable shapes and text.");
  }
  const ids = new Set();
  for (const { id, x, y, width, height, angle } of data.elements) {
    if (typeof id !== "string" || !id || ids.has(id)) throw new Error("Missing or duplicate native element ID.");
    if (![x, y, width, height, angle].every(Number.isFinite) || width < 0 || height < 0) {
      throw new Error(`Invalid geometry for ${id}.`);
    }
    ids.add(id);
  }
  return data;
}
