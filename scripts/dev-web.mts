/**
 * Local dev harness for the web app (see docs/dev-web.md).
 *
 *   npx tsx scripts/dev-web.mts              # in-memory Postgres on 127.0.0.1:5433 + demo data + session cookies
 *   npx tsx scripts/dev-web.mts --with-web   # ...and also run `next dev` on :3100 with the right env
 *
 * - In-memory PGlite (same construction as src/db.ts pgliteDb: pg_trgm) served over the Postgres wire protocol with
 *   @electric-sql/pglite-socket. PGlite is a single session; the socket server serialises queries (transaction-aware)
 *   across connections. Run the web app with PG_POOL_MAX=1 (web/lib/db.ts).
 * - migrate(), then seeds through the real code paths (createAccount, core.write, context.remember/getContext,
 *   mcp.runTool/logLite, manage.*) under a simulated clock so the demo account looks like ~2 weeks of real use.
 * - Writes signed session and pending activation cookies (web/lib/session.ts format) to .dev/.
 * Runs until killed. Nothing is persisted.
 */
import { createHmac } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { spawn, type ChildProcess } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { migrate, type Db } from "../src/db.js";
import { createAccount, write, search, read, type Principal } from "../src/core.js";
import { getContext, remember } from "../src/context.js";
import { runTool, logLite, type CallContext } from "../src/mcp.js";
import { issueToken } from "../src/auth.js";
import { createWebSession } from "../src/web-sessions.js";
import { scoped } from "../src/scope.js";
import * as manage from "../src/manage.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PGPORT_DEV ?? 5433);
const SESSION_SECRET = process.env.SESSION_SECRET ?? "local-test-secret-0123456789abcdef0123456789";
const WEB_PORT = Number(process.env.WEB_PORT_DEV ?? 3100);
const WITH_WEB = process.argv.includes("--with-web");

// ---------- DB (mirrors src/db.ts pgliteDb, but keeps the PGlite handle for the socket server) ----------
const pg = await PGlite.create(undefined, { extensions: { pg_trgm } });
const wrap = (c: any): Db => ({
  inTransaction: c !== pg,
  query: async (s, p) => (await c.query(s, p)).rows,
  exec: async (s) => { await c.exec(s); },
  transaction: (fn) => (c.transaction ? c.transaction((t: any) => fn(wrap(t))) : fn(wrap(c))),
  close: async () => { if (c.close) await c.close(); },
});
const db = wrap(pg);
console.log("migrations:", (await migrate(db)).join(", "));

// ---------- simulated clock ----------
// JS-side dates (log lines "- YYYY-MM-DD · …") come from a patched Date; DB-side timestamps (now()) are
// rewritten after each step: any row stamped at/after seed start is moved to the simulated time.
const RealDate = Date;
let fakeNow: number | null = null;
class FakeDate extends RealDate {
  constructor(...a: any[]) { if (a.length === 0 && fakeNow !== null) super(fakeNow); else super(...(a as [])); }
  static now() { return fakeNow ?? RealDate.now(); }
}
globalThis.Date = FakeDate as DateConstructor;
const [{ t: seedStart }] = await db.query<{ t: string }>("select clock_timestamp() - interval '1 second' as t");
const STAMPS: [string, string][] = [
  ["accounts", "created_at"], ["spaces", "created_at"], ["topics", "created_at"], ["topics", "updated_at"],
  ["documents", "created_at"], ["documents", "updated_at"], ["revisions", "created_at"], ["calls", "ts"], ["tool_calls", "at"],
  ["agents", "first_seen"], ["agents", "last_seen"], ["api_tokens", "created_at"], ["api_tokens", "last_used_at"],
];
async function backdate(t: number) {
  const iso = new RealDate(t).toISOString();
  for (const [tbl, col] of STAMPS) await db.query(`update ${tbl} set ${col}=$1 where ${col} >= $2`, [iso, seedStart]);
}
const NOW = RealDate.now();
/** Time `d` days and `h` hours ago (d may be fractional). */
const ago = (d: number, h = 0) => NOW - d * 86400e3 - h * 3600e3;
async function at<T>(t: number, fn: () => Promise<T>): Promise<T> {
  fakeNow = t;
  try { return await fn(); } finally { fakeNow = null; await backdate(t); }
}

// ---------- demo account ----------
const demo = await at(ago(14, 3), () => createAccount(db, { email: "demo@example.com", externalId: "user_demo", spaceName: "Personal", gettingStarted: true }));
const P = (agentClientId: string): Principal => ({ accountId: demo.accountId, spaceId: demo.spaceId, actorAccountId: demo.accountId, agentClientId });

