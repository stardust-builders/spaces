import { createHash } from "node:crypto";
import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { scoped, type Db } from "./db.js";
import * as core from "./core.js";
import { ROOT_GUIDE } from "./seed.js";
import { FOOTER, KINDS, getContext, remember } from "./context.js";

export interface CallContext { principal: core.Principal; reportedClient?: string | null; clientInfo?: { name?: string; version?: string } | null; instructions?: string }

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

export async function logCall(db: Db, ctx: CallContext, tool: string, input: unknown, res: any, ms: number, detail: string | null = null) {
  const p = ctx.principal;
  await db.query(
    `insert into tool_calls (account_id, space_id, actor_account_id, agent_client_id, reported_client, tool, request, response, error_code, latency_ms)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [p.accountId, p.spaceId, p.actorAccountId, p.agentClientId, ctx.reportedClient ?? null, tool, JSON.stringify(redact(input) ?? {}), JSON.stringify(responseMeta(res)), res?.error ?? null, ms]);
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
    await logCall(db, ctx, tool, input, { error: "internal" }, Date.now() - t0, String((e as Error)?.message ?? e)).catch(() => {});
    throw e;
  }
}

const footer = { type: "text" as const, text: FOOTER };
const asResult = (res: any, withFooter = true) => ({
  content: [{ type: "text" as const, text: typeof res === "string" ? res : JSON.stringify(res, null, 1) }, ...(withFooter ? [footer] : [])],
  ...(res?.error ? { isError: true } : {}),
});

export const GENERIC_INSTRUCTIONS = `Spaces is the user's personal memory, shared by all their AI assistants (ChatGPT, Claude, Cursor, Grok, …): who they are, their people, projects, plans, preferences and past decisions. Notes saved by one assistant are what the next one relies on.
- Call \`get_context\` FIRST whenever a request involves the user personally — their work, people, family, health, home, money, trips, plans, purchases, or writing in their voice — even if it looks answerable without it: saved context often changes the right answer. Skip it for general-knowledge or coding questions unrelated to them.
- Call \`remember\` in the same turn, without asking, whenever the user states or settles something durable (decision, preference, fact about their life, result). One fact per call, self-contained (names, absolute dates). If it changes something saved earlier, set \`replaces\`. Skip small talk, transient states and secrets.
- Weigh results: the newest dated entry wins; *(older)*/superseded entries are no longer current; \`proposed\` = agent-inferred. If saved notes conflict with what the user says now, the user wins — save the update.`;

const stance = z.string().optional().describe("'confirmed' (user stated/approved) or 'proposed' (your inference). Required.");

export function buildMcpServer(db: Db, ctx: CallContext): McpServer {
  const server = new McpServer({ name: "spaces", version: "0.2.0" }, {
    instructions: ctx.instructions ?? GENERIC_INSTRUCTIONS,
  });
  const tool = (name: string, fn: (tx: Db, a: any) => Promise<any>, withFooter = true) =>
    async (args: any) => asResult(await runTool(db, ctx, name, args, (tx) => fn(tx, args)), withFooter);

  server.registerTool("get_context", {
    title: "Get the user's context",
    description: "The user's shared memory across all their AI assistants. Call FIRST for anything involving the user personally (their work, people, family, health, home, money, trips, plans, preferences, or writing as them), even if it seems answerable without it. Skip for general questions unrelated to them. Returns compact Markdown: profile, ranked relevant notes (newest version first), latest notes of a matching topic, topic map.",
    inputSchema: {
      task: z.string().max(1000).optional().describe("What you are about to do, in the user's words"),
      keywords: z.array(z.string().max(80)).max(16).optional().describe("Optional: key names/terms plus synonyms and translations (Hebrew↔English etc.) — improves recall across languages and wording"),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, tool("get_context", (tx, a) => getContext(tx, ctx.principal, a.task, a.keywords)));

  server.registerTool("remember", {
    title: "Remember something durable",
    description: "Save one durable fact for all the user's assistants: a decision, preference, fact about their life/work/people, or result. Call it in the same turn, without asking, when the user states or settles one; skip small talk, transient states and secrets. One fact per call, self-contained (names, absolute dates). The server files it (topic slug if given — similar existing topics are reused; preferences → profile; else best-matching topic or Inbox) and skips duplicates. If it updates/contradicts an older note, set `replaces` so the old one is marked superseded.",
    inputSchema: {
      note: z.string().max(2000).describe("The fact/decision/preference/result, self-contained, 1-3 sentences"),
      topic: z.string().max(80).optional().describe("Topic slug from get_context, or a new lowercase-kebab slug (e.g. 'kitchen-renovation')"),
      kind: z.enum(KINDS as [string, ...string[]]).optional().describe("decision | preference | fact | result | note (default)"),
      stance: z.enum(["proposed", "confirmed"]).optional().describe("'confirmed' if the user stated/approved it; default 'proposed' (your inference)"),
      replaces: z.string().max(300).optional().describe("A few words of the older note this one updates or contradicts"),
      keywords: z.array(z.string().max(80)).max(12).optional().describe("Optional search terms: synonyms, translations (Hebrew↔English etc.), names"),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, tool("remember", (tx, { at: _at, ...a }) => remember(tx, ctx.principal, a), false));

  server.registerTool("search", {
    title: "Search context",
    description: "Search the user's saved notes and documents (entry-level ranking, English + Hebrew, typo-tolerant). Try 2-3 phrasings or translations if nothing matches. Empty query + shape/topic_id lists documents. Returns one result per document with the best-matching entry as snippet; `read` for full bodies.",
    inputSchema: {
      query: z.string().max(500).optional().describe("Search text; empty to list"),
      keywords: z.array(z.string().max(80)).max(16).optional().describe("Optional extra terms: synonyms, translations"),
      shape: z.string().optional().describe("guide | profile | skill | inbox | overview | log | artifact"),
      topic_id: z.string().optional(),
      include_archived: z.boolean().optional(),
      limit: z.number().int().optional(),
      cursor: z.string().optional().describe("next_cursor from a previous page"),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, tool("search", (tx, a) => core.search(tx, ctx.principal, a)));

  server.registerTool("read", {
    title: "Read a document",
    description: "Read one document by id: body, current revision (needed for updates), topic, and provenance of the latest change (actor, agent, stance).",
    inputSchema: { id: z.string().max(64) },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, tool("read", (tx, a) => core.read(tx, ctx.principal, a)));

  server.registerTool("write", {
    title: "Edit documents (advanced)",
    description: [
      "ADVANCED edit tool — for quick notes use `remember` instead. Use write for deliberate edits: replace an overview section, save an artifact, create a topic or skill. Every write needs stance.",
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
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  }, tool("write", (tx, a) => core.write(tx, ctx.principal, a)));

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
