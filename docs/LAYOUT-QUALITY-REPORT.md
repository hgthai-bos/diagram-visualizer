# Engineering Diagram Toolkit layout review

**18 December 2026 · Windows · feature/diagram-layout-quality · synthetic data**

The revised shared router produced all six fixtures in both visual profiles on both paths. The local and Site scenes had matching semantic graphs and native geometry in all 12 candidate pairs. Five baseline fixtures rendered in both profiles. The DMA fixture failed on both paths during caption placement. Production was left unchanged.

## What changed and where the paths diverged

The baseline local checkout was `7e3c8db7c7847ba1de0c046d1cfa20bf3679ead1` on `feature/chatgpt-workspace-integration`. The Site baseline used the v1 release in a loopback Worker fixture. All 388 files in its distribution matched the archived release byte for byte. The test used Edge 159 and the native Excalidraw SDK. No account data or production diagram records were used.

| Stage | Local baseline | Site v1 baseline | Candidate |
| --- | --- | --- | --- |
| Input | Toolkit accepts explicit specifications and authorized analysis | Worker checks ownership, v2 limits, modes and evidence grants | Site adds STANDARD and DEEP for supplied graphs. Evidence gates stay separate |
| Graph | Normalize, then compile immediately | Normalize, store revision zero, then compile in the editor | Same registry, normalization and bilingual relationship aliases |
| Geometry | Shared semantic layout and router | Same modules in the browser | Shared compilation, measurements for both fonts, ordering sweeps and port-aware routing |
| Validation | FAST structural checks, additional text checks in other modes | Initial compilation skipped full text checks | All semantic modes score planned and native geometry. STANDARD and DEEP also check text against actual native segments |
| Rendering | SDK in local browser | SDK in signed-in editor | Same native elements, with geometry review available for saved scenes and the current Site canvas |

The first implementation difference was the Site intake and storage boundary. After normalization, no coordinate or style divergence was observed in the ten successful baseline pairs. The first **shared visual failure** was the fixed sibling order in a layer. The old router compounded it by ignoring named pins, sending multiple edges down the same track and treating feedback like a forward connection. The long-label and control paths supplied additional pressure. This experiment cannot attribute differences in real ChatGPT prompts to a specific model or Skill.

The local candidate package includes the Site version of `engineering-diagrams` and the shared conventions, catalog, edge registry, layouts, tokens, profiles and layout instructions. Only the locally packaged Skill changed. Live attachment and model interpretation remain untested.

## Measurements

One FAST run per case and profile. Counts below apply **per pipeline**. They do not add the identical local and Site geometry twice. The matched sample has five graphs × two profiles. The failed baseline renders have no geometry and contribute no zero values.

| Matched sample | Before | Candidate |
| --- | ---: | ---: |
| Rendered across all attempts | 10 / 12 | 12 / 12 |
| Interior connector crossings | 10 | 0 |
| Edge pairs sharing a segment | 44 | 0 |
| Shared length, pairwise scene px | 2,844 | 0 |
| Crowding flags | 30 | 0 |
| Total bends | 112 | 96 |
| Total connector length, scene px | 19,768.2 | 17,508.8 |
| Node hits, overlapping components, clipped components | 0 | 0 |
| Label collisions, wrong bindings or endpoints, diagonal segments, excess bends | 0 | 0 |

All 12 candidate scenes per pipeline also passed the geometry checks including the newly rendered DMA case. The native signature covered IDs, types, text, binding targets, arrowheads, ports, coordinates, dimensions, points, paints, strokes, fills, corners and fonts. Across profiles the semantic comparison excluded appearance and geometry. The audit checked PNG headers and dimensions, self-contained vector SVGs, editable scene structure and text collisions. Each baseline failure has an editor screenshot. The gallery includes the successful native scenes, exports and saved editor screenshots.

### Visual inspection

The following counts apply to one profile. Both profiles had the same routing counts. The long-label case is wide and benefits from opening the full image.

| Fixture | Before | Candidate and trade-off |
| --- | --- | --- |
| Reversed RGB stages | 3 crossings and 5 shared pairs | Corresponding planes and gains align. Three distinguishable arrowheads reach the merge |
| Four-way fan-out and join | 10 shared pairs, 625 px of shared strokes | All four kernels have separate tracks and pins. The bend count stays at 16 |
| Completion and credits | 2 crossings and 3 shared pairs | Credits use the inner lane and the interrupt uses the outer lane. Routing length increases from 1,646.7 to 2,010.5 px |
| Five named hardware connections | Label `c` could not be placed | Five straight, labeled connections. The dashed configuration line uses a separate DMA pin |
| Two nested accelerator boundaries | 3 shared pairs | Each core has its own route to SRAM. The return runs outside both groups |
| Long labels and calibration input | 1 shared pair at the join | The dotted dependency stays below the main flow. Separation costs two additional bends |

### Latency

| Instrumented interval | Matched baseline median | Matched candidate median | All 12 candidate median |
| --- | ---: | ---: | ---: |
| Local parse through native compilation and validation | 68.35 ms | 31.85 ms | 30.90 ms |
| Site MCP create response on loopback | 28.35 ms | 14.25 ms | 14.25 ms |
| Site create request through editable canvas | 644.95 ms | 305.25 ms | 302.95 ms |

