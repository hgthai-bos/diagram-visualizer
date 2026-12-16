# Mode selection

- FAST uses supplied facts, approved templates, or locally verified cache entries matching identity, scope, abstraction, revisions and evidence digest. Withhold stale claims. Default to preview and spec, adding `formats: ["svg","png"]` only as requested.
- STANDARD keeps the legacy focused verification workflow. Check missing facts against authorized sources and inspect one preview. DEEP covers research and publication, with both exports and a validation report by default.
- SOURCE accepts `spec.source = {revision, files}` with a map of relative paths to small authorized text excerpts starting at line 1. Inspect the actual call sites, imports, entry points and contracts. Use [verification](verification.md) for limitations and manual evidence.
- TRACE accepts `spec.trace = {runId, unit, events}`. Each event has id, label, lane (host, transfer or accelerator), start and duration. Provide `after` only for recorded predecessors. Use `inferredAfter` for inferred ordering. Do not launch hardware or expensive jobs without specific authorization.
- REVIEW uses `validate_diagram` with `mode: "review"` and the original scene path. Check the findings against the intended revision, then use [editing](editing.md).

Keep versions and view boundaries explicit. Split dense diagrams into overview and detail views.
