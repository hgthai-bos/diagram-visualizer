---
name: engineering-diagrams
description: Draw, inspect, edit and export engineering diagrams locally with Excalidraw. Use for architecture, model diagrams, tensors, memory, hardware, code dependencies, control/data flow and execution traces. Vẽ, kiểm tra và chỉnh sửa sơ đồ kiến trúc, mô hình, phần cứng, bộ nhớ, luồng dữ liệu và dấu vết thực thi.
---

# Engineering diagrams

Respond in the user's language. Infer the requested view from the subject. For “Draw the architecture of this model” or “Vẽ kiến trúc mô hình này”, choose `model-architecture`, identify the model and revision from the provided context, then use the supplied facts. Ask only for missing scope that cannot be resolved locally. Keep different abstraction levels separate.

1. Use local `engineering_visualization` by default. Honor explicit formats. Select mode independently from profile. Default to `fast` and `SKETCH`. Choose `TECHNICAL` for formal block schematics or explicit requests. See [modes](references/modes.md) for SOURCE, TRACE, REVIEW, STANDARD and DEEP.
2. Build a small v2 graph per [conventions](references/conventions.md) and [layout rules](references/layout-quality.md). Read [roles](references/components.json), [edges](references/edges.json) and [layouts](references/layouts.json) as needed. Use the catalog type and default label for aliases. Preserve meaningful instance labels. Omit coordinates and colors. Keep scope, evidence, dimensions and uncertainty explicit.
3. Call `generate_diagram` with `spec`, `profile`, `mode` and a fresh lowercase hyphenated `outputName`. If MCP is unavailable, use the installed toolkit CLI. Store diagrams and dependencies only in the toolkit. Do all rendering and editing locally.
4. Return the clickable `editorUrl` as soon as available, native scene and spec paths, absolute `previewCommand`, any requested exports, evidence gaps and failures. Inspect the local result for STANDARD, SOURCE, TRACE, REVIEW and DEEP. Verify units, labels, port directions and overlaps. Never claim visual inspection from structural validation alone.
5. For edits, saves and exports follow [revision safety](references/editing.md). See [examples and checks](references/examples.md). Never send diagrams to external renderers.
