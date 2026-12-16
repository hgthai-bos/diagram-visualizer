import { createHash } from "node:crypto";
import { readFile, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { readJson, root } from "./project.mjs";

export async function architectureContext(subject, revisions = {}, file = join(root, "context", "architecture.json"), digests = {}) {
  const cache = await readJson(file).catch((error) => {
    if (error.code === "ENOENT" && !subject) return { entries: {} };
    throw error;
  });
  if (!subject) {
    return Object.entries(cache.entries).map(([topic, { scope, verifiedOn }]) => ({ topic, scope, verifiedOn }));
  }
  if (!Object.hasOwn(cache.entries, subject)) throw new Error(`Unknown architecture topic: ${subject}`);
  const { claims, evidence, ...metadata } = cache.entries[subject];
  const required = Object.entries(metadata.sources);
  const missing = required.filter(([name]) => !Object.hasOwn(revisions, name)).map(([name]) => name);
  const changed = required.filter(([name, source]) => Object.hasOwn(revisions, name) &&
    revisions[name] !== source.revision).map(([name]) => name);
  if (changed.length) return { topic: subject, ...metadata, status: "stale-source-revision", changed };
  if (missing.length) return { topic: subject, ...metadata, status: "verify-source-revisions", missing };

  const mutable = required.filter(([name, source]) => source.mutable || source.contentHash || Object.hasOwn(digests, name));
  const mismatch = mutable.filter(([name, source]) =>
    !/^[a-f0-9]{64}$/.test(source.contentHash ?? "") || digests[name] !== source.contentHash).map(([name]) => name);
  if (mismatch.length) return { topic: subject, ...metadata, status: "verify-source-content", mismatch };

  const base = await realpath(root);
  const audited = await realpath(resolve(base, evidence.path)).catch((error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!audited) return { topic: subject, ...metadata, status: "missing-local-evidence", evidence };
  const within = relative(base, audited);
  if (!within || within === ".." || within.startsWith(`..${sep}`) || isAbsolute(within)) {
    throw new Error("Architecture cache evidence must resolve inside the toolkit.");
  }
  if (createHash("sha256").update(await readFile(audited)).digest("hex") !== evidence.sha256) {
    return { topic: subject, ...metadata, status: "stale-local-evidence", evidence };
  }
  return { topic: subject, ...metadata, status: "verified-pinned-snapshot", evidence, claims };
}
