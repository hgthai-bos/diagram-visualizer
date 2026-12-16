import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { architectureContext } from "../lib/architecture-context.mjs";
import { withEngine } from "../lib/browser.mjs";
import { getSupportedFills, readJson, root } from "../lib/project.mjs";
import { layoutSemantic } from "../lib/semantic-layout.mjs";
import { parseSpec } from "../lib/spec.mjs";
import { validateScene } from "../lib/validate.mjs";

test("semantic layout deterministically places nested components, binds routes, and derives tensor geometry", { timeout: 90000 }, async () => {
  const fills = await getSupportedFills();
  const input = parseSpec(await readJson(join(root, process.env.DIAGRAM_TEST_PIPELINE ?? "templates/team/pipeline.json")));
  const memory = parseSpec({
    version: 2, id: "native-layout-check", title: "Buffers and tile grid", layout: "grid", columns: 2,
    components: [
      { id: "memory", type: "memory-layout", baseAddress: 0x1000, regions: [
        { id: "input-region", label: "Input buffer", bytes: 256 },
        { id: "output-region", label: "Output buffer", offset: 512, bytes: 256 },
      ] },
      { id: "storage", type: "hardware-subsystem", components: [
        { id: "tiled-input", type: "tensor", logical: [48, 80], tile: [32, 32] },
        { id: "workers", type: "core-grid", rows: 2, columns: 3 },
      ] },
    ],
    relationships: [{ id: "buffer-writeback", from: "tiled-input", to: "output-region", kind: "feedback", label: "Write tiles" }],
  });
  await withEngine(async ({ compile, measure }) => {
    const layout = await layoutSemantic(input, measure, fills);
    assert.deepEqual(await layoutSemantic(input, measure, fills), layout);
    const scene = await compile(layout.elements);
    validateScene(scene, fills, layout);
    const ingress = scene.elements.find(({ id }) => id === "ingress");
    assert.equal(ingress.startBinding?.elementId, "noc");
    assert.equal(ingress.endBinding?.elementId, "input-l1");
    assert.ok(layout.elements.find(({ id }) => id === "flow-2").points.every(([x]) => x === 0));
    assert.deepEqual(scene.elements.find(({ id }) => id === "compute").groupIds, []);
    const derived = await layoutSemantic(memory, measure, fills);
    const formatted = await compile(derived.elements);
    const checks = validateScene(formatted, fills, derived);
    assert.deepEqual(checks.tensors[0].physical, [64, 96]);
    assert.match(formatted.elements.find(({ id }) => id === "output-region-caption").text, /0x1200, 0x1300/);
    assert.ok(formatted.elements.some(({ id }) => id === "workers-cells-cell-5"));
    assert.equal(formatted.elements.find(({ id }) => id === "buffer-writeback").strokeStyle, "dashed");
  });
});

test("architecture context withholds claims for absent or different source revisions", async () => {
  const path = join(root,"fixtures/cache.json");
  const pending = await architectureContext("example",{},path);
  assert.equal(pending.status, "verify-source-revisions");
  assert.equal(pending.claims, undefined);
  const changed = await architectureContext("example", { example: "different-revision" },path);
  assert.equal(changed.status, "stale-source-revision");
  assert.equal(changed.claims, undefined);
});
