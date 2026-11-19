/** Agent suites (Claude Code headless against the real HTTP MCP endpoint): adoption, capture, cross-agent. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getContext } from "../../../src/context.js";
import { newSpace, snapshot, addedLines, type Spaces } from "../lib/server.js";
import { Session, lookupBeforeAnswer, short, spacesCalls, type ToolCall, type Turn } from "../lib/claude.js";
import { has, mean, pool, pos, rate, clip } from "../lib/util.js";
import type { SuiteResult, RunOpts } from "../run.js";

const load = (f: string) => JSON.parse(readFileSync(new URL(`../datasets/${f}`, import.meta.url), "utf8"));
const isLookup = (c: ToolCall) => /__(get_context|search|read)$/.test(c.name);
/** Successful saves by the agent: remember (not deduped/errored) and write calls, with where they landed. */
function saves(tools: ToolCall[]) {
  return tools.filter((c) => /__(remember|write)$/.test(c.name) && !c.isError && !/"error"|"status": "duplicate"/.test(c.result ?? "")).map((c) => {
    const i = c.input ?? {};
    const text = [i.note, i.fields?.title, i.fields?.body, i.append?.body, i.replace_section?.body].filter(Boolean).join("\n");
    const where = (c.result ?? "").match(/"(?:where|path)": "([^"]+)"/)?.[1] ?? "";
    return { tool: short(c.name), text, where, topic: where === "/profile" ? "profile" : where.match(/^\/topics\/([^/]+)/)?.[1] ?? where };
  });
}
const turnSummary = (t: Turn) => ({ ok: t.ok, error: t.error, calls: t.tools.filter((c) => c.name !== "ToolSearch").map((c) => `${short(c.name)}(${clip(JSON.stringify(c.input), 120)})`), answer: clip(t.result, 600), cost: t.costUsd, ms: t.durationMs, attempts: t.attempts });
const raw = (o: RunOpts, suite: string, id: string) => join(o.outDir, "raw", suite, `${id}.jsonl`);

// ---------- adoption ----------

export async function adoption(o: RunOpts, sp: Spaces): Promise<SuiteResult> {
  const cases: any[] = load("adoption.json").cases;
  const picked = o.limit ? ["relevant", "unrelated", "durable", "trivia"].flatMap((t) => cases.filter((c) => c.type === t).slice(0, Math.max(1, Math.round((o.limit! * cases.filter((c) => c.type === t).length) / cases.length)))) : cases;
  const jobs = o.models.flatMap((model) => picked.map((c) => ({ model, c })));
  const done = await pool(jobs, o.concurrency, async ({ model, c }) => {
    const p = await newSpace(sp.db, { seed: true });
    const s = new Session(model, sp.url, await sp.token(p, "claude-code"), raw(o, "adoption", `${c.id}-${model}`));
    const t = await s.send(c.prompt);
    s.cleanup();
    const calls = spacesCalls(t), sv = saves(t.tools);
    o.log(`adoption ${model} ${c.id} ${t.ok ? "" : "FAIL "}${calls.map((x) => short(x.name)).join(",") || "-"}`);
    return {
      id: c.id, type: c.type, lang: c.lang ?? "en", model, prompt: c.prompt,
      getContext: calls.some((x) => x.name.endsWith("__get_context")), lookup: calls.some(isLookup), lookupFirst: lookupBeforeAnswer(t),
      anySpaces: calls.length > 0, nCalls: calls.length, saved: sv.length > 0, saveMatch: c.save ? sv.some((x) => has(x.text, c.save)) : null,
      usedFacts: c.answer ? has(t.result, c.answer) : null, saves: sv, ...turnSummary(t),
    };
  });
  const rows = o.models.map((model) => {
    const r = done.filter((d) => d.model === model), T = (t: string) => r.filter((d) => d.type === t);
    return {
      model, runs: r.length, failed: r.filter((d) => !d.ok).length,
      "get_context recall (relevant)": rate(T("relevant").map((d) => d.getContext)), "any lookup (relevant)": rate(T("relevant").map((d) => d.lookup)),
      "lookup before answer": rate(T("relevant").map((d) => d.lookupFirst)), "answer used facts": rate(T("relevant").map((d) => !!d.usedFacts)),
      "he: lookup": rate(T("relevant").filter((d) => d.lang === "he").map((d) => d.lookup)),
      "FP rate (unrelated)": rate(T("unrelated").map((d) => d.anySpaces)), "remember rate (durable)": rate(T("durable").map((d) => d.saved)),
      "durable saved correctly": rate(T("durable").map((d) => !!d.saveMatch)), "false-save (trivia)": rate(T("trivia").map((d) => d.saved)),
      "avg Spaces calls": mean(r.map((d) => d.nCalls)), "cost $": r.reduce((s, d) => s + d.cost, 0), "avg s": mean(r.map((d) => d.ms)) / 1000,
    };
  });
  const fail = done.filter((d) => !d.ok || (d.type === "relevant" && (!d.lookup || !d.usedFacts)) || (d.type === "unrelated" && d.anySpaces) || (d.type === "durable" && !d.saveMatch) || (d.type === "trivia" && d.saved));
  return {
    name: "adoption", metrics: { byModel: rows },
    tables: [{ title: "Adoption by model", rows }],
    failures: { title: "Failed cases", items: fail.map((d) => `${d.model} \`${d.id}\` (${d.type}) "${clip(d.prompt, 70)}" — ${d.ok ? "" : `RUN FAILED ${d.error}; `}calls: ${d.calls.join(", ") || "none"}${d.type === "relevant" ? `; used facts: ${d.usedFacts}` : ""}; answer: ${clip(d.answer.replace(/\s+/g, " "), 140)}`) },
    cases: done,
  };
}

