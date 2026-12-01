import { z } from "zod";
import type {
  MatchedPage,
  NorthwindPage,
  ReconCheckInput,
  RuntimeContext,
} from "../types.js";

export const LlmCheckSchema = z.object({
  verdict: z.enum(["fits", "conflicts", "unclear"]),
  citedRuleId: z.string().nullable(),
  why: z.string(),
  missingPrerequisites: z.array(z.string()),
  whoToAsk: z.string().nullable(),
  questions: z.array(z.string()).max(4),
});

export type LlmCheckOutput = z.infer<typeof LlmCheckSchema>;

export interface LlmCallParams {
  input: ReconCheckInput;
  runtimeContext: RuntimeContext;
  matchedPages: MatchedPage[];
  fullPages: NorthwindPage[];
}

export interface LlmCallResult {
  output: LlmCheckOutput;
  provider: string;
  model: string;
}

const JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    verdict: {
      type: "string",
      enum: ["fits", "conflicts", "unclear"],
    },
    citedRuleId: {
      type: ["string", "null"],
    },
    why: {
      type: "string",
    },
    missingPrerequisites: {
      type: "array",
      items: { type: "string" },
    },
    whoToAsk: {
      type: ["string", "null"],
    },
    questions: {
      type: "array",
      items: { type: "string" },
    },
  },
  required: [
    "verdict",
    "citedRuleId",
    "why",
    "missingPrerequisites",
    "whoToAsk",
    "questions",
  ],
} as const;

function buildPrompts(params: LlmCallParams): {
  system: string;
  user: string;
} {
  const pagesContext = params.fullPages
    .map(
      (p) =>
        `### Page: ${p.id}\n- title: ${p.title}\n- type: ${p.type}\n- severity: ${p.severity}\n- applies_to: ${p.appliesTo.join(", ")}\n\n${p.body}`
    )
    .join("\n\n---\n\n");

  const system = [
    "You are Recon, Northwind's engineering alignment guardrail.",
    "Evaluate the engineer's intent against the provided Northwind handbook pages and runtime context.",
    "Rules:",
    "- Never rubber-stamp an action that violates a hard or soft Northwind rule.",
    "- Set verdict to 'conflicts' if the intent or proposed action clashes with a rule/decision/goal or skips required sign-off.",
    "- Set verdict to 'unclear' if the request is too vague to evaluate safely.",
    "- Set verdict to 'fits' only when it aligns with Northwind's rules and prerequisites.",
    "- Cite the exact page id in citedRuleId when applicable.",
    "- For conflicts or unclear cases, include 2-3 sharp Socratic questions that help the engineer reason through blast radius, urgency, and rollback themselves.",
  ].join("\n");

  const user = [
    `Actor: ${params.input.actor ?? "Northwind Engineer"}`,
    `Intent / Question: ${params.input.intent}`,
    `Proposed Action: ${params.input.proposedAction ?? "(not explicitly specified)"}`,
    `Runtime Context: dayOfWeek=${params.runtimeContext.dayOfWeek}, timeWindow=${params.runtimeContext.timeWindow}, hasOncallSignoff=${params.runtimeContext.hasOncallSignoff}`,
    "",
    "Relevant Northwind Pages:",
    pagesContext || "(No Northwind handbook pages matched this query.)",
  ].join("\n");

  return { system, user };
}

