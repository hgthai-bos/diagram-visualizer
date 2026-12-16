# User guide

## Choose the view

Describe what you know, which revision you mean and the level of detail. A short request is enough when the active project identifies the subject. Use one view per question. The [layout policies](../skills/engineering-diagrams/references/layouts.json) cover hardware, chip, core, memory hierarchy, address map, tensor tiling, data and control flow, stack, model, dependencies, calls and timing. The skill chooses a family. A missing family on a scoped graph defaults to data flow.

| Need | Workflow |
| --- | --- |
| Ordinary editable drawing | FAST uses supplied facts or verified local context, deterministic layout and structural validation |
| Focused verification | STANDARD adds collision checks and a visual review |
| Publication | DEEP adds a report and both exports by default |
| Static call sites, includes or imports | SOURCE uses supplied file text with paths and revision |
| Observed time intervals | TRACE uses explicit run identity and observed events |
| Inspect and revise a saved diagram | REVIEW compares the latest revision with its sidecar or a supplied specification |

SKETCH is the default profile. Ask for TECHNICAL to get solid rectangular blocks and a sans-serif font. Profiles apply independently of mode. Generated nodes use registered colors. Uncertainty and error states have separate visual cues.

## Run locally

```text
node scripts/generate-diagram.mjs templates/team/host-device.json output/first-view --profile TECHNICAL --mode deep
node scripts/generate-diagram.mjs fixtures/source.json output/source-view --mode source
node scripts/generate-diagram.mjs fixtures/trace.json output/run-view --mode trace --format svg
node scripts/render-diagram.mjs output/first-view/host-device.excalidraw
node scripts/validate-diagram.mjs output/first-view/host-device.excalidraw output/first-view/diagram-spec.json
node scripts/export-diagram.mjs output/first-view/host-device.excalidraw output/approved-export
```

The first command returns a clickable URL and absolute reopen command. Use fresh directory names. The scene and canonical spec are written before exports. The editor's Save button creates a numbered revision. Canvas SVG and PNG use the open canvas. CLI validation reads the specified file. Managed export reads the latest saved revision. SVG embeds fonts. PNG uses up to 3× scaling within the raster limits. Split a view that exceeds the export bounds.

## MCP contract

| Tool | Inputs and result |
| --- | --- |
| `generate_diagram` | `spec`, optional `outputName`, lowercase `mode`, uppercase `profile`, `formats`. Returns files, counts, timings, editorUrl and previewCommand. Inspect previewError or exportError. |
| `open_preview` | Original `scene` relative to output. Returns the latest link and revision information. |
| `read_scene` | Same `scene`. Filter by `elementIds` or use offset and limit. Read revision and currentPath. |
| `patch_scene` | Original `scene` and `revision`. Send either `changes` with native ID and set fields, or `profile`. A stale write fails. |
| `validate_diagram` | Scene, spec, or both. Use `mode: "review"` with a scene for findings, evidence and assumptions. |
| `export_diagram` | Original scene, new outputName, optional formats. Supply the approved revision to reject a newer save. Returns exportedRevision, copied scene, requested files and report. |

Review own edits before approval. If the browser has unsaved work, save first. Moving a bound shape or arrow belongs in the native editor. Text, appearance and independent positions can be patched by ID. Reload after patching. The original sidecar stays immutable. Review intentionally reports differences from it, including deliberate edits. Provide updated facts for a new comparison. Reopening the original location is essential for revision discovery.

## Evidence and live data

[Source fixture](../fixtures/source.json) and [trace fixture](../fixtures/trace.json) show the precise accepted inputs. Supply only authorized, bounded text. Use project-relative source paths and actual line origins. Include the revision. SOURCE statically identifies direct references and marks unresolved or inferred calls. Review documentation and data contracts before recording typed edges. TRACE accepts aligned timestamps in ns, us, ms or s. `after` means observed precedence. `inferredAfter` means a hypothesis. There is no device execution path.

Use `node scripts/architecture-context.mjs` to list locally curated topics. To request a topic add its name followed by `--revision name=value` for each source. For a mutable checkout set `mutable: true` and `contentHash` in its source record and supply `--digest name=sha256` from the current files. Missing or different hashes withhold the claims. Compare scope, abstraction and content identity to the current working tree, including dirty files. The helper withholds facts if a pin or the evidence digest differs. No private cache ships in this distribution.
