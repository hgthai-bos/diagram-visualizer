export function engineeringFonts() {
  let localFallbacks = 0;
  return {
    name: "excalidraw-local-font-fallback",
    transform(code, id) {
      if (!id.includes("/@excalidraw/excalidraw/dist/prod/") || !code.includes('"ASSETS_FALLBACK_URL"')) return;
      return code.replace(/"ASSETS_FALLBACK_URL",`https:\/\/esm\.sh\/[^\r\n]*?\/dist\/prod\/`/g, () => {
        localFallbacks++;
        return '"ASSETS_FALLBACK_URL",window.location.origin + "/"';
      });
    },
    buildEnd() {
      if (localFallbacks !== 1) throw new Error("Review the pinned SDK font fallback before serving it locally.");
    },
  };
}
