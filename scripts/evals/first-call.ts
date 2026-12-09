/**
 * First-call completeness (offline, no LLM): replays the get_context calls agents really made in recorded lift runs
 * (datasets/lift-calls.json) against the lift space, and scores how many gold facts the FIRST call already returns.
 * Every gold fact missing here is a reason for the agent to search again, and each extra step resends the whole
 * conversation. Also reports response size, since a bigger first answer is the price of fewer follow-ups.
 * --size=N replays the same calls on a space of N notes (fixtures/large-space.ts) to check completeness at scale.
 *   npx tsx scripts/evals/first-call.ts [--size=1000] [--show=l04,l05] [--json=out.json]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { freshDb, newSpace } from "./lib/server.js";
import { getContext, remember } from "../../src/context.js";
import { byKey, supersededBy } from "./fixtures/space.js";
import { has, mean } from "./lib/util.js";
import { seedLargeSpace } from "./fixtures/large-space.js";

const IDENTITY = "The user is Dana Levi, who lives in Tel Aviv, Israel, with her partner Yoav, their son Ari and their dog Pita.";
const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split("=")[1];
const load = (f: string) => JSON.parse(readFileSync(new URL(`./datasets/${f}`, import.meta.url), "utf8"));
const cases = new Map<string, { gold: string[]; stale?: string[]; kind: string }>(load("lift.json").cases.map((c: any) => [c.id, c]));
const calls: { case: string; task: string; keywords: string[] }[] = load("lift-calls.json").calls;
const show = new Set(arg("show")?.split(",") ?? []);

const db = await freshDb();
const size = Number(arg("size") ?? 0);
const p = await newSpace(db, { seed: !size, client: "claude-code" });
if (size) console.log(`space: ${(await seedLargeSpace(db, p, size)).notes.length} notes`);
await db.transaction((tx) => remember(tx, p, { note: IDENTITY, kind: "fact", stance: "confirmed", at: "2025-12-01" }));

const rows: { case: string; gold: number; found: number; stale: number; chars: number; missing: string[] }[] = [];
for (const c of calls) {
  const k = cases.get(c.case)!;
  const out = await db.transaction((tx) => getContext(tx, p, c.task, c.keywords));
  const missing = k.gold.filter((g) => !has(out, byKey.get(g)!.evidence));
  // A stale fact shown without its replacement is what makes answers wrong.
  const stale = (k.stale ?? []).filter((s) => has(out, byKey.get(s)!.evidence) && !has(out, byKey.get(supersededBy.get(s)!)!.evidence)).length;
  rows.push({ case: c.case, gold: k.gold.length, found: k.gold.length - missing.length, stale, chars: out.length, missing });
  if (show.has(c.case)) console.log(`\n===== ${c.case} ${JSON.stringify(c.task)} ${JSON.stringify(c.keywords)}\nmissing: ${missing.join(", ") || "-"}\n${out}`);
}
const withGold = rows.filter((r) => r.gold);
const summary = {
  calls: rows.length,
  "gold facts in first call": withGold.reduce((s, r) => s + r.found, 0) / withGold.reduce((s, r) => s + r.gold, 0),
  "calls with every gold fact": withGold.filter((r) => r.found === r.gold).length / withGold.length,
  "stale shown without current": rows.filter((r) => r.stale).length,
  "mean chars": Math.round(mean(rows.map((r) => r.chars))),
  "max chars": Math.max(...rows.map((r) => r.chars)),
};
console.log(JSON.stringify(summary, null, 1));
const miss = new Map<string, number>();
for (const r of withGold) for (const m of r.missing) miss.set(`${r.case}:${m}`, (miss.get(`${r.case}:${m}`) ?? 0) + 1);
console.log("missed (case:fact × calls):", [...miss].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k}×${n}`).join("  "));
if (arg("json")) writeFileSync(arg("json")!, JSON.stringify({ summary, rows }, null, 1));
process.exit(0);
