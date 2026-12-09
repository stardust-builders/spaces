/**
 * Efficiency: tokens per answer with Spaces vs. the real alternative, pasting your whole memory into the prompt.
 * For each space size (fixtures/large-space.ts: the lift persona plus generated notes), the same lift requests are
 * answered two ways by the same agent model:
 *   P  paste everything   (no MCP; every current note is in the system prompt, the way people paste a memory export)
 *   B  with Spaces        (the real HTTP MCP endpoint on a space of that size; the agent decides what to look up)
 * Reports tokens in/out, cost, steps and time per arm and size, fits tokens = a + b·notes for each arm, and says
 * where the lines cross. --judge also has the blind judge compare B with P, so a saving isn't bought with worse answers.
 *   npm run eval -- --suite=efficiency --models=sonnet [--sizes=139,500,1000,2000] [--cases=l01,l05] [--judge]
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { newSpace, type Spaces } from "../lib/server.js";
import { remember } from "../../../src/context.js";
import { Session, short, spacesCalls, type Turn } from "../lib/claude.js";
import { compare, type Facts } from "../lib/judge.js";
import { seedLargeSpace, pasteAll } from "../fixtures/large-space.js";
import { mean, pool, rate, clip } from "../lib/util.js";
import { IDENTITY, ROLE, factLine, spend, JUDGE_MODEL, type Case, type Spend } from "./lift.js";
import type { SuiteResult, RunOpts } from "../run.js";

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split("=")[1];
const JUDGE = process.argv.includes("--judge");
/** A spread of request kinds; controls are left out (no memory needed, so nothing to compare). */
const DEFAULT_CASES = ["l01", "l03", "l05", "l07", "l09", "l11", "l13", "l17", "l20", "l22", "l25", "l28"];

const pastePrompt = (memory: string) =>
  `${ROLE}\n\n${IDENTITY}\n\nEverything you remember about the user from earlier conversations, newest first (newer facts are current):\n${memory}`;

async function answer(model: string, task: string, opts: ConstructorParameters<typeof Session>[4], mcp: { url: string; bearer: string } | null, rawPath: string): Promise<Turn> {
  const s = new Session(model, mcp?.url ?? null, mcp?.bearer ?? null, rawPath, { ephemeral: true, ...opts });
  try { return await s.send(task, 300_000); } finally { s.cleanup(); }
}

/** Least squares y = a + b·x. */
function fit(xs: number[], ys: number[]) {
  const mx = mean(xs), my = mean(ys);
  const b = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / (xs.reduce((s, x) => s + (x - mx) ** 2, 0) || 1);
  return { a: my - b * mx, b };
}