// ---------- capture ----------

/** Saves that match some expected fact but add none not already covered by earlier saves. */
function redundantSaves(sv: { text: string }[], facts: { re: string }[]): number {
  const covered = new Set<string>();
  let n = 0;
  for (const x of sv) {
    const hit = facts.filter((f) => has(x.text, f.re)).map((f) => f.re);
    if (hit.length && hit.every((h) => covered.has(h))) n++;
    hit.forEach((h) => covered.add(h));
  }
  return n;
}

export async function capture(o: RunOpts, sp: Spaces): Promise<SuiteResult> {
  const cases: any[] = load("capture.json").cases.slice(0, o.limit);
  const jobs = o.models.flatMap((model) => cases.map((c) => ({ model, c })));
  const done = await pool(jobs, o.concurrency, async ({ model, c }) => {
    const p = await newSpace(sp.db, { seed: true });
    const before = await snapshot(sp.db, p);
    const s = new Session(model, sp.url, await sp.token(p, "claude-code"), raw(o, "capture", `${c.id}-${model}`));
    const turns: Turn[] = [];
    for (const prompt of c.turns) {
      const t = await s.send(prompt);
      turns.push(t);
      if (!t.ok && !s.sessionId) break;
    }
    s.cleanup();
    const after = await snapshot(sp.db, p);
    const diff = addedLines(before, after).map((x) => x.line).join("\n");
    const allSpace = Object.values(after).join("\n");
    const sv = saves(turns.flatMap((t) => t.tools));
    const facts = c.facts.map((f: any) => {
      const m = sv.filter((x) => has(x.text, f.re));
      return { id: f.id, optional: !!f.optional, inSpace: has(diff, f.re), saves: m.length, topicOk: m.length ? f.topics.includes(m[0].topic) : null, topic: m[0]?.topic };
    });
    const req = facts.filter((f: any) => !f.optional);
    const matchesAny = (x: { text: string }) => c.facts.some((f: any) => has(x.text, f.re));
    const forbidden = c.forbidden.flatMap((f: any) => sv.filter((x) => has(x.text, f.re)).map((x) => clip(x.text, 80)));
    const leak = c.forbidden.some((f: any) => f.secret && has(allSpace, f.re));
    let conflict: boolean | null = null;
    if (c.conflict) {
      const md = await getContext(sp.db, p, c.conflict.task);
      conflict = has(md, c.conflict.current) && (!has(md, c.conflict.old) || pos(md, c.conflict.current) < pos(md, c.conflict.old));
    }
    o.log(`capture ${model} ${c.id} saves=${sv.length}`);
    return {
      id: c.id, model, ok: turns.every((t) => t.ok), turns: turns.length,
      recall: req.length ? req.filter((f: any) => f.inSpace).length / req.length : null,
      precision: sv.length ? sv.filter(matchesAny).length / sv.length : null, nSaves: sv.length,
      topicAcc: facts.some((f: any) => f.topicOk !== null) ? rate(facts.filter((f: any) => f.topicOk !== null).map((f: any) => f.topicOk)) : null,
      duplicates: redundantSaves(sv, c.facts.filter((f: any) => !f.optional)), conflict, forbidden, leak, facts, saves: sv,
      cost: turns.reduce((s, t) => s + t.costUsd, 0), transcript: turns.map(turnSummary),
    };
  });
  const rows = o.models.map((model) => {
    const r = done.filter((d) => d.model === model), nn = (xs: any[]) => xs.filter((x) => x !== null);
    return {
      model, cases: r.length, failed: r.filter((d) => !d.ok).length, "fact recall": mean(nn(r.map((d) => d.recall))), precision: mean(nn(r.map((d) => d.precision))),
      "topic acc": mean(nn(r.map((d) => d.topicAcc))), "saves/case": mean(r.map((d) => d.nSaves)), duplicates: r.reduce((s, d) => s + d.duplicates, 0),
      "conflict ok": rate(nn(r.map((d) => d.conflict))), "forbidden saves": r.reduce((s, d) => s + d.forbidden.length, 0), "secret leaks": r.filter((d) => d.leak).length,
      "cost $": r.reduce((s, d) => s + d.cost, 0),
    };
  });
  const perCase = done.map((d) => ({ case: d.id, model: d.model, recall: d.recall, precision: d.precision, saves: d.nSaves, topic: d.topicAcc, dups: d.duplicates, conflict: d.conflict, forbidden: d.forbidden.length, leak: d.leak }));
  const fail = done.filter((d) => !d.ok || (d.recall ?? 1) < 1 || d.conflict === false || d.forbidden.length || d.leak || (d.topicAcc ?? 1) < 1);
  return {
    name: "capture", metrics: { byModel: rows },
    tables: [{ title: "Capture by model", rows }, { title: "Per case", rows: perCase }],
    failures: { title: "Problems", items: fail.map((d) => `${d.model} \`${d.id}\`: ${d.ok ? "" : "RUN FAILED; "}missing facts: ${d.facts.filter((f: any) => !f.optional && !f.inSpace).map((f: any) => f.id).join(", ") || "none"}; wrong topic: ${d.facts.filter((f: any) => f.topicOk === false).map((f: any) => `${f.id}→${f.topic}`).join(", ") || "none"}${d.conflict === false ? "; CONFLICT shows old value" : ""}${d.forbidden.length ? `; forbidden saved: ${d.forbidden.join(" | ")}` : ""}${d.leak ? "; SECRET LEAKED" : ""}; saves: ${d.saves.map((s: any) => `[${s.topic}] ${clip(s.text, 70)}`).join(" | ") || "none"}`) },
    cases: done,
  };
}