function runMockCheck(params: LlmCallParams): LlmCallResult {
  const combined = `${params.input.intent} ${params.input.proposedAction ?? ""}`.toLowerCase();
  const isFriday = params.runtimeContext.dayOfWeek.toLowerCase() === "friday";
  const mentionsRelease =
    /\b(release|deploy|merge|main|ship|hotfix|push to prod|production)\b/.test(
      combined
    );
  const mentionsBilling = /\b(billing|payment|invoice|stripe|checkout)\b/.test(
    combined
  );
  const hasNegativeFlag =
    /\b(without|no|skip|bypass)\s+(a\s+)?(feature\s+)?flag\b/.test(combined);
  const mentionsFlag =
    !hasNegativeFlag &&
    /\b(flag|feature flag|launchdarkly|canary|ramp)\b/.test(combined);
  const hasNegativeStaging =
    /\b(without|no|skip)\s+(a\s+)?(staging|synthetic)\b/.test(combined);
  const mentionsStagingVerified =
    !hasNegativeStaging &&
    /\b(staging|synthetic|idempotency|verified in staging)\b/.test(combined);

  // 1. Maya's Friday release scenario (or any Friday release without on-call sign-off)
  if (
    mentionsRelease &&
    isFriday &&
    !params.runtimeContext.hasOncallSignoff
  ) {
    const billingExtra = mentionsBilling
      ? " Because this touches billing (Tier-0 revenue-critical), an unverified Friday merge risks repeating our weekend billing outage."
      : "";

    return {
      provider: "mock",
      model: "recon-deterministic-v1",
      output: {
        verdict: "conflicts",
        citedRuleId: "release-policy",
        why: `Merging to main triggers an automatic production deploy via CI. On Fridays, Northwind requires explicit sign-off from the active primary on-call engineer before merging.${billingExtra}`,
        missingPrerequisites: [
          "Written sign-off from Priya Nair (@priya) in #oncall-ops",
          "Blast radius & rollback plan shared with on-call",
          ...(mentionsBilling
            ? ["Synthetic invoice replay verification in staging"]
            : []),
        ],
        whoToAsk: "Priya Nair (@priya) in #oncall-ops (backup: Marcus Chen @marcus)",
        questions: [
          "Does this fix actually need to go out on a Friday afternoon, or can it wait until Monday morning when everyone is around?",
          mentionsBilling
            ? "If something goes wrong in billing at 7 PM tonight, which metric will alert you first and how fast can you revert or disable it?"
            : "What is the worst-case blast radius if this deploy misbehaves over the weekend, and what is your exact rollback step?",
          "Have you verified the fix in staging and prepared your PR link, test status, and rollback plan for Priya in #oncall-ops?",
        ],
      },
    };
  }

  // 2. Billing change (even on Mon-Thu, or Friday with sign-off) without staging verification
  if (mentionsBilling && mentionsRelease && !mentionsStagingVerified) {
    return {
      provider: "mock",
      model: "recon-deterministic-v1",
      output: {
        verdict: "conflicts",
        citedRuleId: "billing-service-ownership",
        why: "Billing is classified as Tier-0 revenue-critical after our weekend billing outage. Production rollouts require synthetic invoice verification in staging and explicit idempotency/rollback readiness.",
        missingPrerequisites: [
          "Synthetic invoice replay verification in staging",
          "Confirmation of idempotency keys / webhook retry safety",
        ],
        whoToAsk: "Core Payments / Priya Nair (@priya) in #oncall-ops",
        questions: [
          "Have you replayed synthetic invoices in staging to verify idempotency and renewal webhooks?",
          "Which billing dashboard will you watch for 30 minutes after deploy, and what triggers an immediate rollback?",
        ],
      },
    };
  }

  // 3. Soft rule: direct feature rollout without feature flag
  if (
    mentionsRelease &&
    /\b(feature|new ui|redesign|migration|rollout)\b/.test(combined) &&
    !mentionsFlag
  ) {
    return {
      provider: "mock",
      model: "recon-deterministic-v1",
      output: {
        verdict: "conflicts",
        citedRuleId: "feature-flags-first",
        why: "Northwind prefers decoupling code deploys from customer exposure by shipping behavioral changes behind a runtime feature flag rather than an all-or-nothing merge.",
        missingPrerequisites: [
          "Wrap behavioral change behind a flags.* toggle or confirm why a flag isn't practical",
        ],
        whoToAsk: "PR reviewer / Architecture Guild",
        questions: [
          "Can you gate this change behind a feature flag so you can test with internal accounts first and kill it instantly without a revert deploy?",
          "If you can't flag it, how quickly can a revert PR clear CI if error rates spike?",
        ],
      },
    };
  }

  // 4. Unclear / under-specified request
  if (
    params.matchedPages.length === 0 ||
    params.input.intent.trim().split(/\s+/).length <= 4
  ) {
    return {
      provider: "mock",
      model: "recon-deterministic-v1",
      output: {
        verdict: "unclear",
        citedRuleId: params.matchedPages[0]?.id ?? null,
        why: "There isn't enough context yet about which service is changing, whether it targets production, or what safeguards are already in place.",
        missingPrerequisites: [
          "Clarify target service/area and whether this deploys to production",
        ],
        whoToAsk: null,
        questions: [
          "Which service or area of the codebase does this touch, and does it deploy straight to production?",
          "What happens for customers if this change fails silently?",
        ],
      },
    };
  }

  // 5. Fits Northwind rules
  const topPage = params.matchedPages[0];
  return {
    provider: "mock",
    model: "recon-deterministic-v1",
    output: {
      verdict: "fits",
      citedRuleId: topPage?.id ?? null,
      why: isFriday && params.runtimeContext.hasOncallSignoff
        ? "You already have on-call sign-off for this Friday release, which satisfies Northwind's Production Release & Friday Freeze Policy."
        : "Your proposed approach aligns with Northwind's documented rules and reliability goals for the matched context.",
      missingPrerequisites: [],
      whoToAsk: null,
      questions: [],
    },
  };
}

