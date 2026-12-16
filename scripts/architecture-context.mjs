import { parseArgs } from "node:util";
import { architectureContext } from "../lib/architecture-context.mjs";

try {
  const { positionals: [topic, ...rest], values } = parseArgs({
    allowPositionals: true, options: { digest: { type: "string", multiple: true }, revision: { type: "string", multiple: true } },
  });
  if (rest.length || values.digest?.some(value => !/^[\w-]+=[a-f0-9]{64}$/.test(value)) || values.revision?.some((value) => !/^[\w-]+=[\w.-]+$/.test(value))) {
    throw new Error("Usage: npm run context -- [topic] [--revision source=revision ...] [--digest source=sha256 ...]");
  }
  const revisions = Object.fromEntries((values.revision ?? []).map((value) => value.split("=")));
  const digests = Object.fromEntries((values.digest ?? []).map(value => value.split("=")));
  console.log(JSON.stringify(await architectureContext(topic, revisions, undefined, digests), null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
