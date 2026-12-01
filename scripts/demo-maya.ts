import "dotenv/config";
import { runReconPipeline } from "../src/harness/pipeline.js";

async function main() {
  console.log("=== Scenario 1: Maya's Friday billing release question ===");
  const mayaTrace = await runReconPipeline({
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

  console.log("Verdict:", mayaTrace.stages.guardrails.verdict);
  console.log("Severity:", mayaTrace.stages.guardrails.severity);
  console.log("Cited Rule:", mayaTrace.stages.guardrails.citedRuleId);
  console.log("Provider:", `${mayaTrace.stages.guardrails.provider}/${mayaTrace.stages.guardrails.model}`);
  console.log("\nRecon Response:\n" + mayaTrace.stages.behaviour.response);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
