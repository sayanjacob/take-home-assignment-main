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

export interface ReconTrace {
  id: string;
  timestamp: string;
  source: "mcp" | "ui" | "cli";
  input: {
    intent: string;
    proposedAction?: string;
    actor?: string;
    context?: {
      dayOfWeek?: string;
      timeOfDay?: string;
      hasOncallSignoff?: boolean;
      targetBranch?: string;
      area?: string;
    };
  };
  runtimeContext: {
    dayOfWeek: string;
    timeWindow: string;
    hasOncallSignoff: boolean;
    inferredTopics: string[];
  };
  matchedPages: MatchedPage[];
  stages: {
    safety: {
      status: "pass" | "redacted";
      notes: string[];
    };
    guardrails: {
      verdict: GuardrailVerdict;
      citedRuleId: string | null;
      citedRuleTitle: string | null;
      severity: NorthwindSeverity | null;
      why: string;
      missingPrerequisites: string[];
      deterministicOverride: boolean;
      provider: string;
      model: string;
    };
    behaviour: {
      mode: BehaviourMode;
      whoToAsk: string | null;
      questions: string[];
      response: string;
    };
  };
  durationMs: number;
}

export interface HealthResponse {
  ok: boolean;
  provider: string;
  pageCount: number;
}
