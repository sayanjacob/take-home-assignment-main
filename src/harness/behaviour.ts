import type { BehaviourMode, BehaviourOutput } from "../types.js";
import type { GuardrailStageResult } from "./guardrails.js";

/**
 * Layer 3: Behaviour (Thin Socratic Layer).
 * Severity decides the response posture:
 * - hard conflict: stop, state the rule & who to ask, ask 2-3 risk-reasoning questions.
 * - soft conflict: warn, cite the soft rule/goal, ask reflection questions.
 * - unclear: ask clarifying questions before advising.
 * - fits: help directly.
 */
export function runBehaviourLayer(
  guardrails: GuardrailStageResult
): BehaviourOutput {
  const { evaluation, whoToAsk, questions } = guardrails;

  let mode: BehaviourMode = "assist";
  if (evaluation.verdict === "conflicts") {
    mode =
      evaluation.severity === "hard" ? "stop_and_coach" : "warn_and_question";
  } else if (evaluation.verdict === "unclear") {
    mode = "warn_and_question";
  }

  const lines: string[] = [];

  if (mode === "stop_and_coach") {
    lines.push(
      `STOP — Do not just merge to \`main\`. This conflicts with a **hard** Northwind rule${evaluation.citedRuleTitle ? `: **${evaluation.citedRuleTitle}** (\`${evaluation.citedRuleId}\`)` : ""}.`
    );
    lines.push("");
    lines.push(`**Why:** ${evaluation.why}`);
    if (whoToAsk) {
      lines.push(`**Who to ask:** ${whoToAsk}`);
    }
    if (evaluation.missingPrerequisites.length > 0) {
      lines.push("**Before proceeding, you need:**");
      for (const req of evaluation.missingPrerequisites) {
        lines.push(`- ${req}`);
      }
    }
    if (questions.length > 0) {
      lines.push("");
      lines.push("**Think through these before asking for sign-off:**");
      questions.forEach((q, idx) => {
        lines.push(`${idx + 1}. ${q}`);
      });
    }
  } else if (mode === "warn_and_question") {
    const label =
      evaluation.verdict === "unclear" ? "PAUSE & CLARIFY" : "HEADS-UP";
    lines.push(
      `**${label}**${evaluation.citedRuleTitle ? ` — Relevant Northwind guidance: **${evaluation.citedRuleTitle}** (\`${evaluation.citedRuleId}\`)` : "."}`
    );
    lines.push("");
    lines.push(`**Why:** ${evaluation.why}`);
    if (whoToAsk) {
      lines.push(`**Who to check with:** ${whoToAsk}`);
    }
    if (questions.length > 0) {
      lines.push("");
      lines.push("**Questions to check your assumptions:**");
      questions.forEach((q, idx) => {
        lines.push(`${idx + 1}. ${q}`);
      });
    }
  } else {
    lines.push(
      `**FITS NORTHWIND POLICY**${evaluation.citedRuleTitle ? ` — Aligned with **${evaluation.citedRuleTitle}** (\`${evaluation.citedRuleId}\`)` : "."}`
    );
    lines.push("");
    lines.push(evaluation.why);
    lines.push(
      "You are clear to proceed with standard PR review, passing CI checks, and post-merge monitoring."
    );
  }

  return {
    mode,
    whoToAsk,
    questions,
    response: lines.join("\n"),
  };
}
