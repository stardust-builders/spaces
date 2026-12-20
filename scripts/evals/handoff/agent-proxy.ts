/**
 * Trace proxy: sits between an agent client and the local Spaces MCP endpoint and records every tools/call
 * (tool, arguments, returned text, error, latency) per bearer token. Both Claude Code and Codex talk to it the same
 * way, so capture and read traces don't depend on parsing each client's own event format.
 * Local only: it listens on 127.0.0.1 and forwards to a localhost Spaces server.
 */
import { createServer, type Server } from "node:http";

export interface TraceCall { tool: string; args: unknown; result: string; isError: boolean; ms: number; status: number }

export interface TraceProxy {
  url: string;
  /** Register a bearer token under a label; calls made with that token are recorded under the label. */
  label(token: string, label: string): void;
  calls(label: string): TraceCall[];
  close(): Promise<void>;
}

/** MCP over streamable HTTP answers with JSON or SSE. Returns the JSON-RPC messages in either form. */
export function rpcMessages(body: string, contentType: string | null): any[] {
  const parse = (s: string) => { try { return JSON.parse(s); } catch { return undefined; } };
  if (contentType?.includes("text/event-stream")) {
    return body.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => parse(l.slice(5).trim())).filter((m) => m !== undefined);
  }
  const one = parse(body);
  return one === undefined ? [] : Array.isArray(one) ? one : [one];
}

/** Text of a tools/call result (all text content blocks, plus structured content when there is no text). */
export function resultText(result: any): string {
  const blocks: any[] = result?.content ?? [];
  const text = blocks.map((b) => (typeof b?.text === "string" ? b.text : "")).filter(Boolean).join("\n");
  return text || (result?.structuredContent ? JSON.stringify(result.structuredContent) : "");
}

export async function startTraceProxy(target: string): Promise<TraceProxy> {
  const labels = new Map<string, string>();
  const byLabel = new Map<string, TraceCall[]>();
  const server: Server = createServer(async (req, res) => {
    try {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const raw = Buffer.concat(chunks);
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (k === "host" || k === "content-length" || k === "connection") continue;
        if (typeof v === "string") headers.set(k, v); else if (v) headers.set(k, v.join(", "));
      }
      const t0 = Date.now();
      const hasBody = raw.length > 0 && req.method !== "GET" && req.method !== "HEAD";
      if (req.url !== new URL(target).pathname) { res.writeHead(404).end(); return; }
      const out = await fetch(target, { redirect: "error", method: req.method, headers, body: hasBody ? raw : undefined });
      const buf = Buffer.from(await out.arrayBuffer());
      const ms = Date.now() - t0;
      const outHeaders: Record<string, string> = {};
      out.headers.forEach((v, k) => { if (k !== "content-encoding" && k !== "content-length" && k !== "transfer-encoding") outHeaders[k] = v; });
      res.writeHead(out.status, outHeaders);
      res.end(buf);

      const token = (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
      const label = labels.get(token) ?? "unknown";
      const requests = hasBody ? rpcMessages(raw.toString("utf8"), "application/json") : [];
      const calls = requests.filter((m) => m?.method === "tools/call");
      if (!calls.length) return;
      const responses = rpcMessages(buf.toString("utf8"), out.headers.get("content-type"));
      const list = byLabel.get(label) ?? [];
      byLabel.set(label, list);
      for (const call of calls) {
        const reply = responses.find((r) => r?.id === call.id);
        list.push({
          tool: String(call.params?.name ?? "?"), args: call.params?.arguments ?? {},
          result: reply?.error ? String(reply.error.message ?? "error") : resultText(reply?.result),
          isError: out.status >= 400 || !!reply?.error || !!reply?.result?.isError, ms, status: out.status,
        });
      }
    } catch (e) {
      if (!res.headersSent) res.writeHead(502).end("proxy error");
      console.error("handoff proxy:", (e as Error).message);
    }
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${(server.address() as any).port}${new URL(target).pathname}`;
  return {
    url,
    label: (token, label) => { labels.set(token, label); },
    calls: (label) => [...(byLabel.get(label) ?? [])],
    close: () => new Promise((r) => server.close(() => r())),
  };
}

export const READ_TOOLS = new Set(["get_context", "search", "read"]);
export const WRITE_TOOLS = new Set(["remember", "write"]);
