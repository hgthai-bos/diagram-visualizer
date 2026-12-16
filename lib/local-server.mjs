import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { access, readdir } from "node:fs/promises";
import { extname, join, relative, sep } from "node:path";
import { once } from "node:events";
import { dist } from "./project.mjs";

const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
};
const headers = {
  "Cache-Control": "no-store",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": [
    "default-src 'none'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "img-src 'self' data: blob:",
    "connect-src 'self'",
    "worker-src 'self' blob:",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; "),
};

export async function startLocalServer(initialScene = null, { port = 0, handle } = {}) {
  try {
    await access(join(dist, "index.html"));
    await access(join(dist, "engine.html"));
  } catch {
    throw new Error("The local editor is not built. Run npm run build in the toolkit.");
  }
  const files = new Map();
  for (const entry of await readdir(dist, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !(extname(entry.name) in mime)) continue;
    const path = join(entry.parentPath, entry.name);
    files.set(`/${relative(dist, path).split(sep).join("/")}`, path);
  }
  const initial = initialScene && JSON.stringify(initialScene);
  const host = "127.0.0.1";
  const server = createServer(async (request, response) => {
    for (const [name, value] of Object.entries(headers)) response.setHeader(name, value);
    const authority = `${host}:${server.address()?.port}`;
    if (request.headers.host !== authority) {
      response.writeHead(403).end();
      return;
    }
    const route = request.url.split("?")[0];
    if (handle && await handle(request, response, route, `http://${authority}`)) return;
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD" }).end();
      return;
    }
    if (route === "/initial-scene") {
      response.writeHead(initial ? 200 : 204, { "Content-Type": "application/json; charset=utf-8" });
      response.end(request.method === "GET" ? initial : undefined);
      return;
    }
    if (route === "/favicon.ico") {
      response.writeHead(204).end();
      return;
    }
    const editorRoute = handle && /^\/edit\/[\da-f-]{36}$/.test(route);
    const path = files.get(route === "/" || editorRoute ? "/index.html" : route);
    if (!path) {
      response.writeHead(404).end();
      return;
    }
    response.setHeader("Content-Type", mime[extname(path)]);
    // Fingerprinted bundles can be cached across editor tabs. Scene data and HTML remain uncached.
    if (/^\/assets\/[^/]+-[\w-]{8,}\.(?:js|css|woff2|wasm|svg)$/.test(route)) {
      response.setHeader("Cache-Control", "private, max-age=31536000, immutable");
    }
    if (request.method === "HEAD") {
      response.end();
      return;
    }
    createReadStream(path).on("error", () => response.destroy()).pipe(response);
  });
  server.listen({ host, port });
  await once(server, "listening");
  return {
    origin: `http://${host}:${server.address().port}`,
    close: ({ drain = false } = {}) => new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
      if (!drain) server.closeAllConnections();
    }),
  };
}
