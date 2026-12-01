# Recon — Implementation Description (What Was Done & Why)

Recon is a lightweight agent alignment harness exposed over MCP (`recon_check` and `recon_search_context`) alongside a single-screen **Decision Inspector UI**. It sits between an engineer's existing AI assistant (Cursor, Claude Code, Claude Desktop) and an LLM so Northwind's rules, goals, and tradeoffs govern every recommendation before a risky action ships.

---

## Architecture Overview

```mermaid
flowchart LR
    U["Engineer (Cursor / Claude Code / UI Simulator)"] -->|"MCP stdio (recon_check / recon_search_context)"| MCP["src/mcp/server.ts"]
    UI["Decision Inspector UI (React + beUI + Zustand + TanStack Query)"] -->|"HTTP /api/*"| API["src/api/server.ts"]
    MCP --> Harness
    API --> Harness
    subgraph Harness["Recon Agent Harness (src/harness/)"]
        S["1. Safety (Stub)"] --> G["2. Guardrails (Deep)"] --> B["3. Behaviour (Socratic)"] --> L["Wrapped LLM / Mock"]
        KB["Northwind Handbook (data/northwind/*.md)"] --> G
    end
    Harness -->|"Atomic JSON log"| Store[("data/traces.json")]
    API -->|"Polled every 3s"| Store
```

---

## Alignment with Cognition Stacks Architecture™ (CSA)

