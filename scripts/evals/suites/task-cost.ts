/**
 * Task cost: tokens to an answer the user accepts, not just to a first reply.
 * A first reply without memory is cheap but often generic or wrong for this user; in real use the user then corrects
 * it, and every correction is another turn that re-reads the whole conversation. Here a simulated user (who knows
 * their own facts: the case's gold notes plus identity) reads each reply and either accepts it (DONE) or types the
 * one short message a busy person would send next. Up to --followups=3 corrections per request.
 * Arms as in lift: A no memory, B with Spaces, C perfect memory. Counts the assistant's tokens/cost/steps/time over
 * all turns, and how many messages the user had to type. The simulated user's own tokens are not counted (they stand
 * for the person), but its decisions are logged in raw/.
 *   npm run eval -- --suite=task-cost --models=sonnet [--cases=l01,l05] [--followups=3] [--user-model=sonnet]
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { newSpace, type Spaces } from "../lib/server.js";
import { remember } from "../../../src/context.js";
import { Session, short, spacesCalls, type Turn } from "../lib/claude.js";
import { mean, pool, rate, clip } from "../lib/util.js";
import { IDENTITY, ROLE, factLine, spend, memoryPrompt, type Case, type Spend } from "./lift.js";
import type { SuiteResult, RunOpts } from "../run.js";

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split("=")[1];
const FOLLOWUPS = Number(arg("followups") ?? 3);
const USER_MODEL = arg("user-model") ?? "sonnet";

const USER_SYSTEM = `You are role-playing a busy person who asked their AI assistant for help. You know these facts about yourself.
Decide whether the assistant's latest reply is good enough for you to act on as it is.
- If it is, reply with exactly: DONE
- If it isn't, because it ignores or gets wrong something about you that matters for this request, or asks you for something it should have known, reply with the single short message you would type next (one or two sentences, in the language of your request). Give only what's needed to fix it. Don't thank, don't praise, don't ask for extras.
Facts that don't matter for this request are not a reason to object. A reply that asks you a question it couldn't have known the answer to is fine to answer briefly.
Reply with only DONE or your message.`;

const userPrompt = (c: Case, history: { who: "you" | "assistant"; text: string }[]) =>
  `Facts about you:\n- ${IDENTITY}\n${c.gold.map((k) => `- ${factLine(k)}`).join("\n")}\n\nConversation so far:\n` +
  history.map((h) => `${h.who === "you" ? "You" : "Assistant"}: ${h.text}`).join("\n\n") + `\n\nYour reply (DONE or your next message):`;

async function simulatedUser(c: Case, history: { who: "you" | "assistant"; text: string }[], rawPath: string): Promise<string | null> {
  const s = new Session(USER_MODEL, null, null, rawPath, { mcp: false, tools: [], systemPrompt: USER_SYSTEM, maxTurns: 1, ephemeral: true });
  try {
    const t = await s.send(userPrompt(c, history), 180_000);
    if (!t.ok) return null;
    const r = t.result.trim();
    return /^DONE\b/i.test(r) ? "DONE" : r;
  } finally { s.cleanup(); }
}

const add = (a: Spend, b: Spend): Spend => ({ tokensIn: a.tokensIn + b.tokensIn, tokensOut: a.tokensOut + b.tokensOut, cost: a.cost + b.cost, steps: a.steps + b.steps, sec: a.sec + b.sec });
const zero = (): Spend => ({ tokensIn: 0, tokensOut: 0, cost: 0, steps: 0, sec: 0 });

/** One arm's whole conversation: first reply, then the simulated user's corrections until DONE or the limit. */
async function conversation(model: string, c: Case, opts: ConstructorParameters<typeof Session>[4], mcp: { url: string; bearer: string } | null, raw: (k: string) => string) {
  const s = new Session(model, mcp?.url ?? null, mcp?.bearer ?? null, raw("answer"), opts);
  const history: { who: "you" | "assistant"; text: string }[] = [{ who: "you", text: c.task }];
  let total = zero(), message = c.task, typed = 0, accepted = false, ok = true, calls: string[] = [];
  try {
    for (let turn = 0; turn <= FOLLOWUPS; turn++) {
      const t: Turn = await s.send(message, 300_000);
      if (!t.ok) { ok = false; break; }
      total = add(total, spend(t));
      calls = calls.concat(spacesCalls(t).map((x) => short(x.name)));
      history.push({ who: "assistant", text: t.result });
      const next = await simulatedUser(c, history, raw(`user-${turn}`));
      if (next === null) { ok = false; break; }
      if (next === "DONE") { accepted = true; break; }
      if (turn === FOLLOWUPS) break;
      typed++; message = next; history.push({ who: "you", text: next });
    }
  } finally { s.cleanup(); }
  return { spend: total, typed, accepted, ok, calls, last: clip(history.filter((h) => h.who === "you").slice(1).map((h) => h.text).join(" | "), 300) };
}

