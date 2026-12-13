/**
 * Spaces eval runner.
 *   npm run eval                      offline suites (retrieval, organization, capture-replay)
 *   npm run eval -- --agents          + agent suites (adoption, capture, cross-agent) via Claude Code headless
 *   flags: --suite=a,b --models=sonnet,haiku --limit=N --concurrency=N --label=name
 * Writes scripts/evals/results/<label>-<YYYYMMDD-HHMM>/{results.json,report.md} and results/latest.{json,md}.
 */
import { execSync } from "node:child_process";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { table } from "./lib/util.js";

export interface RunOpts { limit?: number; models: string[]; concurrency: number; outDir: string; log: (s: string) => void }
export interface SuiteResult {
  name: string; metrics: any; tables: { title: string; rows: Record<string, unknown>[] }[];
  failures: { title: string; items: string[] }; cases: any[];
}

// LLM suites call the Claude API and cost money: only with --suite=librarian (add --fake to check the harness for free).
const OFFLINE = ["retrieval", "organization", "capture-replay"], AGENT = ["adoption", "capture", "cross-agent", "lift", "efficiency", "task-cost", "resume"], LLM = ["librarian"];
const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split("=")[1];
const agents = process.argv.includes("--agents");
// lift is opt-in (--suite=lift): it runs three agents and six judge calls per request.
const suites = arg("suite")?.split(",") ?? (agents ? [...OFFLINE, ...AGENT.filter((s) => s !== "lift" && s !== "efficiency" && s !== "task-cost" && s !== "resume")] : OFFLINE);
const unknown = suites.filter((s) => ![...OFFLINE, ...AGENT, ...LLM].includes(s));
if (unknown.length) throw new Error(`unknown suite(s): ${unknown.join(", ")}`);

