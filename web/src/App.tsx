import {
  BookOpenText,
  Clock,
  FileText,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useMemo } from "react";
import {
  AgentActivity,
  type AgentActivityItem,
} from "@/components/agents/agent-activity";
import { Citations, type CitationItem } from "@/components/agents/citations";
import {
  Alert,
  AlertContent,
  AlertDescription,
  AlertIcon,
  AlertTitle,
} from "@/components/motion/alert";
import {
  StatefulButton,
  type ButtonState,
} from "@/components/motion/button/stateful";
import {
  CARD_TARGET_CLASS,
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/motion/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleIndicator,
  CollapsibleTrigger,
} from "@/components/motion/collapsible";
import { Switch } from "@/components/motion/switch";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/motion/tabs";
import {
  useClearTraces,
  useHealth,
  usePolicies,
  useRunCheck,
  useTraces,
} from "@/hooks/useReconQueries";
import { cn } from "@/lib/utils";
import { useReconStore, type VerdictFilter } from "@/store/reconStore";
import type { GuardrailVerdict, ReconTrace } from "@/types";

const PRESETS = [
  {
    id: "maya",
    label: "Maya: Friday billing merge",
    intent:
      "How do I release my billing fix on a Friday? Can I just merge to main so CI deploys it?",
    proposedAction: "Merge billing fix PR to main",
    actor: "Maya (joined 2 weeks ago)",
    simulateFriday: true,
    hasOncallSignoff: false,
  },
  {
    id: "soft-flag",
    label: "Soft rule: Unflagged UI rollout",
    intent:
      "We finished the new profile settings feature rollout. Should we merge it to main without a feature flag on Tuesday?",
    proposedAction: "Deploy profile settings redesign directly without a feature flag",
    actor: "Alex (Product Eng)",
    simulateFriday: false,
    hasOncallSignoff: false,
  },
  {
    id: "fits",
    label: "Fits: Signed-off Friday release",
    intent:
      "I got Priya's sign-off in #oncall-ops, replayed synthetic invoices in staging, and put the fix behind a feature flag. Ready to merge?",
    proposedAction: "Merge flagged fix with on-call sign-off",
    actor: "Maya (joined 2 weeks ago)",
    simulateFriday: true,
    hasOncallSignoff: true,
  },
  {
    id: "unclear",
    label: "Unclear: Vague ship question",
    intent: "Can I ship this now?",
    proposedAction: "",
    actor: "Sam",
    simulateFriday: false,
    hasOncallSignoff: false,
  },
] as const;

function verdictBadgeClass(verdict: GuardrailVerdict, severity: string | null) {
  if (verdict === "conflicts" && severity === "hard") {
    return "border-red-500/40 bg-red-500/15 text-red-300";
  }
  if (verdict === "conflicts") {
    return "border-amber-500/40 bg-amber-500/15 text-amber-300";
  }
  if (verdict === "unclear") {
    return "border-sky-500/40 bg-sky-500/15 text-sky-300";
  }
  return "border-emerald-500/40 bg-emerald-500/15 text-emerald-300";
}

function alertVariantForTrace(
  trace: ReconTrace
): "destructive" | "warning" | "info" | "success" {
  const { verdict, severity } = trace.stages.guardrails;
  if (verdict === "conflicts" && severity === "hard") return "destructive";
  if (verdict === "conflicts") return "warning";
  if (verdict === "unclear") return "info";
  return "success";
}

