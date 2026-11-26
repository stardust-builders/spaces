import { createHash } from "node:crypto";
import { IMPORT_STEPS, INSTRUCTIONS_LEAD, RULES } from "./rules.js";
import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { scoped, type Db } from "./db.js";
import type { HeldPrincipal } from "./auth.js";
import { publicWebUrl } from "./invites.js";
import * as core from "./core.js";
import { ROOT_GUIDE } from "./seed.js";
import { FOOTER, KINDS, getContext, remember } from "./context.js";
import { waitUntil } from "@vercel/functions";
import { afterRemember } from "./librarian.js";

export interface CallContext { principal: core.Principal; reportedClient?: string | null; clientInfo?: { name?: string; version?: string } | null; instructions?: string }

function requestMeta(input: unknown) {
  const body = JSON.stringify(input ?? {});
  return { sha: createHash("sha256").update(body).digest("hex"), len: Buffer.byteLength(body) };
}

function responseMeta(res: any) {
  if (res?.error) return { error: res.error, id: res.id, current_revision: res.current_revision, candidates: res.candidates?.map((c: any) => c.id) };
  if (res?.results) return { ids: res.results.map((r: any) => r.id), count: res.results.length };
  if (res?.topics) return { topics: res.topics.length, skills: res.skills.length };
  return { id: res?.id, path: res?.path, revision: res?.revision, created: res?.created };
}

