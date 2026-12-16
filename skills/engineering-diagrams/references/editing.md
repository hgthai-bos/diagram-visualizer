# Revision-safe editing

Use the original `output`-relative scene path throughout. Reopen with `open_preview`. Save unsaved canvas edits in the browser first. Save creates a numbered snapshot. SVG and PNG in the editor export the current canvas.

Call `read_scene`, then `patch_scene` with that `revision` and targeted `changes: [{id, set: {text}}]`. Keep IDs, layout, bindings and unrelated edits. For a profile change pass `profile` alone with scene and revision. Report preserved overrides and inspect collisions. Reload after a patch. On a conflict read again and reconcile manually. Never discard work by regenerating into an existing output. Use `export_diagram` with the original path and a fresh outputName after approval. Include the approved revision to prevent a concurrent save from changing the export. Return currentPath, preview link and exports.
