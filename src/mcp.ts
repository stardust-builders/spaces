import { createHash } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { Db } from "./db.js";
import * as core from "./core.js";
import { ROOT_GUIDE } from "./seed.js";

export interface CallContext { principal: core.Principal; reportedClient?: string | null }

const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);

/** Strip bodies from request metadata: keep hash + length only (eval dataset without content). */
function redact(input: any): any {
  if (!input || typeof input !== "object") return input;
  const out: any = Array.isArray(input) ? [] : {};
  for (const [k, v] of Object.entries(input)) {
    if (k === "body" && typeof v === "string") out[k] = { sha: hash(v), len: v.length };
    else out[k] = typeof v === "object" ? redact(v) : v;
  }
  return out;
}

function responseMeta(res: any) {
  if (res?.error) return { error: res.error, id: res.id, current_revision: res.current_revision, candidates: res.candidates?.map((c: any) => c.id) };
  if (res?.results) return { ids: res.results.map((r: any) => r.id), count: res.results.length };
  if (res?.topics) return { topics: res.topics.length, skills: res.skills.length };
  return { id: res?.id, path: res?.path, revision: res?.revision, created: res?.created };
}

export async function logCall(db: Db, ctx: CallContext, tool: string, input: unknown, res: any, ms: number) {
  const p = ctx.principal;
  await db.query(
    `insert into tool_calls (account_id, space_id, actor_account_id, agent_client_id, reported_client, tool, request, response, error_code, latency_ms)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [p.accountId, p.spaceId, p.actorAccountId, p.agentClientId, ctx.reportedClient ?? null, tool, JSON.stringify(redact(input) ?? {}), JSON.stringify(responseMeta(res)), res?.error ?? null, ms]);
}

/** Run a tool atomically with its log row (write + revision + index + log commit together). */
export async function runTool<T>(db: Db, ctx: CallContext, tool: string, input: unknown, fn: (tx: Db) => Promise<T>): Promise<T> {
  const t0 = Date.now();
  try {
    return await db.transaction(async (tx) => {
      const res = await fn(tx);
      await logCall(tx, ctx, tool, input, res, Date.now() - t0);
      return res;
    });
  } catch (e) {
    await logCall(db, ctx, tool, input, { error: "internal" }, Date.now() - t0).catch(() => {});
    throw e;
  }
}

const asResult = (res: any) => ({ content: [{ type: "text" as const, text: JSON.stringify(res, null, 1) }], ...(res?.error ? { isError: true } : {}) });

const stance = z.string().optional().describe("'confirmed' (user stated/approved) or 'proposed' (your inference). Required.");

export function buildMcpServer(db: Db, ctx: CallContext): McpServer {
  const server = new McpServer({ name: "spaces", version: "0.1.0" }, {
    instructions: "Spaces is the user's shared context across AI agents. Call `bootstrap` at the start of every session before answering, then search/read what you need, and save confirmed decisions and progress with `write`.",
  });
  const tool = (name: string, fn: (tx: Db, a: any) => Promise<any>) => async (args: any) => asResult(await runTool(db, ctx, name, args, (tx) => fn(tx, args)));

  server.registerTool("bootstrap", {
    title: "Bootstrap shared context",
    description: "Call FIRST in every session. Returns the root guide (operating rules), skill summaries, profile/inbox pointers, and the map of topics. No full-content dump.",
    inputSchema: {},
    annotations: { readOnlyHint: true },
  }, tool("bootstrap", (tx) => core.bootstrap(tx, ctx.principal)));

  server.registerTool("search", {
    title: "Search context",
    description: "Lexical search (full-text + fuzzy) over the user's documents; works for English and Hebrew. Try 2-3 phrasings — no semantic matching. Empty query + shape/topic_id filter lists documents. Returns ids; use `read` for full bodies.",
    inputSchema: {
      query: z.string().optional().describe("Search text; empty to list"),
      shape: z.string().optional().describe("guide | profile | skill | inbox | overview | log | artifact"),
      topic_id: z.string().optional(),
      include_archived: z.boolean().optional(),
      limit: z.number().int().optional(),
      cursor: z.string().optional().describe("next_cursor from a previous page"),
    },
    annotations: { readOnlyHint: true },
  }, tool("search", (tx, a) => core.search(tx, ctx.principal, a)));

  server.registerTool("read", {
    title: "Read a document",
    description: "Read one document by id: body, current revision (needed for updates), topic, and provenance of the latest change (actor, agent, stance).",
    inputSchema: { id: z.string() },
    annotations: { readOnlyHint: true },
  }, tool("read", (tx, a) => core.read(tx, ctx.principal, a)));

  server.registerTool("write", {
    title: "Create or update a document",
    description: [
      "One tool for create and update. Every write needs stance.",
      "UPDATE: pass id + expected_revision (from read/search) and ONE of: append {body} (logs/inbox — preferred), replace_section {heading, body} (overview/profile/skill — preferred), or fields.body (full replace; not allowed on log/inbox). fields.status='archived' archives. On 'conflict': re-read, reconcile, retry.",
      "CREATE: pass shape + slug (+ topic_id for overview/log/artifact) and fields.title/body. Server builds the path; never send a path. 'path_collision' returns the existing id+revision — update that instead. 'confirm_create' returns similar candidates — prefer one; retry with confirm_create=true only if genuinely new.",
      "NEW TOPIC: only on explicit user request: create_topic {title, slug, summary, confirm:true} with shape overview (or log/artifact). Topics are private by default.",
      "Inbox: shape 'inbox' (slug defaults to today) — create, or append if it exists. Skills: shape 'skill', body is SKILL.md with frontmatter name (= slug) and description.",
    ].join("\n"),
    inputSchema: {
      id: z.string().optional().describe("Document id (update)"),
      expected_revision: z.number().int().optional().describe("Current revision you read (update)"),
      stance,
      shape: z.string().optional().describe("Create: profile | skill | inbox | overview | log | artifact"),
      slug: z.string().optional().describe("Create: lowercase-words-with-dashes (inbox: YYYY-MM-DD)"),
      topic_id: z.string().optional().describe("Create: existing topic for overview/log/artifact"),
      path: z.string().optional().describe("NOT accepted — paths are server-generated"),
      fields: z.object({
        title: z.string().optional(), body: z.string().optional(), summary: z.string().optional(),
        status: z.string().optional().describe("active | archived"), metadata: z.record(z.string(), z.unknown()).optional(),
      }).optional(),
      append: z.object({ body: z.string(), at: z.string().optional() }).optional().describe("Append a dated entry (logs, inbox)"),
      replace_section: z.object({ heading: z.string(), body: z.string() }).optional().describe("Replace one Markdown section; others untouched"),
      create_topic: z.object({
        title: z.string(), slug: z.string(), summary: z.string().optional(), parent_id: z.string().optional(),
        visibility: z.string().optional().describe("private (default) | published"), confirm: z.boolean().optional(),
      }).optional(),
      topic_update: z.object({ status: z.string().optional(), visibility: z.string().optional(), summary: z.string().optional(), title: z.string().optional() })
        .optional().describe("Update: change the parent topic's status (active|paused|done|archived), visibility, summary, title"),
      confirm_create: z.boolean().optional(),
    },
  }, tool("write", (tx, a) => core.write(tx, ctx.principal, a)));

  server.registerPrompt("getting_started", {
    title: "Getting started with Spaces",
    description: "How to use the shared context: bootstrap first, then search/read, then write with stance.",
  }, () => ({ messages: [{ role: "user", content: { type: "text", text: "Call the `bootstrap` tool now and follow its root guide for this session.\n\n" + ROOT_GUIDE } }] }));

  server.registerResource("guide", "spaces://guide", {
    title: "Spaces operating guide", mimeType: "text/markdown",
    description: "Operating contract for agents using Spaces (same as bootstrap's root guide seed).",
  }, async (uri) => ({ contents: [{ uri: uri.href, mimeType: "text/markdown", text: ROOT_GUIDE }] }));

  return server;
}
