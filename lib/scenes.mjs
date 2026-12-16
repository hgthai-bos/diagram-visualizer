import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, realpath, rename, rmdir, stat, unlink, writeFile } from "node:fs/promises";
import { basename, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { asScene } from "./native-scene.mjs";
import { outputRoot, root } from "./project.mjs";

const historyName = ".scene-revisions";
const revisionName = /^\d{8}$/;
const hash = (input) => createHash("sha256").update(input).digest("hex");

async function localDirectory(path, create = false) {
  if (create) await mkdir(path, { recursive: true });
  try {
    if (await realpath(path) !== path || !(await stat(path)).isDirectory()) {
      throw new Error(`The scene directory must resolve to its local path: ${path}`);
    }
    return true;
  } catch (error) {
    if (!create && error.code === "ENOENT") return false;
    throw error;
  }
}

export async function managedOutput(create = false) {
  const path = join(await realpath(root), basename(outputRoot));
  await localDirectory(path, create);
  return path;
}

function inside(dir, path) {
  const remainder = relative(dir, path);
  return !!remainder && remainder !== ".." && !remainder.startsWith(`..${sep}`) && !isAbsolute(remainder);
}

export async function localScene(path) {
  if (extname(path).toLowerCase() !== ".excalidraw") throw new Error("Choose an .excalidraw file.");
  const verified = await realpath(path);
  if (!(await stat(verified)).isFile() || extname(verified).toLowerCase() !== ".excalidraw") {
    throw new Error("Choose an .excalidraw file.");
  }
  return verified;
}

export async function managedScene(path) {
  if (isAbsolute(path)) throw new Error("Use an .excalidraw path relative to output.");
  const output = await managedOutput();
  const requested = resolve(output, path);
  if (!inside(output, requested)) throw new Error("The scene path must be inside the toolkit output directory.");
  const verified = await localScene(requested);
  if (!inside(output, verified)) throw new Error("The scene path must be inside the toolkit output directory.");
  return verified;
}

async function historyDirectory(sourcePath, create = false) {
  const parent = join(await managedOutput(create), historyName);
  const stem = basename(sourcePath, extname(sourcePath)).slice(0, 64);
  const directory = join(parent, `${stem}-${hash(sourcePath).slice(0, 24)}`);
  if (await localDirectory(parent, create)) await localDirectory(directory, create);
  return directory;
}

export async function readScene(path) {
  const sourcePath = await localScene(path);
  const history = await historyDirectory(sourcePath);
  const entries = await readdir(history, { withFileTypes: true }).catch((error) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const latest = entries.filter((entry) => revisionName.test(entry.name) && entry.isDirectory())
    .map(({ name }) => name).sort().at(-1);
  const currentPath = latest ? join(history, latest, basename(sourcePath)) : sourcePath;
  if (latest && await realpath(currentPath) !== currentPath) throw new Error("Invalid scene revision path.");
  const contents = await readFile(currentPath);
  return {
    sourcePath,
    currentPath,
    historyDirectory: history,
    version: Number(latest ?? 0),
    revision: `${latest ?? "00000000"}-${hash(contents)}`,
    scene: asScene(JSON.parse(contents.toString("utf8").replace(/^\uFEFF/, ""))),
    contents,
  };
}

export function revisionInfo({ sourcePath, currentPath, historyDirectory, version, revision }) {
  return { sourcePath, currentPath, historyDirectory, version, revision };
}

export class RevisionConflict extends Error {
  constructor() {
    super("A newer revision is saved. Read or reload the latest scene before applying changes.");
  }
}

export async function saveScene(path, expectedRevision, scene) {
  if (typeof expectedRevision !== "string") throw new Error("Provide the revision you edited.");
  asScene(scene);
  const current = await readScene(path);
  if (current.revision !== expectedRevision) throw new RevisionConflict();
  if (isDeepStrictEqual(scene, current.scene)) return revisionInfo(current);
  const history = await historyDirectory(current.sourcePath, true);
  const version = String(current.version + 1).padStart(8, "0");
  if (!revisionName.test(version)) throw new Error("The scene has reached its revision limit.");
  const target = join(history, version);
  const stage = await mkdtemp(join(history, ".saving-"));
  const filename = basename(current.sourcePath);
  const stagedFile = join(stage, filename);
  const contents = JSON.stringify(scene, null, 2) + "\n";
  try {
    await writeFile(stagedFile, contents, { flag: "wx", flush: true });
    // Each published directory contains a scene, so a concurrent rename cannot replace it.
    await rename(stage, target);
  } catch (error) {
    await unlink(stagedFile).catch((cleanup) => { if (cleanup.code !== "ENOENT") throw cleanup; });
    await rmdir(stage);
    const latest = await readScene(path);
    if (latest.revision !== expectedRevision) throw new RevisionConflict();
    throw error;
  }
  return revisionInfo({
    ...current,
    currentPath: join(target, filename),
    version: Number(version),
    revision: `${version}-${hash(contents)}`,
  });
}