type Agent = { id: string; client: { name: string; version: string }; ua: string };
const AG: Record<string, Agent> = {
  chatgpt: { id: "oauth:client_01JCHATGPT7QWX", client: { name: "openai-mcp", version: "1.0.0" }, ua: "openai-mcp/1.0" },
  claude: { id: "oauth:client_01JCLAUDEAI3XK", client: { name: "claude-ai", version: "0.1.0" }, ua: "claude-ai/0.1" },
  claudeCode: { id: "claude-code", client: { name: "claude-code", version: "2.1.4" }, ua: "claude-code/2.1.4" },
  cursor: { id: "cursor-laptop", client: { name: "cursor-vscode", version: "1.4.2" }, ua: "cursor/1.4.2" },
};
const ctxOf = (a: Agent): CallContext => ({ principal: P(a.id), reportedClient: a.ua, clientInfo: null });

const TOOLS: Record<string, (tx: Db, p: Principal, a: any) => Promise<any>> = {
  get_context: (tx, p, a) => getContext(tx, p, a.task),
  remember: (tx, p, a) => remember(tx, p, a),
  search: (tx, p, a) => search(tx, p, a),
  read: (tx, p, a) => read(tx, p, a),
  write: (tx, p, a) => write(tx, p, a),
};
/** One MCP tool call exactly as the server runs it (scoped tx + tool_calls/calls/agents rows). */
async function call(a: Agent, t: number, tool: string, input: any): Promise<any> {
  const ctx = ctxOf(a);
  return at(t, () => runTool(db, ctx, tool, input, (tx) => TOOLS[tool](tx, ctx.principal, input)));
}
async function connect(a: Agent, t: number) {
  await at(t, () => logLite(db, { ...ctxOf(a), clientInfo: a.client }, "initialize", true, null, 0));
}
async function doc(path: string) {
  const [d] = await db.query("select id, revision, topic_id from documents where space_id=$1 and path=$2", [demo.spaceId, path]);
  if (!d) throw new Error(`seed: no document at ${path}`);
  return d as { id: string; revision: number; topic_id: string | null };
}
async function topicId(slug: string) {
  const [t] = await db.query("select id from topics where space_id=$1 and slug=$2", [demo.spaceId, slug]);
  return t.id as string;
}
const must = (r: any, what: string) => { if (r?.error) throw new Error(`seed ${what}: ${JSON.stringify(r)}`); return r; };
async function section(a: Agent, t: number, path: string, heading: string, body: string, stance = "proposed") {
  const [d0] = await db.query("select 1 from documents where space_id=$1 and path=$2", [demo.spaceId, path]);
  if (!d0) { console.warn(`seed: skip section, no document at ${path}`); return null; }
  const d = await doc(path);
  return must(await call(a, t, "write", { id: d.id, expected_revision: d.revision, stance, replace_section: { heading, body } }), `section ${path}#${heading}`);
}
async function web<T>(t: number, fn: (tx: Db, p: Principal) => Promise<T>, agentId = "web"): Promise<T> {
  const p = P(agentId);
  return at(t, () => scoped(db, p, (tx) => fn(tx, p)));
}

// Day 14: sign-up + onboarding (same writes as web/lib/spaces.ts onboard()).
const starter = (title: string, day: string) => [`# ${title}`, "", `_Started ${day} during onboarding. Agents: keep this page current; log decisions and facts with remember._`, "",
  "## Current state", "", "- (nothing yet)", "", "## Goals", "", "## Open questions", "", "## Next steps", ""].join("\n");
await web(ago(14, 2.9), async (tx, p) => {
  await tx.query("update spaces set name=$1 where id=$2", ["Dana's space", demo.spaceId]);
  const [prof] = await tx.query("select id, revision, metadata from documents where space_id=$1 and shape='profile'", [demo.spaceId]);
  must(await write(tx, p, {
    id: prof.id, expected_revision: prof.revision, stance: "confirmed",
    replace_section: { heading: "About", body: "- Name: Dana Demo\n- About: Product designer in Lisbon, two kids, renovating an old flat\n- Uses this space for: Work and personal life\n- Agents: ChatGPT, Claude, Claude Code, Cursor\n- Ongoing topics: Kitchen renovation, Job search, Marathon training" },
    fields: { metadata: { ...(prof.metadata ?? {}), onboarding: { use: "both", agents: ["ChatGPT", "Claude", "Claude Code", "Cursor"], about: "Product designer in Lisbon", at: new Date().toISOString() } } },
  }), "onboarding profile");
  const day = new Date().toISOString().slice(0, 10);
  for (const [title, slug] of [["Kitchen renovation", "kitchen-renovation"], ["Job search", "job-search"], ["Marathon training", "marathon-training"]])
    must(await write(tx, p, { stance: "confirmed", shape: "overview", confirm_create: true, create_topic: { title, slug, confirm: true }, fields: { title, body: starter(title, day) } }), `topic ${slug}`);
}, "web:onboarding");

