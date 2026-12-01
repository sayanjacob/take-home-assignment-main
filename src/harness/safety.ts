export interface SafetyResult {
  status: "pass" | "redacted";
  sanitizedIntent: string;
  sanitizedProposedAction?: string;
  notes: string[];
}

const SECRET_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: "API key", regex: /\b(sk-[a-zA-Z0-9_-]{16,}|AIza[0-9A-Za-z_-]{20,})\b/g },
  { label: "Bearer token", regex: /Bearer\s+[a-zA-Z0-9._-]{16,}/gi },
];

function redactSecrets(text: string, notes: string[]): { text: string; redacted: boolean } {
  let out = text;
  let redacted = false;
  for (const pattern of SECRET_PATTERNS) {
    if (pattern.regex.test(out)) {
      pattern.regex.lastIndex = 0;
      out = out.replace(pattern.regex, `[REDACTED_${pattern.label.toUpperCase().replace(/\s+/g, "_")}]`);
      notes.push(`Redacted potential ${pattern.label} before LLM evaluation.`);
      redacted = true;
    }
  }
  return { text: out, redacted };
}

/**
 * Layer 1: Safety (lightweight stub).
 * Full production approach is documented in the README:
 * secret/PII redaction, destructive command gating, and prompt-injection isolation.
 */
export function runSafetyLayer(
  intent: string,
  proposedAction?: string
): SafetyResult {
  const notes: string[] = [];
  const intentCheck = redactSecrets(intent.trim(), notes);
  let actionText = proposedAction?.trim();
  let redacted = intentCheck.redacted;

  if (actionText) {
    const actionCheck = redactSecrets(actionText, notes);
    actionText = actionCheck.text;
    redacted = redacted || actionCheck.redacted;
  }

  if (!redacted) {
    notes.push("No secrets or credentials detected in input.");
  }

  return {
    status: redacted ? "redacted" : "pass",
    sanitizedIntent: intentCheck.text,
    sanitizedProposedAction: actionText,
    notes,
  };
}
