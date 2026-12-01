import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useReconStore } from "@/store/reconStore";
import type { HealthResponse, NorthwindPage, ReconTrace } from "@/types";

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `Request failed: ${res.status}`);
  }
  return (await res.json()) as T;
}

export function useHealth() {
  return useQuery({
    queryKey: ["health"],
    queryFn: () => fetchJson<HealthResponse>("/api/health"),
    refetchInterval: 10_000,
  });
}

export function useTraces() {
  return useQuery({
    queryKey: ["traces"],
    queryFn: async () => {
      const data = await fetchJson<{ traces: ReconTrace[] }>("/api/traces");
      return data.traces;
    },
    refetchInterval: 3000,
  });
}

export function usePolicies() {
  return useQuery({
    queryKey: ["policies"],
    queryFn: async () => {
      const data = await fetchJson<{ pages: NorthwindPage[] }>("/api/policies");
      return data.pages;
    },
  });
}

export interface CheckPayload {
  intent: string;
  proposedAction?: string;
  actor?: string;
  context?: {
    dayOfWeek?: string;
    hasOncallSignoff?: boolean;
  };
}

export function useRunCheck() {
  const queryClient = useQueryClient();
  const setSelectedTraceId = useReconStore((s) => s.setSelectedTraceId);
  const setActiveTab = useReconStore((s) => s.setActiveTab);

  return useMutation({
    mutationFn: (payload: CheckPayload) =>
      fetchJson<{ trace: ReconTrace }>("/api/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
    onSuccess: ({ trace }) => {
      queryClient.invalidateQueries({ queryKey: ["traces"] });
      setSelectedTraceId(trace.id);
      setActiveTab("trace");
    },
  });
}

export function useClearTraces() {
  const queryClient = useQueryClient();
  const setSelectedTraceId = useReconStore((s) => s.setSelectedTraceId);

  return useMutation({
    mutationFn: () => fetchJson<{ ok: boolean }>("/api/traces", { method: "DELETE" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["traces"] });
      setSelectedTraceId(null);
    },
  });
}