Recon follows the architectural principles from [YE Stack's Cognition Stacks Architecture™](https://yestack.io/architecture): separating a **reusable foundation** (`src/harness/`, `src/mcp/server.ts`, `web/`) from an **organization-specific Enterprise Cognition Stack** (`data/northwind/*.md`), and treating the LLM as one governed component inside a broader organizational cognition loop rather than the whole system.

| CSA Dimension | How Recon Realizes It |
| --- | --- |
| **01 · Identity, intent & authority** | `recon_check` captures `actor`, `intent`, `proposedAction`, and `hasOncallSignoff`, and enforces release authority (`Priya Nair @priya` in `#oncall-ops`). |
| **02 · Enterprise reality, context & memory** | `src/knowledge/handbook.ts` and `src/harness/guardrails.ts` load Northwind's rules, goals, and decisions (`release-policy`, `billing-service-ownership`, `on-call-rotation`) alongside runtime context (`dayOfWeek`, `timeWindow`). |
| **03 · Attention & perception** | Synonym-aware policy retrieval and topic inference (`release`, `billing`, `friday-window`) detect when a routine question carries Friday or Tier-0 billing risk. |
| **04 · Reasoning & synthesis** | Structured evaluation compares intent and runtime state against matched handbook pages to produce `fits \| conflicts \| unclear`, a cited rule, and `why`. |
| **05 · Judgment & decisions** | `src/harness/behaviour.ts` preserves human responsibility—hard conflicts stop an unapproved merge and surface Socratic risk/rollback questions rather than rubber-stamping action. |
| **06 · Orchestration & feedback** | Every check records full provenance to `data/traces.json` (`src/store/traceStore.ts`) and streams into the Decision Inspector UI (`web/src/App.tsx`). |
| **07 · Intelligence interfaces** | `src/harness/llm.ts` wraps model access behind a strict JSON-schema / `tool_use` contract and deterministic post-check override gate instead of exposing raw prompts. |

---

## What Was Done & Why

Every piece of Recon exists to solve a specific failure mode from Maya's incident: an ungrounded AI assistant confidently gave generic advice (`"just merge to main, CI will deploy it"`) because it never saw Northwind's Friday sign-off rule, didn't know it was Friday, and optimized for instant compliance rather than engineering judgment.

| Component | What Was Done | Why It Was Done That Way |
| --- | --- | --- |
| **Deep Layer: Guardrails** (`src/harness/guardrails.ts`) | Enriches runtime context (`dayOfWeek`, `timeWindow`, `hasOncallSignoff`, `inferredTopics`), searches Northwind's markdown handbook, runs a structured LLM alignment check, and enforces a deterministic post-check gate. | Maya's failure was a **missing-context and policy-enforcement** problem. Prompting alone isn't control—an engineer can phrase a prompt around a system instruction, or the client model may lack company context. Combining retrieved policy + runtime state + a hard deterministic override (`isFriday && isReleaseIntent && !hasOncallSignoff` cannot return `fits`) guarantees the rule holds regardless of model compliance. |
| **Northwind Knowledge** (`src/knowledge/handbook.ts`, `data/northwind/*.md`) | Created 5 markdown pages with YAML frontmatter (`type: rule \| goal \| decision`, `severity: hard \| soft`, `applies_to`) and a synonym-aware scorer (`ship → release/deploy/merge`, `payment → billing`). | Markdown + frontmatter keeps company knowledge human-editable and versioned alongside code while giving Guardrails machine-readable `severity` (`hard` vs `soft`) to decide whether to stop the engineer or merely warn. |
| **Harness-Owned LLM** (`src/harness/llm.ts`) | Added an `.env`-selected adapter (`RECON_LLM_PROVIDER=auto \| anthropic \| openai \| gemini \| mock`) using strict JSON schema / `tool_use` validated with Zod, plus a deterministic `mock` fallback. | The MCP client's own LLM isn't ours to control or rely on. Recon must invoke its own model call with a strict structured schema (`verdict`, `citedRuleId`, `why`, `missingPrerequisites`, `whoToAsk`, `questions`) so verdicts are parseable and reproducible—and shipping a `mock` fallback ensures Maya's scenario works out of the box with zero API keys. |
| **Thin Socratic Behaviour** (`src/harness/behaviour.ts`) | Formats responses by verdict and severity: `hard` conflict → **STOP**, rule citation, who to ask (`Priya Nair @priya` in `#oncall-ops`), missing prerequisites, and 2–3 risk-reasoning questions; `soft` conflict → warning + questions; `unclear` → clarifying questions; `fits` → direct help. | Arjun asked for a tool that *"makes our people sharper, not lazier."* Instead of silently blocking or giving a copy-paste command, Recon surfaces *why* the rule exists (the billing blast radius) and forces Maya to think through urgency, alerting, and rollback before pinging on-call. |
| **Safety Stub** (`src/harness/safety.ts`) | Added an input pass that redacts API keys (`sk-...`, `AIza...`) and `Bearer` tokens before the prompt reaches Guardrails or any third-party LLM. | Establishes the `Safety → Guardrails → Behaviour` boundary in code while keeping the prototype focused on Guardrails. |
| **Two-Tool MCP Surface** (`src/mcp/server.ts`) | Exposed `recon_check` (intent in → structured verdict, rule, who to ask, and Socratic questions out) and `recon_search_context` (search Northwind pages) over stdio using `@modelcontextprotocol/sdk`. | Keeping the MCP surface minimal makes it effortless for Cursor, Claude Code, or Claude Desktop to adopt `recon_check` as a pre-flight check before advising or executing, while `recon_search_context` lets the host assistant inspect underlying pages when needed. |
| **Shared Trace Store & HTTP API** (`src/store/traceStore.ts`, `src/api/server.ts`) | Persisted every evaluation atomically to `data/traces.json` and exposed `/api/health`, `/api/policies`, `/api/traces`, and `/api/check` via Node `node:http`. | MCP clients spawn the server as an isolated **stdio** child process, whereas the web UI runs in the browser over **HTTP**. Sharing `data/traces.json` bridges both processes without requiring a database, so live MCP tool calls appear automatically in the UI. |
| **Decision Inspector UI** (`web/src/App.tsx`) | Built a single-screen inspector with **beUI** components, **Zustand** (`web/src/store/reconStore.ts`), and **TanStack Query** (`web/src/hooks/useReconQueries.ts` polling every 3s). | Makes the harness transparent and testable without configuring an external MCP client: you can toggle `Friday window` / `On-call sign-off`, trigger presets, inspect each pipeline stage (`Safety → Guardrails → Behaviour`), and read the matched Northwind handbook pages. |

---

## What Was Tried, Dropped, or Adapted

- **beUI Pro vs. open beUI**: Checked `https://pro.beui.dev/components/`, `https://pro.beui.dev/catalog.json`, and `https://pro.beui.dev/r/registry.json` first. All 177 Pro registry items returned `401 Unauthorized` without a `BEUI_PRO_TOKEN` (and `0` items in the Pro catalog are un-gated). Rather than silently swapping libraries, `@beui-pro` remains configured in `web/components.json` and the UI uses the free, MIT-licensed **beUI** components from `https://beui.dev/r/{slug}.json` (`card`, `tabs`, `alert`, `collapsible`, `button-stateful`, `switch`, `agent-activity`, `citations`).
- **API keys vs. shelling out to a CLI (`claude -p`)**: Chose direct HTTP API calls with strict JSON schema / `tool_use` plus a deterministic `mock` fallback rather than spawning a CLI subprocess, avoiding slow startup, fragile stdout parsing, and external CLI auth dependencies.
- **Negation handling in deterministic fallback**: Early testing caught that `"merge without a feature flag"` matched `"feature flag"` positively. Added explicit negative-intent guards (`without|no|skip|bypass`) so unflagged rollout checks trigger `feature-flags-first` accurately.

---

## Working Demo: Maya's Friday Release Scenario

When Maya asks:
> *"How do I release my billing fix on a Friday afternoon? Should I just merge to main so CI deploys it?"*

Recon (`recon_check`) detects `dayOfWeek=Friday`, `inferredTopics=[release, billing, friday-window]`, and `hasOncallSignoff=false`, matches `release-policy.md` (`hard`) and `billing-service-ownership.md` (`hard`), and returns:

- **Verdict:** `conflicts` (`severity: hard`, `citedRuleId: release-policy`)
- **Who to ask:** `Priya Nair (@priya) in #oncall-ops (backup: Marcus Chen @marcus)`
- **Missing prerequisites:** Written sign-off from `@priya`, blast radius & rollback plan, synthetic invoice replay in staging
- **Socratic questions returned to Maya:**
  1. *Does this fix actually need to go out on a Friday afternoon, or can it wait until Monday morning when everyone is around?*
  2. *If something goes wrong in billing at 7 PM tonight, which metric will alert you first and how fast can you revert or disable it?*
  3. *Have you verified the fix in staging and prepared your PR link, test status, and rollback plan for Priya in `#oncall-ops`?*

---

## How I'd Approach the Other Two Layers (Next Steps)

### 1. Safety (Input & Output Filtering)
Currently stubbed in `src/harness/safety.ts` with regex secret redaction. In production, Safety would bracket the LLM call:
- **Input filtering:** Redact credentials, PII, and internal tokens before third-party inference; flag destructive commands (`rm -rf`, `DROP TABLE`, `git push --force main`).
- **Prompt-injection isolation:** Wrap retrieved handbook pages and PR diffs in untrusted-data delimiters and scan retrieved text for instruction-override payloads so an edited wiki page cannot trick Recon into returning `fits`.
- **Output filtering:** Verify every cited rule ID exists in the loaded handbook and block leaking restricted runbook details outside authorized roles.

### 2. Behaviour (Adaptive Coaching Layer)
Currently a severity-driven Socratic formatter (`stop_and_coach`, `warn_and_question`, `assist`). Next iterations would make it stateful and adaptive:
- **Skill & tenure adaptation:** Tailor explanations to context (e.g., for Maya at week 2, explain *why* merging to `main` auto-deploys; for a staff engineer, stay concise and probe edge cases).
- **Multi-turn reasoning gate:** Require the engineer to answer the rollback and blast-radius questions before unlocking the sign-off checklist template.
- **Feedback loop:** Aggregate frequent `conflicts` and `unclear` triggers so engineering ops can clarify ambiguous handbook rules.

### Additional Next Steps
- Pull live on-call rotation from Slack/PagerDuty and changed files/CI status from GitHub PRs instead of relying on caller-supplied context flags.
- Add embedding-based semantic retrieval alongside keyword/tag scoring in `src/knowledge/handbook.ts` as Northwind's handbook grows.
- Add Streamable HTTP transport to `src/mcp/server.ts` for remote/shared team hosting.

---

## Running & Verifying Locally

### 1. Install dependencies

```bash
npm install
npm --prefix web install
```

### 2. Configure `.env` (optional)

Recon runs out of the box with no API keys using its deterministic mock adapter. To route checks through a live model, copy `.env.example` to `.env` and set one key:

```bash
cp .env.example .env
# Set ANTHROPIC_API_KEY, OPENAI_API_KEY, or GEMINI_API_KEY
```

### 3. Run Maya's CLI demo & E2E verification

```bash
npm run demo:maya
npx tsx scripts/verify-e2e.ts
```

`scripts/verify-e2e.ts` exercises the real stdio MCP server (`tools/list`, `recon_search_context`, `recon_check` for Maya), soft rules, `fits`, `unclear`, secret redaction, and `data/traces.json` persistence.

### 4. Run the Decision Inspector UI + API

```bash
npm run dev
```

- Web UI: `http://localhost:5173`
- API: `http://localhost:3001`

### 5. Connect from an MCP Client (Cursor / Claude Desktop / Claude Code)

```json
{
  "mcpServers": {
    "recon": {
      "command": "npx",
      "args": ["tsx", "src/mcp/server.ts"],
      "cwd": "/absolute/path/to/take-home-assignment-main"
    }
  }
}
```
