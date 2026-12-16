import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { promisify } from "node:util";
import { root } from "./project.mjs";
import { localScene } from "./scenes.mjs";

export const editorStatePath = (port) => join(root, ".runtime", `editor-${port}.json`);
export const editorProof = (key) => createHash("sha256").update(key).digest("hex");
const runFile = promisify(execFile);

export const editorPortFile = join(root, ".runtime", "editor-port");

async function editorPort() {
  // A previous local release may still have live tabs on the legacy port.
  const saved = process.env.EXCALIDRAW_EDITOR_PORT ?? await readFile(editorPortFile, "utf8").catch(error => {
    if (error.code === "ENOENT") return "43873";
    throw error;
  });
  const port = Number(saved);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("EXCALIDRAW_EDITOR_PORT must be a valid TCP port.");
  return port;
}

async function runningEditor(port) {
  try {
    const { key } = JSON.parse(await readFile(editorStatePath(port), "utf8"));
    const origin = `http://127.0.0.1:${port}`;
    const response = await fetch(`${origin}/preview-health`, { signal: AbortSignal.timeout(500), redirect: "error" });
    if (response.ok && await response.text() === editorProof(key)) return { origin, key };
  } catch (error) {
    if (error.code !== "ENOENT" &&
        !["TypeError", "TimeoutError", "SyntaxError"].includes(error.name)) throw error;
  }
  return null;
}

async function launchEditor(port) {
  const script = join(root, "scripts", "editor-server.mjs");
  if (process.platform === "win32" && process.env.SystemRoot) {
    const powershell = join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    // Windows child processes normally belong to the Codex host's job and exit with it.
    // Local WMI process creation provides an independent lifetime under the invoking user.
    const command = `
      $ErrorActionPreference = 'Stop'
      $startup = New-CimInstance -ClientOnly -ClassName Win32_ProcessStartup -Property @{ ShowWindow = [uint16]0; CreateFlags = [uint32]8 }
      $commandLine = '"{0}" "{1}" {2}' -f $env:ENGINEERING_PREVIEW_NODE, $env:ENGINEERING_PREVIEW_SCRIPT, [int]$env:ENGINEERING_PREVIEW_PORT
      $created = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
        CommandLine = $commandLine
        ProcessStartupInformation = $startup
      }
      if ($created.ReturnValue -ne 0) { throw "Could not launch the editor (Win32 error $($created.ReturnValue))." }
    `;
    try {
      await runFile(powershell, ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", command], {
        env: {
          ...process.env,
          ENGINEERING_PREVIEW_NODE: process.execPath,
          ENGINEERING_PREVIEW_SCRIPT: script,
          ENGINEERING_PREVIEW_PORT: String(port),
        },
        timeout: 4000,
        windowsHide: true,
      });
      return;
    } catch (error) {
      if (error.killed) throw error;
      // An ordinary detached child still works in a terminal if local WMI is restricted.
    }
  }
  const child = spawn(process.execPath, [script, String(port)], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  child.unref();
  await new Promise((resolve, reject) => {
    child.once("spawn", resolve);
    child.once("error", reject);
  });
}

async function ensureEditor() {
  const port = await editorPort();
  const running = await runningEditor(port);
  if (running) return running;
  let launchError;
  // Port zero lets the OS allocate a free loopback port for this checkout.
  void launchEditor(process.env.EXCALIDRAW_EDITOR_PORT ? port : 0).catch((error) => { launchError = error; });
  const deadline = Date.now() + 6000;
  while (Date.now() < deadline && !launchError) {
    await setTimeout(100);
    const site = await runningEditor(await editorPort());
    if (site) return site;
  }
  throw new Error(`Could not start the local editor on loopback. Check EXCALIDRAW_EDITOR_PORT and run the preview command again.`, { cause: launchError });
}

async function control(site, route, data) {
  const response = await fetch(`${site.origin}/preview-control/${route}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${site.key}`, "Content-Type": "application/json" },
    body: JSON.stringify(data),
    redirect: "error",
    signal: AbortSignal.timeout(6000),
  });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error);
  return value;
}

export async function openPreview(path) {
  const scene = await localScene(path);
  return control(await ensureEditor(), "open", { scene });
}

export async function openGeneratedPreview(artifacts) {
  const scene = Object.entries(artifacts.files).find(([name]) => name.endsWith(".excalidraw"))[1];
  try {
    return { ...artifacts, ...await openPreview(scene) };
  } catch (error) {
    return { ...artifacts, previewError: error.message };
  }
}

export async function stopPreview() {
  const site = await runningEditor(await editorPort());
  if (site) await control(site, "stop", {});
  return !!site;
}
