import "dotenv/config";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { runReconPipeline } from "../harness/pipeline.js";
import {
  loadHandbookPages,
  searchHandbookPages,
} from "../knowledge/handbook.js";

const server = new McpServer({
  name: "recon",
  version: "0.1.0",
});

server.tool(
  "recon_check",
  "Check an engineer's intent or proposed action against Northwind's rules, goals, and decisions before advising or acting. Returns a structured verdict (fits | conflicts | unclear), cited Northwind page, and Socratic coaching questions.",
  {
    intent: z
      .string()
      .min(1)
      .describe("The engineer's question, goal, or what they are trying to do."),
    proposedAction: z
      .string()
      .optional()
      .describe(
        "Optional concrete action being considered (e.g., 'merge PR to main')."
      ),
    actor: z
      .string()
      .optional()
      .describe("Optional engineer name or role (e.g., 'Maya, joined 2 weeks ago')."),
    dayOfWeek: z
      .string()
      .optional()
      .describe(
        "Optional day override for testing/simulation (e.g., 'Friday'). Defaults to current day."
      ),
    hasOncallSignoff: z
      .boolean()
      .optional()
      .describe("Whether active on-call sign-off has already been obtained."),
    area: z
      .string()
      .optional()
      .describe("Optional service or domain area (e.g., 'billing')."),
  },
  async (args) => {
    const trace = await runReconPipeline({
      intent: args.intent,
      proposedAction: args.proposedAction,
      actor: args.actor,
      source: "mcp",
      context: {
        dayOfWeek: args.dayOfWeek,
        hasOncallSignoff: args.hasOncallSignoff,
        area: args.area,
      },
    });

    const { guardrails, behaviour } = trace.stages;
    const payload = {
      traceId: trace.id,
      verdict: guardrails.verdict,
      severity: guardrails.severity,
      citedRuleId: guardrails.citedRuleId,
      citedRuleTitle: guardrails.citedRuleTitle,
      why: guardrails.why,
      whoToAsk: behaviour.whoToAsk,
      missingPrerequisites: guardrails.missingPrerequisites,
      questions: behaviour.questions,
      guidance: behaviour.response,
    };

    return {
      content: [
        {
          type: "text",
          text: `${behaviour.response}\n\n---\nStructured Verdict:\n${JSON.stringify(payload, null, 2)}`,
        },
      ],
    };
  }
);

server.tool(
  "recon_search_context",
  "Look up Northwind handbook pages (rules, goals, and engineering decisions) matching a query.",
  {
    query: z
      .string()
      .min(1)
      .describe("Keywords or topic to search in Northwind's handbook."),
    limit: z
      .number()
      .int()
      .min(1)
      .max(10)
      .optional()
      .describe("Maximum number of pages to return (default 4)."),
  },
  async ({ query, limit }) => {
    const allPages = loadHandbookPages();
    const matches = searchHandbookPages(query, allPages, limit ?? 4);

    const results = matches.map((m) => {
      const full = allPages.find((p) => p.id === m.id);
      return {
        id: m.id,
        title: m.title,
        type: m.type,
        severity: m.severity,
        score: m.score,
        matchedTerms: m.matchedTerms,
        body: full?.body ?? m.excerpt,
      };
    });

    return {
      content: [
        {
          type: "text",
          text:
            results.length > 0
              ? JSON.stringify(results, null, 2)
              : "No Northwind handbook pages matched that query.",
        },
      ],
    };
  }
);

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Recon MCP server running on stdio");
}

main().catch((err) => {
  console.error("Fatal Recon MCP server error:", err);
  process.exit(1);
});
