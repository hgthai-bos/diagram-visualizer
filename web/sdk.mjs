import {
  exportToBlob, exportToSvg, FONT_FAMILY, getCommonBounds, serializeAsJSON,
} from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import { asScene } from "../lib/native-scene.mjs";
import style from "../lib/standard.mjs";

export { asScene };
export const engineeringFont = FONT_FAMILY[style.font];
if (!Number.isInteger(engineeringFont)) throw new Error(`Unknown SDK font family: ${style.font}`);

export function serialize(elements, appState, files = {}) {
  return serializeAsJSON(elements, appState, files, "local");
}

const { padding: exportPadding, pngScale } = style.export;
const maxRasterEdge = 6000;
const maxRasterPixels = 16_000_000;

function rasterDimensions(width, height) {
  const scale = Math.min(pngScale, maxRasterEdge / Math.max(width, height), Math.sqrt(maxRasterPixels / (width * height)));
  return { width: Math.floor(width * scale), height: Math.floor(height * scale), scale };
}

export async function renderExport(scene, format) {
  const elements = scene.elements.filter((element) => !element.isDeleted);
  if (!elements.length) throw new Error("Add an element before exporting.");
  const [left, top, right, bottom] = getCommonBounds(elements);
  const width = right - left + exportPadding * 2;
  const height = bottom - top + exportPadding * 2;
  if (width > 3500 || height > 3500 || width * height * 4 > 35_000_000) {
    throw new Error("Diagram exceeds the export size limit. Reduce its display scale or split it into smaller scenes.");
  }
  const options = {
    elements,
    files: scene.files ?? {},
    exportPadding,
    appState: {
      viewBackgroundColor: scene.appState?.viewBackgroundColor ?? style.canvas,
      exportBackground: true,
      exportWithDarkMode: false,
      exportEmbedScene: false,
    },
  };
  if (format === "svg") {
    const svg = await exportToSvg(options);
    return new XMLSerializer().serializeToString(svg);
  }
  return exportToBlob({ ...options, mimeType: "image/png", getDimensions: rasterDimensions });
}
