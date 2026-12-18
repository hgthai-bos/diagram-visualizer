export const active = scene => new Map(scene.elements.filter(e => !e.isDeleted).map(e => [e.id,e]));
export const profileOf = scene => scene.elements.find(e => e.customData?.engineeringProfile)?.customData.engineeringProfile ?? "SKETCH";
export const properties = ["roughness","roundness","fillStyle","fontFamily","lineHeight"];

// Only compare the JSON-valued styling properties. Both local and hosted
// editors pass the original layout and patch the current, manually edited scene.
export async function applyProfile(original, layout, profile, api, isDeepStrictEqual) {
  const before = active(await api.compile(layout.elements, profileOf(original)));
  const target = active(await api.compile(layout.elements, profile));
  const changes = [], preserved = [];
  for (const [id,e] of active(original)) {
    const ref = before.get(id), next = target.get(id);
    if (!ref || e.type !== ref.type || e.locked) {preserved.push(id); continue;}
    const set = {};
    for (const k of properties) {
      if (isDeepStrictEqual(e[k] ?? null,ref[k] ?? null)) {
        if (!isDeepStrictEqual(e[k], next[k])) set[k] = next[k] ?? null;
      } else preserved.push(id+"."+k);
    }
    if (e.type === "text" && !e.containerId && set.fontFamily !== undefined) {
      // The SDK recenters text while measuring. Retain explicitly positioned user labels.
      if (e.x !== ref.x) set.x = e.x;
      if (e.y !== ref.y) set.y = e.y;
    }
    if (next.customData?.engineeringProfile) set.customData = {...e.customData,engineeringProfile:profile};
    if (Object.keys(set).length) changes.push({id,set});
  }
  const elements = await api.patch(original.elements,changes);
  const scene = {...original,elements};
  return { scene, preserved };
}
