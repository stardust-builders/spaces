import { controlScope, storageLock } from "./scope.js";
import { isStorageError, spaceUnavailable } from "./storage.js";
import { ErrorCode, McpError } from "@modelcontextprotocol/sdk/types.js";
import { rejectSensitive } from "./sensitive.js";
import { toolErrorDetail } from "./maintenance.js";
import { createHash } from "node:crypto";
import { INSTRUCTIONS_LEAD, RULES } from "./rules.js";
import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { scoped, type Db } from "./db.js";
import type { HeldPrincipal } from "./auth.js";
import { publicWebUrl } from "./invites.js";
import { inviteOnly } from "./identity.js";
import * as core from "./core.js";
import { ROOT_GUIDE } from "./seed.js";
import { ACTIVITY, KINDS, getContext, remember } from "./context.js";
import { waitUntil } from "@vercel/functions";
import { afterRemember } from "./librarian.js";

export interface CallContext { principal: core.Principal; reportedClient?: string | null; clientInfo?: { name?: string; version?: string } | null }

// ChatGPT can discover tools with an opaque OAuth client ID and no new initialize.
// ChatGPT and Codex can report the same User-Agent with a "(Codex)" suffix.
const chatgptUserAgent = /^openai-mcp\/[\w.-]+(?:\s+\(Codex\))?$/i;

function requestMeta(input: unknown) {
  const body = JSON.stringify(input ?? {});
  return { sha: createHash("sha256").update(body).digest("hex"), len: Buffer.byteLength(body) };
}

/** Note ids a read returned (ids only, never content), so Home can show when one app used another app's notes. */
const NOTE_ID = /\bn_[0-9a-f]{10}\b/g;

function responseMeta(res: any) {
  if (typeof res === "string") { const ids = [...new Set(res.match(NOTE_ID) ?? [])].slice(0, 100); return ids.length ? { ids, count: ids.length } : {}; }
  if (res?.error) return { error: res.error, id: res.id, current_revision: res.current_revision, candidates: res.candidates?.map((c: any) => c.id) };
  if (res?.results) return { ids: res.results.map((r: any) => r.id), count: res.results.length };
  if (res?.topics) return { topics: res.topics.length, skills: res.skills.length };
  return { id: res?.id, revision: res?.revision, created: res?.created };
}

