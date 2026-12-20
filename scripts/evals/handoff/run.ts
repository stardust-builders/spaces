/**
 * Cross-app handoff benchmark: real Claude Code ⇄ Codex pairs on isolated synthetic local spaces.
 *   npx tsx scripts/evals/handoff/run.ts --limit=2 --writer=claude --reader=codex --split=dev --out=path.jsonl
 * See agents.md next to this file for every flag, the record format and costs. --dry-run prints the plan for free.
 */
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { startSpaces } from "../lib/server.js";
import { pool } from "../lib/util.js";
import { clientId, type ClientId } from "./agent-clients.js";
import { startTraceProxy } from "./agent-proxy.js";
import { claudeJudge, heuristicJudge } from "./agent-judge.js";
import { appendRecord, completedKeys, failedRecord, pairs, pickScenarios, plan, runOne, type HandoffRecord } from "./agent-core.js";
import { scenarios } from "./cases.js";

const argv = process.argv.slice(2);
for (const option of argv) {
  if (!/^--(help|same|dry-run|keep-errors)$/.test(option) &&
      !/^--(writer|reader|limit|out|split|cases|concurrency|max-runs|max-usd|claude-model|codex-model|judge|timeout|rotation)=.+$/.test(option))
    throw Error("Invalid option. Use --help for handoff flags.");
}
const arg = (k: string) => argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const flag = (k: string) => argv.includes(`--${k}`);
const num = (k: string, d: number) => { const v = arg(k); if (v === undefined) return d; const n = Number(v); if (!Number.isFinite(n) || n < 0 || (k !== "max-usd" && !Number.isSafeInteger(n))) throw new Error(`--${k} must be a number`); return n; };
const clients = (k: string, d: string): ClientId[] => [...new Set((arg(k) ?? d).split(",").filter(Boolean).map(clientId))];

if (flag("help")) {
  console.log("usage: tsx scripts/evals/handoff/run.ts [--limit=2] [--out=file.jsonl] [--writer=claude,codex] [--reader=claude,codex] [--split=dev|holdout|all]\n" +
    "  [--rotation=0] [--same] [--cases=id,id] [--concurrency=1] [--max-runs=24] [--max-usd=15] [--claude-model=sonnet] [--codex-model=M]\n" +
    "  [--judge=opus|heuristic] [--timeout=240] [--keep-errors] [--dry-run]   (details: scripts/evals/handoff/agents.md)");
  process.exit(0);
}

const split = arg("split") ?? "dev";
if (!["dev", "holdout", "all"].includes(split)) throw new Error("--split must be dev, holdout or all");
const writers = clients("writer", "claude,codex"), readers = clients("reader", "claude,codex");
const same = flag("same");
const limit = Math.floor(num("limit", 2)) || undefined;
const maxRuns = Math.floor(num("max-runs", 24));
const maxUsd = num("max-usd", 15);
const concurrency = Math.min(3, Math.max(1, Math.floor(num("concurrency", 1))));
const timeoutMs = num("timeout", 240) * 1000;
const scriptedOnly = [...writers, ...readers].every((c) => c === "scripted");
const judgeName = arg("judge") ?? (scriptedOnly ? "heuristic" : "opus");

