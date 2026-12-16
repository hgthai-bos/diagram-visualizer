import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, rename, unlink, writeFile } from "node:fs/promises";
import { basename, dirname } from "node:path";
import { editorProof, editorStatePath } from "./editor-client.mjs";
import { startLocalServer } from "./local-server.mjs";
import { sceneForPreview } from "./preview-scene.mjs";
import { readScene, RevisionConflict, revisionInfo, saveScene } from "./scenes.mjs";

const maxBodySize = 16 * 1024 * 1024;

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function send(response, status, data) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(data));
}

async function jsonBody(request) {
  if (request.headers["content-type"]?.split(";")[0] !== "application/json") {
    throw new RequestError(415, "Send a JSON request.");
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxBodySize) {
      request.resume();
      throw new RequestError(413, "The scene exceeds the 16 MiB save limit.");
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new RequestError(400, "Invalid scene request.");
  }
}

export async function startPreviewServer(port) {
  const key = randomBytes(32).toString("hex");
  const proof = editorProof(key);
  const scenes = new Map();
  const sessions = new Map();
  let server;
  let closing;

  async function handle(request, response, route, origin) {
    const sceneRoute = route.match(/^\/preview-scenes\/([\da-f-]{36})$/);
    const controlRoute = route.startsWith("/preview-control/");
    const healthRoute = route === "/preview-health";
    if (!sceneRoute && !controlRoute && !healthRoute) return false;
    try {
      if ((request.headers.origin && request.headers.origin !== origin) ||
          request.headers["sec-fetch-site"] === "cross-site") {
        throw new RequestError(403, "Open this scene from the local editor.");
      }
      if (healthRoute && request.method === "GET") {
        response.end(proof);
      } else if (controlRoute && request.method === "POST") {
        if (request.headers.authorization !== `Bearer ${key}`) throw new RequestError(403, "Local editor authorization required.");
        if (route === "/preview-control/open") {
          const { scene } = await jsonBody(request);
          const snapshot = await readScene(scene);
          const path = snapshot.sourcePath;
          const id = scenes.get(path) ?? randomUUID();
          scenes.set(path, id);
          sessions.set(id, path);
          send(response, 200, { editorUrl: `${origin}/edit/${id}`, ...revisionInfo(snapshot) });
        } else if (route === "/preview-control/stop") {
          send(response, 200, { stopped: true });
          void close({ drain: true });
        } else {
          throw new RequestError(404, "Unknown editor command.");
        }
      } else if (sceneRoute) {
        const path = sessions.get(sceneRoute[1]);
        if (!path) throw new RequestError(404, "This editor link has expired. Reopen the scene to get a new link.");
        if (request.method === "GET") {
          const snapshot = await readScene(path);
          send(response, 200, {
            name: basename(path),
            scene: await sceneForPreview(snapshot),
            version: snapshot.version,
            revision: snapshot.revision,
          });
        } else if (request.method === "POST") {
          if (request.headers.origin !== origin) throw new RequestError(403, "Save from the local editor.");
          const { revision, scene } = await jsonBody(request);
          const saved = await saveScene(path, revision, scene);
          send(response, 200, { version: saved.version, revision: saved.revision });
        } else {
          throw new RequestError(405, "Use GET to load or POST to save a scene.");
        }
      } else {
        throw new RequestError(405, "Unsupported editor request method.");
      }
    } catch (error) {
      const status = error instanceof RevisionConflict ? 409 : error.status ?? 400;
      send(response, status, { error: error.message });
    }
    return true;
  }

  server = await startLocalServer(null, { port, handle });
  const state = editorStatePath(new URL(server.origin).port);
  const temporary = `${state}.${randomUUID()}.tmp`;
  try {
    await mkdir(dirname(state), { recursive: true });
    await writeFile(temporary, JSON.stringify({ key }), { flag: "wx", mode: 0o600 });
    await rename(temporary, state);
  } catch (error) {
    await server.close();
    await unlink(temporary).catch((cleanup) => { if (cleanup.code !== "ENOENT") throw cleanup; });
    throw error;
  }

  // Keep the discovery file on shutdown so a process taking over the port can replace it atomically.
  function close(options) {
    closing ??= server.close(options);
    return closing;
  }
  return { origin: server.origin, close, state };
}
