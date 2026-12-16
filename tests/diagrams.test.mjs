import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { withEngine } from "../lib/browser.mjs";
import { layoutDiagram } from "../lib/layout.mjs";
import { getSupportedFills, readJson, root } from "../lib/project.mjs";
import { deriveTiling, parseSpec } from "../lib/spec.mjs";
import { validateScene } from "../lib/validate.mjs";

test("rounds both tensor axes and partitions bottom-right padding once", () => {
  const tensor = deriveTiling([48, 80], [32, 32]);
  assert.deepEqual(tensor.physical, [64, 96]);
  assert.deepEqual(tensor.tileGrid, [2, 3]);
  assert.equal(tensor.totalTiles, 6);
  assert.equal(tensor.rightPadding, 16);
  assert.equal(tensor.bottomPadding, 16);
  assert.deepEqual(tensor.regions.map(({ rows, columns }) => rows * columns), [3840, 768, 1536]);
  assert.equal(deriveTiling([32, 64], [32, 32]).regions.length, 1);
  assert.deepEqual(deriveTiling([32, 35], [32, 32]).regions.map(({ id }) => id), ["valid", "right"]);
  assert.deepEqual(deriveTiling([35, 32], [32, 32]).regions.map(({ id }) => id), ["valid", "bottom"]);
});

test("rejects contradictory expected tensor geometry and unknown fills", async () => {
  const spec = parseSpec(await readJson(join(root, "examples/tensor-padding/diagram-spec.json")));
  const fills = await getSupportedFills();
  spec.components[1].expected.physical = [48, 80];
  assert.throws(() => layoutDiagram(spec, fills), /expected physical/);
  const template = parseSpec(await readJson(join(root, "templates/hardware-architecture.json")));
  template.components.at(-2).fill = "unsupported-fill";
  assert.throws(() => layoutDiagram(template, fills), /SDK does not support fill/);
});

test("compiles and checks all five examples and five templates with the local SDK", { timeout: 90000 }, async () => {
  const examples = join(root, "examples");
  const templates = join(root, "templates");
  const paths = [
    ...(await readdir(examples)).map((id) => join(examples, id, "diagram-spec.json")),
    ...(await readdir(templates)).filter((file) => file.endsWith(".json") && file !== "engineering-style.json")
      .map((file) => join(templates, file)),
  ];
  assert.equal(paths.length, 10);
  const fills = await getSupportedFills();
  await withEngine(async ({ compile }) => {
    for (const path of paths) {
      const spec = parseSpec(await readJson(path));
      const layout = layoutDiagram(spec, fills);
      const scene = await compile(layout.elements);
      const result = validateScene(scene, fills, layout);
      assert.equal(result.elements, layout.elements.length, path);
      assert.equal(new Set(scene.elements.filter((element) => element.type === "text").map((element) => element.fontFamily)).size, 1);
      if (spec.id === "tensor-padding") {
        const labels = scene.elements.filter(({ type }) => type === "text").map(({ text }) => text);
        for (const label of [
          "tile 0", "tile 1", "tile 2", "tile 3", "tile 4", "tile 5",
          "96 physical columns", "64 physical rows", "valid data 48×80", "logical 48×80 → physical 64×96",
        ]) assert.ok(labels.includes(label), label);
        const footer = scene.elements.find(({ id }) => id === "footer");
        footer.x = 410;
        footer.y = 114;
        assert.throws(() => validateScene(scene, fills, layout), /Text collisions/);
      }
    }
  });
});
