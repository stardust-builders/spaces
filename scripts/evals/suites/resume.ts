/**
 * Resume suite: can a different AI app pick up work where the last one left off, and what does it cost?
 * Each case: app 1 (token 'claude-code', Spaces connected) works with the user over a few turns. Then a request goes to
 *   A  no memory               (no MCP servers)
 *   B  another app with Spaces (token 'chatgpt', fresh session: the real cross-app resume)
 *   C  the same app            (resume cases: app 1's own session continues, full conversation in context: the ceiling;
 *                               other cases: perfect memory as in lift)
 * Run it once as today (SPACES_ACTIVITY unset) and once with the activity prototype (SPACES_ACTIVITY=1), then compare.
 * Non-resume cases first run an unrelated app 1 session, so they measure what recent activity costs elsewhere.
 *   SPACES_ACTIVITY=1 npm run eval -- --suite=resume --models=sonnet --label=resume-activity [--cases=r1,r2]
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { snapshot, addedLines, type Spaces, newSpace } from "../lib/server.js";
import { remember } from "../../../src/context.js";
import { Session, short, spacesCalls, type Turn } from "../lib/claude.js";
import { compare, type Facts } from "../lib/judge.js";
import { ALL, byKey, supersededBy } from "../fixtures/space.js";
import { has, mean, pool, rate, clip } from "../lib/util.js";
import { IDENTITY, ROLE, JUDGE_MODEL, factLine, memoryPrompt, spend, type Spend, type Case as LiftCase } from "./lift.js";
import type { SuiteResult, RunOpts } from "../run.js";

const load = (f: string) => JSON.parse(readFileSync(new URL(`../datasets/${f}`, import.meta.url), "utf8"));
const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split("=")[1];
const MODE = process.env.SPACES_ACTIVITY === "1" ? "activity" : "today";
const RUNS = Number(arg("runs") ?? 1);

interface Fact { text: string; re: string }
interface Case { id: string; kind: "resume" | "memory" | "control"; lang?: string; app1?: string[]; task?: string; gold?: Fact[]; stale?: Fact[]; from?: string; session?: string }

/** Everything the user saw in a turn: all of the assistant's text, not only the text after its last tool call. */
const shown = (t: Turn) => t.events.filter((e) => e.kind === "text").map((e) => (e as { text: string }).text).join("\n\n") || t.result;

const sum = (xs: Spend[]): Spend => xs.reduce((a, b) => ({ tokensIn: a.tokensIn + b.tokensIn, tokensOut: a.tokensOut + b.tokensOut, cost: a.cost + b.cost, steps: a.steps + b.steps, sec: a.sec + b.sec }),
  { tokensIn: 0, tokensOut: 0, cost: 0, steps: 0, sec: 0 });