The Site total includes the MCP response, browser navigation, fonts and two animation frames after the canvas and save control became ready. The local interval starts with an already running SDK browser and excludes file writes and opening a separate editor. Exports and screenshots happen after timing. The two rows measure different endpoints. The first Site navigation took 2,939.5 ms before and 797.3 ms after. Tests ran sequentially with warm browser reuse within a run and variable machine load. The measurements are descriptive. They do not establish a causal speedup or estimate live ChatGPT latency.

A final FAST replay after adding the crossing retry reproduced all 24 gallery signatures. Under concurrent browser tests and build activity, the 12 candidate medians were 79.10 ms locally, 29.15 ms for Site creation and 1,305.75 ms to the Site editor. The additional `replay/results.json` records this run. Repeated isolated trials with fixed machine load are needed for performance comparisons.

## Engine decision

Keep the current engine. The benchmark used [ELK Layered](https://eclipse.dev/elk/reference/algorithms/org-eclipse-elk-layered.html) via elkjs 0.12.2 in an isolated development directory. It received the same six graphs, native box and caption measurements, directions, grouping and named pin identities. It selected node positions, compound bounds, labels and edge sections. We used orthogonal routing, layer sweeps, free anonymous ports, fixed-order named pins and model-order cycle breaking for flat graphs. The compound case used ELK's default cycle breaker because model order was rejected for this hierarchy. Explicit toolkit layer values informed model order. ELK was free to assign its own ranks.

| All six graphs × two profiles | Candidate | ELK.js |
| --- | ---: | ---: |
| Successful scenes | 12 | 12 |
| Crossings / shared pairs | 0 / 0 | 0 / 0 |
| Crowded arrowheads | 0 | 6 |
| Bends | 96 | 96 |
| Connector length, scene px | 18,628.4 | 26,705.4 |

ELK used fewer bends on the fan, nested and long-label graphs. It used ten bends for the named pins per profile and routed 43.4% more length overall. The median of six solver invocations was 84.59 ms. One solution was rendered in each profile. This excludes measurement, native compilation, browser startup and exports. A second run reproduced the same positions, paths, text and dimensions on all 12 ELK scenes. No ELK code was added to a runtime dependency list, Skill or Site distribution.

## Search, review and limits

Sibling subtrees stay intact. Explicit layer values win. Data and execution determine the main ranks ahead of commands and dependencies. Feedback stays out of rank assignment. Four alternating ordering sweeps evaluate crossings and span. Pins use stable slots, and feedback loops receive exterior lanes ordered by span. Routing penalizes path length, turns, intersections, shared ink and near-parallel lanes. Wider spacing, alternate sweep directions and alternate lanes provide fallback candidates.

The FAST, STANDARD and DEEP search budgets are 3, 5 and 7 arrangements per search. FAST and STANDARD can finish after a clean first candidate. DEEP compares at least two when available. A post-compilation geometry error can trigger another search over remaining variants. The best candidate retains its diagnostics. An impossible route or caption produces an explicit failure. When anonymous forward paths cross, a retry can take one link around the perimeter. A named hardware pin retains its assigned side. REVIEW only inspects saved elements or the current canvas. Switching styles or reopening a saved scene preserves manual positions.

Crossings count strict segment interiors. Shared length is summed per edge pair. Parallel runs closer than 8 px for more than 12 px, and heads closer than 20 px at a node, count as crowded. More than four bends flags an edge. Endpoints allow 3 px from the expected outline. These checks approximate axis-aligned semantic shapes and straight segment centerlines. They cannot guarantee clearance for every rough stroke, rotated hand edit, added freehand annotation, or arbitrary graph. The 40-item finding list is bounded. Counts remain available.

### Stress tests outside the matched sample

Both profiles of a two-source, two-bank crossbar started with one crossing. The second attempt used an exterior path and eliminated it in both left-to-right and top-to-bottom layouts. The detour trades a longer link for traceability. I inspected both orientations in the Site renderer.

For the nonplanar three-by-three case, DEEP reduced 13 initial routing flags to five remaining crossings after seven attempts. Neither profile had a node hit, binding error or label collision. The local and Site geometry matched in all six additional stress renders. These counts are excluded from the main comparison. The gallery links the stress specimens and the raw metrics record all attempts.

## Validation record

- **PASS** — 18 local Node tests, 4 installer tests and 10 workspace tests. Native browser movement, incremental edits, reload, restore as a new revision, profile change, bindings, tensor dimensions, tile borders, hardware colors and SVG, PNG and native downloads were exercised.
- **PASS** — The separate 48-file Site source selection installed offline and built 388 distribution files. All 10 workspace tests also passed against that distribution with no ELK dependency. The offline installer warned that the existing transitive package `sliced@1.0.1` is deprecated. No dependency upgrades were made.
- **PASS** — STANDARD on feedback and ports, DEEP on branches and nested groups. All eight additional profile pairs matched the local graph and geometry with zero findings. The DEEP runs compared two clean arrangements.
- **PASS** — Browser and MCP review left the saved revision unchanged. Synthetic owner separation, stale-write guards, explicit SOURCE and TRACE grants, expiry and English/Vietnamese normalization passed.
- **PASS** — Nine-file local Skill package verified against its source. The local editable DMA example matched the gallery geometry. Desktop and mobile gallery, eight view combinations, zoom and links were checked in Edge.
- **NOT RUN** — Publication, changes to the live plugin, live ChatGPT tool discovery, model-generated English/Vietnamese prompts, production network timing and independent real-account validation. The production Site, its permissions, the remote branch and workspace data were left unchanged.

The review archive contains `index.html`, `metrics.json`, this report, the original results and the synthetic assets. Extract it before opening the gallery. Retain the input files to repeat the comparison.
