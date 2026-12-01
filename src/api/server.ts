import "dotenv/config";
import http from "node:http";
import { z } from "zod";
import { resolveProvider } from "../harness/llm.js";
import { runReconPipeline } from "../harness/pipeline.js";
import { loadHandbookPages } from "../knowledge/handbook.js";
import { clearTraces, readTraces } from "../store/traceStore.js";

const PORT = Number(process.env.RECON_API_PORT || 3001);

const CheckRequestSchema = z.object({
  intent: z.string().min(1),
  proposedAction: z.string().optional(),
  actor: z.string().optional(),
  context: z
    .object({
      dayOfWeek: z.string().optional(),
      timeOfDay: z.string().optional(),
      hasOncallSignoff: z.boolean().optional(),
      targetBranch: z.string().optional(),
      area: z.string().optional(),
    })
    .optional(),
});

function sendJson(
  res: http.ServerResponse,
  status: number,
  body: unknown
): void {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  res.end(JSON.stringify(body));
}

async function readBody(req: http.IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    res.end();
    return;
  }

  const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);

  try {
    if (req.method === "GET" && url.pathname === "/api/health") {
      const pages = loadHandbookPages();
      sendJson(res, 200, {
        ok: true,
        provider: resolveProvider(),
        pageCount: pages.length,
      });
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/policies") {
      sendJson(res, 200, { pages: loadHandbookPages() });
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/traces") {
      sendJson(res, 200, { traces: readTraces() });
      return;
    }

    if (req.method === "DELETE" && url.pathname === "/api/traces") {
      clearTraces();
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/check") {
      const raw = await readBody(req);
      const parsed = CheckRequestSchema.safeParse(JSON.parse(raw || "{}"));
      if (!parsed.success) {
        sendJson(res, 400, {
          error: "Invalid request payload",
          issues: parsed.error.issues,
        });
        return;
      }

      const trace = await runReconPipeline({
        ...parsed.data,
        source: "ui",
      });
      sendJson(res, 200, { trace });
      return;
    }

    sendJson(res, 404, { error: "Not found" });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Internal error";
    sendJson(res, 500, { error: message });
  }
});

server.listen(PORT, () => {
  console.log(
    `Recon API listening on http://localhost:${PORT} (provider: ${resolveProvider()})`
  );
});
