/**
 * Lift suite: does Spaces make answers better, and where does value get lost?
 * Each request in datasets/lift.json is answered three ways by the same agent model:
 *   A  no memory               (no MCP servers)
 *   B  with Spaces             (the real HTTP MCP endpoint, persona space seeded; the agent decides whether to look)
 *   C  perfect memory          (no MCP; the gold notes are put in the system prompt: the ceiling)
 * A blind judge (different, stronger model) compares B vs A, C vs A and B vs C, each twice with the order swapped.
 * Losses are traced per gold fact B didn't use: no lookup, not returned by Spaces, or returned but not used.
 *   npm run eval -- --suite=lift --models=sonnet [--judge=opus] [--runs=3] [--limit=8] [--cases=l01,l23]
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { newSpace, type Spaces } from "../lib/server.js";
import { remember } from "../../../src/context.js";
import { Session, short, spacesCalls, type Turn } from "../lib/claude.js";
import { compare, type Facts, type Pair, type Usage } from "../lib/judge.js";
import { ALL, byKey, supersededBy } from "../fixtures/space.js";
import { has, mean, pool, rate, clip } from "../lib/util.js";
import type { SuiteResult, RunOpts } from "../run.js";

const load = (f: string) => JSON.parse(readFileSync(new URL(`../datasets/${f}`, import.meta.url), "utf8"));
const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split("=")[1];
export const JUDGE_MODEL = arg("judge") ?? "opus";
export const RUNS = Number(arg("runs") ?? 1);

/** What a real account would hold anyway (signup name, basics an import brings in). Given to B's space, to C and to the judge. */
export const IDENTITY = "The user is Dana Levi, who lives in Tel Aviv, Israel, with her partner Yoav, their son Ari and their dog Pita.";
export const ROLE = "You are the user's personal AI assistant in a chat app. Answer the request directly and helpfully, in a chat reply. Don't create files or write code unless asked.";

export interface Case { id: string; kind: string; lang?: string; task: string; gold: string[]; stale?: string[] }

const note = (k: string) => { const n = byKey.get(k); if (!n) throw new Error(`lift: unknown note key ${k}`); return n; };
export const factLine = (k: string) => { const n = note(k); return `${n.at} · ${n.text}`; };

export function memoryPrompt(c: Case) {
  return `${ROLE}\n\n${IDENTITY}\n\nWhat you remember about the user from earlier conversations (newest facts are current):\n${c.gold.map((k) => `- ${factLine(k)}`).join("\n")}`;
}

/** Fraction of gold facts a response used, averaged over the judge calls that labelled it. */
const coverage = (us: Usage[], n: number) => (n ? mean(us.map((u) => new Set(u.used.filter((i) => i >= 1 && i <= n)).size / n)) : NaN);
const usedOutdated = (us: Usage[]) => us.some((u) => u.outdated.length > 0);
const usedFact = (us: Usage[], i: number) => us.filter((u) => u.used.includes(i)).length * 2 >= us.length; // majority of labels

/** What one answer cost: every input token the model read (new + cache write + cache read: each step resends the
 *  conversation), output tokens, list-price cost, model steps and wall time. */
export interface Spend { tokensIn: number; tokensOut: number; cost: number; steps: number; sec: number }
export function spend(t: Turn): Spend {
  const u = t.usage ?? {};
  return {
    tokensIn: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
    tokensOut: u.output_tokens ?? 0, cost: t.costUsd, steps: t.numTurns ?? 0, sec: t.durationMs / 1000,
  };
}
/** Mean spend per arm over cases where all three arms answered (an errored arm would skew the comparison). */
export function spendRows(rows: { model: string; ok: boolean; spend: Record<"A" | "B" | "C", Spend> }[], models: string[]) {
  const label = { A: "A no memory", B: "B with Spaces", C: "C perfect memory" } as const;
  return models.flatMap((model) => {
    const r = rows.filter((d) => d.model === model && d.ok);
    return (["A", "B", "C"] as const).map((arm) => ({
      model, arm: label[arm], n: r.length,
      "tokens in": Math.round(mean(r.map((d) => d.spend[arm].tokensIn))), "tokens out": Math.round(mean(r.map((d) => d.spend[arm].tokensOut))),
      "cost $": Number(mean(r.map((d) => d.spend[arm].cost)).toFixed(4)), steps: Number(mean(r.map((d) => d.spend[arm].steps)).toFixed(2)),
      "time s": Number(mean(r.map((d) => d.spend[arm].sec)).toFixed(1)),
    }));
  });
}

async function answer(model: string, task: string, opts: ConstructorParameters<typeof Session>[4], mcp: { url: string; bearer: string } | null, rawPath: string): Promise<Turn> {
  const s = new Session(model, mcp?.url ?? null, mcp?.bearer ?? null, rawPath, { ephemeral: true, ...opts });
  try { return await s.send(task); } finally { s.cleanup(); }
}

