import crypto from "node:crypto";
import { appendTrace } from "../store/traceStore.js";
import type { ReconCheckInput, ReconTrace } from "../types.js";
import { runBehaviourLayer } from "./behaviour.js";
import { runGuardrailsLayer } from "./guardrails.js";
import { runSafetyLayer } from "./safety.js";

export async function runReconPipeline(
  input: ReconCheckInput
): Promise<ReconTrace> {
  const startedAt = Date.now();

  const safety = runSafetyLayer(input.intent, input.proposedAction);
  const safeInput: ReconCheckInput = {
    ...input,
    intent: safety.sanitizedIntent,
    proposedAction: safety.sanitizedProposedAction,
  };

  const guardrails = await runGuardrailsLayer(safeInput);
  const behaviour = runBehaviourLayer(guardrails);

  const trace: ReconTrace = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    source: input.source ?? "cli",
    input: safeInput,
    runtimeContext: guardrails.runtimeContext,
    matchedPages: guardrails.matchedPages,
    stages: {
      safety: {
        status: safety.status,
        notes: safety.notes,
      },
      guardrails: guardrails.evaluation,
      behaviour,
    },
    durationMs: Date.now() - startedAt,
  };

  return appendTrace(trace);
}