// Profile filled in by the user in the web editor (confirmed).
await web(ago(14, 2.5), async (tx, p) => {
  const [prof] = await tx.query("select id, revision, body from documents where space_id=$1 and shape='profile'", [demo.spaceId]);
  const body = prof.body
    .replace("## Preferences\n", "## Preferences\n\n- Short answers, key point first; bullet lists over prose\n- Metric units, 24h clock, EUR\n- Writes in English; reads Portuguese fine\n")
    .replace("## Working style\n", "## Working style\n\n- Deep work 8:00–11:00, meetings after lunch only\n- Likes a decision table when comparing options\n")
    .replace("## Constraints\n", "## Constraints\n\n- Kids' school pickup 16:30 weekdays\n- No calls on Fridays\n- Keep weekends clear for the renovation\n");
  return manage.editDocument(tx, p, { id: prof.id, expected_revision: prof.revision, body });
});

// Agents connect.
await connect(AG.claudeCode, ago(14, 2));
const kCC = await at(ago(14, 2.05), () => issueToken(db, demo.accountId, "claude-code"));
await call(AG.claudeCode, ago(14, 1.95), "get_context", {});
await connect(AG.chatgpt, ago(14, 1.5));
await call(AG.chatgpt, ago(14, 1.45), "get_context", { task: "kitchen renovation budget" });
must(await call(AG.chatgpt, ago(14, 1.4), "remember", { note: "Kitchen budget is €18,000 all-in, including appliances; 10% contingency on top.", topic: "kitchen-renovation", kind: "decision", stance: "confirmed" }), "r1");
await call(AG.claudeCode, ago(14, 1), "get_context", { task: "kitchen budget" }); // "tell one agent, ask another" check

// Kitchen renovation
must(await call(AG.chatgpt, ago(13, 5), "remember", { note: "Got three contractor quotes: Obras Lima €14.2k (6 weeks), CasaNova €16.8k (4 weeks), Ferreira & Filhos €12.9k (9 weeks).", topic: "kitchen-renovation", kind: "fact", stance: "confirmed" }), "r2");
await section(AG.chatgpt, ago(13, 4.8), "/topics/kitchen-renovation/overview", "Current state",
  "- Budget €18k all-in + 10% contingency\n- 3 quotes in; leaning CasaNova for speed\n- Cabinets: flat-pack from IKEA, professionally fitted\n- Target start: early January", "proposed");
await section(AG.chatgpt, ago(13, 4.7), "/topics/kitchen-renovation/overview", "Open questions",
  "- Move the sink to the window wall? (plumbing +€1.1k)\n- Induction vs gas hob\n- Who handles the building permit?", "proposed");
must(await call(AG.chatgpt, ago(13, 4.6), "write", { stance: "proposed", shape: "artifact", slug: "contractor-quote-comparison", topic_id: await topicId("kitchen-renovation"),
  fields: { title: "Contractor quote comparison", body: "# Contractor quote comparison\n\n| Contractor | Price | Duration | Warranty | Notes |\n|---|---|---|---|---|\n| Obras Lima | €14,200 | 6 wks | 2 yrs | Good reviews, slow replies |\n| CasaNova | €16,800 | 4 wks | 5 yrs | Can start Jan 6 |\n| Ferreira & Filhos | €12,900 | 9 wks | 1 yr | Excludes electrical |\n\n**Recommendation:** CasaNova if the January start holds; otherwise Obras Lima.\n" } }), "artifact quotes");