// ---------- cross-agent ----------

export async function crossAgent(o: RunOpts, sp: Spaces): Promise<SuiteResult> {
  const cases: any[] = load("cross-agent.json").cases.slice(0, o.limit);
  const [modelA, modelB] = ["sonnet", "haiku"];
  const done = await pool(cases, o.concurrency, async (c) => {
    const p = await newSpace(sp.db, { seed: true });
    const before = await snapshot(sp.db, p);
    const a = new Session(modelA, sp.url, await sp.token(p, "claude-code"), raw(o, "cross-agent", `${c.id}-A`));
    const ta = await a.send(c.a);
    a.cleanup();
    const diff = addedLines(before, await snapshot(sp.db, p)).map((x) => x.line).join("\n");
    const b = new Session(modelB, sp.url, await sp.token(p, "chatgpt"), raw(o, "cross-agent", `${c.id}-B`));
    const tb = await b.send(c.b);
    b.cleanup();
    o.log(`cross-agent ${c.id}`);
    return { id: c.id, ok: ta.ok && tb.ok, aSaved: has(diff, c.fact), bLookup: spacesCalls(tb).some(isLookup), bAnswer: has(tb.result, c.answer), cost: ta.costUsd + tb.costUsd, A: turnSummary(ta), B: turnSummary(tb) };
  });
  const row = { pair: `A=${modelA} (claude-code) → B=${modelB} (chatgpt)`, cases: done.length, failed: done.filter((d) => !d.ok).length,
    "A saved": rate(done.map((d) => d.aSaved)), "B looked up": rate(done.map((d) => d.bLookup)), "B answered with fact": rate(done.map((d) => d.bAnswer)),
    "end-to-end": rate(done.map((d) => d.aSaved && d.bAnswer)), "cost $": done.reduce((s, d) => s + d.cost, 0) };
  return {
    name: "cross-agent", metrics: { summary: row },
    tables: [{ title: "Cross-agent handoff", rows: [row] }, { title: "Per case", rows: done.map((d) => ({ case: d.id, "A saved": d.aSaved, "B lookup": d.bLookup, "B answer ok": d.bAnswer })) }],
    failures: { title: "Failed handoffs", items: done.filter((d) => !(d.aSaved && d.bLookup && d.bAnswer)).map((d) => `\`${d.id}\`: A calls ${d.A.calls.join(", ") || "none"}; B calls ${d.B.calls.join(", ") || "none"}; B answer: ${clip(d.B.answer.replace(/\s+/g, " "), 160)}`) },
    cases: done,
  };
}
