# Reproducing the layout comparison

The [technical report](../../docs/LAYOUT-QUALITY-REPORT.md) records the reviewed run. This directory contains six synthetic v2 fixtures and developer checks. Nothing here is part of the Site allowlist. Keep every benchmark on loopback.

## Preparation

Install the locked repository and workspace dependencies in two separate local source trees. Use the baseline commit recorded in the report for one and the layout candidate for the other. From each root run the following in a development shell with Node and the supported local browser available.

```sh
npm ci
npm --prefix workspace ci
npm run build
npm --prefix workspace run build
```

If your shell restricts PowerShell scripts, use `npm.cmd` on Windows. The harness uses Edge on Windows and Chrome elsewhere. Set `EXCALIDRAW_BROWSER` to an installed Chromium executable to override that selection. Each render run creates a new folder. Use a fresh review tree or a new run name to preserve existing captures.

## Baseline

Copy `cases.mjs` and `render.mjs` from this directory into the baseline's `workspace/quality` folder. That checkout uses the legacy compiler. In the baseline `workspace` directory run the following.

```sh
node quality/render.mjs before fast all
```

For an exact release replay, point `DIAGRAM_TEST_DIST` at an already verified local Site distribution for this command only. Without the override the Worker uses the baseline workspace build. Keep its release identity in the report. An override changes only the Site distribution. Always run the local baseline inside its own checkout. Copy the newly generated `workspace/build/layout/before` folder into the same relative location in the candidate tree. Clear the override before running the candidate.

## Candidate

Run from the candidate `workspace` directory. The ELK benchmark is optional for the toolkit and required for the three-way gallery. The pinned install goes into an ignored directory. The toolkit ships without it.

```sh
node quality/render.mjs after fast all
node quality/render.mjs standard standard ports,feedback
node quality/render.mjs deep deep nested,branches
node quality/render.mjs stress deep stress
node quality/render.mjs replay fast all
npm install --prefix .local/elk-layout-0.12.2 --ignore-scripts --no-save --no-package-lock --no-audit --no-fund elkjs@0.12.2
node quality/elk.mjs elk-final
node quality/audit.mjs
node quality/contact.mjs after site SKETCH
node quality/contact.mjs after local TECHNICAL
node plugin-package.mjs --layout-candidate
```

The harness measures local compile and Site editor readiness separately. It records the normalized graph comparison, saves a revision and captures the actual Web editor. `audit.mjs` checks matching specs, validates native geometry and extracts per-run measurements. A failed baseline has an error screenshot and no invented metrics. The inspection sheet supports the run name, `site`, `local` or `elk`, and the profile. Inspect both profiles visually before interpreting the totals.

For a new run, document the results in `build/layout/REPORT.md`. For a reproduction of the reviewed results, start with the report in `docs` and update all measurements and limitations. The following command creates and checks an offline gallery plus an archive of its listed synthetic data. No Skill, Site settings or runtime dependencies are in the archive.

```sh
node quality/gallery.mjs --zip
```

Open `build/layout/index.html` locally. Switch between Site and local renderers, compare the baseline or ELK against the candidate and select a render to zoom. Each successful case links to the editable scene, SVG and PNG. Site views include a screenshot of the editor. The separate local candidate Skill archive is `build/layout/candidate/engineering-diagrams.zip`.

## Regression commands

Run from the repository root after building both packages.

```sh
npm test
python -B tests/installation.py
npm --prefix workspace test
```

The browser tests use synthetic identities and isolated storage. The [workspace guide](../../CHATGPT-WORKSPACE-GUIDE.md) describes the optional standalone build. A local run neither installs a live plugin nor changes any Site permissions.
