import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ReconTrace } from "../types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_TRACE_FILE = path.resolve(
  __dirname,
  "../../data/traces.json"
);

function getTraceFilePath(): string {
  return process.env.RECON_TRACE_FILE
    ? path.resolve(process.env.RECON_TRACE_FILE)
    : DEFAULT_TRACE_FILE;
}

export function readTraces(): ReconTrace[] {
  const filePath = getTraceFilePath();
  if (!fs.existsSync(filePath)) {
    return [];
  }
  try {
    const raw = fs.readFileSync(filePath, "utf8").trim();
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ReconTrace[]) : [];
  } catch {
    return [];
  }
}

export function appendTrace(trace: ReconTrace): ReconTrace {
  const filePath = getTraceFilePath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const existing = readTraces();
  const next = [trace, ...existing].slice(0, 100);
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(next, null, 2), "utf8");
  fs.renameSync(tmpPath, filePath);
  return trace;
}

export function clearTraces(): void {
  const filePath = getTraceFilePath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, "[]\n", "utf8");
}
