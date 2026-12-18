# Engineering Diagram Toolkit for ChatGPT Web

**Pilot status, 17 December 2026** — The owner has approved a private pilot. The GitHub repository is public. Site endpoints, invitations, personal data and credentials stay private. The editor and seven MCP tools have local tests with synthetic examples. Team distribution requires separate approval. [Validation and open checks](docs/WORKSPACE-SECURITY-AND-VALIDATION.md) distinguish local evidence from hosted behavior.

## For teammates after rollout

Use a browser and your own ChatGPT workspace account. The maintainer supplies one approved plugin invitation. There is no local developer setup.

1. Sign in to the invited Business or Enterprise workspace. Open the shared plugin link and choose **Install**. Choose **Connect** if prompted. Use the same account for the private Site.
2. Open a new ChatGPT Web conversation, select or mention **Engineering Diagram Toolkit**, and describe the diagram in English or Vietnamese.
3. Open the returned editor link. The Site draws the saved specification with native Excalidraw shapes. Click a shape to move it, double-click text to edit, use the zoom buttons, and hold Space while dragging to pan. **Fit canvas** brings the diagram back into view.
4. Choose **Sketch** for handwriting and hachure or **Technical** for a formal schematic. Select **Save revision** before requesting further edits in ChatGPT. This first save makes native element IDs available to the assistant.
5. Choose **Export** for SVG, high-resolution PNG or editable Excalidraw. Alternatively, ask ChatGPT for a saved revision's export and open the returned link. Downloads go to your browser.
6. Use **My diagrams** to reopen a diagram. In **Revision history**, open an older version read-only. Open history again and choose **Restore as new revision** to copy it forward. The previous head remains in history.

Examples for a new chat

- “Engineering Diagram Toolkit, draw a SKETCH of data moving from DRAM through DMA into L1 SRAM.”
- “Engineering Diagram Toolkit, show a host CPU issuing a start command to a compute unit and a separate return data path. Use TECHNICAL.”
- “Vẽ sơ đồ truyền dữ liệu từ DRAM qua DMA đến L1. Dùng kiểu TECHNICAL.”
- “In my last saved diagram, rename the title to Buffer transfer and keep the positions I changed. Give me the editor link.”

A diagram link identifies a record. It never grants another person access to that record. Sharing the plugin lets each invitee create their own diagrams.

### Evidence and modes

**STANDARD** is the hosted default for supplied facts. Use **FAST** for quick sketches and simple layouts or **DEEP** for complex or publication-quality views. The separate local Codex workflow still defaults to FAST. The Skill translates general requests into v2 graphs using the existing catalog. The editor's **New diagram** form also accepts simple English or Vietnamese chains, such as `From DRAM through DMA to L1`. More complex views use structured graphs through the plugin.

For **SOURCE** or **TRACE**, start in **Authorize evidence** in the private editor. Use only files approved for this workspace. Remove secrets, choose the mode, enter the requested details, select the files and confirm authorization. Give ChatGPT the resulting evidence ID within 15 minutes. The ID is scoped to your account and mode. Files are processed by the Site. Derived labels, filenames, line references and runtime facts can be stored in revisions and returned in chat. Test the pilot with synthetic content only.

- SOURCE accepts simple C/C++ functions and includes, or plain text and Markdown headings, with a supplied revision. Use up to eight simple filenames and 32 KB total. No Python parsing, checkout, shell or repository access is available in the Site.
- TRACE accepts one JSON file with `runId`, `unit` and up to 80 events. Each event needs `id`, `label`, `lane`, `start` and `duration`. Lanes are `host`, `transfer` or `accelerator`. Use `after` for observed links and `inferredAfter` for inferred links. The timeline alone does not establish cause.

```json
{"runId":"demo","unit":"ms","events":[
  {"id":"init","label":"Prepare","lane":"host","start":0,"duration":1},
  {"id":"load","label":"Transfer","lane":"transfer","start":1,"duration":2,"after":["init"]}
]}
```

Choose a mode under **New diagram**. FAST tries up to three arrangements, STANDARD up to five and DEEP up to seven. A clean result can end the search early. Choose **Review layout** for the current canvas, or ask for REVIEW on the saved revision. Both preserve manual edits. Python analysis and personal caches stay local. The [layout rules](skills/engineering-diagrams/references/layout-quality.md) are packaged with the hosted Skill. See the [comparison procedure](workspace/quality/README.md).

### Common issues

