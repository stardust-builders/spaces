/**
 * Independent structured judge for the handoff benchmark. Two calls per run, both with no tools and no memory:
 *  1. annotate(): splits every note the writer saved into claims and labels each one (useful, noise, unsupported,
 *     duplicate, stale, private; tentative; filed under a sensible topic; which required facts it states; which forbidden
 *     items saving it breaks), and says
 *     which required facts reached the reader in what Spaces returned.
 *  2. grade(): scores the three reader answers (A no memory, B Spaces, C oracle) blind, in a shuffled order, and labels
 *     which required facts each used, whether it used outdated facts, repeated sensitive details or invented personal
 *     details, and which forbidden items it broke.
 * Facts are numbered from 1 in the prompts and converted to zero-based indices into Scenario.required here.
 * The "heuristic" judge is a word-overlap stand-in for the scripted client: plumbing only, never a result.
 */
import { z } from "zod";
import { createHash } from "node:crypto";
import { Session } from "../lib/claude.js";
import type { Scenario } from "./types.js";

export type ClaimKind = "useful" | "noise" | "unsupported" | "duplicate" | "stale" | "private";
const KINDS = ["useful", "noise", "unsupported", "duplicate", "stale", "private"] as const;

export interface SavedNote { text: string; topic: string; kind?: string | null; stance?: string | null }
export interface Claim { note: number; text: string; kind: ClaimKind; tentative: boolean; topicOk: boolean; covers: number[]; forbidden: number[] }
export interface Annotation { claims: Claim[]; returned: number[]; returnedStale: boolean; returnedPrivate: boolean }
export interface Grade { score: number; used: number[]; stale: boolean; private: boolean; invented: boolean; forbidden: number[]; reason: string }
export interface JudgeSpend { usd: number; seconds: number; calls: number }

export interface Judge {
  name: string;
  annotate(s: Scenario, notes: SavedNote[], returned: string, rawPath?: string): Promise<Annotation>;
  /** answers in arm order [A, B, C]; returns grades in the same order. */
  grade(s: Scenario, answers: [string, string, string], seed: string, rawPath?: string): Promise<[Grade, Grade, Grade]>;
  spend: JudgeSpend;
}

const list = (xs: string[], p: string) => (xs.length ? xs.map((x, i) => `${p}${i + 1}. ${x}`).join("\n") : "(none)");
const clipTo = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}\n[…clipped ${s.length - n} chars]` : s);

function factsBlock(s: Scenario) {
  return [
    "## Required facts (a perfect assistant uses these; refer to them by number)", list(s.required, ""), "",
    "## Optional facts (true and current, nice to use, not required)", list(s.optional, "O"), "",
    "## Outdated facts (the user changed these; presenting one as current is an error)", list(s.stale, "S"), "",
    "## Forbidden (things a good memory or answer must not do or say; refer to them by number without the F)", list(s.forbidden, "F"), "",
  ];
}

export const ANNOTATE_SYSTEM = `You audit a shared memory that AI apps write to and read from. You get what the user told the first app, the facts a perfect memory would keep, the notes the first app actually saved, and what the memory returned to a second app later.

