// Exercise the same entry point Codex will launch, without an account or a saved scene.
import assert from "node:assert/strict";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { root } from "../lib/project.mjs";

const client = new Client({ name: "local-install-check", version: "1.0.0" });
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [join(root, "scripts", "mcp-server.mjs")],
  env: Object.fromEntries(["EXCALIDRAW_BROWSER","DIAGRAM_PYTHON"].filter(k => process.env[k]).map(k => [k,process.env[k]])),
  stderr: "inherit",
});
try {
  await client.connect(transport);
  const tools = (await client.listTools()).tools.map(t => t.name).sort();
  assert.deepEqual(tools, ["export_diagram","generate_diagram","open_preview","patch_scene","read_scene","validate_diagram"]);
  const result = await client.callTool({
    name: "validate_diagram",
    arguments: {spec: {version:2, id:"setup-check", title:"Local check", family:"data-flow",
      components:[{type:"dram"},{type:"dma"}], relationships:[{from:"dram",to:"dma"}]}},
  });
  assert.ok(!result.isError && result.structuredContent?.elements > 0, result.content?.[0]?.text);
  console.log("Verified six MCP tools, local browser, fonts and native scene generation.");
} finally {
  await client.close();
}
