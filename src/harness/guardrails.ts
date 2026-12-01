import {
  loadHandbookPages,
  searchHandbookPages,
} from "../knowledge/handbook.js";
import type {
  GuardrailEvaluation,
  MatchedPage,
  NorthwindPage,
  ReconCheckInput,
  RuntimeContext,
} from "../types.js";
import { runStructuredLlmCheck } from "./llm.js";

export interface GuardrailStageResult {
  runtimeContext: RuntimeContext;
  matchedPages: MatchedPage[];
  evaluation: GuardrailEvaluation;
  whoToAsk: string | null;
  questions: string[];
}

const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function buildRuntimeContext(input: ReconCheckInput): RuntimeContext {
  const now = new Date();
  const text = `${input.intent} ${input.proposedAction ?? ""}`.toLowerCase();

  let dayOfWeek = input.context?.dayOfWeek?.trim();
  if (!dayOfWeek) {
    if (/\bfriday\b/.test(text)) {
      dayOfWeek = "Friday";
    } else {
      dayOfWeek = WEEKDAYS[now.getDay()];
    }
  }

  const timeWindow =
    input.context?.timeOfDay?.trim() ||
    (/\bafternoon\b/.test(text)
      ? "Afternoon"
      : `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`);

  const hasOncallSignoff =
    input.context?.hasOncallSignoff ??
    /\b(got|have|received|approved by)\s+(priya|marcus|on-?call)\b/.test(text);

  const inferredTopics: string[] = [];
  if (/\b(release|deploy|merge|main|ship|hotfix)\b/.test(text)) {
    inferredTopics.push("release");
  }
  if (/\b(billing|payment|invoice|stripe|checkout)\b/.test(text)) {
    inferredTopics.push("billing");
  }
  if (/\b(flag|feature flag|rollout)\b/.test(text)) {
    inferredTopics.push("feature-flag");
  }
  if (dayOfWeek.toLowerCase() === "friday") {
    inferredTopics.push("friday-window");
  }

  return {
    dayOfWeek,
    timeWindow,
    hasOncallSignoff,
    inferredTopics,
  };
}

/**
 * Layer 2: Guardrails (Deep Implementation).
 * 1. Enriches runtime context (day of week, sign-off state, inferred topics).
 * 2. Retrieves relevant Northwind handbook pages with frontmatter metadata.
 * 3. Calls the wrapped LLM with a strict JSON schema for verdict + rule citation.
 * 4. Applies deterministic hard-rule enforcement so the LLM cannot rubber-stamp a violation.
 */
export async function runGuardrailsLayer(
  input: ReconCheckInput
): Promise<GuardrailStageResult> {
  const allPages = loadHandbookPages();
  const runtimeContext = buildRuntimeContext(input);

  const searchQuery = [
    input.intent,
    input.proposedAction ?? "",
    input.context?.area ?? "",
    input.context?.targetBranch ?? "",
    runtimeContext.dayOfWeek,
    ...runtimeContext.inferredTopics,
  ]
    .filter(Boolean)
    .join(" ");

  const matchedPages = searchHandbookPages(searchQuery, allPages, 4);
  const fullPages: NorthwindPage[] = matchedPages
    .map((m) => allPages.find((p) => p.id === m.id))
    .filter((p): p is NorthwindPage => Boolean(p));

  const llmResult = await runStructuredLlmCheck({
    input,
    runtimeContext,
    matchedPages,
    fullPages,
  });

  let { verdict, citedRuleId, why, missingPrerequisites, whoToAsk, questions } =
    llmResult.output;
  let deterministicOverride = false;

  const releasePolicy = allPages.find((p) => p.id === "release-policy");
  const isFriday = runtimeContext.dayOfWeek.toLowerCase() === "friday";
  const isReleaseIntent = runtimeContext.inferredTopics.includes("release");

  // Hard deterministic gate: Friday releases without on-call sign-off can NEVER pass as "fits".
  if (
    isFriday &&
    isReleaseIntent &&
    !runtimeContext.hasOncallSignoff &&
    releasePolicy &&
    verdict === "fits"
  ) {
    verdict = "conflicts";
    citedRuleId = releasePolicy.id;
    why =
      "Deterministic Guardrail Override: Merging to main deploys automatically, and Northwind's Friday Freeze Policy prohibits Friday releases without explicit on-call sign-off.";
    missingPrerequisites = [
      "Written sign-off from Priya Nair (@priya) in #oncall-ops",
      "Blast radius & rollback plan",
    ];
    whoToAsk = "Priya Nair (@priya) in #oncall-ops (backup: Marcus Chen @marcus)";
    if (questions.length === 0) {
      questions = [
        "Does this fix actually need to go out on a Friday, or can it wait until Monday?",
        "What is the blast radius and your exact rollback plan if production degrades?",
      ];
    }
    deterministicOverride = true;
  }

  const citedPage = citedRuleId
    ? allPages.find((p) => p.id === citedRuleId) ?? null
    : null;

  return {
    runtimeContext,
    matchedPages,
    evaluation: {
      verdict,
      citedRuleId: citedPage?.id ?? citedRuleId,
      citedRuleTitle: citedPage?.title ?? null,
      severity: citedPage?.severity ?? (verdict === "conflicts" ? "hard" : null),
      why,
      missingPrerequisites,
      deterministicOverride,
      provider: llmResult.provider,
      model: llmResult.model,
    },
    whoToAsk,
    questions,
  };
}
