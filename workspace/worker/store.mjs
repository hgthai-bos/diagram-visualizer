import { digest } from "../../lib/semantic/normalize.mjs";
import { nextVersion, RevisionConflict } from "../../lib/revision.mjs";

export class Problem extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export function requireValue(test, message = "Invalid input.", status = 400) {
  if (!test) throw new Problem(status, message);
}

// One owner scope per request. Keep the principal out of client input and output.
export function store(db, owner) {
  requireValue(owner, "Sign in to the private Site.", 401);
  const query = (sql, ...args) => db.prepare(sql).bind(owner, ...args);
  const scope = "FROM diagram_revisions WHERE owner = ? AND diagram = ?";
  const fields = "diagram AS diagramId, version, revision, title, saved";
  const maxBytes = 1_400_000;
  function encode(value) {
    const json = JSON.stringify(value);
    requireValue(new TextEncoder().encode(json).length <= maxBytes, "Split this diagram into smaller views.", 413);
    return json;
  }
  async function read(id, revision) {
    const row = await query("SELECT " + fields + ", document " + scope +
      (revision ? " AND revision = ?" : "") + " ORDER BY version DESC LIMIT 1",
      id, ...(revision ? [revision] : [])).first();
    requireValue(row, "Diagram or revision not found.", 404);
    return { ...row, document: JSON.parse(row.document) };
  }
  async function append(id, doc, base) {
    const body = encode(doc);
    const counter = base ? nextVersion(base.version) : "00000000";
    const revision = counter + "-" + digest(body);
    const saved = Date.now();
    const data = [id, Number(counter), revision, doc.spec.title, saved, body];
    // Compare and append in one SQLite statement. No UPDATE or DELETE on history.
    const statement = base
      ? query("INSERT OR IGNORE INTO diagram_revisions SELECT ?,?,?,?,?,?,? WHERE " +
          "(SELECT revision " + scope + " ORDER BY version DESC LIMIT 1) = ?",
          ...data, owner, id, base.revision)
      : query("INSERT OR IGNORE INTO diagram_revisions VALUES (?,?,?,?,?,?,?)", ...data);
    const result = await statement.run();
    if (result.meta.changes !== 1) throw new RevisionConflict();
    return { diagramId: id, version: Number(counter), revision, title: doc.spec.title, saved, document: doc };
  }
  return {
    read,
    create: doc => append(crypto.randomUUID(), doc),
    async change(id, expected, apply) {
      const current = await read(id);
      if (current.revision !== expected) throw new RevisionConflict();
      return append(id, await apply(current.document), current);
    },
    async history(id, before = 100000000) {
      return (await query("SELECT " + fields + " " + scope +
        " AND version < ? ORDER BY version DESC LIMIT 50", id, before).all()).results;
    },
    async list(offset) {
      return (await query("SELECT " + fields + " FROM diagram_revisions AS d WHERE owner = ? " +
        "AND version = (SELECT max(version) FROM diagram_revisions WHERE owner = d.owner AND diagram = d.diagram) " +
        "ORDER BY saved DESC, diagram LIMIT 25 OFFSET ?", offset).all()).results;
    },
    async grant(mode, graph) {
      const evidenceId = crypto.randomUUID();
      const expires = Date.now() + 15 * 60_000;
      await query("DELETE FROM diagram_grants WHERE owner = ? AND expires <= ?", Date.now()).run();
      await query("INSERT INTO diagram_grants VALUES (?,?,?,?,?)", evidenceId, mode, expires, encode(graph)).run();
      return { evidenceId, mode, expires };
    },
    async evidence(mode, id) {
      const value = await query("SELECT graph FROM diagram_grants WHERE owner = ? " +
        "AND grant_id = ? AND mode = ? AND expires > ?", id, mode, Date.now()).first();
      requireValue(value, "Authorize this evidence in the private editor first.", 403);
      return JSON.parse(value.graph);
    },
  };
}
