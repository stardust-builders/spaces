import { readFileSync } from "node:fs";
import { table } from "../lib/util.js";
import { scenarios } from "./cases.js";
import { compare, regressions, summarize, validate } from "./score.js";

function load(path: string) {
  const lines = readFileSync(path, "utf8").split(/\r?\n/).filter(l => l.trim());
  return validate(lines.map((line, i) => {
    try { return JSON.parse(line); } catch { throw Error(`Invalid JSON on line ${i + 1}`); }
  }), scenarios);
}

const args = process.argv.slice(2);
const gate = args.includes("--check");
const [file, baseline] = args.filter(a => a !== "--check");
if (gate && !baseline) throw Error("--check requires a baseline file");
if (!file) throw Error("Usage: npm run eval:report -- observations.jsonl [baseline.jsonl]");
const current = load(file);
const previous = baseline ? load(baseline) : undefined;
const group = (e: typeof current[number]) => JSON.stringify([e.row.writer, e.row.reader, e.scenario.split, e.row.models]);
const groups = new Set([...current, ...previous ?? []].map(group));
const percent = (v: number) => (v * 100).toFixed(1) + "%";
function display(s: ReturnType<typeof summarize>) {
  console.log(`${s.clean} clean, ${s.errors} errors. Added input tokens ${s.tokens?.toFixed(1) ?? "–"}. Added seconds ${s.seconds?.toFixed(2) ?? "–"}.\n`);
  console.log(table(Object.entries(s.rates).map(([metric, r]) => ({
    metric, count: `${r.hits}/${r.n}`, rate: r.value == null ? "–" : percent(r.value),
    "95% Wilson interval": r.interval?.map(percent).join(" – ") ?? "–",
  }))));
  if (s.failures.length) console.log(table(s.failures.map(([stage, ids]) => ({stage, cases: ids.length, ids: ids.join(", ")}))));
}

for (const key of groups) {
  const [writer, reader, split, models] = JSON.parse(key);
  console.log(`## ${writer} → ${reader} (${split})\n`);
  if (models) console.log(`Writer ${models.writer}, reader ${models.reader}, judge ${models.judge}.\n`);
  if (writer === "scripted" || reader.startsWith("scripted") || models?.judge === "heuristic") {
    console.log("Scripted smoke test only. Excluded from quality estimates.");
    if (gate || current.some(e => group(e) === key && e.row.error)) process.exitCode = 1;
    continue;
  }
  const entries = current.filter(e => group(e) === key);
  const summary = summarize(entries);
  display(summary);
  if (summary.errors || !summary.clean || summary.rates.privacy.hits) process.exitCode = 1;
  if (!previous) continue;
  const prior = previous.filter(e => group(e) === key);
  if (!entries.some(e => !e.row.error && prior.some(p => p.key === e.key && !p.row.error))) {
    console.log("No matching clean observations.\n");
    process.exitCode = 1;
    continue;
  }
  const comparison = compare(entries, prior);
  const {before, after, excludedCurrent, excludedPrevious} = comparison;
  const failed = regressions(comparison);
  if (failed.length) console.log("Regressed beyond target — " + failed.join(", "));
  if (gate && (failed.length || excludedCurrent || excludedPrevious)) process.exitCode = 1;
  console.log(`### Matched comparison\n\n${after.clean} pairs. Excluded ${excludedPrevious} baseline and ${excludedCurrent} current observations.\n`);
  const metrics = (s: typeof before) => ({
    ...Object.fromEntries(Object.entries(s.rates).map(([k,r]) => [k + " (%)", r.value === null ? null : 100*r.value])),
    tokens: s.tokens, seconds: s.seconds,
  }) as Record<string,number|null>;
  const a = metrics(before), b = metrics(after);
  console.log(table(Object.keys(a).map(metric => ({metric, baseline: a[metric], current: b[metric],
    delta: a[metric] === null || b[metric] === null ? null : b[metric] - a[metric]}))));
}