export async function resume(o: RunOpts, sp: Spaces): Promise<SuiteResult> {
  const all: Case[] = load("resume.json").cases;
  const lift = new Map<string, LiftCase>((load("lift.json").cases as LiftCase[]).map((c) => [c.id, c]));
  const byId = new Map(all.map((c) => [c.id, c]));
  const only = arg("cases")?.split(",");
  const cases = (only ? all.filter((c) => only.includes(c.id)) : all).slice(0, o.limit);
  const jobs = o.models.flatMap((model) => cases.flatMap((c) => Array.from({ length: RUNS }, (_, run) => ({ model, c, run }))));
  const raw = (id: string) => join(o.outDir, "raw", "resume", `${id}.jsonl`);

  const done = await pool(jobs, o.concurrency, async ({ model, c, run }) => {
    const id = `${c.id}-${model}-r${run}`;
    const lc = c.from ? lift.get(c.from)! : null;
    const task = c.task ?? lc!.task;
    const session = byId.get(c.session ?? c.id)!;
    let facts: Facts, gold: Fact[];
    if (lc) {
      const named = new Set([...lc.gold, ...(lc.stale ?? [])]);
      facts = { identity: IDENTITY, current: lc.gold.map(factLine), outdated: (lc.stale ?? []).map(factLine),
        background: ALL.filter((n) => n.text && !named.has(n.key) && !supersededBy.has(n.key)).map((n) => factLine(n.key)) };
      gold = lc.gold.map((k) => ({ text: byKey.get(k)!.text, re: byKey.get(k)!.evidence }));
    } else {
      facts = { identity: IDENTITY, current: c.gold!.map((f) => f.text), outdated: (c.stale ?? []).map((f) => f.text),
        background: ALL.filter((n) => n.text && !supersededBy.has(n.key)).map((n) => factLine(n.key)) };
      gold = c.gold!;
    }

    const p = await newSpace(sp.db, { seed: true, client: "claude-code" });
    await sp.db.transaction((tx) => remember(tx, p, { note: IDENTITY, kind: "fact", stance: "confirmed", at: "2025-12-01" }));
    const before = await snapshot(sp.db, p);

    // App 1: the earlier working session.
    const s1 = new Session(model, sp.url, await sp.token(p, "claude-code"), raw(`${id}-app1`), { appendSystemPrompt: ROLE, maxTurns: 12 });
    const t1: Turn[] = [];
    for (const msg of session.app1!) t1.push(await s1.send(msg));
    const app1Calls = t1.flatMap(spacesCalls);
    const saves = app1Calls.filter((x) => /__(remember|write)$/.test(x.name));
    // Captured = the fact's evidence appears in a line app 1 added during the session (not in the seeded notes).
    const added = addedLines(before, await snapshot(sp.db, p)).map((x) => x.line).join("\n");
    const captured = c.kind === "resume" ? gold.map((f) => has(added, f.re)) : [];

    // App 2 (B), no memory (A), then the same app continuing (C).
    const bearerB = await sp.token(p, "chatgpt");
    const [A, B] = await Promise.all([
      oneShot(model, task, { mcp: false, tools: [], appendSystemPrompt: ROLE }, null, raw(`${id}-A`)),
      oneShot(model, task, { appendSystemPrompt: ROLE, maxTurns: 16 }, { url: sp.url, bearer: bearerB }, raw(`${id}-B`)),
    ]);
    const C = c.kind === "resume" ? await s1.send(task)
      : await oneShot(model, task, { mcp: false, tools: [], appendSystemPrompt: memoryPrompt(lc!) }, null, raw(`${id}-C`));
    s1.cleanup();

    const jr = (pair: string) => (k: string) => raw(`${id}-judge-${pair}-${k}`);
    const [BA, BC] = await Promise.all([
      compare(JUDGE_MODEL, task, facts, shown(B), shown(A), jr("BA")),
      compare(JUDGE_MODEL, task, facts, shown(B), shown(C), jr("BC")),
    ]);

    const calls = spacesCalls(B);
    const returned = calls.map((x) => x.result ?? "").join("\n");
    const lookedUp = calls.some((x) => /__(get_context|search|read)$/.test(x.name));
    const labels = [...BA.x, ...BC.x];
    const used = (i: number) => labels.filter((u) => u.used.includes(i)).length * 2 >= labels.length;
    const losses = gold.map((f, i) => {
      if (used(i + 1)) return null;
      const where = c.kind === "resume" && !captured[i] ? "not saved by app 1" : !lookedUp ? "no lookup" : !has(returned, f.re) ? "not returned" : "returned, not used";
      return { fact: clip(f.text, 60), where };
    }).filter(Boolean) as { fact: string; where: string }[];
    const malformed = [...t1, B].flatMap((t) => t.tools).filter((x) => x.name.startsWith("mcp__spaces__") && x.input?.__unparsedToolInput).length;
    const ok = t1.every((t) => t.ok) && A.ok && B.ok && C.ok;
    o.log(`resume[${MODE}] ${model} ${c.id} r${run} B/A=${BA.score} B/C=${BC.score} app1 saves=${saves.length} captured=${captured.filter(Boolean).length}/${captured.length} B calls=${calls.map((x) => short(x.name)).join(",") || "-"}`);
    return {
      id: c.id, run, kind: c.kind, lang: c.lang ?? "en", model, task, mode: MODE, ok,
      errors: [...t1, A, B, C].filter((t) => !t.ok).map((t) => t.error).concat(BA.errors, BC.errors),
      BA: BA.score, BC: BC.score, reasons: { BA: BA.reasons, BC: BC.reasons },
      outdatedB: labels.some((u) => u.outdated.length > 0), inventedB: labels.some((u) => u.invented),
      factsUsedB: gold.length ? gold.filter((_, i) => used(i + 1)).length / gold.length : NaN,
      captured: captured.length ? captured.filter(Boolean).length / captured.length : NaN,
      app1: { spend: sum(t1.map(spend)), saves: saves.length, activitySaves: saves.filter((x) => x.input?.kind === "activity").length,
        saveTexts: saves.map((x) => clip(String(x.input?.note ?? x.input?.content ?? ""), 300)) },
      lookedUp, nCalls: calls.length, malformed, spacesCallsTotal: [...t1, B].flatMap(spacesCalls).length, returnedChars: returned.length, losses,
      calls: calls.map((x) => `${short(x.name)}(${clip(JSON.stringify(x.input), 100)})`),
      answers: { A: clip(shown(A), 1200), B: clip(shown(B), 1200), C: clip(shown(C), 1200) },
      spend: { A: spend(A), B: spend(B), C: spend(C) },
      cost: [...t1, A, B, C].reduce((s, t) => s + t.costUsd, 0),
    };
  });

  const clean = done.filter((d) => d.ok && !d.errors.length);
  const kpi = (r: typeof done, kind: string) => ({
    mode: MODE, requests: kind, "clean runs": r.length,
    "correct (B ≥ C)": rate(r.map((d) => d.BC >= 0)),
    "harm (B < A)": rate(r.map((d) => d.BA < 0)),
    "facts used B": mean(r.map((d) => d.factsUsedB).filter((x) => !isNaN(x))),
    "added tokens (B − A)": Math.round(mean(r.map((d) => d.spend.B.tokensIn - d.spend.A.tokensIn))),
    "added s (B − A)": Math.round(mean(r.map((d) => d.spend.B.sec - d.spend.A.sec)) * 10) / 10,
    "B tokens": Math.round(mean(r.map((d) => d.spend.B.tokensIn))), "B s": Math.round(mean(r.map((d) => d.spend.B.sec)) * 10) / 10,
    "C tokens": Math.round(mean(r.map((d) => d.spend.C.tokensIn))), "C s": Math.round(mean(r.map((d) => d.spend.C.sec)) * 10) / 10,
    "B steps": Number(mean(r.map((d) => d.spend.B.steps)).toFixed(2)),
    "malformed calls": `${r.reduce((a, d) => a + d.malformed, 0)}/${r.reduce((a, d) => a + d.spacesCallsTotal, 0)}`, "Spaces chars returned": Math.round(mean(r.map((d) => d.returnedChars))),
  });
  const kpis = [kpi(clean.filter((d) => d.kind === "resume"), "resume"), kpi(clean.filter((d) => d.kind !== "resume"), "other (memory + control)"), kpi(clean, "all")];
  const write = [{
    mode: MODE, sessions: clean.length,
    "app 1 tokens per session": Math.round(mean(clean.map((d) => d.app1.spend.tokensIn))), "app 1 s per session": Math.round(mean(clean.map((d) => d.app1.spend.sec)) * 10) / 10,
    "app 1 steps": Number(mean(clean.map((d) => d.app1.spend.steps)).toFixed(1)),
    "saves per session": Number(mean(clean.map((d) => d.app1.saves)).toFixed(2)), "activity saves": Number(mean(clean.map((d) => d.app1.activitySaves)).toFixed(2)),
    "work state saved (resume)": mean(clean.filter((d) => d.kind === "resume").map((d) => d.captured)),
  }];
  const ls = clean.flatMap((d) => d.losses), n = ls.length || 1;
  const where = ["not saved by app 1", "no lookup", "not returned", "returned, not used"];
  const lossRow = [{ mode: MODE, "lost facts": ls.length, ...Object.fromEntries(where.map((w) => [w, ls.filter((l) => l.where === w).length / n])) }];
  return {
    name: "resume",
    metrics: { mode: MODE, runs: RUNS, judge: JUDGE_MODEL, kpis, write, losses: lossRow, cost: done.reduce((s, d) => s + d.cost, 0) },
    tables: [
      { title: `Resume KPIs (${MODE}; B = another app with Spaces, A = no memory, C = same app continuing)`, rows: kpis },
      { title: "Write side: what app 1 paid and saved during the working session", rows: write },
      { title: "Where B lost facts it didn't use (share)", rows: lossRow },
      { title: "Per case", rows: done.map((d) => ({ case: d.id, run: d.run, kind: d.kind, ok: d.ok, "B/A": d.BA, "B/C": d.BC, "facts used": d.factsUsedB, saved: d.captured, saves: d.app1.saves, act: d.app1.activitySaves, "B tok": d.spend.B.tokensIn, "A tok": d.spend.A.tokensIn, "B s": Math.round(d.spend.B.sec), "A s": Math.round(d.spend.A.sec), calls: d.calls.map((x) => x.split("(")[0]).join(",") })) },
    ],
    failures: {
      title: "B worse than the same app, worse than no memory, or errored",
      items: done.filter((d) => !d.ok || d.BC < 0 || d.BA < 0 || d.errors.length).map((d) => `\`${d.id}\` r${d.run} (${d.kind}) B/A ${d.BA} B/C ${d.BC}; lost: ${d.losses.map((l) => `${l.fact} (${l.where})`).join("; ") || "–"}${d.errors.length ? `; errors: ${d.errors.join("; ")}` : ""}; judge: ${clip(d.reasons.BC.filter(Boolean).join(" / "), 240)}`),
    },
    cases: done,
  };
}

async function oneShot(model: string, task: string, opts: ConstructorParameters<typeof Session>[4], mcp: { url: string; bearer: string } | null, rawPath: string): Promise<Turn> {
  const s = new Session(model, mcp?.url ?? null, mcp?.bearer ?? null, rawPath, { ephemeral: true, ...opts });
  try { return await s.send(task); } finally { s.cleanup(); }
}