const now = new Date();
const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}-${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}`;
const results = join(dirname(fileURLToPath(import.meta.url)), "..", "results");
const out = resolve(arg("out") ?? join(results, `handoff-${stamp}`, "observations.jsonl"));
// Raw transcripts sit in a raw/ folder next to the JSONL (gitignored under scripts/evals/results/*/raw/).
const rawDir = join(dirname(out), "raw", "handoff");

const ps = pairs(writers, readers, same);
if (!ps.length) throw new Error("no writer/reader pairs: writer and reader are the same client (add --same for a simulated same-client pair)");
const ids = arg("cases")?.split(",");
if (ids?.some(id => !scenarios.some(s => s.id === id && (split === "all" || split === s.split))))
  throw Error("Unknown scenario in the requested split");
const picked = pickScenarios(scenarios, { split, ids, limit, rotation: num("rotation", 0) });
if (!picked.length) throw Error("No matching scenarios. Holdout data is private.");
const jobs = plan(picked, ps);
// Resume without rewriting history. The report uses the retry in place of the earlier failure.
const skip = completedKeys(out, flag("keep-errors"));
const todo = jobs.filter((j) => !skip.has(j.key));

console.log(`handoff: ${picked.length} scenario(s) [${split}] × ${ps.length} pair(s) = ${jobs.length} run(s); ${jobs.length - todo.length} already in ${out}; ${todo.length} to run`);
for (const p of ps) console.log(`  pair ${p.writer} → ${p.reader}${p.simulated ? "  (SIMULATED same-client: not a cross-app handoff)" : ""}`);
console.log(`  judge ${judgeName}; claude model ${arg("claude-model") ?? "sonnet"}; codex model ${arg("codex-model") ?? "CLI default"}; caps: ${maxRuns} runs, $${maxUsd} (Claude-reported spend only)`);
if (judgeName === "heuristic" && !scriptedOnly) console.warn("  ! heuristic judge with real agents: word overlap only, not a benchmark result");
if (todo.length > maxRuns) throw new Error(`${todo.length} runs exceed --max-runs=${maxRuns}; lower --limit or raise --max-runs`);
if (flag("dry-run")) {
  for (const j of todo) console.log(`  ${j.key}  (${j.scenario.family}${j.scenario.control ? ", control" : ""})`);
  process.exit(0);
}

for (const c of new Set([...writers, ...readers, ...(judgeName === "heuristic" ? [] : ["claude-code" as const])])) {
  if (c === "scripted") continue;
  const bin = c === "claude-code" ? "claude" : "codex";
  try { execFileSync(bin, ["--version"], { stdio: "ignore" }); } catch { throw new Error(`${bin} CLI not found or not working`); }
}

if (!todo.length) process.exit(0);
const service = await startSpaces();
const proxy = await startTraceProxy(service.url);
const judge = judgeName === "heuristic" ? heuristicJudge() : claudeJudge(judgeName);
const models = { "claude-code": arg("claude-model") ?? "sonnet", codex: arg("codex-model") };
let spent = 0, stopped = false;
const fresh: HandoffRecord[] = [];
try {
  await pool(todo, concurrency, async (job, i) => {
    if (stopped || spent + judge.spend.usd >= maxUsd) {
      if (!stopped) console.warn(`  ! spend cap $${maxUsd} reached; stopping. Rerun the same command to resume.`);
      stopped = true;
      return;
    }
    let r: HandoffRecord;
    try { r = await runOne(job, { service, proxy, judge, models, rawDir, timeoutMs }); }
    catch (e) { r = failedRecord(job, e); }
    r.models ??= {writer: models[job.pair.writer as keyof typeof models] ?? "default",
      reader: models[job.pair.reader as keyof typeof models] ?? "default", judge: judge.name};
    spent += Number(r.usd ?? 0);
    appendRecord(out, r);
    fresh.push(r);
    console.log(`  [${i + 1}/${todo.length}] ${job.key} ${r.error ? `ERROR (see local record)` :
      `scores A/B/C ${r.scores.join("/")} saved ${r.saved.length}/${job.scenario.required.length} returned ${r.returned.length} used ${r.used.length} lookup ${r.lookedUp ? "yes" : "no"} tokens B−A ${r.tokens[1] - r.tokens[0]}`}`);
  });
} finally {
  await proxy.close();
  await service.close();
}
const clean = fresh.filter((r) => !r.error);
console.log(`handoff: ${fresh.length} run(s) written, ${clean.length} clean, ${fresh.length - clean.length} errored; spend ≈ $${(spent + judge.spend.usd).toFixed(2)} (agents $${spent.toFixed(2)}, judge $${judge.spend.usd.toFixed(2)}; Codex spend not reported)`);
console.log(`  → ${out}`);
if (stopped || fresh.length - clean.length) process.exitCode = 1;