must(await call(AG.claude, ago(10, 2), "remember", { note: "Decided on induction hob (Bosch PIE631) instead of gas; saves running a new gas line.", topic: "kitchen-renovation", kind: "decision", stance: "confirmed" }), "r3");
must(await call(AG.chatgpt, ago(8, 6), "remember", { note: "Sink stays where it is; moving it isn't worth €1.1k.", topic: "kitchen-renovation", kind: "decision", stance: "proposed" }), "r4");
must(await call(AG.chatgpt, ago(3, 3), "remember", { note: "CasaNova confirmed a January 6 start; deposit of €3,000 due by Dec 15.", topic: "kitchen-renovation", kind: "fact", stance: "proposed" }), "r5");
must(await call(AG.claude, ago(1, 2), "remember", { note: "Dana might want open shelving instead of upper cabinets on the window wall.", topic: "kitchen-renovation", kind: "note", stance: "proposed" }), "r5b");

// Job search
await connect(AG.claude, ago(13, 2));
await call(AG.claude, ago(13, 1.9), "get_context", { task: "job search senior product designer" });
must(await call(AG.claude, ago(13, 1.8), "remember", { note: "Looking for a senior product designer role, remote-first or Lisbon hybrid, with a small design team.", topic: "job-search", kind: "preference", stance: "confirmed" }), "j1");
await section(AG.claude, ago(13, 1.7), "/topics/job-search/overview", "Current state",
  "| Company | Role | Stage | Next step |\n|---|---|---|---|\n| Acme Studio | Senior Product Designer | Portfolio review | Dec 2 panel |\n| Northwind | Design Lead | Applied | — |\n| Lumen Labs | Senior PD (Growth) | Recruiter screen done | Take-home due Nov 24 |", "confirmed");
must(await call(AG.claude, ago(11, 4), "write", { stance: "confirmed", shape: "artifact", slug: "cover-letter-acme-studio", topic_id: await topicId("job-search"),
  fields: { title: "Cover letter — Acme Studio", body: "# Cover letter — Acme Studio\n\nDear hiring team,\n\nI've spent six years designing planning tools that small teams enjoy using…\n\n(Full draft; Dana edited the second paragraph on Nov 8.)\n" } }), "cover letter");
must(await call(AG.claude, ago(9, 3), "remember", { note: "Acme Studio recruiter (Marta) said the panel is Dec 2 with the VP Design and two PMs.", topic: "job-search", kind: "fact", stance: "confirmed" }), "j2");
must(await call(AG.chatgpt, ago(6, 5), "remember", { note: "Lumen Labs take-home: redesign onboarding for a calendar app; 4-hour cap, due Nov 24.", topic: "job-search", kind: "fact", stance: "proposed" }), "j3");
must(await call(AG.claude, ago(2, 1), "remember", { note: "Dana seems more excited about Lumen Labs than Acme — maybe prioritise that take-home.", topic: "job-search", kind: "note", stance: "proposed" }), "j4");

// Marathon training
must(await call(AG.chatgpt, ago(12, 7), "remember", { note: "Goal race: Lisbon Half in March, then Porto Marathon in November 2027; target sub-1:50 for the half.", topic: "marathon-training", kind: "decision", stance: "confirmed" }), "m1");
await section(AG.chatgpt, ago(12, 6.9), "/topics/marathon-training/overview", "Current state",
  "- Base: 30 km/week, long run 14 km\n- Plan: 16-week half plan starting Nov 17\n- Runs Tue/Thu/Sat/Sun; strength Mon", "confirmed");
for (const [d, note, st] of [[11, "Long run 15 km at 6:05/km, felt easy.", "confirmed"], [7, "Rain on Thursday; swapped intervals for an easy 6 km.", "proposed"], [4, "Long run 17 km at 6:00/km; the riverside route was quiet.", "proposed"], [0.6, "Bought Asics Novablast 5 as the new daily trainer.", "proposed"]] as const)
  must(await call(AG.chatgpt, ago(d, 8), "remember", { note, topic: "marathon-training", kind: d === 7 ? "fact" : "result", stance: st }), `m ${d}`);

// Balcony garden (app-created)
must(await call(AG.claude, ago(10, 6), "remember", { note: "Start parsley and basil in small pots on the sunny side of the balcony.", topic: "balcony-garden", kind: "fact", stance: "proposed" }), "garden pots");
must(await call(AG.claude, ago(10, 5.9), "remember", { note: "Use the long planter for mint and thyme.", topic: "balcony-garden", kind: "decision", stance: "confirmed" }), "garden planter");
must(await call(AG.claude, ago(5, 2), "remember", { note: "The garden shop has a seed swap on Saturday mornings.", topic: "balcony-garden", kind: "fact", stance: "proposed" }), "seed swap");

