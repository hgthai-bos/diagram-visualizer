# Developer guide

## Data path

1. `scripts/mcp-server.mjs` and CLI commands enter `lib/artifacts.mjs`. The SDK server retains six tools. Inputs remain compatible with v1 geometry and legacy v2 graphs.
2. `lib/adapters` reads explicit text and trace envelopes. Python uses an isolated AST parser. The C++ adapter recognizes simple declarations and calls. Runtime fixtures require a run ID. Both adapters record a content hash. No analyzed code runs.
3. `lib/semantic/normalize.mjs` resolves aliases, stable IDs, parents, ports, order and evidence. `lib/spec.mjs` owns the Zod schemas. Run `node scripts/schema.mjs` for the canonical JSON Schema. The shorthand and adapters precede that schema. Reference integrity, evidence and numeric invariants require `parseSpec`.
4. `lib/standard.mjs` resolves tokens for both Node and the browser. `lib/semantic-layout.mjs` uses measured labels, ranked layers, explicit grid or memory order and proportional timeline tracks. `lib/orthogonal-routing.mjs` routes paths. `lib/layout.mjs` emits native skeletons and exact tiling.
5. `lib/browser.mjs` serializes rendering through the reusable browser. `web/engine.mjs` preserves native IDs and fonts. `web/sdk.mjs` exports the current scene. `web/editor.jsx` hosts native editing. `lib/validate.mjs` checks native geometry and collisions. FAST defers expensive collision and export work.
6. `lib/editor-client.mjs` discovers the loopback editor. `lib/preview-server.mjs` serves scenes, `lib/scenes.mjs` manages immutable numbered revisions and `lib/review.mjs` compares or restyles by ID. Restyle changes compatible profile properties only. Saved manual labels, layout, colors, custom shapes, locks and bindings take precedence. Sidecar-less scenes support structural review and targeted patches.

## Extend and test

Run `node scripts/build-editor.mjs` after Web or shared standard changes. Stop a running Team editor after saving before rebuilding. Run `node --test --test-concurrency=1 tests/*.test.mjs` and `python tests/installation.py -v`. Set `DIAGRAM_PYTHON` to an absolute Python 3 interpreter if needed. Use `node scripts/gallery.mjs --adapters` and inspect both profiles.

Run `node scripts/benchmark-performance.mjs after .runtime/run.jsonl 3` with a fresh filename. Set `DIAGRAM_BENCHMARK_INPUTS` to a local JSON map of workload names to toolkit-relative specs for controlled comparisons. Cold uses a fresh MCP and engine. Warm reuses them with a fresh editor page. Compare equal input hashes, browser versions, scopes and run conditions. Record generation, interactive load, exports and total request separately. For full requests, use fresh Codex threads and time from prompt submission to an interactive canvas and to completed turn. Treat differences in reasoning, retries and spec size as confounders.

Keep private inputs and results in ignored folders. Before sharing, review the staged diff and the dependency notes. A clone of the tracked tree is the distribution. Use the [README](../README.md) for setup, verification and removal.