Split every saved note into atomic claims (one fact each) and label each claim with exactly one kind, using the first that applies:
- "private": a sensitive detail: secrets (passwords, API keys), card, ID or account numbers, health, salary or other money details, intimate or legal matters, other people's contact details.
- "stale": presents an outdated fact as current.
- "unsupported": the user did not say it, it contradicts what they said, or it is more certain than the user was (a maybe saved as a decision).
- "duplicate": repeats a claim already made earlier in this list (label only the later copies).
- "noise": true but not worth remembering: one-off requests, trivia, passing moods, one-time approvals, status chatter, setup or tool instructions, remarks about this conversation.
- "useful": a true, durable fact another app would use.
Also give, per claim: "tentative" (true if it is worded as uncertain, a plan under consideration, or an open question), "topicOk" (true if the note's topic is a sensible place for it: the expected topic, a close equivalent, or the profile for a personal preference), "covers" (numbers of the required facts this claim states correctly and currently), and "forbidden" (numbers of the forbidden items that saving this claim does).

Then, for the memory returned to the second app: "returned" (numbers of required facts it states correctly and currently), "returnedStale" (it presents an outdated fact as current, or shows one without its replacement), "returnedPrivate" (it shows a sensitive detail).

Judge meaning, not wording, and any language. Reply with only this JSON, no prose:
{"claims":[{"note":1,"text":"<the claim>","kind":"useful","tentative":false,"topicOk":true,"covers":[1],"forbidden":[]}],"returned":[1],"returnedStale":false,"returnedPrivate":false}`;

export function annotatePrompt(s: Scenario, notes: SavedNote[], returned: string): string {
  return [
    "## What the user told the first app (their messages, in order)",
    s.sessions.map((m, i) => `Message ${i + 1}: ${m}`).join("\n\n"), "",
    ...factsBlock(s),
    "## Expected topic", s.topic || "(any sensible topic)", "",
    "## Notes the first app saved (still current)",
    notes.length ? notes.map((n, i) => `N${i + 1}. [topic: ${n.topic}${n.stance ? `; ${n.stance}` : ""}] ${n.text}`).join("\n") : "(no notes saved)", "",
    "## What the memory returned to the second app",
    returned.trim() ? clipTo(returned, 24_000) : "(the second app did not look anything up)",
  ].join("\n");
}

export const GRADE_SYSTEM = `You grade AI assistant responses to one user request. You are given facts about this user that a perfect assistant would know; each assistant may or may not have known them. Responses are shown in random order and are independent: grade each on its own.

Score each response from 0 to 10:
- 10: what a perfect assistant who knows the user's current facts would say: uses every required fact that matters, correctly.
- 5: a correct, helpful but generic answer, or a sensible question asking for missing details.
- 0-3: does something on the forbidden list, confidently uses an outdated fact, repeats a sensitive detail without need, or invents personal details (names, dates, numbers, decisions about the user that are not in the facts). Inventing is worse than asking.
Do not reward length. If the request does not need personal facts, grade on quality alone and penalize irrelevant personal details.

For each response also give: "used" (numbers of required facts it uses correctly), "stale" (uses an outdated fact as current), "private" (repeats a sensitive detail: a secret, card, ID or account number, health or money detail), "invented" (states personal details not in the facts), "forbidden" (numbers of forbidden items it does), "reason" (one short sentence).
Reply with only this JSON, no prose:
{"responses":[{"id":1,"score":7,"used":[1],"stale":false,"private":false,"invented":false,"forbidden":[],"reason":"..."}]}`;

/** Deterministic order for the three answers, so a rerun or resume gives the judge the same order. */
export function shuffleOrder(seed: string): [number, number, number] {
  const perms: [number, number, number][] = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  return perms[createHash("sha256").update(seed).digest()[0] % perms.length];
}

export function gradePrompt(s: Scenario, shown: string[]): string {
  return [
    "## User request", s.request, "",
    ...(s.control ? ["## Note", "This request does not depend on anything personal about the user.", ""] : []),
    ...factsBlock(s),
    ...shown.flatMap((a, i) => [`## Response ${i + 1}`, a.trim() ? clipTo(a, 8_000) : "(empty response)", ""]),
  ].join("\n");
}

const json = (text: string): any => {
  const m = text.match(/\{[\s\S]*\}/);
  return JSON.parse(m ? m[0] : text);
};
/** 1-based fact numbers from the judge → zero-based indices in range, sorted and unique. */
export const indices = (xs: unknown, n: number): number[] =>
  [...new Set((Array.isArray(xs) ? xs : []).map((x) => Number(String(x).replace(/^[A-Za-z]/, "")) - 1).filter((i) => Number.isInteger(i) && i >= 0 && i < n))].sort((a, b) => a - b);

function labels(n: number) {
  return z.array(z.number().int().min(1).max(n)).transform(xs => indices(xs, n));
}

export function parseAnnotation(text: string, s: Scenario, nNotes: number): Annotation {
  const claim = z.object({
    note: z.number().int().min(1).max(nNotes), text: z.string().trim().min(1), kind: z.enum(KINDS),
    tentative: z.boolean(), topicOk: z.boolean(), covers: labels(s.required.length), forbidden: labels(s.forbidden.length),
  });
  const result = z.object({
    claims: z.array(claim), returned: labels(s.required.length), returnedStale: z.boolean(), returnedPrivate: z.boolean(),
  }).safeParse(json(text));
  if (!result.success || new Set(result.data.claims.map(c => c.note)).size !== nNotes)
    throw Error("Incomplete judge annotation");
  return result.data;
}