// Book club (app-created)
must(await call(AG.chatgpt, ago(9, 9), "remember", { note: "Book club meets on Wednesdays at 7pm.", topic: "book-club", kind: "fact", stance: "confirmed" }), "book club schedule");
must(await call(AG.chatgpt, ago(9, 8.9), "remember", { note: "Discuss Piranesi at the December 4 book club meeting.", topic: "book-club", kind: "fact", stance: "proposed" }), "next book");
await section(AG.chatgpt, ago(9, 8.8), "/topics/book-club/overview", "Current state",
  "- Take turns bringing a discussion question.\n- Pick the next book at the end of each meeting.", "proposed");

// Side project (Claude Code; explicit topic creation)
await call(AG.claudeCode, ago(8, 3), "get_context", { task: "side project recipe app" });
must(await call(AG.claudeCode, ago(8, 2.9), "write", { stance: "confirmed", shape: "overview", confirm_create: true,
  create_topic: { title: "Side project: Pantry", slug: "side-project", summary: "Pantry — a tiny recipe + grocery app (Next.js, SQLite)", confirm: true },
  fields: { title: "Side project: Pantry", summary: "Pantry — a tiny recipe + grocery app (Next.js, SQLite)", body: "# Side project: Pantry\n\n## Current state\n\n- Next.js 15 + SQLite (Drizzle); deployed on Fly.io\n- Recipe import from URL works; grocery list v1 done\n\n## Architecture\n\n- `app/` routes, `lib/db.ts`, `lib/parse-recipe.ts` (JSON-LD first, heuristics second)\n\n## Next steps\n\n- Pantry inventory with expiry dates\n- Share a list with a partner (magic link)\n" } }), "side project");
await connect(AG.cursor, ago(7, 4));
const kCur = await at(ago(7, 4.1), () => issueToken(db, demo.accountId, "cursor-laptop"));
await call(AG.cursor, ago(7, 3.9), "get_context", { task: "pantry grocery list share" });
must(await call(AG.cursor, ago(7, 3), "remember", { note: "Pantry: switched recipe parsing to JSON-LD first; 92% of test URLs parse cleanly.", topic: "side-project", kind: "result", stance: "confirmed" }), "s1");
must(await call(AG.claudeCode, ago(5, 4), "remember", { note: "Pantry: chose email sign-in via Resend.", topic: "side-project", kind: "decision", stance: "confirmed" }), "s2");
must(await call(AG.cursor, ago(2, 6), "remember", { note: "Pantry: Fly.io volume is at 80%; consider moving images to R2.", topic: "side-project", kind: "fact", stance: "proposed" }), "s3");
must(await call(AG.claudeCode, ago(0, 5), "write", { stance: "proposed", shape: "artifact", slug: "share-list-design", topic_id: await topicId("side-project"),
  fields: { title: "Design: shared grocery lists", body: "# Design: shared grocery lists\n\n## Goal\nTwo people edit one list in real time.\n\n## Approach\n- `lists` + `list_members` tables; invite by magic link\n- Optimistic updates, server reconciliation every 5 s\n\n## Open questions\n- Offline edits?\n" } }), "share design");

// Preferences (go to the profile's "Remembered" section) + inbox notes
must(await call(AG.claude, ago(12, 1), "remember", { note: "Prefers tables over long paragraphs when comparing options.", kind: "preference", stance: "confirmed" }), "p1");
must(await call(AG.chatgpt, ago(6, 1), "remember", { note: "Likes recipes in grams, not cups.", kind: "preference", stance: "proposed" }), "p2");
must(await call(AG.cursor, ago(3, 1), "remember", { note: "Uses pnpm and Biome in personal projects; tabs, not spaces.", kind: "preference", stance: "proposed" }), "p3");
// Facts about Dana herself (the profile's "What they know" on You).
must(await call(AG.chatgpt, ago(9, 2), "remember", { note: "Favorite coffee is a flat white.", topic: "profile", kind: "fact", stance: "confirmed" }), "f1");
must(await call(AG.claude, ago(5, 4), "remember", { note: "Has two kids, Sofia (7) and Leo (4).", topic: "profile", kind: "fact", stance: "confirmed" }), "f2");
// Apps Dana said she uses daily at onboarding: Grok isn't connected yet (a blind spot); Perplexity isn't supported.
await db.query(`update accounts set onboarding = onboarding || $1::jsonb where id=$2`, [JSON.stringify({ daily: { apps: ["claude", "chatgpt", "grok"], other: ["Perplexity"], other_text: "Perplexity", selected_at: new Date(ago(14, 2.95)).toISOString() } }), demo.accountId]);
must(await call(AG.claude, ago(4, 7), "remember", { note: "Wants to read 'The Design of Everyday Things' again over the holidays.", kind: "note", stance: "proposed" }), "i1");
must(await call(AG.chatgpt, ago(1, 9), "remember", { note: "Birthday gift idea for Sofia: ceramics class voucher.", kind: "note", stance: "proposed" }), "i2");