| Symptom | Action |
| --- | --- |
| Plugin or tools missing | Check the workspace, plugin invitation, installation and connection. Open a new chat. Ask the owner to check that the Site was published with MCP enabled. |
| Editor requires access | Sign in using the invited account and ask the owner to check Site **Viewer** access separately from the plugin invitation. |
| Scene has no saved element IDs | Open the latest editor link and choose **Save revision**. Unsaved browser changes are invisible to MCP. |
| A newer revision exists | Export the unsaved scene as Excalidraw first. Open the latest version in another tab, compare, and apply the intended changes there. |
| File did not download | Open the pinned link in the signed-in browser and use **Export** directly. Check browser download permissions. |
| Input or export is too large | Split into smaller views. Remove linked content, embedded files and unsupported objects. See [bounds](docs/WORKSPACE-SECURITY-AND-VALIDATION.md#data-boundaries). |

## For the owner and workspace administrator

### Permission checklist

- [ ] Confirm the workspace supports private Sites and plugin sharing. Review the approved data classification, residency, visitor policy, retention, administrator access and current usage limits. Personal and Pro accounts cannot distribute a Site plugin through private teammate invitations.
- [ ] In workspace settings, confirm the owner may create and publish a **private** Site. Leave public publication, workspace-wide access and external viewers disabled for this project.
- [ ] Under **Permissions & roles**, confirm **Use plugins**, **Upload plugins** and **Create plugins with MCPs** for the creator. Check **Share plugins** for whoever will invite approved coworkers. Listing in the directory needs the separate **Publish plugins to workspace** permission and is outside this pilot.
- [ ] Confirm each teammate can use plugins, has an approved invitation and can view the private Site. No source repository, connected service, personal credential or separate API key is required.
- [ ] Require approval for the exact Site source snapshot and private publication. Obtain separate approval before changing access, activating connections or inviting users. Keep the GitHub repository and the private Sites source repository separate.

These checks follow [OpenAI's Site-hosted plugin guide](https://help.openai.com/en/articles/20001547-hosting-a-plugin-with-chatgpt-sites), [Sites administration](https://help.openai.com/en/articles/20001338-managing-chatgpt-sites-for-your-workspace) and [plugin permissions](https://help.openai.com/en/articles/20001256-plugins-in-chatgpt).

### Controlled rollout after approval

1. Recheck the registered Site, owner-only access and allowed source inventory. Run the local checks below. Verify that no private data appears in the public changes and that the private build includes the [required notices](docs/DEPENDENCIES.md#private-site-build). Use only the generated private Site source tree as input for the Sites source workflow. That workflow writes to a separate Git repository and requires explicit commit and push authorization.
2. After approval, have the **Site owner** publish privately with `capabilities: ["mcp"]` and D1 binding `DB`. Sites provisions its database and creates the associated plugin. Validate the actual Site URL, returned app identity and seven tools. Never point a public Worker, tunnel or a second plugin at this adapter.
3. Use the Site-created plugin. If it supports **Edit**, add the prepared `engineering-diagrams` Skill from `workspace/build/plugin/skills/engineering-diagrams/`, including its references, under **Plugins → Personal → Created by you**. Review and approve saving and publishing this change. If the plugin is source-managed, confirm its supported update path before proceeding. Skill attachment and survival across Site updates are launch checks. The [portable manifest](workspace/plugin/plugin.json) and `workspace/build/engineering-diagrams.zip` contain the Skill and presentation metadata only. They do not create the Site connection. See [OpenAI's plugin format](https://developers.openai.com/plugins/build/plugins) and [editing instructions](https://help.openai.com/en/articles/20001256-plugins-in-chatgpt).
4. Once connection is authorized, install or connect as the owner. Test a fresh ChatGPT Web chat with synthetic data. Verify both profiles, open and save an actual canvas, update a single label from chat, and download all formats. Stop if the browser and MCP resolve different user identities or the URL points away from the private Site.
5. After explicit approval for a second account, use **Plugins → Personal → Created by you → Share → Invite**. Grant that account **Viewer** access to the Site when prompted. Run the [two-account checks](docs/WORKSPACE-SECURITY-AND-VALIDATION.md#hosted-acceptance) before any broader invitation.
6. With approval for the exact team, repeat those invitations, copy the plugin share link and send it only to the invitees. Teammates complete their own installation and connection. Recheck access and the Skill after each approved Site update. Revoke both Site and plugin access when removing an invitee.

## For maintainers

[Compatibility and architecture](docs/WORKSPACE-SECURITY-AND-VALIDATION.md#compatibility-audit) describe the split between the Worker, D1 and browser. Keep the existing [visual standard](docs/VISUAL-STANDARD.md) authoritative. Regenerate the Skill package whenever the catalog changes.

### Reproduce the synthetic pilot

These commands are for a maintainer in the repository root with the [local prerequisites](README.md#install-once). Use Node 24.24.0, npm 11.21.3 and Edge on the tested Windows environment. Use `npm.cmd` in PowerShell where required. A working local installation already has the root packages. On a clean checkout run `npm ci` first.

```sh
npm run build
npm ci --prefix workspace
npm --prefix workspace run build
npm --prefix workspace run plugin
npm --prefix workspace test
npm test
python -B tests/installation.py
npm --prefix workspace run preview
```

Open the printed loopback URL. The preview has a fixed synthetic identity and a separate database in `workspace/.local/demo-db`. Never expose it on a network or use real data. Stop it with Ctrl+C. Tests use disposable databases. No command above activates the Site.

### Review a private build without uploading it

The owner's local `workspace/.openai/hosting.json` records the private Site identity. It stays out of GitHub. Other developers can use the tracked template for unregistered local builds. Only an owner with the existing manifest should run `npm --prefix workspace run source`. This writes a **new** allowlisted source directory in the OS temporary directory and prints its location. Review that directory, including its own `.openai/hosting.json`, before any transfer. Keep the manifest in the private Sites source tree.

In the generated directory, run `npm install --package-lock-only --offline --ignore-scripts --no-audit --no-fund` to prune unused local toolkit packages from the lock, then `npm ci --offline --ignore-scripts --no-audit --no-fund` and `npm run build`. The offline commands require the maintainer's npm cache. The Site uses `dist/server/index.js`, `dist/client` and `dist/.openai`. For external build checks, set `DIAGRAM_TEST_DIST` to the absolute built output directory while running `npm --prefix workspace test` from the original toolkit. Remove that temporary environment variable afterward.

Avoid importing the entire checkout into Sites. The local toolkit also contains developer-only files and may hold personal diagrams. The separate private source snapshot contains generated copies of shared modules for that build. Make changes in this repository and regenerate the snapshot. Append new migrations to `workspace/drizzle` and update both build allowlists. Never rewrite a migration already applied to a hosted database.
