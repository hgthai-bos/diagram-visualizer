# Engineering Diagram Toolkit

Turn an English or Vietnamese request in Codex into an editable Excalidraw diagram. The toolkit runs on your computer, using your Codex sign-in. Each person clones the repository once. No team server or shared account is needed.

| SKETCH | TECHNICAL |
| --- | --- |
| ![Hand-drawn host, accelerator and DRAM](docs/images/sketch.png) | ![The same hardware in a formal block diagram](docs/images/technical.png) |
| Rounded outlines and hachure | Square blocks and solid fills |

Both views use [the same synthetic example](templates/team/host-device.json). The shared catalog maps component names to roles and colors. Solid arrows carry data, dashed arrows carry control signals, and dotted links mark dependencies or uncertainty. Changing profiles keeps the graph and element IDs. See the [visual standard](docs/VISUAL-STANDARD.md).

## ChatGPT Web pilot

The [private workspace guide](CHATGPT-WORKSPACE-GUIDE.md) covers an owner-only pilot on ChatGPT Sites. After an approved rollout, teammates will use a shared plugin link and their own ChatGPT sign-in. The native Excalidraw editor runs in their browser. No clone, runtime or desktop developer tool is required for that path.

The pilot uses synthetic examples and private per-account storage. See [security and verification](docs/WORKSPACE-SECURITY-AND-VALIDATION.md) for measured results and outstanding hosted checks. The installation steps below apply to the existing local Codex toolkit.

## Install once

Use a writable folder outside your project repositories. You need Git, Python 3.11 or newer, your own signed-in Codex client with MCP and skills support, and a local browser. The installer uses Node 24.24.0 with npm 11.21.3 or downloads a checksum-verified runtime into the clone. Initial setup needs access to nodejs.org and registry.npmjs.org.

| Platform | Browser | Status |
| --- | --- | --- |
| Windows x64, PowerShell 5.1 | Microsoft Edge | Tested locally |
| Linux x64 or ARM64, Bash | Google Chrome | Installer provided, runtime tests **NOT RUN** |

Clone the repository using your own GitHub account.

```sh
git clone https://github.com/hgthai-bos/diagram-visualizer.git
cd diagram-visualizer
```

**Windows** — run in PowerShell.

```powershell
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\scripts\install.ps1
```

**Linux** — run in Bash. Use an up-to-date Python with the tar extraction filters available in patched Python 3.11 and later.

```bash
bash scripts/install.sh
```

The installer downloads locked dependencies, builds the editor, verifies the local renderer, and registers one tool provider and the `engineering-diagrams` skill for your user. It preserves unrelated settings. The skill goes in `~/.agents/skills` by default. A separate `CODEX_HOME` uses its own `skills` folder. Each checkout stores its own diagrams and revisions under `output/`, optional architecture cache under `context/` and runtime under `.runtime/`. Keep the folder in place after setup.

## Try it

Restart Codex, open a new chat in any workspace and try one of these prompts.

- “Draw data moving from DRAM through DMA to L1 SRAM.”
- “Draw a TECHNICAL diagram of this model from its configuration.”
- “Vẽ luồng dữ liệu từ DRAM qua DMA đến bộ nhớ L1.”
- “Review my saved diagram, keep my layout and export SVG and PNG.”

Open the local editor link in the response. Select and drag a block, resize it with its handles, or double-click a label to edit. **Save** creates a numbered revision. **SVG** and **PNG** export the open canvas. Save before asking Codex to change a label or profile. Give it the original scene path so it can read the latest revision and preserve your edits.

| Mode | When to use it |
| --- | --- |
| FAST · default | Use supplied facts, templates or verified cache entries for an immediate preview |
| SOURCE | Inspect supplied Python, C++ and documentation with file and line references |
| TRACE | Plot recorded host, transfer and accelerator events with explicit uncertainty |
| REVIEW | Check a saved scene and apply targeted changes |
| STANDARD | Add focused verification and collision checks |
| DEEP | Include validation, SVG and high-resolution PNG for publication |

The browser and renderer use loopback. Codex still processes prompts through your configured model service. Use approved material. Static analysis is limited to supported constructs, and trace input must be normalized. Check inferred links before sharing.

## Verify, update or uninstall

From the repository root, append one argument to your installation command.

| Argument | Action |
| --- | --- |
| `doctor` | Check the installed skill, registration, six tools, browser and scene generation |
| `update` | After saving work and running `git pull --ff-only`, rebuild and refresh the installation |
| `uninstall` | Remove the managed skill and installer-created registration. Leave existing settings, diagrams and caches in place |

For example, verify the Windows installation with `powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\scripts\install.ps1 doctor` or verify the Linux installation with `bash scripts/install.sh doctor`. Restart Codex after changes. Save work and close the local editor before updating or removing the toolkit.

**Troubleshooting.** If the tool is missing, run `doctor` and start a fresh Codex chat. If browser detection fails, set `EXCALIDRAW_BROWSER` to an absolute Chromium-compatible executable before installation. Reopen expired links by asking Codex to open the original scene. A conflicting registration is left untouched.

[User guide](docs/USER-GUIDE.md) · [Troubleshooting](docs/TROUBLESHOOTING.md) · [Component catalog](docs/COMPONENT-CATALOG.md) · [Developer guide](docs/DEVELOPER-GUIDE.md) · [Dependencies and licenses](docs/DEPENDENCIES.md)