// Skills
must(await call(AG.claude, ago(11, 2), "write", { stance: "confirmed", shape: "skill", slug: "weekly-review",
  fields: { title: "weekly-review", body: "---\nname: weekly-review\ndescription: Sunday-evening review — what moved on each active topic, what's stuck, and the top 3 for next week.\n---\n\n# Weekly review\n\n1. `get_context` with task \"weekly review\".\n2. For each active topic: one line on progress, one on blockers.\n3. Propose the top 3 priorities for next week as a table.\n4. `remember` the chosen priorities in the inbox (stance confirmed once Dana approves).\n" } }), "skill weekly");
must(await call(AG.chatgpt, ago(6, 3), "write", { stance: "proposed", shape: "skill", slug: "compare-quotes",
  fields: { title: "compare-quotes", body: "---\nname: compare-quotes\ndescription: Turn several quotes (contractors, insurers, flights) into a decision table with a recommendation.\n---\n\n# Compare quotes\n\n- Columns: provider, price, duration, warranty, risks\n- Normalise currency to EUR\n- End with a one-line recommendation and the deciding factor\n" } }), "skill quotes");

// Work in progress (production runs with SPACES_ACTIVITY=1; start the harness with it to see Home's "In progress" tag).
if (process.env.SPACES_ACTIVITY === "1") must(await call(AG.claude, ago(0, 2), "remember", { kind: "activity", topic: "side-project",
  note: "Pantry app: shared grocery lists designed (two people edit one list in real time). Next: build the sync prototype, then test with Sam." }), "activity pantry");

// Day-to-day reads (fill activity + call stats) and a few failures.
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const agents = Object.values(AG);
const tasks = ["kitchen renovation", "marathon plan this week", "job search status", "pantry next steps", "balcony garden", "next book club meeting", "what did we decide about the hob", "weekly review"];
for (let d = 13; d >= 0; d--) {
  const n = 3 + Math.floor(rnd() * 6);
  for (let i = 0; i < n; i++) {
    const a = agents[Math.floor(rnd() * agents.length)];
    const t = ago(d, 1 + rnd() * 10);
    const task = tasks[Math.floor(rnd() * tasks.length)];
    if (rnd() < 0.6) await call(a, t, "get_context", { task });
    else {
      const res = await call(a, t, "search", { query: task.split(" ")[0] });
      if (res.results?.[0]) await call(a, t + 20e3, "read", { id: res.results[0].id });
    }
  }
}
{ const d = await doc("/topics/kitchen-renovation/overview");
  await call(AG.claude, ago(5, 3), "write", { id: d.id, expected_revision: d.revision - 1, stance: "proposed", replace_section: { heading: "Current state", body: "stale" } }); } // conflict
await call(AG.chatgpt, ago(4, 2), "remember", { note: "x".repeat(10), topic: "Bad Topic Name!" }); // invalid_topic
await call(AG.cursor, ago(2, 3), "read", { id: "00000000-0000-0000-0000-000000000000" }); // not_found

// The user reviewed a few things in the web app.
await web(ago(9, 1), async (tx, p) => {
  const d = await tx.query("select id, revision, body from documents where space_id=$1 and path='/topics/kitchen-renovation/overview'", [demo.spaceId]);
  return manage.confirmDocument(tx, p, { id: d[0].id, expected_revision: d[0].revision });
});
await web(ago(6, 2), async (tx, p) => {
  const [d] = await tx.query("select id, revision, body from documents where space_id=$1 and path='/topics/book-club/log'", [demo.spaceId]);
  if (!d) return null;
  const e = manage.parseLog(d.body).find((x) => x.stance === "proposed");
  return e ? manage.updateEntry(tx, p, { id: d.id, expected_revision: d.revision, line: e.line, action: "confirm" }) : null;
});
must(await call(AG.chatgpt, ago(2, 3), "remember", {
  note: "Chose oak countertops; delivery January 12.", topic: "kitchen-renovation", kind: "decision", stance: "confirmed",
}), "demo note");
await web(ago(2, 2), async (tx, p) => {
  const [d] = await tx.query("select id, revision, body from documents where space_id=$1 and path='/topics/kitchen-renovation/log'", [demo.spaceId]);
  const entry = manage.parseLog(d.body).find((e) => /chose oak countertops/i.test(e.text) && !/superseded/.test(e.text));
  if (entry) await manage.updateEntry(tx, p, { id: d.id, expected_revision: d.revision, line: entry.line, action: "edit", text: entry.text + " Installation follows the week after." });
});
await web(ago(3, 5), (tx, p) => manage.renameAgent(tx, p, AG.cursor.id, "Cursor (laptop)"));
await at(ago(10, 1), async () => { const t = await issueToken(db, demo.accountId, "old-script"); await db.query("update api_tokens set revoked_at=now() where client_label='old-script'"); return t; });
await db.query("update api_tokens set expires_at = created_at + interval '90 days', last_used_at = created_at + interval '2 hours' where revoked_at is null");
void kCC; void kCur;
// Steps above ran in narrative (not strictly chronological) order: derive "last seen"/"updated" from the history.
await db.query(`update agents a set first_seen=x.f, last_seen=x.l from (select agent_id, min(ts) f, max(ts) l from calls where account_id=$1 group by 1) x
  where a.account_id=$1 and a.agent_id=x.agent_id`, [demo.accountId]);
