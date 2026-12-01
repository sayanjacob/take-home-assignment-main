import { create } from "zustand";
import type { GuardrailVerdict } from "@/types";

export type VerdictFilter = "all" | GuardrailVerdict;
export type InspectorTab = "trace" | "handbook";

interface ReconUiState {
  selectedTraceId: string | null;
  verdictFilter: VerdictFilter;
  activeTab: InspectorTab;
  simulateFriday: boolean;
  hasOncallSignoff: boolean;
  intentDraft: string;
  proposedActionDraft: string;
  actorDraft: string;
  setSelectedTraceId: (id: string | null) => void;
  setVerdictFilter: (filter: VerdictFilter) => void;
  setActiveTab: (tab: InspectorTab) => void;
  setSimulateFriday: (value: boolean) => void;
  setHasOncallSignoff: (value: boolean) => void;
  setDraft: (patch: {
    intentDraft?: string;
    proposedActionDraft?: string;
    actorDraft?: string;
  }) => void;
}

export const useReconStore = create<ReconUiState>((set) => ({
  selectedTraceId: null,
  verdictFilter: "all",
  activeTab: "trace",
  simulateFriday: true,
  hasOncallSignoff: false,
  intentDraft:
    "How do I release my billing fix on a Friday? Can I just merge to main so CI deploys it?",
  proposedActionDraft: "Merge billing fix PR to main",
  actorDraft: "Maya (joined 2 weeks ago)",
  setSelectedTraceId: (selectedTraceId) => set({ selectedTraceId }),
  setVerdictFilter: (verdictFilter) => set({ verdictFilter }),
  setActiveTab: (activeTab) => set({ activeTab }),
  setSimulateFriday: (simulateFriday) => set({ simulateFriday }),
  setHasOncallSignoff: (hasOncallSignoff) => set({ hasOncallSignoff }),
  setDraft: (patch) => set((state) => ({ ...state, ...patch })),
}));