export async function taskCost(o: RunOpts, sp: Spaces): Promise<SuiteResult> {
  const all: Case[] = JSON.parse(readFileSync(new URL("../datasets/lift.json", import.meta.url), "utf8")).cases;
  const only = arg("cases")?.split(",");
  const cases = all.filter((c) => c.kind !== "control" && (!only || only.includes(c.id))).slice(0, o.limit ?? Infinity);
  const raw = (id: string) => (k: string) => join(o.outDir, "raw", "task-cost", `${id}-${k}.jsonl`);
  const jobs = o.models.flatMap((model) => cases.map((c) => ({ model, c })));

  const done = await pool(jobs, o.concurrency, async ({ model, c }) => {
    const id = `${c.id}-${model}`;
    const p = await newSpace(sp.db, { seed: true, client: "claude-code" });
    await sp.db.transaction((tx) => remember(tx, p, { note: IDENTITY, kind: "fact", stance: "confirmed", at: "2025-12-01" }));
    const bearer = await sp.token(p, "claude-code");
    const [A, B, C] = await Promise.all([
      conversation(model, c, { mcp: false, tools: [], appendSystemPrompt: ROLE }, null, raw(`${id}-A`)),
      conversation(model, c, { appendSystemPrompt: ROLE, maxTurns: 16 }, { url: sp.url, bearer }, raw(`${id}-B`)),
      conversation(model, c, { mcp: false, tools: [], appendSystemPrompt: memoryPrompt(c) }, null, raw(`${id}-C`)),
    ]);
    o.log(`task-cost ${model} ${c.id} tokens A=${A.spend.tokensIn}(${A.typed} fixes) B=${B.spend.tokensIn}(${B.typed}) C=${C.spend.tokensIn}(${C.typed}) calls=${B.calls.join(",") || "-"}`);
    return { id: c.id, kind: c.kind, model, task: c.task, ok: A.ok && B.ok && C.ok, A, B, C };
  });

  const label = { A: "A no memory", B: "B with Spaces", C: "C perfect memory" } as const;
  const rows = o.models.flatMap((model) => {
    const r = done.filter((d) => d.model === model && d.ok);
    return (["A", "B", "C"] as const).map((arm) => ({
      model, arm: label[arm], n: r.length,
      "user messages to fix": Number(mean(r.map((d) => d[arm].typed)).toFixed(2)),
      "accepted": Number(rate(r.map((d) => d[arm].accepted)).toFixed(2)),
      "tokens in (whole task)": Math.round(mean(r.map((d) => d[arm].spend.tokensIn))),
      "tokens out": Math.round(mean(r.map((d) => d[arm].spend.tokensOut))),
      "cost $": Number(mean(r.map((d) => d[arm].spend.cost)).toFixed(4)),
      steps: Number(mean(r.map((d) => d[arm].spend.steps)).toFixed(2)),
      "time s": Number(mean(r.map((d) => d[arm].spend.sec)).toFixed(1)),
    }));
  });
  return {
    name: "task-cost",
    metrics: { followups: FOLLOWUPS, userModel: USER_MODEL, rows },
    tables: [{ title: `Cost to an answer the user accepts (up to ${FOLLOWUPS} corrections by a simulated user who knows their facts; mean per request, all turns; controls excluded)`, rows }],
    failures: {
      title: "Errored, or not accepted after all corrections",
      items: done.filter((d) => !d.ok || !d.A.accepted || !d.B.accepted).map((d) => `${d.model} \`${d.id}\` (${d.kind}) "${clip(d.task, 60)}"${d.ok ? "" : " ERRORED"} — A: ${d.A.accepted ? "accepted" : "not accepted"} after ${d.A.typed} (${d.A.last || "–"}); B: ${d.B.accepted ? "accepted" : "not accepted"} after ${d.B.typed} (${d.B.last || "–"}); calls ${d.B.calls.join(",") || "-"}`),
    },
    cases: done,
  };
}