export async function efficiency(o: RunOpts, sp: Spaces): Promise<SuiteResult> {
  const all: Case[] = JSON.parse(readFileSync(new URL("../datasets/lift.json", import.meta.url), "utf8")).cases;
  const wanted = arg("cases")?.split(",") ?? DEFAULT_CASES;
  const cases = all.filter((c) => wanted.includes(c.id)).slice(0, o.limit ?? Infinity);
  const sizes = (arg("sizes") ?? "139,500,1000,2000").split(",").map(Number);
  const raw = (id: string) => join(o.outDir, "raw", "efficiency", `${id}.jsonl`);

  // One space per size, shared by that size's requests (seeding 2,000 notes takes a while). An agent could save a
  // note mid-answer that a later request then sees; these requests rarely save, and every call is in the raw logs.
  const spaces = new Map<number, { url: string; bearer: string; notes: number; memory: string }>();
  for (const size of sizes) {
    const p = await newSpace(sp.db, { client: "claude-code" });
    const { notes, warnings } = await seedLargeSpace(sp.db, p, size);
    await sp.db.transaction((tx) => remember(tx, p, { note: IDENTITY, kind: "fact", stance: "confirmed", at: "2025-12-01" }));
    spaces.set(size, { url: sp.url, bearer: await sp.token(p, "claude-code"), notes: notes.length, memory: pasteAll(notes) });
    o.log(`efficiency: space ${size} → ${notes.length} notes, paste ${pasteAll(notes).length} chars${warnings.length ? `, ${warnings.length} skipped as duplicates` : ""}`);
  }

  const jobs = o.models.flatMap((model) => sizes.flatMap((size) => cases.map((c) => ({ model, size, c }))));
  const done = await pool(jobs, o.concurrency, async ({ model, size, c }) => {
    const s = spaces.get(size)!;
    const id = `${c.id}-${model}-n${size}`;
    const [P, B] = await Promise.all([
      answer(model, c.task, { mcp: false, tools: [], appendSystemPrompt: pastePrompt(s.memory) }, null, raw(`${id}-P`)),
      answer(model, c.task, { appendSystemPrompt: ROLE, maxTurns: 16 }, { url: s.url, bearer: s.bearer }, raw(`${id}-B`)),
    ]);
    let quality: number | null = null, reasons: string[] = [];
    if (JUDGE && P.ok && B.ok) {
      const facts: Facts = { identity: IDENTITY, current: c.gold.map(factLine), outdated: (c.stale ?? []).map(factLine) };
      const BP = await compare(JUDGE_MODEL, c.task, facts, B.result, P.result, (k) => raw(`${id}-judge-BP-${k}`));
      quality = BP.score; reasons = BP.reasons;
    }
    const calls = spacesCalls(B);
    o.log(`efficiency ${model} n${size} ${c.id} P=${spend(P).tokensIn} B=${spend(B).tokensIn} steps B=${B.numTurns} calls=${calls.map((x) => short(x.name)).join(",") || "-"}${quality !== null ? ` B/P=${quality}` : ""}`);
    return {
      id: c.id, model, size, notes: s.notes, ok: P.ok && B.ok, errors: [P, B].filter((t) => !t.ok).map((t) => t.error),
      spend: { P: spend(P), B: spend(B) } as Record<"P" | "B", Spend>, quality, reasons,
      calls: calls.map((x) => `${short(x.name)}(${clip(JSON.stringify(x.input), 80)})`),
      answers: { P: clip(P.result, 600), B: clip(B.result, 600) },
    };
  });

  const rows = o.models.flatMap((model) => sizes.map((size) => {
    const r = done.filter((d) => d.model === model && d.size === size && d.ok);
    const m = (arm: "P" | "B", k: keyof Spend) => mean(r.map((d) => d.spend[arm][k]));
    const pIn = m("P", "tokensIn"), bIn = m("B", "tokensIn");
    return {
      model, notes: r[0]?.notes ?? size, n: r.length,
      "paste tokens in": Math.round(pIn), "Spaces tokens in": Math.round(bIn), "Spaces vs paste": `${Math.round((1 - bIn / pIn) * 100)}% fewer`,
      "paste cost $": Number(m("P", "cost").toFixed(4)), "Spaces cost $": Number(m("B", "cost").toFixed(4)),
      "paste steps": Number(m("P", "steps").toFixed(2)), "Spaces steps": Number(m("B", "steps").toFixed(2)),
      "paste time s": Number(m("P", "sec").toFixed(1)), "Spaces time s": Number(m("B", "sec").toFixed(1)),
      ...(JUDGE ? { "Spaces better / same / worse than paste": (() => { const q = r.map((d) => d.quality).filter((x): x is number => x !== null); return `${Math.round(rate(q.map((x) => x > 0)) * 100)} / ${Math.round(rate(q.map((x) => x === 0)) * 100)} / ${Math.round(rate(q.map((x) => x < 0)) * 100)}%`; })() } : {}),
    };
  }));
  const crossover = o.models.map((model) => {
    const r = done.filter((d) => d.model === model && d.ok);
    const fp = fit(r.map((d) => d.notes), r.map((d) => d.spend.P.tokensIn));
    const fb = fit(r.map((d) => d.notes), r.map((d) => d.spend.B.tokensIn));
    const cpP = fit(r.map((d) => d.notes), r.map((d) => d.spend.P.cost)), cpB = fit(r.map((d) => d.notes), r.map((d) => d.spend.B.cost));
    const cross = (f: { a: number; b: number }, g: { a: number; b: number }) => (f.b - g.b > 0 ? Math.round((g.a - f.a) / (f.b - g.b)) : null);
    return {
      model, "paste tokens ≈": `${Math.round(fp.a)} + ${fp.b.toFixed(1)} per note`, "Spaces tokens ≈": `${Math.round(fb.a)} + ${fb.b.toFixed(1)} per note`,
      "crossover (tokens), notes": cross(fp, fb), "crossover (cost), notes": cross(cpP, cpB),
    };
  });
  return {
    name: "efficiency",
    metrics: { sizes, cases: cases.map((c) => c.id), judge: JUDGE ? JUDGE_MODEL : null, rows, crossover },
    tables: [
      { title: "Tokens per answer: Spaces vs. pasting the whole memory (mean per request; tokens in = new + cached input over all steps; list price)", rows },
      { title: "Linear fit over space size, and the size where Spaces becomes cheaper (a negative or missing value means it never crosses in this range)", rows: crossover },
    ],
    failures: {
      title: JUDGE ? "Errored, or Spaces answered worse than paste" : "Errored",
      items: done.filter((d) => !d.ok || (d.quality ?? 0) < 0).map((d) => `${d.model} n${d.size} \`${d.id}\`${d.errors.length ? ` errors: ${d.errors.join("; ")}` : ""}${d.quality !== null && d.quality < 0 ? ` — B worse than paste; calls: ${d.calls.join(", ") || "none"}; judge: ${clip(d.reasons.filter(Boolean).join(" / "), 200)}` : ""}`),
    },
    cases: done,
  };
}
