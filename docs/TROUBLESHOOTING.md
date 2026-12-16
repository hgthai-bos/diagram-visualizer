# Troubleshooting

| Observation | Check and action |
| --- | --- |
| Codex cannot find the skill | Run doctor from the release root. Confirm one user skill and one matching MCP server. Restart Codex in a fresh thread. Inspect local overrides. |
| Another server is already registered | Inspect the existing entry before doing anything. Keep its original root for in-place migration or explicitly reconcile the conflicting registration. The installer will not take ownership of an unrelated server. |
| Wrong Node or npm | Match the files at the root. On Windows use the portable bootstrap. Keep the npm cache local to the user. |
| Browser launch fails | Use installed Edge on Windows or Chrome elsewhere, or set EXCALIDRAW_BROWSER to a compatible executable visible to the MCP process. Restart clients after changing environment settings. |
| Blank preview or expired URL | Save active work first. Stop the editor before rebuilding. Reopen the original scene via open_preview. Each checkout remembers the loopback port assigned by the operating system. Set EXCALIDRAW_EDITOR_PORT consistently only if you need a fixed port. |
| A newer revision is saved | Reload or read the latest saved scene, compare edits, and apply only the intended changes with the current revision. |
| Label or routing error | Shorten descriptive text without removing units, reverse layout direction, split a hierarchy, or provide explicit layer ranks. Inspect the editor after manual text or font changes. |
| Missing source or trace facts | Verify paths, line numbers, revision, file digest, run identity and timestamps. Keep unresolved relationships dotted and labeled. A static reference does not establish execution. |
| Installer detects a changed skill | Back up and reconcile the local changes. Never remove the user copy just to force an upgrade. |

Run the installer with the doctor argument from the registered checkout. A successful check verifies local rendering without sending a model request.
