import { createHash } from "node:crypto";
import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { scoped, type Db } from "./db.js";
import type { HeldPrincipal } from "./auth.js";
import { publicWebUrl } from "./invites.js";
import * as core from "./core.js";
import { ROOT_GUIDE } from "./seed.js";
import { FOOTER, KINDS, getContext, remember } from "./context.js";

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

export const GENERIC_INSTRUCTIONS = `Spaces is the user's personal memory, shared by all their AI apps: their preferences, projects, plans, people and past decisions. Notes saved by one app are what the next one relies on.
- Call \`get_context\` first when a request involves the user's own work, projects, plans, people or preferences, even if it seems answerable without it. Skip it for general questions unrelated to them.
- Call \`remember\` in the same turn when the user states or settles something durable (a decision, a preference, a fact about their projects or plans, a result). One fact per call, self-contained, with names and real dates. If it changes an earlier note, set \`replaces\`.
- Never save passwords, access codes, ID or account numbers, health information or other sensitive personal data, and skip small talk and passing moods.
- The newest dated note wins. *superseded* notes are out of date, and *proposed* notes were inferred by an app. If saved notes conflict with what the user says now, the user wins, so save the update.`;

const stance = z.string().optional().describe("'confirmed' (user stated/approved) or 'proposed' (your inference). Required.");

type ToolHandler = (tx: Db, p: core.Principal, args: any) => Promise<unknown>;

function registerTools(server: McpServer, tool: (name: string, handler: ToolHandler, withFooter?: boolean) =>
  (args: any) => Promise<ReturnType<typeof asResult>>) {
  server.registerTool("get_context", {
    title: "Get Context",
    description: "Load what the user has saved in Spaces, their memory shared across AI apps: profile and preferences, the notes most relevant to the task, and their list of topics. Call it first when a request involves the user's own work, projects, plans, people or preferences. Skip it for general questions. Read-only; returns compact Markdown.",
    inputSchema: {
      task: z.string().max(1000).optional().describe("What you are about to do, in the user's words"),
      keywords: z.array(z.string().max(80)).max(16).optional().describe("Optional: key names/terms plus synonyms and translations (Hebrew↔English etc.) — improves recall across languages and wording"),
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, tool("get_context", (tx, p, a) => getContext(tx, p, a.task, a.keywords)));

  server.registerTool("remember", {
    title: "Remember",
    description: "Save one durable note to the user's Spaces: a decision, a preference, a fact about their projects or plans, or a result. Call it in the same turn when the user states or settles one. One fact per call, self-contained, with names and real dates. Never save passwords, ID or account numbers, health details or other sensitive personal data. If the note updates an older one, set `replaces` so the old note is marked superseded. Adds a note; it never deletes or overwrites existing notes.",
    inputSchema: {
      note: z.string().max(2000).describe("The fact/decision/preference/result, self-contained, 1-3 sentences"),
      topic: z.string().max(80).optional().describe("Topic slug from get_context, or a new lowercase-kebab slug (e.g. 'kitchen-renovation')"),
      kind: z.enum(KINDS as [string, ...string[]]).optional().describe("decision | preference | fact | result | note (default)"),
      stance: z.enum(["proposed", "confirmed"]).optional().describe("'confirmed' if the user stated/approved it; default 'proposed' (your inference)"),
      replaces: z.string().max(300).optional().describe("A few words of the older note this one updates or contradicts"),
      keywords: z.array(z.string().max(80)).max(12).optional().describe("Optional search terms: synonyms, translations (Hebrew↔English etc.), names"),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, tool("remember", (tx, p, { at: _at, ...a }) => remember(tx, p, a), false));

  server.registerTool("search", {
    title: "Search Notes",
    description: "Search the user's saved Spaces notes and documents by words or phrases (typo-tolerant; English and Hebrew). Try two or three phrasings if nothing matches. An empty query lists documents. Read-only.",
    inputSchema: {
      query: z.string().max(500).optional().describe("Search text; empty to list"),
      keywords: z.array(z.string().max(80)).max(16).optional().describe("Optional extra terms: synonyms, translations"),
      shape: z.string().optional().describe("guide | profile | skill | inbox | overview | log | artifact"),
      topic_id: z.string().optional(),
      include_archived: z.boolean().optional(),
      limit: z.number().int().optional(),
      cursor: z.string().optional().describe("next_cursor from a previous page"),
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, tool("search", (tx, p, a) => core.search(tx, p, a)));

  server.registerTool("read", {
    title: "Read Note",
    description: "Read one note or document from the user's Spaces by id: a document id, a note id (n_…), or a path (/topics/…). Returns the text, its revision (needed for edits), its topic, and which app last changed it. Read-only.",
    inputSchema: { id: z.string().max(512) },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, tool("read", (tx, p, a) => core.read(tx, p, a)));

  server.registerTool("write", {
    title: "Edit Notes",
    description: "Advanced editing of the user's Spaces, for deliberate changes the user asked for: create a topic or document, replace one section of a document, replace a whole document, or archive one. It can overwrite or archive existing content; earlier versions stay in the history and can be restored in the web app. For simple notes, use `remember` instead.",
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
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  }, tool("write", (tx, p, a) => core.write(tx, p, a)));
}

function mcpServer(instructions: string) {
  return new McpServer({ name: "spaces", version: "0.2.0" }, { instructions });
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
  registerTools(server, (name, fn, withFooter = true) =>
    async (args) => asResult(await runTool(db, ctx, name, args, (tx) => fn(tx, ctx.principal, args)), withFooter));

  server.registerPrompt("start", {
    title: "Start with Spaces context",
    description: "Load the user's context from Spaces before working.",
    argsSchema: { task: z.string().optional() },
  }, ({ task }) => ({ messages: [{ role: "user", content: { type: "text", text: `Call the Spaces \`get_context\` tool${task ? ` with task "${task}"` : ""} now, use what it returns for this conversation, and call \`remember\` whenever we settle something durable.` } }] }));

  server.registerPrompt("save_session", {
    title: "Save this session to Spaces",
    description: "Summarize the conversation's durable facts and decisions and save each with remember.",
  }, () => ({ messages: [{ role: "user", content: { type: "text", text: "Review this conversation and list the durable items worth keeping across agents: decisions made, preferences I expressed, facts about my work/people/projects, and results produced. Skip chit-chat, temporary reasoning and anything secret. Then call the Spaces `remember` tool once per item (short, self-contained, with the right kind and topic slug if known). Finally tell me what you saved and where." } }] }));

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
