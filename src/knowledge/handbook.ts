import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type {
  MatchedPage,
  NorthwindPage,
  NorthwindPageType,
  NorthwindSeverity,
} from "../types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_HANDBOOK_DIR = path.resolve(
  __dirname,
  "../../data/northwind"
);

function parseFrontmatter(raw: string): {
  meta: Record<string, string | string[]>;
  body: string;
} {
  const normalized = raw.replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---\n")) {
    return { meta: {}, body: normalized.trim() };
  }
  const endIdx = normalized.indexOf("\n---\n", 4);
  if (endIdx === -1) {
    return { meta: {}, body: normalized.trim() };
  }

  const header = normalized.slice(4, endIdx);
  const body = normalized.slice(endIdx + 5).trim();
  const meta: Record<string, string | string[]> = {};

  let currentArrayKey: string | null = null;
  for (const line of header.split("\n")) {
    const arrayItem = line.match(/^\s*-\s+(.+)$/);
    if (arrayItem && currentArrayKey) {
      const existing = meta[currentArrayKey];
      const arr = Array.isArray(existing) ? existing : [];
      arr.push(arrayItem[1].trim().replace(/^["']|["']$/g, ""));
      meta[currentArrayKey] = arr;
      continue;
    }

    const kv = line.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
    if (!kv) {
      currentArrayKey = null;
      continue;
    }
    const key = kv[1].trim();
    const val = kv[2].trim();
    if (!val) {
      meta[key] = [];
      currentArrayKey = key;
    } else if (val.startsWith("[") && val.endsWith("]")) {
      meta[key] = val
        .slice(1, -1)
        .split(",")
        .map((s) => s.trim().replace(/^["']|["']$/g, ""))
        .filter(Boolean);
      currentArrayKey = null;
    } else {
      meta[key] = val.replace(/^["']|["']$/g, "");
      currentArrayKey = null;
    }
  }

  return { meta, body };
}

export function loadHandbookPages(
  handbookDir: string = DEFAULT_HANDBOOK_DIR
): NorthwindPage[] {
  if (!fs.existsSync(handbookDir)) {
    return [];
  }

  const files = fs
    .readdirSync(handbookDir)
    .filter((f) => f.endsWith(".md"))
    .sort();

  return files.map((file) => {
    const filePath = path.join(handbookDir, file);
    const raw = fs.readFileSync(filePath, "utf8");
    const { meta, body } = parseFrontmatter(raw);
    const fallbackId = file.replace(/\.md$/, "");

    const typeRaw = String(meta.type ?? "rule").toLowerCase();
    const type: NorthwindPageType =
      typeRaw === "goal" || typeRaw === "decision" ? typeRaw : "rule";

    const severityRaw = String(meta.severity ?? "soft").toLowerCase();
    const severity: NorthwindSeverity =
      severityRaw === "hard" ? "hard" : "soft";

    const appliesTo = Array.isArray(meta.applies_to)
      ? meta.applies_to.map((t) => t.toLowerCase())
      : typeof meta.applies_to === "string"
        ? meta.applies_to
            .split(",")
            .map((t) => t.trim().toLowerCase())
            .filter(Boolean)
        : [];

    return {
      id: String(meta.id ?? fallbackId),
      title: String(meta.title ?? fallbackId),
      type,
      severity,
      appliesTo,
      owner: meta.owner ? String(meta.owner) : undefined,
      updated: meta.updated ? String(meta.updated) : undefined,
      filePath,
      body,
    };
  });
}

const SYNONYM_MAP: Record<string, string[]> = {
  ship: ["release", "deploy", "merge", "rollout"],
  push: ["release", "deploy", "merge", "main"],
  publish: ["release", "deploy"],
  production: ["deploy", "release", "main"],
  prod: ["deploy", "release", "main", "production"],
  merge: ["main", "release", "deploy", "pr"],
  friday: ["weekend", "friday", "on-call"],
  weekend: ["friday", "on-call", "reliability"],
  payment: ["billing", "invoice", "stripe"],
  checkout: ["billing", "payment"],
  hotfix: ["fix", "release", "deploy", "friday"],
  rollout: ["flag", "feature", "release"],
};

function tokenize(text: string): string[] {
  const base = text
    .toLowerCase()
    .replace(/[^a-z0-9-\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  const expanded = new Set(base);
  for (const token of base) {
    const syns = SYNONYM_MAP[token];
    if (syns) {
      for (const s of syns) expanded.add(s);
    }
  }
  return [...expanded];
}

function buildExcerpt(body: string, matchedTerms: string[]): string {
  const lines = body
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));

  for (const line of lines) {
    const lower = line.toLowerCase();
    if (matchedTerms.some((t) => lower.includes(t))) {
      return line.replace(/\*\*/g, "").slice(0, 220);
    }
  }
  return (lines[0] ?? "").replace(/\*\*/g, "").slice(0, 220);
}

export function searchHandbookPages(
  query: string,
  pages: NorthwindPage[] = loadHandbookPages(),
  limit = 4
): MatchedPage[] {
  const tokens = tokenize(query);
  if (tokens.length === 0) {
    return pages.slice(0, limit).map((p) => ({
      id: p.id,
      title: p.title,
      type: p.type,
      severity: p.severity,
      score: 1,
      matchedTerms: [],
      excerpt: buildExcerpt(p.body, []),
    }));
  }

  const scored: MatchedPage[] = [];

  for (const page of pages) {
    const matchedTerms = new Set<string>();
    let score = 0;

    const titleLower = page.title.toLowerCase();
    const bodyLower = page.body.toLowerCase();

    for (const token of tokens) {
      if (page.appliesTo.some((tag) => tag.includes(token) || token.includes(tag))) {
        score += 4;
        matchedTerms.add(token);
      }
      if (titleLower.includes(token)) {
        score += 3;
        matchedTerms.add(token);
      }
      if (bodyLower.includes(token)) {
        score += 1;
        matchedTerms.add(token);
      }
    }

    if (score > 0) {
      // Slight tie-breaker preference for hard rules when relevance is close
      const adjustedScore = score + (page.severity === "hard" ? 0.5 : 0);
      scored.push({
        id: page.id,
        title: page.title,
        type: page.type,
        severity: page.severity,
        score: adjustedScore,
        matchedTerms: [...matchedTerms],
        excerpt: buildExcerpt(page.body, [...matchedTerms]),
      });
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}