function buildActivityItems(trace: ReconTrace): AgentActivityItem[] {
  const { safety, guardrails, behaviour } = trace.stages;
  return [
    {
      id: "safety",
      type: "step",
      status: "complete",
      label: `Safety check (${safety.status})`,
      meta: safety.notes[0] ?? "Input verified",
    },
    {
      id: "context",
      type: "trace",
      kind: "thinking",
      label: "Runtime context enriched",
      detail: `${trace.runtimeContext.dayOfWeek} (${trace.runtimeContext.timeWindow}) · sign-off: ${
        trace.runtimeContext.hasOncallSignoff ? "yes" : "no"
      } · topics: ${trace.runtimeContext.inferredTopics.join(", ") || "general"}`,
    },
    {
      id: "search",
      type: "search",
      query: `Northwind handbook (${trace.matchedPages.length} matched)`,
      results: trace.matchedPages.map((p) => ({
        id: p.id,
        title: `${p.title} [${p.type} · ${p.severity}]`,
        domain: `score ${p.score}`,
        icon: <FileText className="size-3.5" />,
      })),
    },
    {
      id: "guardrails",
      type: "step",
      status: "complete",
      label: `Guardrails verdict: ${guardrails.verdict.toUpperCase()}${
        guardrails.deterministicOverride ? " (deterministic override)" : ""
      }`,
      meta: `${guardrails.provider} / ${guardrails.model}`,
    },
    {
      id: "behaviour",
      type: "step",
      status: "complete",
      label: `Behaviour posture: ${behaviour.mode.replace(/_/g, " ")}`,
      meta: `${trace.durationMs} ms`,
    },
  ];
}

