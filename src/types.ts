export type NorthwindPageType = "rule" | "goal" | "decision";
export type NorthwindSeverity = "hard" | "soft";
export type GuardrailVerdict = "fits" | "conflicts" | "unclear";
export type BehaviourMode = "stop_and_coach" | "warn_and_question" | "assist";

export interface NorthwindPage {
  id: string;
  title: string;
  type: NorthwindPageType;
  severity: NorthwindSeverity;
  appliesTo: string[];
  owner?: string;
  updated?: string;
  filePath: string;
  body: string;
}

export interface MatchedPage {
  id: string;
  title: string;
  type: NorthwindPageType;
  severity: NorthwindSeverity;
  score: number;
  matchedTerms: string[];
  excerpt: string;
}

export interface ReconContextInput {
  dayOfWeek?: string;
  timeOfDay?: string;
  hasOncallSignoff?: boolean;
  targetBranch?: string;
  area?: string;
}

export interface ReconCheckInput {
  intent: string;
  proposedAction?: string;
  actor?: string;
  context?: ReconContextInput;
  source?: "mcp" | "ui" | "cli";
}

export interface RuntimeContext {
  dayOfWeek: string;
  timeWindow: string;
  hasOncallSignoff: boolean;
  inferredTopics: string[];
}

export interface GuardrailEvaluation {
  verdict: GuardrailVerdict;
  citedRuleId: string | null;
  citedRuleTitle: string | null;
  severity: NorthwindSeverity | null;
  why: string;
  missingPrerequisites: string[];
  deterministicOverride: boolean;
  provider: string;
  model: string;
}

export interface BehaviourOutput {
  mode: BehaviourMode;
  whoToAsk: string | null;
  questions: string[];
  response: string;
}

export interface ReconTrace {
  id: string;
  timestamp: string;
  source: "mcp" | "ui" | "cli";
  input: ReconCheckInput;
  runtimeContext: RuntimeContext;
  matchedPages: MatchedPage[];
  stages: {
    safety: {
      status: "pass" | "redacted";
      notes: string[];
    };
    guardrails: GuardrailEvaluation;
    behaviour: BehaviourOutput;
  };
  durationMs: number;
}
