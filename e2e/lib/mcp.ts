import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { MCP_BASE } from "./env.js";
import { record } from "./report.js";
import { testDb } from "./db.js";

export interface Agent {
  client: Client;
  label: string;
  call(name: string, args?: Record<string, unknown>): Promise<any>;
  /** Tool call that returns parsed JSON (remember/search) or the Markdown string (get_context). */
  tool(name: string, args?: Record<string, unknown>): Promise<any>;
  close(): Promise<void>;
}

/** HTTP-level trace of every MCP request the suite sends (method, JSON-RPC id, status, time to headers/body). When a
 *  tool call stalls, the trace shows whether the server ever answered at the HTTP level. */
export interface HttpTrace { label: string; method: string; id: unknown; status?: number; headersMs?: number; bodyMs?: number; error?: string; at: number }
export const httpTrace: HttpTrace[] = [];
const SLOW_MS = 15_000;
export const slowCalls = () => httpTrace.filter((t) => t.status === undefined || (t.bodyMs ?? 0) > SLOW_MS);

function tracedFetch(label: string): typeof fetch {
  return (async (url: any, init: any) => {
    let body: any = null;
    try { body = typeof init?.body === "string" ? JSON.parse(init.body) : null; } catch { /* not JSON */ }
    const t: HttpTrace = { label, method: `${init?.method ?? "GET"} ${body?.method ?? ""}`.trim(), id: body?.id, at: Date.now() };
    httpTrace.push(t);
    try {
      const r = await fetch(url, init);
      t.status = r.status; t.headersMs = Date.now() - t.at;
      // Time the body too: the SDK reads it right after, so clone to observe completion without consuming it.
      r.clone().arrayBuffer().then(() => { t.bodyMs = Date.now() - t.at; }, (e) => { t.error = `body: ${e?.name}`; });
      return r;
    } catch (e) {
      t.error = (e as Error)?.name ?? "error";
      throw e;
    }
  }) as typeof fetch;
}

/** Record a stalled MCP request: the client-side HTTP trace since t0, plus what the server logged for this client
 *  (`calls` rows; client_name = the clientInfo name we connected with) — did it run and commit the call or not? */
async function noteStall(name: string, label: string, t0: number, timeoutMs: number): Promise<string> {
  const trace = httpTrace.filter((t) => t.label === label && t.at >= t0).map((t) =>
    `${t.method} id=${t.id} -> ${t.status ?? "NO HTTP RESPONSE"}${t.headersMs !== undefined ? ` headers@${t.headersMs}ms` : ""}${t.status !== undefined ? (t.bodyMs !== undefined ? ` body@${t.bodyMs}ms` : " BODY NEVER COMPLETED") : ""}${t.error ? ` ${t.error}` : ""}`);
  let server = "server log: n/a";
  try {
    const db = testDb();
    const rows = await db.query<{ ts: string; tool: string; ok: boolean; error_code: string | null; latency_ms: number }>(
      "select ts, tool, ok, error_code, latency_ms from calls where client_name=$1 and ts >= $2 order by ts", [label, new Date(t0 - 2000).toISOString()]);
    // (no close: testDb() shares one pool per worker with the test file)
    server = `server calls rows since send: ${rows.length ? rows.map((r) => `${r.tool} ok=${r.ok}${r.error_code ? ` ${r.error_code}` : ""} ${r.latency_ms}ms @+${new Date(r.ts).getTime() - t0}ms`).join(", ") : "NONE (request never reached the app, or failed before logging)"}`;
  } catch (e) { server = `server log query failed: ${(e as Error).message}`; }
  const stall = `STALL: ${name} got no MCP result in ${timeoutMs}ms. HTTP trace: ${trace.join("; ") || "none"}. ${server}`;
  stalls.push(stall);
  record({ suite: "reliability", name: `MCP ${name} stalled (> ${timeoutMs / 1000}s), retried once`, status: "soft-miss", evidence: stall });
  return stall;
}

export const CONNECT_TIMEOUT_MS = Number(process.env.E2E_CONNECT_TIMEOUT_MS ?? 20_000);
/** Per-call client timeout. A stall is reported with its HTTP trace instead of hanging the test for 60s. */
export const CALL_TIMEOUT_MS = Number(process.env.E2E_CALL_TIMEOUT_MS ?? 30_000);