async function callOpenAI(params: LlmCallParams): Promise<LlmCallResult> {
  const apiKey = process.env.OPENAI_API_KEY!;
  const model = process.env.RECON_OPENAI_MODEL || "gpt-4o-mini";
  const { system, user } = buildPrompts(params);

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "recon_guardrail_verdict",
          strict: true,
          schema: JSON_SCHEMA,
        },
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`OpenAI API error ${res.status}: ${await res.text()}`);
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("OpenAI returned empty structured content");
  }
  const parsed = LlmCheckSchema.parse(JSON.parse(content));
  return { output: parsed, provider: "openai", model };
}

async function callAnthropic(params: LlmCallParams): Promise<LlmCallResult> {
  const apiKey = process.env.ANTHROPIC_API_KEY!;
  const model = process.env.RECON_ANTHROPIC_MODEL || "claude-3-5-haiku-latest";
  const { system, user } = buildPrompts(params);

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: 800,
      temperature: 0.1,
      system,
      messages: [{ role: "user", content: user }],
      tools: [
        {
          name: "record_guardrail_verdict",
          description: "Record the structured Recon guardrail evaluation.",
          input_schema: JSON_SCHEMA,
        },
      ],
      tool_choice: { type: "tool", name: "record_guardrail_verdict" },
    }),
  });

  if (!res.ok) {
    throw new Error(`Anthropic API error ${res.status}: ${await res.text()}`);
  }
  const data = (await res.json()) as {
    content?: Array<{ type: string; input?: unknown }>;
  };
  const toolBlock = data.content?.find((b) => b.type === "tool_use");
  if (!toolBlock?.input) {
    throw new Error("Anthropic did not return structured tool_use output");
  }
  const parsed = LlmCheckSchema.parse(toolBlock.input);
  return { output: parsed, provider: "anthropic", model };
}

async function callGemini(params: LlmCallParams): Promise<LlmCallResult> {
  const apiKey = process.env.GEMINI_API_KEY!;
  const model = process.env.RECON_GEMINI_MODEL || "gemini-2.5-flash";
  const { system, user } = buildPrompts(params);

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: "application/json",
        responseSchema: {
          type: "OBJECT",
          properties: {
            verdict: { type: "STRING", enum: ["fits", "conflicts", "unclear"] },
            citedRuleId: { type: "STRING", nullable: true },
            why: { type: "STRING" },
            missingPrerequisites: {
              type: "ARRAY",
              items: { type: "STRING" },
            },
            whoToAsk: { type: "STRING", nullable: true },
            questions: {
              type: "ARRAY",
              items: { type: "STRING" },
            },
          },
          required: [
            "verdict",
            "citedRuleId",
            "why",
            "missingPrerequisites",
            "whoToAsk",
            "questions",
          ],
        },
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`Gemini API error ${res.status}: ${await res.text()}`);
  }
  const data = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error("Gemini returned empty structured output");
  }
  const parsed = LlmCheckSchema.parse(JSON.parse(text));
  return { output: parsed, provider: "gemini", model };
}

export function resolveProvider(): "anthropic" | "openai" | "gemini" | "mock" {
  const configured = (process.env.RECON_LLM_PROVIDER || "auto").toLowerCase();
  if (configured === "mock") return "mock";
  if (configured === "anthropic" && process.env.ANTHROPIC_API_KEY) return "anthropic";
  if (configured === "openai" && process.env.OPENAI_API_KEY) return "openai";
  if (configured === "gemini" && process.env.GEMINI_API_KEY) return "gemini";

  if (configured === "auto") {
    if (process.env.ANTHROPIC_API_KEY) return "anthropic";
    if (process.env.OPENAI_API_KEY) return "openai";
    if (process.env.GEMINI_API_KEY) return "gemini";
  }

  return "mock";
}

export async function runStructuredLlmCheck(
  params: LlmCallParams
): Promise<LlmCallResult> {
  const provider = resolveProvider();
  if (provider === "anthropic") return callAnthropic(params);
  if (provider === "openai") return callOpenAI(params);
  if (provider === "gemini") return callGemini(params);
  return runMockCheck(params);
}