const label = arg("label") ?? "run";
const now = new Date();
const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}-${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}`;
const root = join(dirname(fileURLToPath(import.meta.url)), "results");
const outDir = join(root, `${label}-${stamp}`);
const sh = (c: string) => { try { return execSync(c, { encoding: "utf8" }).trim(); } catch { return "?"; } };
const commit = `${sh("git rev-parse --short HEAD")}${sh("git status --porcelain -- src scripts/evals") ? "+dirty" : ""}`;
const o: RunOpts = {
  limit: arg("limit") ? Number(arg("limit")) : undefined,
  models: arg("models")?.split(",") ?? ["sonnet", "haiku"],
  concurrency: Number(arg("concurrency") ?? 4),
  outDir,
  log: (s) => console.log(`  · ${s}`),
};
mkdirSync(outDir, { recursive: true });

const results: SuiteResult[] = [];
const t0 = Date.now();
const { retrieval, organization, captureReplay } = await import("./suites/offline.js");
for (const s of suites.filter((s) => OFFLINE.includes(s))) {
  console.log(`▶ ${s}`);
  results.push(await ({ retrieval, organization, "capture-replay": captureReplay } as any)[s](o));
}
if (suites.includes("librarian")) {
  console.log("▶ librarian");
  const { librarian } = await import("./suites/librarian.js");
  results.push(await librarian(o));
}
const agentSuites = suites.filter((s) => AGENT.includes(s));
if (agentSuites.length) {
  const { startSpaces } = await import("./lib/server.js");
  const { adoption, capture, crossAgent } = await import("./suites/agents.js");
  const { lift } = await import("./suites/lift.js");
  const { efficiency } = await import("./suites/efficiency.js");
  const { taskCost } = await import("./suites/task-cost.js");
  const { resume } = await import("./suites/resume.js");
  const sp = await startSpaces();
  try {
    for (const s of agentSuites) {
      console.log(`▶ ${s}`);
      try { results.push(await ({ adoption, capture, "cross-agent": crossAgent, lift, efficiency, "task-cost": taskCost, resume } as any)[s](o, sp)); }
      catch (e) { console.error(`suite ${s} crashed`, e); results.push({ name: s, metrics: { error: String(e) }, tables: [], failures: { title: "Suite crashed", items: [String((e as Error).stack ?? e)] }, cases: [] }); }
    }
  } finally { await sp.close(); }
}

// Record the settings that change results, so a published number can always be traced to how it was produced.
const config = {
  embeddings: process.env.EMBEDDINGS ?? "none", embeddingsModel: process.env.EMBEDDINGS_MODEL ?? null,
  embeddingsFloor: process.env.EMBEDDINGS_FLOOR ?? null, librarianModel: process.env.LIBRARIAN_MODEL ?? null,
  judge: suites.includes("lift") ? (arg("judge") ?? "opus") : null, runs: Number(arg("runs") ?? 1), node: process.version,
};
const meta = { label, commit, date: now.toISOString(), suites, models: o.models, limit: o.limit ?? null, concurrency: o.concurrency, config, seconds: Math.round((Date.now() - t0) / 1000) };
const md = [
  `# Spaces eval report — ${label}`,
  "",
  `commit \`${commit}\` · ${meta.date} · suites: ${suites.join(", ")} · models: ${o.models.join(", ")}${o.limit ? ` · limit ${o.limit}` : ""} · ${meta.seconds}s`,
  "",
  `config: embeddings ${config.embeddings}${config.embeddingsModel ? ` (${config.embeddingsModel})` : ""} · librarian ${config.librarianModel ?? "default"}${config.judge ? ` · judge ${config.judge} · runs ${config.runs}` : ""}`,
  "",
  "## How to read",
  "- Everything is measured through public behavior only (get_context / search / remember / write, and the real MCP endpoint for agents), so results stay comparable when storage or ranking changes.",
  "- **retrieval**: a gold note counts as found when its distinctive evidence string is visible in the tool output. *recall* = gold evidence visible anywhere; *hit@k/MRR* = rank of the first result item (get_context: bullets of `## Relevant`; search: results) containing gold evidence; *P@5* = share of shown items with gold evidence; *stale-rate* = queries where a superseded fact is shown above or without the current one (lower is better); *neg items/chars* = noise returned for unrelated queries (lower is better).",
  "- **organization**: where `remember` files notes (routing accuracy vs. labeled topic, purity of the resulting buckets, inbox rate, duplicate topics), duplicate-note detection, and whether get_context for a topic shows its latest facts.",
  "- **adoption** (agents): does a fresh Claude Code session with only Spaces connected look up context when it should (and not when it shouldn't), save durable statements, skip trivia, and actually use the facts.",
  "- **capture** (agents): multi-turn conversations; fact recall = expected facts that ended up in the space; precision = agent saves that match an expected fact; conflict ok = after a reversal, get_context shows the new value first.",
  "- **cross-agent**: agent A (sonnet) is told a fact; agent B (haiku, different token label) must retrieve and use it.",
  "- Agent metrics are stochastic (single sample per case); compare runs with that in mind.",
  "",
  ...results.flatMap((r) => [
    `## ${r.name}`, "",
    ...r.tables.flatMap((t) => [`### ${t.title}`, "", table(t.rows)]),
    `### ${r.failures.title} (${r.failures.items.length})`, "",
    ...(r.failures.items.length ? r.failures.items.map((f) => `- ${f}`) : ["_none_"]), "",
  ]),
].join("\n");

writeFileSync(join(outDir, "results.json"), JSON.stringify({ meta, suites: Object.fromEntries(results.map((r) => [r.name, { metrics: r.metrics, failures: r.failures.items, cases: r.cases }])) }, null, 1));
writeFileSync(join(outDir, "report.md"), md);
copyFileSync(join(outDir, "results.json"), join(root, "latest.json"));
copyFileSync(join(outDir, "report.md"), join(root, "latest.md"));
console.log(`\n${results.flatMap((r) => [`## ${r.name}`, ...r.tables.slice(0, 1).map((t) => table(t.rows))]).join("\n")}\nreport: ${join(outDir, "report.md")}`);