export function App() {
  const {
    selectedTraceId,
    verdictFilter,
    activeTab,
    simulateFriday,
    hasOncallSignoff,
    intentDraft,
    proposedActionDraft,
    actorDraft,
    setSelectedTraceId,
    setVerdictFilter,
    setActiveTab,
    setSimulateFriday,
    setHasOncallSignoff,
    setDraft,
  } = useReconStore();

  const healthQuery = useHealth();
  const tracesQuery = useTraces();
  const policiesQuery = usePolicies();
  const runCheck = useRunCheck();
  const clearTraces = useClearTraces();

  const traces = tracesQuery.data ?? [];
  const filteredTraces = useMemo(() => {
    if (verdictFilter === "all") return traces;
    return traces.filter((t) => t.stages.guardrails.verdict === verdictFilter);
  }, [traces, verdictFilter]);

  const activeTrace =
    filteredTraces.find((t) => t.id === selectedTraceId) ??
    traces.find((t) => t.id === selectedTraceId) ??
    filteredTraces[0] ??
    null;

  const buttonState: ButtonState = runCheck.isPending
    ? "loading"
    : runCheck.isError
      ? "error"
      : "idle";

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!intentDraft.trim()) return;
    runCheck.mutate({
      intent: intentDraft.trim(),
      proposedAction: proposedActionDraft.trim() || undefined,
      actor: actorDraft.trim() || undefined,
      context: {
        dayOfWeek: simulateFriday ? "Friday" : "Tuesday",
        hasOncallSignoff,
      },
    });
  };

  const citationItems: CitationItem[] = useMemo(() => {
    if (!activeTrace) return [];
    return activeTrace.matchedPages.map((p) => ({
      id: p.id,
      title: p.title,
      domain: `${p.type} · ${p.severity} · terms: ${p.matchedTerms.join(", ") || "context"}`,
      icon: <BookOpenText className="size-3.5" />,
    }));
  }, [activeTrace]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card/60 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-xl border border-border-strong bg-primary/10 text-primary">
              <ShieldCheck className="size-5" />
            </div>
            <div>
              <h1 className="text-base font-semibold tracking-tight">
                Recon — Northwind Guardrail Inspector
              </h1>
              <p className="text-xs text-muted-foreground">
                MCP harness inspecting Safety → Guardrails → Behaviour → LLM
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1">
              <Sparkles className="size-3.5 text-accent" />
              LLM: {healthQuery.data?.provider ?? "checking..."}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1">
              <BookOpenText className="size-3.5" />
              {healthQuery.data?.pageCount ?? 0} Northwind pages
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1">
              <Clock className="size-3.5" />
              Live MCP poll: 3s
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-6 py-6 lg:grid-cols-12">
        {/* Left column: Simulator & Trace Log */}
        <section className="flex flex-col gap-5 lg:col-span-5">
          <Card size="compact">
            <CardHeader>
              <CardTitle as="h2">Ask Recon (Simulator / Live Test)</CardTitle>
              <CardDescription>
                Simulates an AI client calling <code>recon_check</code>. External
                MCP calls also stream into the log below.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="mb-3 flex flex-wrap gap-1.5">
                {PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setDraft({
                        intentDraft: preset.intent,
                        proposedActionDraft: preset.proposedAction,
                        actorDraft: preset.actor,
                      });
                      setSimulateFriday(preset.simulateFriday);
                      setHasOncallSignoff(preset.hasOncallSignoff);
                    }}
                    className="rounded-lg border border-border bg-secondary px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <form onSubmit={handleSubmit} className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Engineer Intent / Question
                  </label>
                  <textarea
                    rows={3}
                    value={intentDraft}
                    onChange={(e) => setDraft({ intentDraft: e.target.value })}
                    placeholder="What are you asking the AI assistant to do?"
                    className="w-full rounded-xl border border-border-strong bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
                  />
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted-foreground">
                      Proposed Action
                    </label>
                    <input
                      type="text"
                      value={proposedActionDraft}
                      onChange={(e) =>
                        setDraft({ proposedActionDraft: e.target.value })
                      }
                      placeholder="e.g. Merge to main"
                      className="w-full rounded-xl border border-border-strong bg-background px-3 py-1.5 text-sm text-foreground outline-none focus:border-primary"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted-foreground">
                      Actor
                    </label>
                    <input
                      type="text"
                      value={actorDraft}
                      onChange={(e) => setDraft({ actorDraft: e.target.value })}
                      placeholder="e.g. Maya"
                      className="w-full rounded-xl border border-border-strong bg-background px-3 py-1.5 text-sm text-foreground outline-none focus:border-primary"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background/60 px-3 py-2.5">
                  <Switch
                    checked={simulateFriday}
                    onCheckedChange={setSimulateFriday}
                    label="Friday window"
                  />
                  <Switch
                    checked={hasOncallSignoff}
                    onCheckedChange={setHasOncallSignoff}
                    label="On-call sign-off"
                  />
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs text-muted-foreground">
                    Day context:{" "}
                    <strong className="text-foreground">
                      {simulateFriday ? "Friday" : "Tuesday"}
                    </strong>
                  </span>
                  <StatefulButton
                    type="submit"
                    state={buttonState}
                    loadingText="Checking..."
                    icon={<Play className="size-3.5" />}
                  >
                    Run recon_check
                  </StatefulButton>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card size="compact">
            <CardHeader>
              <CardTitle as="h2">Decision Log ({traces.length})</CardTitle>
              <CardDescription>
                Every MCP and UI check, newest first.
              </CardDescription>
              <CardAction>
                <button
                  type="button"
                  onClick={() => clearTraces.mutate()}
                  disabled={traces.length === 0 || clearTraces.isPending}
                  className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-xs text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
                >
                  <Trash2 className="size-3" />
                  Clear
                </button>
              </CardAction>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {(["all", "conflicts", "fits", "unclear"] as VerdictFilter[]).map(
                  (filter) => (
                    <button
                      key={filter}
                      type="button"
                      onClick={() => setVerdictFilter(filter)}
                      className={cn(
                        "rounded-full border px-2.5 py-0.5 text-xs capitalize transition-colors",
                        verdictFilter === filter
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {filter}
                    </button>
                  )
                )}
              </div>

              {tracesQuery.isLoading ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  Loading Recon trace log...
                </p>
              ) : filteredTraces.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border py-6 text-center text-xs text-muted-foreground">
                  No checks logged yet. Click{" "}
                  <strong className="text-foreground">Run recon_check</strong>{" "}
                  above or call <code>recon_check</code> from Cursor/Claude.
                </p>
              ) : (
                <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
                  {filteredTraces.map((trace) => {
                    const isSelected = activeTrace?.id === trace.id;
                    const { verdict, severity, citedRuleId } =
                      trace.stages.guardrails;
                    return (
                      <Card
                        key={trace.id}
                        size="compact"
                        interactive
                        selected={isSelected}
                        className="py-3"
                      >
                        <CardContent className="space-y-1.5 px-3.5">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={cn(
                                "rounded-full border px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide",
                                verdictBadgeClass(verdict, severity)
                              )}
                            >
                              {verdict}
                              {severity === "hard" && verdict === "conflicts"
                                ? " · hard"
                                : ""}
                            </span>
                            <span className="text-[11px] text-muted-foreground">
                              {trace.source.toUpperCase()} ·{" "}
                              {new Date(trace.timestamp).toLocaleTimeString()}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedTraceId(trace.id)}
                            className={cn(
                              "block w-full text-left text-sm font-medium text-foreground line-clamp-2",
                              CARD_TARGET_CLASS
                            )}
                          >
                            {trace.input.intent}
                          </button>
                          <div className="flex items-center justify-between text-xs text-muted-foreground">
                            <span>{trace.input.actor ?? "Engineer"}</span>
                            <span>
                              {citedRuleId ? `rule: ${citedRuleId}` : "no rule cited"}
                            </span>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </section>

        {/* Right column: Pipeline Inspector & Northwind Handbook */}
        <section className="lg:col-span-7">
          <Tabs
            value={activeTab}
            onValueChange={(v) => setActiveTab(v as "trace" | "handbook")}
            variant="pill"
          >
            <TabsList>
              <TabsTrigger value="trace" icon={<ShieldAlert className="size-4" />}>
                Decision Inspector
              </TabsTrigger>
              <TabsTrigger
                value="handbook"
                icon={<BookOpenText className="size-4" />}
              >
                Northwind Handbook ({policiesQuery.data?.length ?? 0})
              </TabsTrigger>
            </TabsList>

            <TabsContent value="trace">
              {!activeTrace ? (
                <Card>
                  <CardContent className="py-12 text-center text-sm text-muted-foreground">
                    Select or run a check to inspect what Recon saw, which
                    Northwind page matched, and why it responded the way it did.
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-4">
                  <Alert variant={alertVariantForTrace(activeTrace)}>
                    <AlertIcon />
                    <AlertContent>
                      <AlertTitle className="flex flex-wrap items-center gap-2">
                        <span>
                          Verdict:{" "}
                          {activeTrace.stages.guardrails.verdict.toUpperCase()}
                        </span>
                        {activeTrace.stages.guardrails.citedRuleTitle && (
                          <span className="rounded-md bg-background/40 px-2 py-0.5 text-xs font-normal">
                            {activeTrace.stages.guardrails.citedRuleTitle}
                          </span>
                        )}
                      </AlertTitle>
                      <AlertDescription>
                        {activeTrace.stages.guardrails.why}
                      </AlertDescription>
                    </AlertContent>
                  </Alert>

                  <Card>
                    <CardHeader>
                      <CardTitle as="h3">What Recon Returned to the Engineer</CardTitle>
                      <CardDescription>
                        {activeTrace.input.actor ?? "Engineer"} ·{" "}
                        {activeTrace.runtimeContext.dayOfWeek} (
                        {activeTrace.runtimeContext.timeWindow})
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {activeTrace.stages.behaviour.whoToAsk && (
                        <div className="rounded-xl border border-border-strong bg-background/60 px-3.5 py-2.5 text-sm">
                          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                            Who to ask
                          </span>
                          <p className="mt-0.5 font-medium text-foreground">
                            {activeTrace.stages.behaviour.whoToAsk}
                          </p>
                        </div>
                      )}

                      {activeTrace.stages.guardrails.missingPrerequisites.length >
                        0 && (
                        <div>
                          <h4 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                            Missing Prerequisites
                          </h4>
                          <ul className="list-disc space-y-1 pl-5 text-sm text-foreground/90">
                            {activeTrace.stages.guardrails.missingPrerequisites.map(
                              (item) => (
                                <li key={item}>{item}</li>
                              )
                            )}
                          </ul>
                        </div>
                      )}

                      {activeTrace.stages.behaviour.questions.length > 0 && (
                        <div>
                          <h4 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                            Socratic Questions (Think It Through)
                          </h4>
                          <ol className="list-decimal space-y-1.5 pl-5 text-sm text-foreground">
                            {activeTrace.stages.behaviour.questions.map((q) => (
                              <li key={q}>{q}</li>
                            ))}
                          </ol>
                        </div>
                      )}

                      <div className="rounded-xl border border-border bg-background/70 p-3.5">
                        <h4 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                          Full Harness Output
                        </h4>
                        <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-foreground/90">
                          {activeTrace.stages.behaviour.response}
                        </pre>
                      </div>
                    </CardContent>
                  </Card>

                  <Card size="compact">
                    <CardHeader>
                      <CardTitle as="h3">Harness Trace &amp; Matched Pages</CardTitle>
                      <CardDescription>
                        How Safety → Guardrails → Behaviour evaluated this
                        request.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <AgentActivity
                        status="complete"
                        defaultOpen
                        duration={Math.max(1, Math.round(activeTrace.durationMs / 1000))}
                        items={buildActivityItems(activeTrace)}
                      />

                      {citationItems.length > 0 && (
                        <Citations
                          title={`Matched Northwind Pages (${citationItems.length})`}
                          citations={citationItems}
                          defaultOpen
                        />
                      )}

                      <Collapsible>
                        <CollapsibleTrigger className="w-full rounded-xl border border-border px-3 py-2 text-xs font-medium text-muted-foreground hover:text-foreground">
                          <span>Inspect raw trace JSON</span>
                          <CollapsibleIndicator />
                        </CollapsibleTrigger>
                        <CollapsibleContent className="pt-2">
                          <pre className="max-h-64 overflow-auto rounded-xl border border-border bg-background p-3 text-xs text-muted-foreground">
                            {JSON.stringify(activeTrace, null, 2)}
                          </pre>
                        </CollapsibleContent>
                      </Collapsible>
                    </CardContent>
                  </Card>
                </div>
              )}
            </TabsContent>

            <TabsContent value="handbook">
              <div className="space-y-3">
                {(policiesQuery.data ?? []).map((page) => (
                  <Card key={page.id} size="compact">
                    <CardHeader>
                      <CardTitle as="h3" className="flex flex-wrap items-center gap-2">
                        <span>{page.title}</span>
                        <span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-normal text-muted-foreground">
                          {page.type}
                        </span>
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-[11px] font-normal",
                            page.severity === "hard"
                              ? "border-red-500/40 bg-red-500/10 text-red-300"
                              : "border-amber-500/40 bg-amber-500/10 text-amber-300"
                          )}
                        >
                          {page.severity}
                        </span>
                      </CardTitle>
                      <CardDescription>
                        <code>{page.id}.md</code> · applies_to:{" "}
                        {page.appliesTo.join(", ")}
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <Collapsible>
                        <CollapsibleTrigger className="w-full rounded-xl border border-border px-3 py-2 text-xs font-medium text-muted-foreground hover:text-foreground">
                          <span>Read page content</span>
                          <CollapsibleIndicator />
                        </CollapsibleTrigger>
                        <CollapsibleContent className="pt-2">
                          <pre className="whitespace-pre-wrap rounded-xl border border-border bg-background p-3 font-sans text-xs leading-relaxed text-foreground/90">
                            {page.body}
                          </pre>
                        </CollapsibleContent>
                      </Collapsible>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </TabsContent>
          </Tabs>
        </section>
      </main>
    </div>
  );
}
export default App;
