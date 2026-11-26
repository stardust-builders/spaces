/**
 * 7. Latency of get_context, search and remember: N sequential samples each (default 20, E2E_PERF_SAMPLES), after one
 * warm-up call, from this box to the target. Client wall time (TLS + Vercel + DB + embeddings) and the server's own
 * latency_ms from the `calls` table. Printed as a table and saved in e2e/results/<timestamp>-<target>.json.
 * Two accounts (reads / writes) keep each under the per-account rate limit (120/min).
 */
import { afterAll, beforeAll, expect } from "vitest";
import { cleanupCreated, createTestAccount, type TestAccount } from "../lib/accounts.js";
import { testDb } from "../lib/db.js";
import { MCP_BASE, TARGET } from "../lib/env.js";
import { connectAgent, marker, type Agent } from "../lib/mcp.js";
import { check, metric, pct, soft } from "../lib/report.js";

const N = Number(process.env.E2E_PERF_SAMPLES ?? 20);
const db = testDb();
let reads: TestAccount, writes: TestAccount;
let R: Agent, W: Agent;
const SEED = [
  ["kitchen-renovation", "Chose CasaNova for the kitchen; work starts January 6 and takes four weeks."],
  ["kitchen-renovation", "Kitchen budget is 18,000 euros including appliances, plus 10% contingency."],
  ["job-search", "Acme Studio panel interview is on December 2 with the VP of Design."],
  ["job-search", "Lumen Labs take-home: redesign onboarding for a calendar app, due November 24."],
  ["marathon", "Goal race is the Lisbon Half in March; target time under 1:50."],
  ["marathon", "Long run of 17 km at 6:00 per km went well on the riverside route."],
  ["family", "Dana's birthday dinner is on March 3 at her parents' place."],
  ["travel", "Booked flights to Porto for February 14-16, window seats."],
];
const TASKS = ["kitchen renovation budget", "job interviews next week", "marathon training plan", "what is planned for Dana's birthday", "Porto trip"];
const QUERIES = ["kitchen budget", "Acme interview", "long run pace", "birthday dinner", "flights Porto", "contingency", "take-home"];

beforeAll(async () => {
  reads = await createTestAccount(db, "perf-read", ["e2e-perf-r"]);
  writes = await createTestAccount(db, "perf-write", ["e2e-perf-w"]);
  R = await connectAgent(reads.tokens["e2e-perf-r"], { name: "e2e-perf-r" });
  W = await connectAgent(writes.tokens["e2e-perf-w"], { name: "e2e-perf-w" });
  for (const [topic, note] of SEED) await R.tool("remember", { note, topic, kind: "fact" });
}, 300_000);
afterAll(async () => { await R?.close(); await W?.close(); await cleanupCreated(db); await db.close(); });

const table: Record<string, any> = {};
async function sample(tool: string, agent: Agent, args: (i: number) => Record<string, unknown>, accountId: string) {
  await agent.call(tool, args(-1)); // warm-up (cold start, embedding cache)
  const since = new Date().toISOString();
  const ms: number[] = [];
  let errors = 0;
  for (let i = 0; i < N; i++) {
    const t0 = performance.now();
    const r: any = await agent.call(tool, args(i));
    ms.push(Math.round(performance.now() - t0));
    if (r.isError) errors++;
  }
  const server = (await db.query<{ latency_ms: number }>("select latency_ms from calls where account_id=$1 and tool=$2 and ts >= $3 order by ts", [accountId, tool, since])).map((r) => r.latency_ms);
  table[tool] = {
    n: N, errors, p50_ms: pct(ms, 50), p95_ms: pct(ms, 95), max_ms: Math.max(...ms), mean_ms: Math.round(ms.reduce((a, b) => a + b, 0) / N),
    server_p50_ms: server.length ? pct(server, 50) : null, server_p95_ms: server.length ? pct(server, 95) : null,
  };
  return { ms, server, errors };
}

check(`get_context latency (${N} sequential)`, async () => {
  const r = await sample("get_context", R, (i) => ({ task: TASKS[(i + TASKS.length) % TASKS.length] }), reads.accountId);
  expect(r.errors).toBe(0);
  return JSON.stringify(table.get_context);
}, 300_000);

check(`search latency (${N} sequential)`, async () => {
  const r = await sample("search", R, (i) => ({ query: QUERIES[(i + QUERIES.length) % QUERIES.length] }), reads.accountId);
  expect(r.errors).toBe(0);
  return JSON.stringify(table.search);
}, 300_000);

check(`remember latency (${N} sequential, distinct notes)`, async () => {
  const topics = ["garden", "reading", "car"];
  const cap = (w: string) => w[0].toUpperCase() + w.slice(1);
  const r = await sample("remember", W, (i) => ({ note: `Note ${cap(marker("p"))} number ${i + 2}: ordered ${cap(marker("q"))} supplies for the ${topics[(i + 3) % 3]} on day ${i + 2}.`, topic: topics[(i + 3) % 3], kind: "fact" }), writes.accountId);
  expect(r.errors).toBe(0);
  return JSON.stringify(table.remember);
}, 300_000);

check("latency summary + soft budgets (p95 < 2.5s reads, < 3s writes)", () => {
  metric(`latency (${TARGET} ${MCP_BASE}, ${N} sequential samples, ms)`, { table });
  if (table.get_context) soft("get_context p95 < 2500ms", table.get_context.p95_ms < 2500, `p95 ${table.get_context.p95_ms}ms`);
  if (table.search) soft("search p95 < 2500ms", table.search.p95_ms < 2500, `p95 ${table.search.p95_ms}ms`);
  if (table.remember) soft("remember p95 < 3000ms", table.remember.p95_ms < 3000, `p95 ${table.remember.p95_ms}ms`);
  console.table(table);
});