await db.query(`update topics t set updated_at=x.u from (select topic_id, max(updated_at) u from documents where account_id=$1 and topic_id is not null group by 1) x
  where t.id=x.topic_id`, [demo.accountId]);

// ---------- brand-new empty account (first run) ----------
fakeNow = null;
globalThis.Date = RealDate;
const fresh = await createAccount(db, { email: "new@example.com", externalId: "user_new", gettingStarted: true });

// Keep a saved setup example separate from the untouched first-run account.
const setup = await createAccount(db, { email: "setup@example.com", externalId: "user_setup", gettingStarted: true });
const setupAgent = { ...setup, actorAccountId: setup.accountId, agentClientId: "claude-web" };
const noteStartedAt = new Date(Date.now() - 60000).toISOString();
await scoped(db, setupAgent, (tx) => remember(tx, setupAgent, {
  note: "Prefers short answers with the key point first.", kind: "preference", stance: "confirmed",
}));
await db.query("update accounts set onboarding=$1 where id=$2", [JSON.stringify({
  step: 4, app: "claude", connected: ["claude"], step_started_at: noteStartedAt, note_started_at: noteStartedAt,
}), setup.accountId]);

const waitingSetup = await createAccount(db, { email: "try@example.com", externalId: "user_setup_waiting", gettingStarted: true });
await db.query("update accounts set onboarding=$1 where id=$2", [JSON.stringify({
  step: 3, app: "claude", connected: ["claude"], step_started_at: noteStartedAt, note_started_at: noteStartedAt,
}), waitingSetup.accountId]);

// ---------- invites and the waitlist ----------
await db.query("update accounts set display_name='Dana Demo' where id=$1", [demo.accountId]);
await db.query(`
  insert into invite_codes (code, created_by, note, created_at, expires_at, redeemed_by, redeemed_at, revoked_at) values
    ('K7QM4TXD',$1,'Book club friend', now() - interval '1 day', now() + interval '29 days',null,null,null),
    ('P2KW9HCN',$1,'Already joined', now() - interval '5 days',null,$2,now() - interval '2 days',null),
    ('B4RT7YEV',$1,'Old invite', now() - interval '30 days', now() - interval '16 days',null,null,null),
    ('Z3NF6PWM',$1,'Revoked invite', now() - interval '3 days',null,null,null,now() - interval '2 days'),
    ('H8VD2KQA',$1,'Weekend hiking group',now(),null,null,null,null),
    ('Q7YW4DPN',$1,'Friend from the studio',now(),null,null,null,null)
`, [demo.accountId, fresh.accountId]);
const pending = {
  sub: "user_waiting", email: "jules@example.com", emailVerified: true, name: "Jules",
  source: `mcp:${AG.claude.id.slice(6)}`, clientName: AG.claude.client.name,
};
await db.query(`insert into waitlist (sub,email,source,client_name,first_seen,last_seen) values
  ($1,$2,$3,$4,now() - interval '1 day',now()),
  ('user_waiting_web','sam@example.com','web',null,now() - interval '2 days',now())`,
  [pending.sub, pending.email, pending.source, pending.clientName]);

