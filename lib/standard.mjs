import geometry from "../templates/engineering-style.json" with { type: "json" };
import tokens from "../skills/engineering-diagrams/references/design-tokens.json" with { type: "json" };
import library from "../skills/engineering-diagrams/references/components.json" with { type: "json" };
import profiles from "../skills/engineering-diagrams/references/profiles.json" with { type: "json" };
import edges from "../skills/engineering-diagrams/references/edges.json" with { type: "json" };
import layouts from "../skills/engineering-diagrams/references/layouts.json" with { type: "json" };

export { tokens, library, profiles, edges, layouts };
const { colors, legacy, states } = tokens;
const palette = { ...colors, ...Object.fromEntries(Object.entries(legacy).map(([key, role]) => [key, colors[role]])) };
for (const [name, entry] of Object.entries(library)) {
  if (!Object.hasOwn(colors, entry.semantic)) throw new Error("No token for " + name);
}
export default {
  ...geometry, ...profiles.SKETCH, palette, canvas: colors.canvas, stroke: colors.ink,
  paddingHatch: colors.paddingHatch, paddingFill: states.padding.pattern, tileFill: colors.tileFill,
  validOutline: colors.highlight,
};
