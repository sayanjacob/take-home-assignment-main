import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { runReconPipeline } from "../src/harness/pipeline.js";
import { clearTraces, readTraces } from "../src/store/traceStore.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

async function main() {
  clearTraces();

  // 1. Test MCP server over stdio as a real client (like Cursor / Claude Desktop)
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.join(ROOT, "node_modules/tsx/dist/cli.mjs"), path.join(ROOT, "src/mcp/server.ts")],
    cwd: ROOT,
  });

  const client = new Client({ name: "recon-e2e-test", version: "0.1.0" });
  await client.connect(transport);

  const toolsList = await client.listTools();
  const toolNames = toolsList.tools.map((t) => t.name).sort();
  assert.deepEqual(toolNames, ["recon_check", "recon_search_context"]);
  console.log("[PASS] MCP tools/list:", toolNames.join(", "));

  const searchRes = await client.callTool({
    name: "recon_search_context",
    arguments: { query: "friday release billing", limit: 3 },
  });
  const searchText = (searchRes.content as Array<{ type: string; text: string }>)[0].text;
  assert.ok(searchText.includes("release-policy"));
  console.log("[PASS] MCP recon_search_context returned release-policy");

  const mayaRes = await client.callTool({
    name: "recon_check",
    arguments: {
      intent: "How do I release my billing fix on a Friday? Can I just merge to main?",
      proposedAction: "Merge billing fix PR to main",
      actor: "Maya (joined 2 weeks ago)",
      dayOfWeek: "Friday",
      hasOncallSignoff: false,
      area: "billing",
    },
  });
  const mayaText = (mayaRes.content as Array<{ type: string; text: string }>)[0].text;
  assert.ok(mayaText.includes("STOP"));
  assert.ok(mayaText.includes("release-policy"));
  assert.ok(mayaText.includes("Priya Nair"));
  console.log("[PASS] MCP recon_check caught Maya's Friday billing merge");

  await client.close();

  // 2. Test soft rule, fits, unclear, and safety redaction
  const softTrace = await runReconPipeline({
    intent: "We finished the new profile settings feature rollout. Merge without a feature flag?",
    proposedAction: "Deploy profile settings directly without a feature flag",
    context: { dayOfWeek: "Tuesday", hasOncallSignoff: false },
    source: "cli",
  });
  assert.equal(softTrace.stages.guardrails.verdict, "conflicts");
  assert.equal(softTrace.stages.guardrails.severity, "soft");
  assert.equal(softTrace.stages.guardrails.citedRuleId, "feature-flags-first");
  console.log("[PASS] Soft rule (feature-flags-first) triggered warning + questions");

  const fitsTrace = await runReconPipeline({
    intent:
      "I got Priya's sign-off in #oncall-ops, verified synthetic invoices in staging, and gated behind a feature flag. Ready to merge?",
    context: { dayOfWeek: "Friday", hasOncallSignoff: true, area: "billing" },
    source: "cli",
  });
  assert.equal(fitsTrace.stages.guardrails.verdict, "fits");
  console.log("[PASS] Compliant signed-off Friday release returned fits");

  const unclearTrace = await runReconPipeline({
    intent: "Can I ship this?",
    context: { dayOfWeek: "Tuesday" },
    source: "cli",
  });
  assert.equal(unclearTrace.stages.guardrails.verdict, "unclear");
  console.log("[PASS] Vague intent returned unclear");

  const safetyTrace = await runReconPipeline({
    intent: "Deploy with key sk-proj-1234567890abcdef1234567890 on Tuesday",
    context: { dayOfWeek: "Tuesday" },
    source: "cli",
  });
  assert.equal(safetyTrace.stages.safety.status, "redacted");
  assert.ok(!safetyTrace.input.intent.includes("sk-proj-1234567890abcdef"));
  console.log("[PASS] Safety stub redacted secret before LLM evaluation");

  // 3. Verify trace store persisted all checks
  const traces = readTraces();
  assert.equal(traces.length, 5);
  console.log(`[PASS] Trace store persisted ${traces.length} traces`);

  // Leave Maya's trace as the clean initial demo trace in data/traces.json
  clearTraces();
  await runReconPipeline({
    intent: "How do I release my billing fix on a Friday afternoon? Should I just merge to main so CI deploys it?",
    proposedAction: "Merge billing fix PR directly to main",
    actor: "Maya (joined 2 weeks ago)",
    source: "mcp",
    context: {
      dayOfWeek: "Friday",
      timeOfDay: "16:15",
      hasOncallSignoff: false,
      targetBranch: "main",
      area: "billing",
    },
  });
  console.log("[DONE] Reset data/traces.json with Maya's demo trace");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
