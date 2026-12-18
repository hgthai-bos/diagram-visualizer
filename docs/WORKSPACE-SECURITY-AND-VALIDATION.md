# ChatGPT workspace pilot — security and validation

**Release scope on 17 December 2026** — Public integration source and an owner-only private pilot using synthetic data. The prepublication Site policy had a single owner on the allowlist and zero groups, editors or external viewers. Workspace administrators may retain platform access. Invitations, wider publication, access changes and a merge into the default branch are outside this release.

The integration branch is `feature/chatgpt-workspace-integration`, based on `842e3a572da3980b10569f5c5648a7b6f030c08c`. Private Site registration, source credentials, revision storage, local previews and development outputs stay outside the public Git inventory. This report records checks before publication. Store live pilot results and URLs privately.

## Compatibility audit

The existing engine is usable with a browser for native drawing and a Sites Worker for storage and validation. Deploying the local stdio process would require APIs absent from this hosting contract. The proof of concept has no always-on personal machine, developer runtime on teammates' computers or separately operated server.

| Area | Existing local implementation | Sites adaptation and evidence |
| --- | --- | --- |
| Transport | Codex launches a Node stdio MCP server. | A stateless Worker serves JSON-RPC over `POST /mcp`, including `server/discover`, `tools/list` and `tools/call`. It advertises the Sites integration's 2026-07-28 protocol and tools capability. Local discovery passed. |
| Schema and normalization | Zod, aliases, nested semantic graphs, evidence checks, SHA-256 IDs | The Worker imports the same [schema](../lib/spec.mjs) and [normalizer](../lib/semantic/normalize.mjs). The bundle uses `node:crypto` and `node:path` with `nodejs_compat`. The selected Cloudflare runtime passed locally. Verify the hosted compatibility settings during the pilot. |
| Visual system | [Catalog and design tokens](../lib/standard.mjs), [geometry](../templates/engineering-style.json), component, edge, layout and profile registries | The Worker and browser import the same definitions. The Skill packaging script copies the canonical references at build time. No standalone reusable pictogram registry was found in the tracked engine. Native shapes and compound components remain available. Private example-specific illustrations were excluded. |
| Layout and native scene | Browser font metrics, native compiler, element patching and routing | The browser calls the existing [layout](../lib/semantic-layout.mjs), [engine](../web/engine.mjs) and [SDK wrapper](../web/sdk.mjs). Tiling, profile changes and revision numbering were extracted into shared modules. Native ID and binding checks passed. |
| Rendering | Playwright and a local browser process generate files. | Native Excalidraw runs in a top-level private browser tab. Fonts, code and assets come from the Site. Browser downloads use the SDK's SVG, PNG and JSON code. The Worker has no subprocess, shell, browser launcher or local filesystem. |
| Revision persistence | Local files, lock handling and scene history | D1 stores owner-scoped immutable revisions. One SQL statement compares the current head and appends a successor. A stale save gives a conflict. Restore appends another row. SQL migrations are separate from request handling. |
| Source and execution | Local Python subprocess, C/C++ parser, trace adapter, optional architecture cache | The shared pure [source parser](../lib/adapters/source-core.mjs) and [trace parser](../lib/adapters/trace.mjs) process only selected browser inputs. Python stays in the local adapter. No remote checkout, cache, Python or subprocess is in the Site. |
| Authentication | Personal Codex configuration and loopback preview | Private Sites authenticates the visitor and gates MCP access. The Worker requires a Site-scoped identity, then applies its own per-record authorization. Local fixtures simulate identities. Hosted authentication remains unverified. |

