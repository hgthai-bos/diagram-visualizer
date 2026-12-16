import { chromium } from "playwright-core";
import { startLocalServer } from "./local-server.mjs";

async function openBrowser(initialScene, sharedSite) {
  const started = performance.now();
  const site = sharedSite ?? await startLocalServer(initialScene);
  let browser;
  async function close() {
    try {
      await browser?.close();
    } finally {
      if (!sharedSite) await site.close();
    }
  }
  try {
    const executablePath = process.env.EXCALIDRAW_BROWSER;
    try {
      browser = await chromium.launch({
        headless: true,
        chromiumSandbox: true,
        ...(executablePath ? { executablePath } : { channel: process.platform === "win32" ? "msedge" : "chrome" }),
      });
    } catch (error) {
      throw new Error("Could not launch the local Chromium browser. Set EXCALIDRAW_BROWSER to a compatible browser executable.", { cause: error });
    }
    const context = await browser.newContext({ serviceWorkers: "block" });
    const external = new Set();
    const failed = new Set();
    await context.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.origin === site.origin || ["blob:", "data:"].includes(url.protocol)) {
        await route.continue();
      } else {
        external.add(url.origin);
        await route.abort();
      }
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => failed.add(error.message));
    page.on("response", (response) => {
      if (response.status() >= 400) failed.add(`${response.status()} ${new URL(response.url()).pathname}`);
    });
    page.on("console", (message) => {
      const diagnostic = message.text();
      // The SDK embeds the full font when its optional subsetter cannot use eval.
      if (diagnostic.startsWith("Skipped glyph subsetting") && diagnostic.includes("'unsafe-eval'")) return;
      if (/Content Security Policy|Failed to decode downloaded font|OTS parsing error/.test(diagnostic)) failed.add(diagnostic);
    });

    async function run(operation) {
      let result;
      try {
        result = await operation({ page, origin: site.origin, version: browser.version() });
      } catch (error) {
        if (external.size || failed.size) {
          throw new Error(`${error.message}\nBrowser diagnostics: ${[...external, ...failed].slice(0, 6).join(" | ")}`, { cause: error });
        }
        throw error;
      }
      if (external.size) throw new Error(`Browser attempted to access remote origins: ${[...external].join(", ")}`);
      if (failed.size) throw new Error(`Browser diagnostics: ${[...failed].slice(0, 6).join(" | ")}`);
      return result;
    }

    return { run, close, browserStartupMs: performance.now() - started };
  } catch (error) {
    await close();
    throw error;
  }
}

export async function withBrowser(operation, initialScene = null, sharedSite = null) {
  const session = await openBrowser(initialScene, sharedSite);
  try {
    return await session.run(operation);
  } finally {
    await session.close();
  }
}

async function openEngine() {
  const session = await openBrowser(null, null);
  const started = performance.now();
  try {
    const engine = await session.run(async ({ page, origin, version }) => {
      await page.goto(`${origin}/engine.html`);
      await page.waitForFunction(() => !!window.engineeringVisualization);
      return {
        version,
        measure: (labels) => page.evaluate((args) => window.engineeringVisualization.measure(args), labels),
        compile: (elements, profile) => page.evaluate((args) => window.engineeringVisualization.compile(...args), [elements, profile]),
        patch: (elements, changes) => page.evaluate(({ elements, changes }) => window.engineeringVisualization.patch(elements, changes), { elements, changes }),
        render: (scene, formats) => page.evaluate(({ scene, formats }) => window.engineeringVisualization.render(scene, formats), { scene, formats }),
      };
    });
    return { ...session, engine, engineLoadMs: performance.now() - started };
  } catch (error) {
    await session.close();
    throw error;
  }
}

export async function withEngine(operation) {
  const session = await openEngine();
  try {
    return await session.run(() => operation({ ...session.engine, browserStartupMs: session.browserStartupMs, engineLoadMs: session.engineLoadMs }));
  } finally {
    await session.close();
  }
}

export function reusableEngine(idleMs = 45000) {
  let session;
  let timer;
  let tail = Promise.resolve();

  function schedule(work) {
    const task = tail.then(work);
    tail = task.catch(() => {});
    return task;
  }

  async function dispose() {
    const closing = session;
    session = undefined;
    await closing?.close();
  }

  function run(operation) {
    clearTimeout(timer);
    const queued = performance.now();
    return schedule(async () => {
      clearTimeout(timer);
      const queueMs = performance.now() - queued;
      const reused = !!session;
      try {
        session ??= await openEngine();
        return await session.run(() => operation({
          ...session.engine, queueMs, browserStartupMs: reused ? 0 : session.browserStartupMs,
          engineLoadMs: reused ? 0 : session.engineLoadMs,
        }));
      } catch (error) {
        await dispose();
        throw error;
      } finally {
        if (session) {
          timer = setTimeout(() => { void schedule(dispose).catch(() => {}); }, idleMs);
          timer.unref();
        }
      }
    });
  }

  function close() {
    return schedule(() => {
      clearTimeout(timer);
      return dispose();
    });
  }

  return { run, close };
}
