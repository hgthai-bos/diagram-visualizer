import { convertToExcalidrawElements, exportToCanvas, newElementWith, restoreElements, ROUNDNESS, FONT_FAMILY } from "@excalidraw/excalidraw";
import { asScene, renderExport, serialize } from "./sdk.mjs";
import style, { profiles } from "../lib/standard.mjs";

const fontCache = new Map();

async function loadEngineeringFont(text, font = style.font) {
  if (!fontCache.has(font)) fontCache.set(font, new Set());
  const loadedGlyphs = fontCache.get(font);
  const glyphs = [...new Set(text || font)].filter((glyph) => !loadedGlyphs.has(glyph)).join("");
  if (!glyphs) return;
  const sample = convertToExcalidrawElements([{ type: "text", text: glyphs, x: 0, y: 0, fontFamily: FONT_FAMILY[font] }]);
  // The SDK's canvas exporter registers its bundled font faces before measuring text.
  await exportToCanvas({
    elements: sample, files: {},
    getDimensions: () => ({ width: 1, height: 1, scale: 1 }),
  });
  await document.fonts.ready;
  const face = [...document.fonts].find((entry) => entry.family.replace(/['"]/g, "") === font && entry.status === "loaded");
  if (!face) throw new Error(`Local ${font} font was not loaded.`);
  for (const glyph of glyphs) loadedGlyphs.add(glyph);
}

function wrapLine(line, limit, width) {
  const chunks = line.split(/\s+/).flatMap((word) => {
    if (width(word) <= limit) return [word];
    const parts = [];
    let part = "";
    for (const character of word) {
      if (part && width(part + character) > limit) {
        parts.push(part);
        part = character;
      } else {
        part += character;
      }
    }
    return [...parts, part];
  });
  const lines = [];
  let current = "";
  for (const chunk of chunks) {
    const together = current ? `${current} ${chunk}` : chunk;
    if (current && width(together) > limit) {
      lines.push(current);
      current = chunk;
    } else current = together;
  }
  return [...lines, current].join("\n");
}

async function measure(labels) {
  // Use a common envelope, so switching profile cannot clip text, rerank
  // siblings or change the topology. Wrapping respects both SDK fonts.
  const fonts = [...new Set(Object.values(profiles).map(profile => profile.font))];
  const glyphs = labels.map(({text}) => text).join("");
  await Promise.all(fonts.map(font => loadEngineeringFont(glyphs,font)));
  const contexts=fonts.map(()=>document.createElement("canvas").getContext("2d"));
  return labels.map(({text,fontSize,wrapAt})=>{
    if(!text)return {text:"",width:0,height:0};
    contexts.forEach((context,i)=>{context.font=fontSize+'px "' +fonts[i]+'", Xiaolai, sans-serif'});
    const width=sample=>Math.max(...contexts.map(ctx=>ctx.measureText(sample).width));
    const wrapped=text.split("\n").map(line=>wrapLine(line,wrapAt,width)).join("\n");
    const sizes=convertToExcalidrawElements(fonts.map(font=>({
      type:"text",text:wrapped,x:0,y:0,fontSize,fontFamily:FONT_FAMILY[font]
    })));
    return {text:wrapped,width:Math.max(...sizes.map(e=>e.width)),height:Math.max(...sizes.map(e=>e.height))};
  });
}

async function compile(skeletons, profile = "SKETCH") {
  const { font, roughness, corner, fill } = profiles[profile];
  const engineeringFont = FONT_FAMILY[font];
  await loadEngineeringFont(skeletons.map((element) => element.text ?? "").join(""), font);
  const boundLabels = new Map(skeletons.filter(({ bindTo }) => bindTo).map((entry) => [entry.bindTo, entry]));
  const elements = convertToExcalidrawElements(skeletons.filter(({ bindTo }) => !bindTo).map((entry) => {
    const { rounded, cornerRadius, anchor, middle, bindTo, ...properties } = entry;
    const label = boundLabels.get(entry.id);
    return {
      ...properties,
      roughness,
      fillStyle: entry.fillStyle === style.fill ? fill : entry.fillStyle,
      opacity: style.opacity,
      ...(rounded && corner === "rounded" && { roundness: { type: ROUNDNESS.ADAPTIVE_RADIUS, ...(cornerRadius && { value: cornerRadius }) } }),
      ...(entry.type === "text" && { fontFamily: engineeringFont, textAlign: anchor }),
      ...(label && { label: {
        id: label.id,
        text: label.text,
        fontFamily: engineeringFont,
        fontSize: label.fontSize,
        groupIds: label.groupIds,
        strokeColor: label.strokeColor,
      } }),
    };
  }), { regenerateIds: false });
  const originals = new Map(skeletons.map((entry) => [entry.id, entry]));
  for (const element of elements) {
    const entry = originals.get(element.id);
    if (corner === "square") element.roundness = null;
    if (element.id === "diagram-title" || element === elements[0]) {
      element.customData = { ...element.customData, engineeringProfile: profile };
    }
    if (entry.points) {
      // Keep authored endpoints, including the exact start and end of dimension arrows.
      element.x = entry.x;
      element.y = entry.y;
      element.points = entry.points;
    }
    if (element.type !== "text") continue;
    element.x = entry.x - (entry.anchor === "center" ? element.width / 2 : entry.anchor === "right" ? element.width : 0);
    element.y = entry.y - (entry.middle ? element.height / 2 : 0);
    element.angle = entry.angle;
  }
  return JSON.parse(serialize(elements, { viewBackgroundColor: style.canvas }));
}

async function patch(elements, changes) {
  const updates = new Map(changes.map(({ id, set }) => [id, set]));
  const remeasure = new Map();
  const inputs = elements.map((element) => {
    const edit = updates.get(element.id);
    if (element.type !== "text" || !edit || ((edit.text === undefined || edit.text === element.originalText) &&
      (edit.fontFamily === undefined || edit.fontFamily === element.fontFamily))) return element;
    const text = edit.text ?? element.originalText ?? element.text;
    const updated = { ...element, ...edit, text, originalText: text };
    remeasure.set(element.id, updated);
    return updated;
  });
  const measured = new Map();
  if (remeasure.size) {
    const related = new Set([...remeasure.values()].flatMap(({ id, containerId }) => [id, containerId]));
    // Load the original font and the new glyphs before measuring wrapped and bound labels.
    await exportToCanvas({
      elements: [...remeasure.values()].map((element) => ({ ...element, containerId: null })),
      files: {},
      getDimensions: () => ({ width: 1, height: 1, scale: 1 }),
    });
    for (const item of restoreElements(inputs.filter(({ id }) => related.has(id)), null, {
      repairBindings: true,
      refreshDimensions: true,
    })) {
      if (remeasure.has(item.id)) measured.set(item.id, item);
    }
  }
  return elements.map((element) => {
    const set = updates.get(element.id);
    if (!set) return element;
    const { text, ...properties } = set;
    const dimensions = measured.get(element.id);
    if (!dimensions) {
      if (remeasure.has(element.id)) throw new Error(`Could not measure text for ${element.id}.`);
      return newElementWith(element, properties);
    }
    const { x, y, width, height } = dimensions;
    return newElementWith(element, { x, y, width, height, originalText: text ?? element.originalText ?? element.text, text: dimensions.text, ...properties });
  });
}

function dataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function render(scene, formats = ["svg", "png"]) {
  asScene(scene);
  const result = { timings: {} };
  if (formats.includes("svg")) {
    const start = performance.now();
    result.svg = await renderExport(scene, "svg");
    result.timings.svgMs = performance.now() - start;
  }
  if (!formats.includes("png")) return result;
  const start = performance.now();
  const blob = await renderExport(scene, "png");
  result.timings.pngMs = performance.now() - start;
  const preprocessing = performance.now();
  const png = (await dataUrl(blob)).split(",")[1];
  const bitmap = await createImageBitmap(blob);
  const { width, height } = bitmap;
  const canvas = new OffscreenCanvas(96, 96);
  const context = canvas.getContext("2d");
  context.drawImage(bitmap, 0, 0, 96, 96);
  bitmap.close();
  const pixels = context.getImageData(0, 0, 96, 96).data;
  let ink = 0;
  for (let index = 0; index < pixels.length; index += 4) {
    if (pixels[index + 3] && Math.min(pixels[index], pixels[index + 1], pixels[index + 2]) < 242) ink++;
  }
  result.timings.pngPostprocessingMs = performance.now() - preprocessing;
  return { ...result, png, width, height, ink };
}

window.engineeringVisualization = { compile, measure, patch, render };
