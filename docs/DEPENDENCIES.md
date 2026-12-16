# Third-party dependencies

The Git tree contains original toolkit source, a lockfile and synthetic examples. Each checkout obtains npm packages and, when needed, a portable Node runtime directly from upstream. The compiled browser editor, downloaded runtimes, bundled fonts and dependency trees stay local. The README illustrations are raster renderings of the synthetic host/device template.

## Pinned inputs

| Input | Version | Upstream license |
| --- | --- | --- |
| @excalidraw/excalidraw | 0.18.1 | MIT |
| @modelcontextprotocol/sdk | 1.32.2 | MIT |
| playwright-core | 1.66.0 | Apache-2.0 |
| react and react-dom | 18.3.1 | MIT |
| zod | 4.6.7 | MIT |
| vite, build only | 8.4.3 | MIT |

See [package.json](../package.json) and [package-lock.json](../package-lock.json). The lockfile has 381 package entries excluding the project, including optional platform binaries. Each has a registry URL and integrity hash. Windows installs a subset. Two entries omit the SPDX field. The shipped `fuzzy@0.1.3/LICENSE-MIT` and `khroma@2.1.0/license` both contain MIT terms.

Node and npm are pinned by [.node-version](../.node-version) and the package manager field. The installer checks the official [Node archive digests](https://nodejs.org/dist/v24.24.0/SHASUMS256.txt). Python, Codex, Git and the browser are separate prerequisites. The toolkit neither provisions Codex accounts nor distributes their software or authentication data.

## What to share

Share the reviewed source through Git. Before redistributing a prebuilt editor, installed dependencies, a Node runtime, or raw fonts separately, review the exact artifacts and their accompanying license files. In particular, apply these checks.

- Preserve copyright and permission notices for [MIT](https://opensource.org/license/mit) and [ISC](https://opensource.org/license/isc) code. Preserve applicable conditions and disclaimers for [BSD](https://opensource.org/license/bsd-3-clause) variants. Respect non-endorsement terms.
- For [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0), include the license, retain applicable notices, identify modified files and reproduce required NOTICE content. DOMPurify offers a choice of Apache-2.0 or MPL-2.0.
- Lightning CSS and its platform packages declare MPL-2.0. For external distribution of covered binaries, provide access to corresponding covered source, including modifications, and explain where to obtain it under the [MPL](https://www.mozilla.org/en-US/MPL/2.0/FAQ/).
- Pako declares MIT and [zlib](https://www.zlib.net/zlib_license.html). Retain both notices and identify altered source. The remaining declarations include 0BSD, CC0 and Unlicense.
- The local SDK supplies fonts. [Excalifont](https://github.com/excalidraw/excalidraw/blob/master/packages/excalidraw/fonts/Excalifont/index.ts) uses the SIL Open Font License. [OFL guidance](https://openfontlicense.org/ofl-faq/) distinguishes graphics from the fonts themselves. SVG exports can embed font data. Check each font's terms before redistributing font files or embedded assets.
- If distributing the runtime separately, retain the Node distribution's complete LICENSE and bundled notices, including those for npm and its dependencies.

The dependency licenses do not select a license for this project's own code. The owner controls access and any grant of redistribution rights. Recheck these notes when changing the lockfile or distributing more than source.