export async function logCall(db: Db, ctx: CallContext, tool: string, input: unknown, res: any, ms: number, detail: string | null = null) {
  const p = ctx.principal;
  await db.query(
    `insert into tool_calls (account_id, space_id, actor_account_id, agent_client_id, reported_client, tool, request, response, error_code, latency_ms)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [p.accountId, p.spaceId, p.actorAccountId, p.agentClientId, ctx.reportedClient ?? null, tool, JSON.stringify(requestMeta(input)), JSON.stringify(responseMeta(res)), res?.error ?? null, ms]);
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
  if (p.agentClientId) await touchAgent(db, p.accountId, p.agentClientId, ctx.clientInfo ?? null);
}

/** Upsert the agent row: record clientInfo on initialize; otherwise bump last_seen at most once a minute. */
export async function touchAgent(db: Db, accountId: string, agentId: string, info: { name?: string; version?: string } | null) {
  await db.query(
    `insert into agents (account_id, agent_id, client_name, client_version) values ($1,$2,$3,$4)
     on conflict (account_id, agent_id) do update set
       client_name = coalesce(excluded.client_name, agents.client_name),
       client_version = coalesce(excluded.client_version, agents.client_version),
       last_seen = now()
     where excluded.client_name is not null or agents.last_seen < now() - interval '1 minute'`,
    [accountId, agentId, info?.name?.slice(0, 100) ?? null, info?.version?.slice(0, 50) ?? null]);
}

/** Run a tool atomically with its log row (write + revision + index + log commit together). */
export async function runTool<T>(db: Db, ctx: CallContext, tool: string, input: unknown, fn: (tx: Db) => Promise<T>): Promise<T> {
  const t0 = Date.now();
  try {
    return await scoped(db, ctx.principal, async (tx) => {
      const res = await fn(tx);
      await logCall(tx, ctx, tool, input, res, Date.now() - t0);
      return res;
    });
  } catch (e) {
    // Database error messages can echo user-supplied values.
    await logCall(db, ctx, tool, input, { error: "internal" }, Date.now() - t0, e instanceof Error ? e.name : null).catch(() => {});
    throw e;
  }
}

const footer = { type: "text" as const, text: FOOTER };
const asResult = (res: any, withFooter = true) => ({
  content: [{ type: "text" as const, text: typeof res === "string" ? res : JSON.stringify(res, null, 1) }, ...(withFooter ? [footer] : [])],
  ...(res?.error ? { isError: true } : {}),
});

export const GENERIC_INSTRUCTIONS = [INSTRUCTIONS_LEAD, "", "Details:", ...RULES.map((rule) => `- ${rule}`)].join("\n");

/** Tool descriptions. Clients such as Claude.ai show the model only about the first 80 characters until it loads the
 *  tool, so each one opens with when to call it (tested: "call" + "user" in the first 80, at most 600 in total). */
export const DESCRIPTIONS = {
  get_context: "Call FIRST for anything about the user's own work, projects, people or preferences. Loads their Spaces memory, shared across their AI apps: profile and preferences, the notes most relevant to the task (each with its id), and their topics. Skip it for general questions unrelated to the user. Read-only; returns compact Markdown.",
  search: "Call to find more in the user's Spaces memory when get_context lacks it, or to fetch full notes by id. Searches saved notes and documents by words (typo-tolerant; English and Hebrew); try two or three phrasings if nothing matches. Pass `ids` (note ids n_…, document ids or /topics/… paths from get_context or earlier results) to get each one's full text, revision and topic. An empty query lists documents. Read-only.",
  remember: "Call in the same turn the user states a durable fact, decision or preference, to save it to their Spaces memory. One fact per call, self-contained, with names and real dates, plus its topic. Never save passwords, ID or account numbers, health details or other sensitive personal data. If it updates an older note, pass that note's id as `replaces_id` so the old one is marked superseded. Adds a note; never deletes or overwrites.",
  write: "Call only when the user explicitly asks to edit or archive their Spaces documents (advanced). Creates a topic or document, replaces one section or a whole document, or archives one. Earlier versions stay in the history and can be restored in the web app. For simple notes, use `remember` instead.",
} as const;

const DOC_SHAPES = ["guide", "profile", "skill", "inbox", "overview", "log", "artifact"] as const;
const CREATE_SHAPES = ["profile", "skill", "inbox", "overview", "log", "artifact"] as const;

/** Tools that still answer calls but are left out of tools/list. `read` was folded into `search` (`ids`); kept for
 *  one release so clients that cached it keep working. Its calls are logged under tool "read" (the deprecation count). */
const UNLISTED = new Set(["read"]);

/** `write` is opt-in (SPACES_WRITE_TOOL=on): by default agents see get_context, search and remember only. */
export const writeToolEnabled = () => /^(1|on|true|yes)$/i.test(process.env.SPACES_WRITE_TOOL ?? "");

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

function registerTools(server: McpServer, tool: (name: string, handler: ToolHandler, withFooter?: boolean) =>
  (args: any) => Promise<ReturnType<typeof asResult>>) {
  const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
  server.registerTool("get_context", {
    title: "Get Context",
    description: DESCRIPTIONS.get_context,
    inputSchema: {
      task: z.string().max(1000).optional().describe("What you are about to do, in the user's words"),
      keywords: z.array(z.string().max(80)).max(16).optional().describe("Optional: key names/terms plus synonyms and translations (Hebrew↔English etc.) — improves recall across languages and wording"),
    },
    annotations: readOnly,
  }, tool("get_context", (tx, p, a) => getContext(tx, p, a.task, a.keywords)));

  server.registerTool("search", {
    title: "Search Notes",
    description: DESCRIPTIONS.search,
    inputSchema: {
      query: z.string().max(500).optional().describe("Search text; empty to list documents"),
      ids: z.array(z.string().max(512)).min(1).max(20).optional().describe("Fetch these in full instead of searching: note ids (n_…), document ids or /topics/… paths"),
      keywords: z.array(z.string().max(80)).max(16).optional().describe("Optional extra terms: synonyms, translations"),
      shape: z.enum(DOC_SHAPES).optional().describe("Only documents of this kind"),
      topic_id: z.string().max(100).optional().describe("Only documents in this topic (topic id)"),
      include_archived: z.boolean().optional().describe("Also list archived documents"),
      limit: z.number().int().min(1).max(50).optional().describe("Results per page, 1–50 (default 10)"),
      cursor: z.string().max(20).optional().describe("next_cursor from a previous page"),
    },
    annotations: readOnly,
  }, tool("search", (tx, p, { ids, ...a }) => ids?.length ? fetchByIds(tx, p, ids) : core.search(tx, p, a)));

  server.registerTool("remember", {
    title: "Remember",
    description: DESCRIPTIONS.remember,
    inputSchema: {
      note: z.string().max(2000).describe("The fact/decision/preference/result, self-contained, 1-3 sentences"),
      topic: z.string().min(1).max(80).describe("Where it belongs: a topic slug from get_context's Topics list, a new lowercase-kebab slug for a new subject (e.g. 'kitchen-renovation'), or 'profile' for a preference about the user"),
      kind: z.enum(KINDS as [string, ...string[]]).optional().describe("decision | preference | fact | result | note (default)"),
      stance: z.enum(["proposed", "confirmed"]).optional().describe("'confirmed' if the user stated/approved it; default 'proposed' (your inference)"),
      replaces_id: z.string().max(40).optional().describe("Id (n_…) of the older note this one updates or contradicts, from get_context or search"),
      replaces: z.string().max(300).optional().describe("Fallback when you have no id: a few words of the older note this one updates"),
      keywords: z.array(z.string().max(80)).max(12).optional().describe("Optional search terms: synonyms, translations (Hebrew↔English etc.), names"),
      also_topics: z.array(z.string().max(80)).max(2).optional().describe("Optional: up to 2 other existing topic slugs this note is also about (e.g. a dinner that is both 'family' and 'job-search'). Saved once, found from each."),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, tool("remember", (tx, p, { at: _at, ...a }) => remember(tx, p, a), false));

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
  }, tool("write", (tx, p, a) => core.write(tx, p, a)));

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
    return { ...res, tools: res.tools.filter((t: { name: string }) => !UNLISTED.has(t.name)) };
  });
}

export const SERVER_INFO = {
  name: "spaces",
  title: "Spaces",
  version: "0.3.0",
  description: "Your personal memory, shared across your AI apps: preferences, projects, people and decisions.",
};

function mcpServer(instructions: string) {
  const web = publicWebUrl();
  return new McpServer({ ...SERVER_INFO, websiteUrl: web, icons: [{ src: `${web}/logo.png`, mimeType: "image/png" }] }, { instructions });
}

export function activationMessage(principal: HeldPrincipal) {
  const account = principal.email ? " (" + principal.email + ")" : "";
  return "Spaces is invite-only right now, and this account" + account + " isn't activated yet. Ask the user to open their invite link and sign in with the same email. " +
    "If they only have a code, they can enter it at " + publicWebUrl() + "/activate. " +
    "Ask them to come back here and try again once their space is ready.";
}

export function buildHeldServer(db: Db, principal: HeldPrincipal, reportedClient: string | null): McpServer {
  const server = mcpServer("Spaces is invite-only. Ask the user to open their invite link or enter their code at " + publicWebUrl() +
    "/activate. They should use the same email and come back when their space is ready.");
  const message = activationMessage(principal);
  registerTools(server, (name) => async () => {
    await db.query(
      "insert into calls (agent_id, client_name, tool, ok, error_code, latency_ms) values ($1,$2,$3,false,'not_activated',0)",
      [principal.agentClientId, reportedClient?.slice(0, 100) ?? null, name]).catch(() => {});
    return { content: [{ type: "text", text: message }], isError: true };
  });
  return server;
}

export function buildMcpServer(db: Db, ctx: CallContext): McpServer {
  const server = mcpServer(ctx.instructions ?? GENERIC_INSTRUCTIONS);
  registerTools(server, (name, fn, withFooter = true) => async (args) => {
    const res: any = await runTool(db, ctx, name, args, (tx) => fn(tx, ctx.principal, args));
    // After a save commits: let the librarian tidy in the background once enough notes have piled up.
    if (name === "remember" && !res?.error) {
      const job = afterRemember(db, ctx.principal).catch((e) => console.error("librarian", (e as Error)?.name));
      waitUntil(job);
    }
    return asResult(res, withFooter);
  });

  server.registerPrompt("start", {
    title: "Start with Spaces context",
    description: "Load the user's context from Spaces before working.",
    argsSchema: { task: z.string().optional() },
  }, ({ task }) => ({ messages: [{ role: "user", content: { type: "text", text: `Call the Spaces \`get_context\` tool${task ? ` with task "${task}"` : ""} now, use what it returns for this conversation, and call \`remember\` whenever we settle something durable.` } }] }));

  server.registerPrompt("save_session", {
    title: "Save this session to Spaces",
    description: "Summarize the conversation's durable facts and decisions and save each with remember.",
  }, () => ({ messages: [{ role: "user", content: { type: "text", text: "Review this conversation and list the durable items worth keeping across agents: decisions made, preferences I expressed, facts about my work/people/projects, and results produced. Skip chit-chat, temporary reasoning and anything secret. Then call the Spaces `remember` tool once per item (short, self-contained, with the right kind and topic slug if known). Finally tell me what you saved and where." } }] }));

  server.registerPrompt("import", {
    title: "Bring what you know into Spaces",
    description: "Save what this app already knows about the user to Spaces, so their other AI apps know it too.",
  }, () => ({ messages: [{ role: "user", content: { type: "text", text: ["Bring what you already know about me into Spaces. Call get_context first to see what it already has, then:", ...IMPORT_STEPS.map((s, i) => `${i + 1}. ${s}`)].join("\n") } }] }));

  server.registerResource("guide", "spaces://guide", {
    title: "Spaces operating guide", mimeType: "text/markdown",
    description: "How agents should use Spaces (get_context first, remember durable things).",
  }, async (uri) => ({ contents: [{ uri: uri.href, mimeType: "text/markdown", text: ROOT_GUIDE }] }));

  server.registerResource("profile", "spaces://profile", {
    title: "User profile", mimeType: "text/markdown", description: "The user's preferences, working style and constraints.",
  }, async (uri) => {
    const [d] = await scoped(db, ctx.principal, (tx) => tx.query("select body from documents where space_id=$1 and shape='profile' and status='active'", [ctx.principal.spaceId]));
    return { contents: [{ uri: uri.href, mimeType: "text/markdown", text: d?.body ?? "" }] };
  });

  server.registerResource("topic", new ResourceTemplate("spaces://topic/{slug}", {
    list: async () => ({
      resources: (await scoped(db, ctx.principal, (tx) => tx.query("select slug, title, summary from topics where space_id=$1 and status<>'archived' order by updated_at desc limit 100", [ctx.principal.spaceId])))
        .map((t) => ({ uri: `spaces://topic/${t.slug}`, name: t.title, description: t.summary || undefined, mimeType: "text/markdown" })),
    }),
  }), { title: "Topic overview", mimeType: "text/markdown", description: "A topic's living overview by slug." }, async (uri, { slug }) => {
    const [d] = await scoped(db, ctx.principal, (tx) => tx.query(
      "select d.body from documents d join topics t on t.id=d.topic_id where t.space_id=$1 and t.slug=$2 and d.shape='overview' and d.status='active'",
      [ctx.principal.spaceId, String(slug)]));
    return { contents: [{ uri: uri.href, mimeType: "text/markdown", text: d?.body ?? `No topic '${slug}'.` }] };
  });

  return server;
}