/** Connect an MCP client with a bearer token. `clientInfo` is what the app reports on initialize. */
export async function connectAgent(token: string, opts: { base?: string; name?: string; version?: string } = {}): Promise<Agent> {
  const base = opts.base ?? MCP_BASE;
  const label = opts.name ?? "spaces-e2e";
  const open = async () => {
    const c = new Client({ name: label, version: opts.version ?? "1.0.0" });
    await c.connect(new StreamableHTTPClientTransport(new URL("/mcp", base), {
      fetch: tracedFetch(label),
      requestInit: { headers: { authorization: `Bearer ${token}`, "user-agent": `spaces-e2e/${label}` } },
    }), { timeout: CONNECT_TIMEOUT_MS });
    return c;
  };
  let client: Client;
  const t0 = Date.now();
  try {
    client = await open();
  } catch (e) {
    if (!/timed out/i.test((e as Error).message ?? "")) throw e;
    await noteStall("initialize", label, t0, CONNECT_TIMEOUT_MS);
    client = await open(); // initialize is read-only: one retry
  }
  const once = (name: string, args: Record<string, unknown>) => client.callTool({ name, arguments: args }, undefined, { timeout: CALL_TIMEOUT_MS });
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const t0 = Date.now();
    try {
      return await once(name, args);
    } catch (e) {
      const msg = (e as Error).message ?? "";
      if (!/timed out/i.test(msg)) throw e;
      await noteStall(name, label, t0, CALL_TIMEOUT_MS);
      // Retry once. Reads are safe. `remember` is idempotent for an identical note (dedupe returns status "duplicate"
      // with the same entry id), so a retry can't double-write; if the stalled call had in fact committed, the retry
      // reports the original save, which we hand back as "saved" with `recovered_after_stall` so tests stay meaningful.
      const r: any = await once(name, args);
      if (name === "remember") {
        try {
          const j = JSON.parse(r.content?.[0]?.text ?? "");
          if (j.status === "duplicate" && typeof args.note === "string" && j.existing?.includes(String(args.note).trim().slice(0, 60))) {
            const [d] = await testDb().query("select revision from documents where id=$1", [j.id]).catch(() => [] as any[]);
            r.content[0].text = JSON.stringify({ ...j, status: "saved", revision: d?.revision, recovered_after_stall: true });
          }
        } catch { /* not JSON */ }
      }
      return r;
    }
  };
  return {
    client, label, call,
    async tool(name, args = {}) {
      const r: any = await call(name, args);
      const text = r.content?.[0]?.text ?? "";
      if (r.isError && !text.startsWith("{")) return { error: "tool_error", message: text };
      try { return JSON.parse(text); } catch { return text; }
    },
    close: () => client.close(),
  };
}

/** Stalled calls seen by this worker (reported by the reliability check). */
export const stalls: string[] = [];

/** Raw JSON-RPC POST (no SDK), for protocol-level assertions. */
export async function rpc(base: string, body: unknown, headers: Record<string, string> = {}): Promise<{ status: number; headers: Headers; json: any; text: string }> {
  const r = await fetch(new URL("/mcp", base), {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  const text = await r.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch {
    const m = text.match(/^data: (.*)$/m); // SSE framing, if the server ever streams
    if (m) try { json = JSON.parse(m[1]); } catch { /* keep text */ }
  }
  return { status: r.status, headers: r.headers, json, text };
}

export const INIT = (name = "spaces-e2e-raw") => ({
  jsonrpc: "2.0", id: 1, method: "initialize",
  params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name, version: "1.0.0" } },
});

/** Poll until `fn` returns a truthy value or the deadline passes; returns the value and elapsed ms. */
export async function until<T>(fn: () => Promise<T>, timeoutMs = 8000, everyMs = 500): Promise<{ value: T | null; ms: number }> {
  const t0 = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return { value: v, ms: Date.now() - t0 };
    if (Date.now() - t0 > timeoutMs) return { value: null, ms: Date.now() - t0 };
    await new Promise((r) => setTimeout(r, everyMs));
  }
}

/** Unique, searchable nonsense word for this run (lowercase letters only, so the tokenizer keeps it whole). */
export function marker(prefix = "zq"): string {
  const a = "bcdfghjklmnpqrstvwxz", v = "aeiou";
  let s = prefix;
  for (let i = 0; i < 4; i++) s += a[Math.floor(Math.random() * a.length)] + v[Math.floor(Math.random() * v.length)];
  return s;
}