[OpenAI's Site hosting guide](https://help.openai.com/en/articles/20001547-hosting-a-plugin-with-chatgpt-sites) makes the first owner publication a prerequisite for creating the actual plugin. The [MCP server](https://developers.openai.com/plugins/build/mcp-server) and [authentication](https://developers.openai.com/plugins/build/auth) guides describe general plugin integrations. The Site uses its managed identity boundary, with no additional OAuth client, API keys or third-party data source.

**Inline UI decision.** [OpenAI's MCP Apps UI guide](https://developers.openai.com/plugins/build/chatgpt-ui) supports sandboxed, bridged components through UI resources and `_meta.ui.resourceUri`. The Sites integration documents tool discovery and calls. It did not establish forwarding of UI resource operations or browser session continuity in that iframe. This pilot deliberately uses an authenticated editor link with framing disabled. Inline delivery is **NOT RUN**. Revisit only if the Site gateway supports those resources and the identity and download flows are verified.

**Platform constraints.** [OpenAI's Sites limits](https://help.openai.com/en/articles/20001339-creating-and-using-chatgpt-sites) specify up to 10 GB of database storage per Site. Hosting and building consume separate allowances. The project uses D1 and no object store. The selected runtime has a [128 MB isolate limit](https://developers.cloudflare.com/workers/platform/limits/). D1 has a [2,000,000-byte row limit](https://developers.cloudflare.com/d1/platform/limits/). The adapter reserves headroom by limiting each serialized document to 1,400,000 bytes. Heavy rendering and rasterization remain in the browser. Hosted CPU, request, usage and transfer behavior still need measurement.

## Tools and lifecycle

The [Zod contracts](../workspace/worker/inputs.mjs) generate the MCP input schemas. The [operation handlers](../workspace/worker/operations.mjs) use a single [owner-scoped store](../workspace/worker/store.mjs).

| Tool | Behavior |
| --- | --- |
| `generate_diagram` | Store a normalized FAST graph, or a graph from an approved SOURCE or TRACE grant. Return the editor URL immediately. |
| `get_diagram` | Read a selected or latest owned revision, original semantic graph, pending changes, up to 50 native summaries per page and recent history. |
| `update_diagram` | Apply a profile choice or queue a bounded set of text, position, lock and stroke-width edits by saved element ID. Requires the current revision. |
| `save_revision` | Checkpoint the stored state or copy a selected older revision forward. Unsaved browser changes require the editor's save button. |
| `export_diagram` | Return a private, revision-pinned SVG, PNG or Excalidraw download URL. The browser creates the bytes on opening. |
| `list_my_diagrams` | List up to 25 owned diagrams per page. |
| `get_visual_standard` | Return shared component, edge, layout, profile and color definitions and the editor entry point for consent. |

Generation saves a graph at version zero. The first visit compiles it with actual font metrics. **Save revision** persists the native scene. MCP patches are applied in the editor when opened and require a save before more element patches. A saved manual change overrides the original semantic presentation. The semantic spec is retained as provenance, so read the element summaries when reviewing edits. The editor preserves supported native elements, including their IDs and bindings. Browser preferences, viewport state and collaboration presence are outside revision data. There is no diagram sharing, coediting or automatic merge.

## Data boundaries

- **Identity.** Accept `oai-authenticated-user-id` only from the trusted private Sites dispatch path. Reject missing or ambiguous identities. Never expose a second public Worker origin or trust these headers on a generic public host. A Site identity alone does not prove workspace membership. Restrict the audience through [Sites access controls](https://help.openai.com/en/articles/20001338-managing-chatgpt-sites-for-your-workspace). Email and name are unused.
- **Ownership.** The caller supplies no owner identifier. Reads, latest-version comparisons, history, restores, exports, grants and pagination include the scoped owner. Random IDs and revision hashes identify records. They confer no authority. The backend never trusts the browser to authorize another user's data. Platform administrators and maintainers with underlying data access still need organizational controls.
- **Input.** Browser API writes require JSON, same-origin requests and a client marker. Cross-origin MCP browser requests are rejected. Tool arguments are strict. The adapter accepts up to 80 nodes, 120 relationships and a combined budget of 400 regions, grid cells or tiles. Native saves allow up to 1,600 elements, with no linked or embedded assets. MCP bodies are capped at 128,000 bytes and native requests at 1,500,000 bytes.
- **Evidence.** Browser confirmation is required. A user- and mode-bound grant is valid for 15 minutes. Raw source files and full trace uploads are processed in memory by the application. The derived graph can contain names, filenames, headings, timings and event IDs. Grant lookup checks expiry. Expired grant rows are removed on that owner's next authorization. Previous diagram revisions remain until an approved retention process removes them. Platform operational logs and chat history are governed separately.
- **Client.** The CSP limits connections to the same origin, disallows embedding the editor and blocks external scripts. Browser code, fonts and exports use the existing SDK with its fallback directed to the same origin. The tested edit and export path made no off-origin application requests. Native external links and embedded images are rejected on save. The local fixture is for synthetic data only.
- **Retention and capacity.** Every save stores a full snapshot. No automatic history deletion, per-user quota or evidence cleanup schedule is configured. Approve retention, deletion, recovery and usage controls before real content or broad adoption. SVG and PNG use the existing size checks. PNG targets 3× subject to the 6,000-pixel edge and 16-megapixel caps. Large scenes may require splitting.

## Validation results

Windows x64, Node 24.24.0, local Miniflare 4.20260730.0 with D1, headless Microsoft Edge 159.0.4402.55. Browser automation was used only in testing. The [reproduction steps](../CHATGPT-WORKSPACE-GUIDE.md#for-maintainers) are local and require no deployment.

| Check | Result | Evidence |
| --- | --- | --- |
| Existing toolkit Node regression tests | PASS | 15 of 15 |
| Existing installer lifecycle tests | PASS | 4 of 4 in disposable user homes |
| Site Worker, browser and migration build | PASS | 45-file isolated source tree, clean offline install, 388 output files, 21,334,944 bytes including a 182,087-byte Worker. |
| Distribution boundaries | PASS for tested inputs | The isolated build omitted the local MCP SDK, Playwright and Miniflare packages. Source allowlist contains three synthetic templates, no production repos, private scenes, company documents or personal caches. No external service configuration. |
| Local preview | PASS | Home page and authenticated listing returned HTTP 200. Restarting with the persistent demo database reopened the same synthetic record. |
| Dependency and distribution review | PASS for this pilot | Initial npm audits flagged 12 toolkit packages and 5 development packages. After patching, npm reported zero findings on the toolkit, workspace and isolated Site. [Distribution notices](DEPENDENCIES.md#private-site-build) cover 128 bundled package versions and eight font families. |
| Skill package | PASS locally | Eight files, 7,970-byte ZIP. Verified archive entries and their contents against the input files. The portable manifest carries no live app ID. |
| [Worker](../workspace/test/tools.test.mjs) and [browser](../workspace/test/browser.test.mjs) tests | PASS | Nine of nine against the isolated build. Seven Worker and two browser tests, including authenticated access to license notices. |
| Tool discovery and natural-language inputs | PASS locally | All seven tools listed. English and Vietnamese chain normalization matched each other and the local code. Three synthetic templates matched local normalization. General ChatGPT prompt interpretation is untested. |
| SKETCH and TECHNICAL parity | PASS on synthetic workload | All 21 native elements matched the local compiler on IDs, types, label content, binding targets, fonts, fills, stroke style and colors. Both browser screenshots were inspected. No claim of pixel equality for every input. |
| Native interaction and persistence | PASS locally | Zoom, middle-button pan, native keyboard movement, save, reload, MCP title change, profile change and history restore. Existing positions and IDs survived the edit. Concurrent writes yielded exactly one successor. |
| Exports | PASS locally | SVG paths, 2,033 × 1,674 PNG with valid signature, and Excalidraw JSON with the saved element IDs. Browser menu and a revision-pinned download were exercised. |
| Isolation and evidence | PASS with synthetic identities | Missing identity and wrong origin rejected. A second principal could not obtain, list, edit, restore, save or export the first principal's scene or use their grant. Browser-selected C++ and JSON produced saved editable scenes. Cross-mode and unconfirmed uploads rejected. Expiry timestamp checked. Waiting for real expiry was **NOT RUN**. |

### Local latency

One run against the isolated build used the same synthetic host and accelerator graph. Timings start before the MCP call and end after the editor has an interactive canvas, enabled controls, loaded fonts and two animation frames. Each total includes the MCP duration. The browser was already running. These single observations exclude model inference, account sign-in, user clicks, hosted network time and preview infrastructure startup.

| Navigation | MCP generation | Generation through editable canvas |
| --- | ---: | ---: |
| SKETCH in a fresh browser context | 64.5 ms | 1,411.2 ms |
| SKETCH repeated in the same context | 29.1 ms | 386.8 ms |
| TECHNICAL in the same context | 14.6 ms | 348.6 ms |

The first browser load dominated this sample. It includes asset loading and native initialization. Repeating with the same context reduced that cost. The observations do not establish hosted percentiles or a performance guarantee. The browser test writes the latest measurements and screenshots to ignored `workspace/build/` files.

### Hosted acceptance

| Live or out-of-scope check at prepublication review | Status |
| --- | --- |
| Private source push, hosted migration, publication and live editor URL | **NOT RUN** |
| Generated plugin, Skill attachment, tool discovery and connection in ChatGPT Web | **NOT RUN** |
| Free-form English and Vietnamese prompts routed by the live model | **NOT RUN** |
| Site and MCP identity continuity, second authorized account and real cross-account enforcement | **NOT RUN** |
| Private invitation, plugin installation, teammate connection and sharing | **NOT RUN** |
| Hosted editing, persistence after redeployment, downloads and end-to-end latency | **NOT RUN** |
| Inline MCP Apps UI, other browsers, mobile and other operating systems | **NOT RUN** |
| Hosted load, quota exhaustion, retention operations, external legal opinion and independent security assessment | **NOT RUN** |

For the two-account test, use separate signed-in browser profiles. Generate a synthetic diagram as A. Confirm it appears for A in both chat and the editor. Give B only an approved Site Viewer role and plugin access. B's list must be independent. Opening A's editor link, pinned download or revision and using A's evidence ID must reveal no data. A save attempted by B must leave A's head unchanged. Repeat with the roles reversed, check sign-out behavior, and verify that revocation blocks subsequent access. Record outcomes without logging credentials or content.

For the release review, check the actual workspace settings, the Sites-created plugin's editing capabilities, database growth and retention, and the [dependency and font notices](DEPENDENCIES.md). The deployment must remain private. See the [owner checklist](../CHATGPT-WORKSPACE-GUIDE.md#permission-checklist).