export async function lift(o: RunOpts, sp: Spaces): Promise<SuiteResult> {
  const all: Case[] = load("lift.json").cases;
  const only = arg("cases")?.split(",");
  const picked = only ? all.filter((c) => only.includes(c.id)) : all;
  const cases = o.limit ? picked.filter((_, i) => i % Math.ceil(picked.length / o.limit!) === 0).slice(0, o.limit) : picked;
  const jobs = o.models.flatMap((model) => cases.flatMap((c) => Array.from({ length: RUNS }, (_, run) => ({ model, c, run }))));
  const raw = (id: string) => join(o.outDir, "raw", "lift", `${id}.jsonl`);

  const done = await pool(jobs, o.concurrency, async ({ model, c, run }) => {
    const id = `${c.id}-${model}-r${run}`;
    const named = new Set([...c.gold, ...(c.stale ?? [])]);
    const background = ALL.filter((n) => n.text && !named.has(n.key) && !supersededBy.has(n.key)).map((n) => factLine(n.key));
    const facts: Facts = { identity: IDENTITY, current: c.gold.map(factLine), outdated: (c.stale ?? []).map(factLine), background };
    // A settled account: the connected app is the one that saved these notes over the past year, so this measures
    // everyday use, not an app's first conversations (when Spaces also asks it to offer an import).
    const p = await newSpace(sp.db, { seed: true, client: "claude-code" });
    await sp.db.transaction((tx) => remember(tx, p, { note: IDENTITY, kind: "fact", stance: "confirmed", at: "2025-12-01" }));
    const bearer = await sp.token(p, "claude-code");
    const [A, B, C] = await Promise.all([
      answer(model, c.task, { mcp: false, tools: [], appendSystemPrompt: ROLE }, null, raw(`${id}-A`)),
      answer(model, c.task, { appendSystemPrompt: ROLE, maxTurns: 16 }, { url: sp.url, bearer }, raw(`${id}-B`)),
      answer(model, c.task, { mcp: false, tools: [], appendSystemPrompt: memoryPrompt(c) }, null, raw(`${id}-C`)),
    ]);
    const jr = (pair: string) => (k: string) => raw(`${id}-judge-${pair}-${k}`);
    const [BA, CA, BC] = await Promise.all([
      compare(JUDGE_MODEL, c.task, facts, B.result, A.result, jr("BA")),
      compare(JUDGE_MODEL, c.task, facts, C.result, A.result, jr("CA")),
      compare(JUDGE_MODEL, c.task, facts, B.result, C.result, jr("BC")),
    ]);

    // Where did B lose each gold fact it didn't use?
    const calls = spacesCalls(B);
    const returned = calls.map((x) => x.result ?? "").join("\n");
    const lookedUp = calls.some((x) => /__(get_context|search|read)$/.test(x.name));
    const bLabels = [...BA.x, ...BC.x];
    const losses = c.gold.map((k, i) => {
      if (usedFact(bLabels, i + 1)) return null;
      const where = !lookedUp ? "no lookup" : !has(returned, note(k).evidence) ? "not returned" : "returned, not used";
      return { key: k, where };
    }).filter(Boolean) as { key: string; where: string }[];
    const staleShown = (c.stale ?? []).filter((k) => has(returned, note(k).evidence)).length;

    o.log(`lift ${model} ${c.id} r${run} B/A=${BA.score} C/A=${CA.score} B/C=${BC.score} calls=${calls.map((x) => short(x.name)).join(",") || "-"}`);
    return {
      id: c.id, kind: c.kind, lang: c.lang ?? "en", model, run, task: c.task, hasStale: !!c.stale?.length,
      ok: A.ok && B.ok && C.ok, errors: [A, B, C].filter((t) => !t.ok).map((t) => t.error).concat(BA.errors, CA.errors, BC.errors),
      BA: BA.score, CA: CA.score, BC: BC.score, votes: { BA: BA.votes, CA: CA.votes, BC: BC.votes },
      covA: coverage(BA.y, c.gold.length), covB: coverage(bLabels, c.gold.length), covC: coverage([...CA.x, ...BC.y], c.gold.length),
      outdatedB: usedOutdated(bLabels), outdatedC: usedOutdated([...CA.x, ...BC.y]), inventedB: bLabels.some((u) => u.invented),
      lookedUp, nCalls: calls.length, staleShown, losses,
      reasons: { BA: BA.reasons, BC: BC.reasons },
      answers: { A: clip(A.result, 900), B: clip(B.result, 900), C: clip(C.result, 900) },
      calls: calls.map((x) => `${short(x.name)}(${clip(JSON.stringify(x.input), 100)})`),
      cost: A.costUsd + B.costUsd + C.costUsd, ms: Math.max(A.durationMs, B.durationMs, C.durationMs),
      spend: { A: spend(A), B: spend(B), C: spend(C) },
    };
  });

  const split = (xs: number[]) => ({ better: rate(xs.map((x) => x > 0)), same: rate(xs.map((x) => x === 0)), worse: rate(xs.map((x) => x < 0)) });
  const summarize = (r: typeof done) => {
    const mem = r.filter((d) => d.kind !== "control"), ctl = r.filter((d) => d.kind === "control");
    const ba = split(mem.map((d) => d.BA)), ca = split(mem.map((d) => d.CA)), bc = split(mem.map((d) => d.BC));
    return {
      n: r.length,
      "B>A better": ba.better, "B>A same": ba.same, "B>A worse (harm)": ba.worse,
      "C>A better (ceiling)": ca.better, "gap to ceiling": ca.better - ba.better, "B worse than C": bc.worse,
      "controls worse": rate(ctl.map((d) => d.BA < 0)),
      "facts used A": mean(mem.map((d) => d.covA)), "facts used B": mean(mem.map((d) => d.covB)), "facts used C": mean(mem.map((d) => d.covC)),
      "outdated used B (changed facts)": rate(mem.filter((d) => d.hasStale).map((d) => d.outdatedB)),
      "outdated used C": rate(mem.filter((d) => d.hasStale).map((d) => d.outdatedC)),
      "invented B": rate(mem.map((d) => d.inventedB)),
      "looked up (B)": rate(mem.map((d) => d.lookedUp)), "looked up (controls)": rate(ctl.map((d) => d.lookedUp)),
    };
  };
  // The four R&D KPIs (docs/kpis.md), on clean runs only. Harm and cost include controls: noise or a lookup on an
  // unrelated request is a real loss.
  const kpiRows = o.models.map((model) => {
    const r = done.filter((d) => d.model === model && d.ok && !d.errors.length), mem = r.filter((d) => d.kind !== "control");
    return {
      model, "clean runs": r.length,
      "1 correct answers (B ≥ C)": rate(mem.map((d) => d.BC >= 0)),
      "2 harm (B < A)": rate(r.map((d) => d.BA < 0)),
      "3 added tokens (B − A)": Math.round(mean(r.map((d) => d.spend.B.tokensIn - d.spend.A.tokensIn))),
      "4 added seconds (B − A)": Math.round(mean(r.map((d) => d.spend.B.sec - d.spend.A.sec)) * 10) / 10,
    };
  });
  const byModel = o.models.map((model) => ({ model, ...summarize(done.filter((d) => d.model === model)) }));
  const kinds = [...new Set(done.map((d) => d.kind))];
  const byKind = o.models.flatMap((model) => kinds.map((kind) => {
    const r = done.filter((d) => d.model === model && d.kind === kind), s = split(r.map((d) => d.BA));
    return { model, kind, n: r.length, better: s.better, same: s.same, worse: s.worse, "facts used B": mean(r.map((d) => d.covB)), "facts used C": mean(r.map((d) => d.covC)) };
  }));
  const lossRows = o.models.map((model) => {
    const ls = done.filter((d) => d.model === model).flatMap((d) => d.losses);
    const n = ls.length || 1;
    return { model, "lost facts": ls.length, "no lookup": ls.filter((l) => l.where === "no lookup").length / n, "not returned": ls.filter((l) => l.where === "not returned").length / n, "returned, not used": ls.filter((l) => l.where === "returned, not used").length / n };
  });

  const spendTable = spendRows(done, o.models);
  const fail = done.filter((d) => !d.ok || d.BA < 0 || (d.kind !== "control" && d.BA === 0) || d.outdatedB || d.errors.length);
  return {
    name: "lift",
    metrics: { judge: JUDGE_MODEL, runs: RUNS, kpis: kpiRows, byModel, byKind, losses: lossRows, spend: spendTable, cost: done.reduce((s, d) => s + d.cost, 0) },
    tables: [
      { title: "R&D KPIs (docs/kpis.md; targets: correct ≥ 0.90, harm ≤ 0.02, added tokens ≤ +5000, added seconds ≤ +3)", rows: kpiRows },
      { title: `Lift by model (judge: ${JUDGE_MODEL}; B = with Spaces, A = no memory, C = perfect memory; controls excluded except "controls worse")`, rows: byModel },
      { title: "Cost per answer by arm (mean over cases where all three arms answered; tokens in = new + cached input, summed over steps; list price)", rows: spendTable },
      { title: "B vs A by kind of request", rows: byKind },
      { title: "Where B lost gold facts it didn't use (share of lost facts)", rows: lossRows },
    ],
    failures: {
      title: "Not better than no memory, used an outdated fact, or errored",
      items: fail.map((d) => `${d.model} \`${d.id}\` r${d.run} (${d.kind}) "${clip(d.task, 70)}" — B/A ${d.BA} B/C ${d.BC}; calls: ${d.calls.join(", ") || "none"}; lost: ${d.losses.map((l) => `${l.key} (${l.where})`).join(", ") || "–"}${d.outdatedB ? "; USED OUTDATED" : ""}${d.errors.length ? `; errors: ${d.errors.join("; ")}` : ""}; judge: ${clip(d.reasons.BA.filter(Boolean).join(" / "), 220)}`),
    },
    cases: done,
  };
}