// ---------- session and activation cookies ----------
const b64 = (s: string | Buffer) => Buffer.from(s).toString("base64url");
function cookie(s: Record<string, unknown>, pending = false) {
  const data = b64(JSON.stringify({ ...s, exp: Math.floor(Date.now() / 1000) + 60 * 60 * (pending ? 1 : 24 * 14) }));
  return `${data}.${b64(createHmac("sha256", SESSION_SECRET).update((pending ? "pending:" : "") + data).digest())}`;
}
mkdirSync(join(ROOT, ".dev"), { recursive: true });
// Signed-in cookies need a server-side session row (migration 009), like a real sign-in.
const signedIn = async (who: Record<string, unknown> & { accountId: string }) => cookie({ ...who, sid: await createWebSession(db, who.accountId) });
writeFileSync(join(ROOT, ".dev/cookie-demo.txt"), await signedIn({ sub: "user_demo", accountId: demo.accountId, email: "demo@example.com", emailVerified: true, name: "Dana Demo" }));
writeFileSync(join(ROOT, ".dev/cookie-new.txt"), await signedIn({ sub: "user_new", accountId: fresh.accountId, email: "new@example.com", name: "Noa New" }));
writeFileSync(join(ROOT, ".dev/cookie-setup.txt"), await signedIn({ sub: "user_setup", accountId: setup.accountId, email: "setup@example.com", name: "Lee Setup" }));
writeFileSync(join(ROOT, ".dev/cookie-setup-waiting.txt"), await signedIn({ sub: "user_setup_waiting", accountId: waitingSetup.accountId, email: "try@example.com", name: "Max Try" }));
writeFileSync(join(ROOT, ".dev/cookie-pending.txt"), cookie(pending, true));
for (const viewport of ["mobile", "desktop"]) {
  writeFileSync(join(ROOT, `.dev/cookie-pending-${viewport}.txt`),
    cookie({ ...pending, sub: pending.sub + "_" + viewport, email: `jules.${viewport}@example.com` }, true));
}

const [stats] = await db.query(`select (select count(*) from topics where account_id=$1)::int topics, (select count(*) from documents where account_id=$1)::int docs,
  (select count(*) from revisions where account_id=$1)::int revisions, (select count(*) from tool_calls where account_id=$1)::int tool_calls,
  (select count(*) from calls where account_id=$1)::int calls, (select count(*) from agents where account_id=$1)::int agents`, [demo.accountId]);
console.log("demo seeded:", JSON.stringify(stats));

// ---------- serve ----------
// PGlite is one session. pglite-socket >=0.2 queues at the protocol-message level and, while a transaction is open,
// only runs the transaction owner's messages, so several client connections are safe. We still need >1: `next dev`
// instantiates web/lib/db.ts (and its pg.Pool) per route bundle, and a 2nd connection is rejected when the max is hit.
// Keep PG_POOL_MAX=1 so each pool holds a single connection.
const server = new PGLiteSocketServer({ db: pg, host: "127.0.0.1", port: PORT, maxConnections: 32 });
await server.start();
const DATABASE_URL = `postgres://postgres@127.0.0.1:${PORT}/postgres`;
const webEnv = { BYO_DB_ALLOW_LOCAL: "1", BYO_DB_ENCRYPTION_KEY: "ab".repeat(32), DATABASE_URL, PG_POOL_MAX: "1", SESSION_SECRET, WORKOS_CLIENT_ID: "client_dummy", PUBLIC_BASE_URL: `http://localhost:${WEB_PORT}`, ADMIN_EMAILS: "demo@example.com", INVITE_ONLY: "1", INVITE_BYPASS_EMAILS: "" };
console.log(`\nPostgres (PGlite) on ${DATABASE_URL}  (single PGlite session; run web with PG_POOL_MAX=1)`);
console.log("cookies: .dev/cookie-{demo,new,pending}.txt plus pending activation screenshot fixtures");
let child: ChildProcess | null = null;
if (WITH_WEB) {
  child = spawn("npx", ["next", "dev", "-p", String(WEB_PORT)], { cwd: join(ROOT, "web"), env: { ...process.env, ...webEnv }, stdio: "inherit", detached: true });
  child.on("exit", (code) => { console.log(`next dev exited (${code})`); });
  console.log(`web: http://localhost:${WEB_PORT}`);
} else {
  console.log(`start web:\n  cd web && ${Object.entries(webEnv).map(([k, v]) => `${k}=${v}`).join(" ")} npx next dev -p ${WEB_PORT}`);
}
const stop = async () => { if (child?.pid) try { process.kill(-child.pid, "SIGTERM"); } catch {} await server.stop().catch(() => {}); await pg.close().catch(() => {}); process.exit(0); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
