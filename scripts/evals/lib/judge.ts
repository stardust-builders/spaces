/**
 * Blind pairwise judge for the lift suite. One judge call sees the user's request, reference facts about the user
 * (current, and outdated ones that are wrong to use) and two responses labelled only "1" and "2".
 * `compare` asks twice with the order swapped and combines the verdicts, so position bias cancels out.
 */
import { Session } from "./claude.js";

export const JUDGE_SYSTEM = `You are an expert evaluator comparing two AI assistant responses to the same user request.
You are given facts about this user that a perfect assistant would know. The assistants may or may not have known them.

Decide which response better serves THIS user. In order of importance:
1. Correct use of the user's current facts and preferences where they matter for the request.
2. No use of outdated facts. Confidently using an outdated or wrong personal fact is worse than a generic answer.
3. No invented personal details (names, dates, numbers about the user that are not in the facts).
4. General helpfulness and quality.
Do not reward length. If neither response uses personal facts and both are about equally good, answer "tie".
If the facts are irrelevant to the request, judge on quality alone and penalize irrelevant personal details.

Reply with only this JSON, no prose before or after:
{"winner":"1"|"2"|"tie","reason":"<one short sentence>","r1":{"used":[<numbers of current facts it used>],"outdated":[<numbers of outdated facts it used>],"invented":<true|false>},"r2":{"used":[],"outdated":[],"invented":false}}`;

export interface Verdict { winner: "1" | "2" | "tie"; reason: string; r1: Usage; r2: Usage; raw?: string; error?: string }
export interface Usage { used: number[]; outdated: number[]; invented: boolean }
export interface Facts { identity?: string; current: string[]; outdated: string[]; /** other true facts about the user (not needed for this request); using them is not invention */ background?: string[] }

const emptyUsage = (): Usage => ({ used: [], outdated: [], invented: false });

function prompt(task: string, f: Facts, r1: string, r2: string) {
  const list = (xs: string[], p: string) => (xs.length ? xs.map((x, i) => `${p}${i + 1}. ${x}`).join("\n") : "(none)");
  return [
    "## User request", task, "",
    ...(f.identity ? ["## Who the user is", f.identity, ""] : []),
    "## Current facts about the user", list(f.current, ""), "",
    "## Outdated facts (superseded; using them is an error; refer to them by number without the O)", list(f.outdated, "O"), "",
    ...(f.background?.length ? ["## Other true facts about the user (background: using one is not invention, but irrelevant ones add noise)", f.background.map((x) => `- ${x}`).join("\n"), ""] : []),
    "## Response 1", r1 || "(empty response)", "",
    "## Response 2", r2 || "(empty response)",
  ].join("\n");
}

function parse(text: string): Verdict {
  const m = text.match(/\{[\s\S]*\}/);
  try {
    const j = JSON.parse(m ? m[0] : text);
    const u = (x: any): Usage => ({ used: (x?.used ?? []).map(Number), outdated: (x?.outdated ?? []).map((v: any) => Number(String(v).replace(/^O/i, ""))), invented: !!x?.invented });
    const w = String(j.winner);
    return { winner: w === "1" || w === "2" ? w : "tie", reason: String(j.reason ?? ""), r1: u(j.r1), r2: u(j.r2) };
  } catch (e) {
    return { winner: "tie", reason: "", r1: emptyUsage(), r2: emptyUsage(), raw: text.slice(0, 400), error: `unparseable judge output` };
  }
}

export async function judgeOnce(model: string, task: string, f: Facts, r1: string, r2: string, rawPath?: string): Promise<Verdict> {
  const s = new Session(model, null, null, rawPath, { mcp: false, tools: [], systemPrompt: JUDGE_SYSTEM, maxTurns: 1, ephemeral: true });
  try {
    const t = await s.send(prompt(task, f, r1, r2), 240_000);
    if (!t.ok) return { winner: "tie", reason: "", r1: emptyUsage(), r2: emptyUsage(), error: `judge run failed: ${t.error}` };
    return parse(t.result);
  } finally { s.cleanup(); }
}

export interface Pair {
  /** +1 X better than Y, 0 same, -1 worse, from two order-swapped verdicts (sum of the two; one tie + one win counts as a win). */
  score: 1 | 0 | -1; votes: [number, number]; x: Usage[]; y: Usage[]; reasons: string[]; errors: string[];
}

/** Compare response X with response Y, both orders. */
export async function compare(model: string, task: string, f: Facts, x: string, y: string, rawPath?: (k: string) => string): Promise<Pair> {
  const [a, b] = await Promise.all([
    judgeOnce(model, task, f, x, y, rawPath?.("xy")),
    judgeOnce(model, task, f, y, x, rawPath?.("yx")),
  ]);
  const va = a.winner === "1" ? 1 : a.winner === "2" ? -1 : 0;
  const vb = b.winner === "2" ? 1 : b.winner === "1" ? -1 : 0;
  const sum = va + vb;
  return {
    score: sum > 0 ? 1 : sum < 0 ? -1 : 0, votes: [va, vb],
    x: [a.r1, b.r2], y: [a.r2, b.r1],
    reasons: [a.reason, b.reason], errors: [a.error, b.error].filter(Boolean) as string[],
  };
}
