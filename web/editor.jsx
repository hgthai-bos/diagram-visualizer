import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Excalidraw, MainMenu } from "@excalidraw/excalidraw";
import { asScene, renderExport, serialize } from "./sdk.mjs";
import "./editor.css";

const session = window.location.pathname.match(/^\/edit\/([\da-f-]{36})$/)?.[1];
const sceneEndpoint = session ? `/preview-scenes/${session}` : "/initial-scene";

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Editor() {
  const [document, setDocument] = useState({ key: 0, name: "untitled", scene: null });
  const [api, setApi] = useState(null);
  const [busy, setBusy] = useState(true);
  const [status, setStatus] = useState("");
  const [conflict, setConflict] = useState(false);
  const input = useRef(null);
  const fitted = useRef(null);

  function openScene(data, filename, revision, version) {
    const scene = asScene(data);
    setApi(null);
    setDocument((previous) => ({
      key: previous.key + 1,
      name: filename.replace(/\.excalidraw$/i, ""),
      scene,
      revision,
      version,
    }));
    setConflict(false);
    setStatus("");
  }

  async function loadSavedScene() {
    setBusy(true);
    try {
      const response = await fetch(sceneEndpoint);
      if (response.status === 204) return;
      const { scene, name, revision, version, error } = await response.json();
      if (!response.ok) throw new Error(error);
      openScene(scene, name, revision, version);
    } catch (error) {
      setStatus(error.message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void loadSavedScene();
  }, []);

  async function openFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      openScene(JSON.parse(await file.text()), file.name);
    } catch (error) {
      setStatus(error.message);
    }
  }

  async function save(format) {
    setBusy(true);
    try {
      const contents = serialize(api.getSceneElements(), api.getAppState(), api.getFiles());
      const scene = asScene(JSON.parse(contents));
      if (format === "revision") {
        // The SDK's file exporter strips deletion records. Keep them in the revision history.
        const response = await fetch(sceneEndpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            revision: document.revision,
            scene: {
              ...document.scene,
              ...scene,
              appState: { ...document.scene.appState, ...scene.appState },
              elements: api.getSceneElementsIncludingDeleted(),
            },
          }),
        });
        const { revision, version, error } = await response.json();
        if (response.status === 409) setConflict(true);
        if (!response.ok) throw new Error(error);
        setDocument((previous) => ({ ...previous, revision, version }));
        setStatus(`Saved revision ${version}`);
        return;
      }
      const mime = { excalidraw: "application/json", svg: "image/svg+xml" };
      const result = format === "excalidraw" ? contents : await renderExport(scene, format);
      const blob = result instanceof Blob ? result : new Blob([result], { type: mime[format] });
      download(blob, `${document.name}-edited.${format}`);
      setStatus(`Downloaded ${document.name}-edited.${format}`);
    } catch (error) {
      setStatus(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="workspace">
      <header className="toolbar">
        <div className="document-name" title={document.name}>{document.name}</div>
        <div className="actions">
          {!session && <>
            <input ref={input} type="file" accept=".excalidraw,application/json" aria-label="Excalidraw scene file" hidden onChange={openFile} />
            <button type="button" disabled={busy} onClick={() => input.current.click()}>Open</button>
          </>}
          {session && <button type="button" disabled={busy || !document.revision} onClick={() => {
            if (window.confirm("Reload the saved scene? Any unsaved edits on this canvas will be discarded.")) void loadSavedScene();
          }}>Reload saved</button>}
          <button type="button" disabled={busy || !api} onClick={() => save("svg")}>SVG</button>
          <button type="button" disabled={busy || !api} onClick={() => save("png")}>PNG</button>
          <button type="button" className={session ? undefined : "save"} disabled={busy || !api} onClick={() => save("excalidraw")}>Save a copy</button>
          {session && <button type="button" className="save" disabled={busy || !api || !document.revision || conflict} onClick={() => save("revision")}>Save</button>}
        </div>
      </header>
      <div className="canvas">
        <Excalidraw
          key={document.key}
          excalidrawAPI={setApi}
          initialData={document.scene && { ...document.scene, scrollToContent: true }}
          onChange={(elements) => {
            if (!session || !api || fitted.current === document.key || !elements.some(({ isDeleted }) => !isDeleted)) return;
            fitted.current = document.key;
            api.scrollToContent(undefined, { fitToViewport: true, viewportZoomFactor: 0.74, maxZoom: 1 });
          }}
          theme="light"
          onLinkOpen={(_, event) => event.preventDefault()}
          UIOptions={{ canvasActions: { loadScene: false, export: false, saveAsImage: false, toggleTheme: false }, tools: { image: false } }}
        >
          <MainMenu>
            <MainMenu.DefaultItems.SearchMenu />
            <MainMenu.DefaultItems.ClearCanvas />
          </MainMenu>
        </Excalidraw>
      </div>
      {(status || document.revision) && <div className="status" role="status">
        {status || `Revision ${document.version}${document.version === 0 ? " (original)" : ""}`}
      </div>}
    </main>
  );
}

createRoot(document.getElementById("root")).render(<Editor />);