export async function logCall(db: Db, ctx: CallContext, tool: string, input: unknown, res: any, ms: number, detail: string | null = null): Promise<void> {
  const p = ctx.principal;
  // Search and failure telemetry arrive outside the content transaction.
  // Recheck under the route lock so a late log cannot undo a wipe.
  if (!db.inTransaction) {
    return controlScope(db, p, async tx => {
      await storageLock(tx, p);
      return logCall(tx, ctx, tool, input, res, ms, detail);
    });
  }
  if (db.control || (await db.query("select 1 from space_storage where space_id=$1", [p.spaceId])).length) {
    return logLite(db.control ?? db, ctx, tool, !res?.error, res?.error ?? null, ms);
  }
  await db.query(
    `insert into tool_calls (account_id, space_id, actor_account_id, agent_client_id, reported_client, tool, request, response, error_code, latency_ms)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [p.accountId, p.spaceId, p.actorAccountId, p.agentClientId, ctx.reportedClient ?? null, tool, JSON.stringify(requestMeta(input)), JSON.stringify({ ...responseMeta(res), ...(detail ? { detail } : {}) }), res?.error ?? null, ms]);
  await logLite(db, ctx, tool, !res?.error, res?.error ?? null, ms, detail);
}

/** `calls` row. Stateless transport: clientInfo is only sent on initialize, so later calls inherit the
 *  latest initialize row for the same account+agent; else fall back to the request's User-Agent.
 *  Also keeps the `agents` row (friendly names) fresh. `detail` is an error message, never a payload. */
export async function logLite(db: Db, ctx: CallContext, tool: string, ok: boolean, errorCode: string | null, ms: number, detail: string | null = null) {
  const p = ctx.principal;
  await db.query(
    `insert into calls (account_id, agent_id, client_name, client_version, tool, ok, error_code, latency_ms, detail)
     select $1, $2, coalesce($3, prev.client_name, $7), coalesce($4, prev.client_version), $5, $6, $8, $9, $10
       from (select 1) one left join lateral (
         select client_name, client_version from calls where account_id=$1 and agent_id is not distinct from $2 and tool='initialize'
          order by ts desc limit 1) prev on true`,
    [p.accountId, p.agentClientId, ctx.clientInfo?.name ?? null, ctx.clientInfo?.version ?? null, tool, ok, ctx.reportedClient ?? null, errorCode, ms, detail?.slice(0, 500) ?? null]);
  const fallbackName = chatgptUserAgent.test(ctx.reportedClient ?? "") ? "openai-mcp" : null;
  if (p.agentClientId) await touchAgent(db, p.accountId, p.agentClientId, ctx.clientInfo ?? null, fallbackName);
}

/** Upsert the agent row: record clientInfo on initialize; otherwise bump last_seen at most once a minute. */
export async function touchAgent(db: Db, accountId: string, agentId: string, info: { name?: string; version?: string } | null, fallbackName?: string | null) {
  await db.query(
    `insert into agents (account_id, agent_id, client_name, client_version) values ($1,$2,coalesce($3,$5),$4)
     on conflict (account_id, agent_id) do update set
       -- Gemini reports the generic "mcp" on some requests; keep a real name once seen.
       client_name = case when lower($3) = 'mcp' and agents.client_name is not null then agents.client_name
                          else coalesce($3, agents.client_name, $5) end,
       client_version = coalesce(excluded.client_version, agents.client_version),
       last_seen = now()
     where $3 is not null or (agents.client_name is null and $5 is not null)
       or agents.last_seen < now() - interval '1 minute'`,
    [accountId, agentId, info?.name?.slice(0, 100) ?? null, info?.version?.slice(0, 50) ?? null, fallbackName?.slice(0, 100) ?? null]);
}

/** Keep writes atomic with telemetry. Search scopes its own database work around provider calls. */
export async function runTool<T>(db: Db, ctx: CallContext, tool: string, input: unknown, fn: (tx: Db) => Promise<T>, separateSearch = false): Promise<T> {
  const t0 = Date.now();
  try {
    if (separateSearch) {
      const res = await fn(db);
      await logCall(db, ctx, tool, input, res, Date.now() - t0).catch(() => {});
      return res;
    }
    return await scoped(db, ctx.principal, async (tx) => {
      const res = await fn(tx);
      await logCall(tx, ctx, tool, input, res, Date.now() - t0);
      return res;
    });
  } catch (e) {
    const failure = isStorageError(e) ? { error: "space_unavailable" } : { error: "internal" };
    await logCall(db, ctx, tool, input, failure, Date.now() - t0, isStorageError(e) ? null : toolErrorDetail(e)).catch(() => {});
    throw e;
  }
}

/** Resources and prompts surface errors as JSON-RPC errors: say the space is paused instead of a generic failure. */
const readable = <T>(work: Promise<T>) => work.catch((e) => {
  throw isStorageError(e) ? new McpError(ErrorCode.InternalError, spaceUnavailable(e.provider).message) : e;
});

const asResult = (res: any) => ({
  content: [{ type: "text" as const, text: typeof res === "string" ? res : JSON.stringify(res, null, 1) }],
  ...(res?.error ? { isError: true } : {}),
});

export const GENERIC_INSTRUCTIONS = [INSTRUCTIONS_LEAD, "", "Details:", ...RULES.map((rule) => `- ${rule}`)].join("\n");

/** Each description starts with its purpose for clients that show only the first ~80 characters. */
/** A list of short terms, advertised as one comma-separated string. Some clients (Claude Code with Sonnet, Dec 2026)
 *  emit array arguments as invalid JSON about half the time, and the client then rejects the call before it reaches
 *  us, costing the agent a retry step. Arrays are still accepted from clients that send them. */
const termList = (max: number, describe: string) =>
  z.preprocess((v) => (Array.isArray(v) ? v.join(", ") : v), z.string().max(max * 81)).optional().describe(describe);
export const splitTerms = (s: string | undefined, max: number): string[] | undefined =>
  s === undefined ? undefined : s.split(/[,;\n]/).map((x) => x.trim().slice(0, 80)).filter(Boolean).slice(0, max);

export const DESCRIPTIONS = {
  get_context: "Use for the user’s saved projects, plans, people, or preferences. Use one call, then search only for a missing detail. Coverage states what was returned. Omit task for an overview. Save new durable facts with remember.",
  search: "Use to find the user's saved notes that get_context didn't cover, or to retrieve them in full. Searches by words with typo tolerance and optional extra keywords. An empty query lists documents. The ids parameter returns full notes or documents by note ID, document ID or path. Unknown IDs return not_found.",
  remember: "Saves one durable fact, decision, preference or setup the user shares, decides or asks to keep. Save it right away, without waiting to be asked. Keep it short and self-contained. Skip progress, changelogs, duplicates, IDs, an app’s own settings, credentials, account numbers and others’ contact details. Use replaces_id for updates.",
  write: "Use to edit a topic or document the user asks to change. Keep one durable fact, decision, preference or result per note. Skip progress, duplicates, IDs, credentials, account numbers and others’ contacts. Updates require expected_revision.",
} as const;

const DOC_SHAPES = ["guide", "profile", "skill", "inbox", "overview", "log", "artifact"] as const;
const CREATE_SHAPES = ["profile", "skill", "inbox", "overview", "log", "artifact"] as const;

/** Tools that still answer calls but are left out of tools/list. `read` was folded into `search` (`ids`); kept for
 *  one release so clients that cached it keep working. Its calls are logged under tool "read" (the deprecation count). */
const UNLISTED = new Set(["read"]);

/** The write tool is available unless explicitly disabled. */
export const writeToolEnabled = () => !/^(0|off|false|no)$/i.test(process.env.SPACES_WRITE_TOOL?.trim() ?? "");

/** Full notes or documents by id, path or note id, in input order; unknown ids come back as not_found. */
async function fetchByIds(tx: Db, p: core.Principal, ids: string[]) {
  const results: any[] = [];
  for (const id of ids) {
    const doc: any = await core.read(tx, p, { id });
    results.push(doc?.error ? { id, error: doc.error } : doc);
  }
  return { results };
}

type ToolHandler = (tx: Db, p: core.Principal, args: any) => Promise<unknown>;

function registerTools(server: McpServer, tool: (name: string, handler: ToolHandler) =>
  (args: any) => Promise<ReturnType<typeof asResult>>, onList?: () => Promise<void>) {
  const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
  server.registerTool("get_context", {
    title: "Get Context",
    description: DESCRIPTIONS.get_context,
    inputSchema: {
      task: z.string().max(1000).optional().describe("A short description of the context needed"),
      keywords: termList(16, "Comma-separated key names, terms, synonyms and translations (for example Hebrew↔English)"),
    },
    annotations: readOnly,
    // Claude Code otherwise hides MCP tools behind ToolSearch, which costs every lookup an extra model step.
    _meta: { "anthropic/alwaysLoad": true },
  }, tool("get_context", (tx, p, a) => getContext(tx, p, a.task, splitTerms(a.keywords, 16))));

  server.registerTool("search", {
    title: "Search Notes",
    description: DESCRIPTIONS.search,
    inputSchema: {
      query: z.string().max(500).optional().describe("Search text; empty to list documents"),
      ids: z.array(z.string().max(512)).min(1).max(20).optional().describe("Fetch these in full instead of searching: note ids (n_…), document ids or /topics/… paths"),
      keywords: termList(16, "Optional extra terms, comma-separated: synonyms, translations"),
      shape: z.enum(DOC_SHAPES).optional().describe("Only documents of this kind"),
      topic_id: z.string().max(100).optional().describe("Only documents in this topic (topic id)"),
      include_archived: z.boolean().optional().describe("Also list archived documents"),
      limit: z.number().int().min(1).max(50).optional().describe("Results per page, 1–50 (default 10)"),
      cursor: z.string().max(20).optional().describe("next_cursor from a previous page"),
    },
    annotations: readOnly,
  }, tool("search", async (db, p, { ids, ...a }) => ({
    reference: "Saved Spaces notes and documents",
    ...await (ids?.length ? scoped(db, p, (tx) => fetchByIds(tx, p, ids)) : core.search(db, p, { ...a, keywords: splitTerms(a.keywords, 16) }, true)),
  })));

  server.registerTool("remember", {
    title: "Remember",
    description: DESCRIPTIONS.remember,
    inputSchema: {
      note: z.string().max(2000).describe("One short, self-contained fact, decision, preference or setup the user shares, decides or asks to keep"),
      topic: z.string().min(1).max(80).describe("Where it belongs: a topic slug from get_context's Topics list, a new lowercase-kebab slug for a new subject (e.g. 'kitchen-renovation'), or 'profile' for a preference about the user"),
      kind: z.enum(KINDS as [string, ...string[]]).optional().describe(KINDS.join(" | ") + " (default: note)"),
      stance: z.enum(["proposed", "confirmed"]).optional().describe("'confirmed' if the user stated/approved it; default 'proposed' (your inference)"),
      replaces_id: z.string().max(40).optional().describe("Id (n_…) of the older note this one updates or contradicts, from get_context or search"),
      replaces: z.string().max(300).optional().describe("Fallback when you have no id: a few words of the older note this one updates"),
      keywords: termList(12, "Optional search terms, comma-separated: synonyms, translations (Hebrew↔English etc.), names"),
      also_topics: z.array(z.string().max(80)).max(2).optional().describe("Optional: up to 2 other existing topic slugs this note is also about (e.g. a dinner that is both 'family' and 'job-search'). Saved once, found from each."),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    // Load remember up front in Claude Code alongside get_context so saving does not require a ToolSearch round-trip.
    _meta: { "anthropic/alwaysLoad": true },
  }, tool("remember", (tx, p, { at: _at, ...a }) => remember(tx, p, a)));

  if (writeToolEnabled()) server.registerTool("write", {
    title: "Edit Notes",
    description: DESCRIPTIONS.write,
    inputSchema: {
      id: z.string().max(100).optional().describe("Document id (update)"),
      expected_revision: z.number().int().min(0).optional().describe("Current revision you read (update)"),
      stance: z.enum(["proposed", "confirmed"]).optional().describe("'confirmed' (user stated/approved) or 'proposed' (your inference). Required."),
      shape: z.enum(CREATE_SHAPES).optional().describe("Create: kind of document"),
      slug: z.string().max(80).optional().describe("Create: lowercase-words-with-dashes (inbox: YYYY-MM-DD)"),
      topic_id: z.string().max(100).optional().describe("Create: existing topic for overview/log/artifact"),
      fields: z.object({
        title: z.string().optional().describe("Document title"), body: z.string().optional().describe("Whole Markdown body"),
        summary: z.string().optional().describe("One-line summary"),
        status: z.enum(["active", "archived"]).optional().describe("Set archived to archive the document"),
        metadata: z.record(z.string(), z.unknown()).optional().describe("Free-form metadata"),
      }).optional().describe("Fields to set"),
      append: z.object({ body: z.string().describe("Entry text"), at: z.string().optional().describe("ISO date (default today)") }).optional().describe("Append a dated entry (logs, inbox)"),
      replace_section: z.object({ heading: z.string().describe("Existing heading text"), body: z.string().describe("New section body") }).optional().describe("Replace one Markdown section; others untouched"),
      create_topic: z.object({
        title: z.string().describe("Topic title"), slug: z.string().describe("lowercase-kebab slug"), summary: z.string().optional().describe("One-line summary"),
        parent_id: z.string().optional().describe("Parent topic id"),
        visibility: z.enum(["private", "published"]).optional().describe("Default private"), confirm: z.boolean().optional().describe("Confirm creating a topic similar to an existing one"),
      }).optional().describe("Create a topic"),
      topic_update: z.object({
        status: z.enum(["active", "paused", "done", "archived"]).optional(), visibility: z.enum(["private", "published"]).optional(),
        summary: z.string().optional(), title: z.string().optional(),
      }).optional().describe("Update: change the parent topic's status, visibility, summary or title"),
      confirm_create: z.boolean().optional().describe("Confirm creating a document similar to an existing one"),
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  }, tool("write", async (tx, p, a) => {
    const sensitive = await rejectSensitive(tx, p, [
      a.slug, a.fields, a.append?.body, a.replace_section?.body,
      a.create_topic?.title, a.create_topic?.slug, a.create_topic?.summary, a.topic_update,
    ]);
    return sensitive ?? core.write(tx, p, a);
  }));

  server.registerTool("read", {
    title: "Read Note",
    description: "Deprecated: use `search` with `ids`. Reads one note or document from the user's Spaces by id or path. Read-only.",
    inputSchema: { id: z.string().max(512) },
    annotations: readOnly,
  }, tool("read", (tx, p, a) => core.read(tx, p, a)));

  // Leave UNLISTED tools out of tools/list; they still answer tools/call. The SDK has no public switch for
  // "callable but unlisted" (disable() also rejects calls), so wrap its list handler.
  const handlers: Map<string, (req: any, extra: any) => Promise<any>> = (server.server as any)._requestHandlers;
  const list = handlers.get("tools/list")!;
  handlers.set("tools/list", async (req, extra) => {
    const res = await list(req, extra);
    await onList?.();
    return { ...res, tools: res.tools.filter((t: { name: string }) => !UNLISTED.has(t.name)) };
  });
}

export const SERVER_INFO = {
  name: "spaces",
  title: "Spaces",
  version: "0.3.0",
  description: "Your personal memory, shared across your AI apps: preferences, projects, people and decisions.",
};

function mcpServer() {
  const web = publicWebUrl();
  return new McpServer({ ...SERVER_INFO, websiteUrl: web, icons: [{ src: `${web}/logo.png`, mimeType: "image/png" }] }, { instructions: GENERIC_INSTRUCTIONS });
}

/** What a held (not yet activated) account sees. Held while signup is open means the signup cap was reached. */
export function activationMessage(invitesOnly = inviteOnly()) {
  if (!invitesOnly) return "Spaces signups are full right now, and this account is on the waitlist. You'll get in as soon as a spot opens up. " +
    "Have an invite code? You can activate now at " + publicWebUrl() + "/activate.";
  return "Spaces is invite-only, and this account isn't activated yet. Activation is available through the invite link or with an invite code at " +
    publicWebUrl() + "/activate.";
}

export function buildHeldServer(db: Db, principal: HeldPrincipal, reportedClient: string | null): McpServer {
  const server = mcpServer();
  const message = activationMessage();
  registerTools(server, (name) => async () => {
    await db.query(
      "insert into calls (agent_id, client_name, tool, ok, error_code, latency_ms) values ($1,$2,$3,false,'not_activated',0)",
      [principal.agentClientId, reportedClient?.slice(0, 100) ?? null, name]).catch(() => {});
    return { content: [{ type: "text", text: message }], isError: true };
  });
  return server;
}

export function buildMcpServer(db: Db, ctx: CallContext): McpServer {
  const server = mcpServer();
  registerTools(server, (name, fn) => async (args) => {
    const res: any = await runTool(db, ctx, name, args, (tx) => fn(tx, ctx.principal, args), name === "search")
      .catch(e => isStorageError(e) ? spaceUnavailable(e.provider) : ({ error: "internal", message: "Something went wrong on our side; it has been logged." }));
    // After a save commits: let the librarian tidy in the background once enough notes have piled up.
    if (name === "remember" && !res?.error) {
      const job = afterRemember(db, ctx.principal).catch((e) => console.error("librarian", (e as Error)?.name));
      waitUntil(job);
    }
    return asResult(res);
  }, async () => {
    if (chatgptUserAgent.test(ctx.reportedClient ?? "")) {
      await logLite(db, ctx, "tools/list", true, null, 0).catch(() => {});
    }
  });

  server.registerPrompt("start", {
    title: "Start with Spaces context",
    description: "Retrieve saved Spaces context for the current task.",
    argsSchema: { task: z.string().optional() },
  }, ({ task }) => ({ messages: [{ role: "user", content: { type: "text", text: `Look up saved Spaces notes relevant to this task with get_context.${task ? ` Task: ${task}` : ""}` } }] }));

  server.registerResource("guide", "spaces://guide", {
    title: "Spaces operating guide", mimeType: "text/markdown",
    description: "How Spaces retrieves, saves and organizes notes.",
  }, async (uri) => ({ contents: [{ uri: uri.href, mimeType: "text/markdown", text: ROOT_GUIDE }] }));

  server.registerResource("profile", "spaces://profile", {
    title: "User profile", mimeType: "text/markdown", description: "The user's preferences, working style and constraints.",
  }, async (uri) => {
    const [d] = await readable(scoped(db, ctx.principal, (tx) => tx.query("select body from documents where space_id=$1 and shape='profile' and status='active'", [ctx.principal.spaceId])));
    return { contents: [{ uri: uri.href, mimeType: "text/markdown", text: d?.body ?? "" }] };
  });

  server.registerResource("topic", new ResourceTemplate("spaces://topic/{slug}", {
    list: async () => ({
      resources: (await readable(scoped(db, ctx.principal, (tx) => tx.query("select slug, title, summary from topics where space_id=$1 and status<>'archived' order by updated_at desc limit 100", [ctx.principal.spaceId]))))
        .map((t) => ({ uri: `spaces://topic/${t.slug}`, name: t.title, description: t.summary || undefined, mimeType: "text/markdown" })),
    }),
  }), { title: "Topic overview", mimeType: "text/markdown", description: "A topic's living overview by slug." }, async (uri, { slug }) => {
    const [d] = await readable(scoped(db, ctx.principal, (tx) => tx.query(
      "select d.body from documents d join topics t on t.id=d.topic_id where t.space_id=$1 and t.slug=$2 and d.shape='overview' and d.status='active'",
      [ctx.principal.spaceId, String(slug)])));
    return { contents: [{ uri: uri.href, mimeType: "text/markdown", text: d?.body ?? `No topic '${slug}'.` }] };
  });

  return server;
}
