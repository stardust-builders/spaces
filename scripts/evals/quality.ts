// Offline only. Keep the baseline explicit so a regression cannot update its own threshold.
import { retrieval, organization, captureReplay } from "./suites/offline.js";
import { table } from "./lib/util.js";
import { appendFileSync } from "node:fs";

const opts = { models: [], concurrency: 1, outDir: "", log: () => {} };
const r = (await retrieval(opts)).metrics;
const gc = r.byMethod.find((m: { method: string }) => m.method === "get_context");
const org = (await organization(opts)).metrics;
const capture = await captureReplay(opts);
const replay = capture.metrics.summary;
const checks: Record<string, unknown>[] = [];
function check(metric: string, value: number, baseline: number, direction: "min" | "max" = "min") {
  const ok = Number.isFinite(value) && (direction === "min" ? value >= baseline : value <= baseline);
  checks.push({ metric, direction, baseline, value, result: ok ? "pass" : "FAIL" });
}

check("Queries", gc.n, 90);
check("Recall", gc.recall, 63 / 78);
check("First result relevant", gc["hit@1"], 0.5);
check("Stale first", gc["stale-rate"], 2 / 17, "max");
check("Unrelated items per control", gc["neg items"], 8 / 12, "max");
check("Context p95 (estimated tokens)", r.size["tokens p95"], 1125, "max");
check("Existing topic routing", org.placement[1]["routing acc"], 23 / 60);
check("Agent topic routing", org.placement[2]["routing acc"], 58 / 60);
check("Duplicate detection", Math.min(...org.dedupe.map((d: { correct: number }) => d.correct)), 1);
check("Current facts visible", org.freshness["latest-fact visibility"], 1);
check("Stale overview", org.freshness["stale-shown rate"], 1 / 9, "max");
check("Capture histories", capture.cases.length, 7);
check("Replay fact recall", replay["fact recall"], 1);
check("Replay topic accuracy", replay["topic acc"], 1);
check("Redundant copies", replay["redundant copies"], 0, "max");
check("Conflicts resolved", capture.cases.filter(c => c.conflict).length, 5);
check("Unresolved conflicts", capture.cases.filter(c => c.conflict === false).length, 0, "max");

const summary = "## Offline memory quality\n\n" + table(checks);
console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
if (checks.some(c => c.result === "FAIL")) process.exitCode = 1;
