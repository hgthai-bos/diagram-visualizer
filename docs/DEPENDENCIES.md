# Third-party dependencies

The Git tree contains original toolkit source, a lockfile and synthetic examples. Each checkout obtains npm packages and, when needed, a portable Node runtime directly from upstream. Git excludes the compiled browser editor, downloaded runtimes, bundled fonts and dependency trees. The private Site has a separate browser build. The README illustrations are raster renderings of the synthetic host/device template.

## Pinned inputs

| Input | Version | Upstream license |
| --- | --- | --- |
| @excalidraw/excalidraw | 0.18.1 | MIT |
| @modelcontextprotocol/sdk | 1.32.2 | MIT |
| playwright-core | 1.66.0 | Apache-2.0 |
| react and react-dom | 18.3.1 | MIT |
| zod | 4.6.7 | MIT |
| vite, build only | 8.4.3 | MIT |

See [package.json](../package.json) and [package-lock.json](../package-lock.json). The lockfile has 380 package entries excluding the project, including optional platform binaries. Each has a registry URL and integrity hash. Windows installs a subset. Two entries omit the SPDX field. The shipped `fuzzy@0.1.3/LICENSE-MIT` and `khroma@2.1.0/license` both contain MIT terms.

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

## Private Site build

The owner-only pilot distributes application code and eight SDK font families through the private Site. The public branch contains source, lockfiles, synthetic specifications and [supplemental license notices](../workspace/SUPPLEMENTAL-NOTICES.txt). Generated editor bundles, the private Site identity, local users and the Skill ZIP stay out of the public changes.

### Review on 17 December 2026

- Checked 380 root and 57 [workspace](../workspace/package-lock.json) dependency entries, including platform variants. Both locks use npm registry URLs and SHA-512 integrity. The private source build uses its own pruned lock. The top-level SDK stays at 0.18.1. Root overrides pick patched lodash-es, KaTeX and Nano ID versions. The [workspace manifest](../workspace/package.json) pins the emulator and ZIP tool, with patched Sharp, Undici and ws overrides. Recheck overrides when upgrading upstream packages.
- Ran [npm audit](https://docs.npmjs.com/cli/v11/commands/npm-audit) against each of the two locks and the isolated private installation. Final results were zero reported vulnerabilities. This check covers the registry's known advisories. It cannot certify that every code path is safe.
- Miniflare, workerd, Sharp and its LGPL libvips packages serve only the local development and test environment. The Site source excludes those tools and the Git change includes no copies of those binaries. Lightning CSS is a build dependency. Its MPL-covered binaries are absent from the deployed browser assets.
- Vite recorded 128 unique bundled package versions across the Worker and client. The [notice generator](../workspace/notices.mjs) assembles licenses from those exact packages, supplements missing texts, retains the es-toolkit NOTICE and Pako zlib terms, and fails the build on an unreviewed license. DOMPurify is used under its Apache-2.0 option. The FastDom license comes from its shipped README. Supplemental notices cover [Excalidraw](https://github.com/excalidraw/excalidraw/blob/v0.18.1/LICENSE), [Radix](https://github.com/radix-ui/primitives/blob/main/LICENSE), HarfBuzz, Unicode, WOFF2 and Brotli. The same-origin fallback and omitted font registration are disclosed.
- Read the WOFF2 naming records and checked [upstream font declarations](https://github.com/excalidraw/excalidraw/tree/v0.18.1/packages/excalidraw/fonts). Assistant, [Cascadia Code](https://github.com/microsoft/cascadia-code/blob/main/LICENSE), Excalifont, Lilita One, Nunito, Virgil and Xiaolai SC use the SIL Open Font License 1.1. Comic Shanns carries MIT terms. Original font bytes and names are retained. The older Liberation Sans asset had ambiguous metadata and is excluded from the Site, including its SDK registration.
- Use **Third-party notices** in the editor to read the build's authenticated `/third-party-notices.txt`. Preserve the notices when distributing the bundle. Review [OFL guidance](https://openfontlicense.org/ofl-faq/) before distributing extracted fonts or modifying font files.

Rebuild and recheck these inventories whenever dependencies or bundled assets change. The review applies to this build and delivery method.