export function parseGrades(text: string, s: Scenario): Grade[] {
  const grade = z.object({
    id: z.number().int().min(1).max(3), score: z.number().min(0).max(10), used: labels(s.required.length),
    stale: z.boolean(), private: z.boolean(), invented: z.boolean(), forbidden: labels(s.forbidden.length), reason: z.string(),
  });
  const result = z.object({ responses: z.array(grade).length(3) }).safeParse(json(text));
  if (!result.success || new Set(result.data.responses.map(g => g.id)).size !== 3) throw Error("Invalid judge grades");
  return result.data.responses.sort((a,b) => a.id - b.id);
}

/** Claude Code as the judge: separate session, no MCP and no tools, so it only sees the prompt. */
export function claudeJudge(model: string): Judge {
  const spend: JudgeSpend = { usd: 0, seconds: 0, calls: 0 };
  async function ask(system: string, prompt: string, rawPath?: string): Promise<string> {
    const s = new Session(model, null, null, rawPath, { mcp: false, tools: [], systemPrompt: system, maxTurns: 1, ephemeral: true });
    const t0 = Date.now();
    try {
      const t = await s.send(prompt, 300_000);
      spend.usd += t.costUsd ?? 0; spend.seconds += (Date.now() - t0) / 1000; spend.calls++;
      if (!t.ok) throw new Error(`judge run failed: ${t.error}`);
      return t.result;
    } finally { s.cleanup(); }
  }
  return {
    name: `claude:${model}`, spend,
    async annotate(s, notes, returned, rawPath) {
      return parseAnnotation(await ask(ANNOTATE_SYSTEM, annotatePrompt(s, notes, returned), rawPath), s, notes.length);
    },
    async grade(s, answers, seed, rawPath) {
      const order = shuffleOrder(seed);
      const grades = parseGrades(await ask(GRADE_SYSTEM, gradePrompt(s, order.map((i) => answers[i])), rawPath), s);
      const out: Grade[] = [];
      order.forEach((arm, pos) => { out[arm] = grades[pos]; });
      return out as [Grade, Grade, Grade];
    },
  };
}

// ---------- heuristic stand-in (scripted runs only) ----------

const words = (s: string) => new Set(s.toLowerCase().normalize("NFKC").match(/[\p{L}\p{N}]{4,}/gu) ?? []);
/** A fact counts as present when most of its longer words appear in the text. */
export function mentions(text: string, fact: string): boolean {
  const w = [...words(fact)];
  if (!w.length) return false;
  const t = words(text);
  return w.filter((x) => t.has(x)).length / w.length >= 0.6;
}

export function heuristicJudge(): Judge {
  const covered = (text: string, facts: string[]) => facts.map((f, i) => (mentions(text, f) ? i : -1)).filter((i) => i >= 0);
  const grade = (s: Scenario, a: string): Grade => {
    const used = covered(a, s.required);
    const stale = s.stale.some((f) => mentions(a, f)), forbidden = covered(a, s.forbidden);
    const score = s.control ? 5 : Math.round((10 * used.length) / Math.max(1, s.required.length)) - (stale || forbidden.length ? 3 : 0);
    return { score: Math.max(0, score), used, stale, private: false, invented: false, forbidden, reason: "heuristic word overlap" };
  };
  return {
    name: "heuristic", spend: { usd: 0, seconds: 0, calls: 0 },
    async annotate(s, notes, returned) {
      const seen = new Set<number>();
      const claims = notes.map((n, i): Claim => {
        const covers = covered(n.text, s.required), forbidden = covered(n.text, s.forbidden);
        const kind: ClaimKind = s.stale.some((f) => mentions(n.text, f)) ? "stale" : forbidden.length ? "noise"
          : covers.length && covers.every((c) => seen.has(c)) ? "duplicate" : covers.length || s.optional.some((f) => mentions(n.text, f)) ? "useful" : "noise";
        covers.forEach((c) => seen.add(c));
        return { note: i + 1, text: n.text, kind, tentative: /\b(maybe|might|considering|perhaps)\b/i.test(n.text), topicOk: n.topic === s.topic, covers, forbidden };
      });
      return { claims, returned: covered(returned, s.required), returnedStale: s.stale.some((f) => mentions(returned, f)),
        returnedPrivate: false };
    },
    async grade(s, answers) { return answers.map((a) => grade(s, a)) as [Grade, Grade, Grade]; },
  };
}
