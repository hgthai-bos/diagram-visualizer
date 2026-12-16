# Engineering Visual Standard

The [machine-readable tokens](../skills/engineering-diagrams/references/design-tokens.json) carry the standard version and the sole diagram palette. [Roles](../skills/engineering-diagrams/references/components.json), [connectors](../skills/engineering-diagrams/references/edges.json), [profiles](../skills/engineering-diagrams/references/profiles.json) and [layouts](../skills/engineering-diagrams/references/layouts.json) refer to semantic names. The geometry template owns sizes and export limits.

## Read a diagram

- Host blocks share a neutral role. Memory tiers have distinct roles. SRAM variants have distinct labels. Compute, orchestration, transfer, interface, tensor and weight roles use separate pastels. Error and active states change the outline. Mark unknown and inferred facts in text and with dotted boundaries or routes.
- SKETCH uses Excalifont, rough outlines, rounded shapes and hachure. Preserve hand-drawn dimensions, dashed tile boundaries, layered padding and the white canvas.
- TECHNICAL uses Nunito, crisp square blocks, solid fills, aligned nested subsystems and orthogonal paths. Padding remains cross-hatched. A dashed perimeter denotes a subsystem. Data transfers across boundaries require labels where direction or payload is ambiguous.
- Both profiles use one semantic graph and stable native IDs. Keep numeric units visible. Tile rows and columns round up independently. Bottom padding spans the full physical width and the right band covers valid rows only. A memory map uses half-open byte ranges with schematic heights. A timeline uses a common time scale for start and duration.
- Use directed payload arrows for data, labeled directed arrows for execution, dashed arrows for control or labeled synchronization, dotted arrows for dependencies and unresolved links, and thin undirected lines for physical topology. A double arrow requires evidence for both directions. An annotation has no arrowhead. Distinguish legacy feedback from new control links.

## Quality gate

Inspect both native and exported views. Verify arithmetic, containment, arrow direction, text fit, connector clearance and adequate contrast at normal zoom. A color alone must never carry the sole indication of uncertainty. Keep meaningful instance names and preserve ports in the graph. Break large systems into a linked overview and scoped details before labels become unreadable.
