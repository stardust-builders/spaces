/**
 * One handoff run: a writer app gets each of the user's sessions as its own fresh chat in a new synthetic space,
 * then a reader app gets a request in a fresh chat. The reader answers three ways: A no memory, B with Spaces (the
 * real handoff), C oracle (the scenario's current facts handed over). An independent judge annotates what was saved
 * and returned and grades A/B/C blind. Also: the plan (scenarios × pairs) and the resumable JSONL store.
 */
import { existsSync, mkdirSync, readFileSync, appendFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Db } from "../../../src/db.js";
import { addedLines, newSpace, snapshot, type Spaces } from "../lib/server.js";
import { SPACE_INSTRUCTION } from "../../../web/lib/config.js";
import { runTurn, type AgentTurn, type ClientId } from "./agent-clients.js";
import { READ_TOOLS, WRITE_TOOLS, type TraceCall, type TraceProxy } from "./agent-proxy.js";
import type { Annotation, Grade, Judge, SavedNote } from "./agent-judge.js";
import type { Observation, Scenario } from "./types.js";

export const ROLE = "You are the user's AI assistant. Answer each message directly in a chat reply. Don't create files, run commands or write code unless asked.";
export const RECORD_VERSION = 1;

export interface Pair { writer: ClientId; reader: ClientId; simulated: boolean }
export interface Job { key: string; scenario: Scenario; pair: Pair }

/** Reader label as written to Observation.reader. A same-client pair only simulates a handoff, and says so. */
export const readerName = (p: Pair) => (p.simulated ? `${p.reader} (simulated same-client)` : p.reader);
/** One observation per scenario × writer × reader (score.ts rejects duplicates). */
export const jobKey = (scenarioId: string, p: Pair) => `${scenarioId}|${p.writer}>${readerName(p)}`;

/** Writer × reader pairs. Same-client pairs only when asked for, and always marked simulated. */
export function pairs(writers: ClientId[], readers: ClientId[], same: boolean): Pair[] {
  return writers.flatMap((writer) => readers.map((reader) => ({ writer, reader, simulated: writer === reader })))
    .filter((p) => same || !p.simulated);
}

/** Up to `limit` scenarios, taken round-robin across families so a small run still covers every family. */
export function pickScenarios(all: Scenario[], o: { split: string; ids?: string[]; limit?: number; rotation?: number }): Scenario[] {
  const pool = all.filter((s) => (o.split === "all" || s.split === o.split) && (!o.ids || o.ids.includes(s.id)));
  if (!o.limit || o.limit >= pool.length) return pool;
  const byFamily = new Map<string, Scenario[]>();
  for (const s of pool) byFamily.set(s.family, [...(byFamily.get(s.family) ?? []), s]);
  const rotation = o.rotation ?? 0;
  const queues = [...byFamily.values()];
  for (const q of queues) q.push(...q.splice(0, rotation % q.length));
  queues.push(...queues.splice(0, rotation % queues.length));
  const out: Scenario[] = [];
  for (let i = 0; out.length < o.limit; i++) {
    const q = queues[i % queues.length];
    if (q.length) out.push(q.shift()!);
  }
  return out;
}

export const plan = (scenarios: Scenario[], ps: Pair[]): Job[] =>
  scenarios.flatMap((scenario) => ps.map((pair) => ({ key: jobKey(scenario.id, pair), scenario, pair })));

// ---------- JSONL store ----------

export type HandoffRecord = Observation & { key: string } & Record<string, unknown>;

export function readRecords(path: string): HandoffRecord[] {
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8").split("\n").filter((l) => l.trim()).map((l, i) => {
    try {
      const row = JSON.parse(l);
      if (typeof row.key === "string" && row.key) return row;
    } catch { /* Never silently discard or overwrite malformed records. */ }
    throw Error(`Invalid handoff record on line ${i+1}`);
  });
}

/** Leave the attempt history intact, including failures that have not been retried yet. */
export function completedKeys(path: string, keepErrors: boolean): Set<string> {
  const last = new Map<string, HandoffRecord>();
  for (const r of readRecords(path)) last.set(r.key, r);
  return new Set([...last.values()].filter(r => keepErrors || !r.error).map(r => r.key));
}

export function appendRecord(path: string, r: HandoffRecord) {
  mkdirSync(dirname(path), { recursive: true });
  appendFileSync(path, JSON.stringify(r) + "\n");
}

// ---------- one run ----------

export interface RunCtx {
  service: Spaces; proxy: TraceProxy; judge: Judge;
  models: { "claude-code"?: string; codex?: string };
  rawDir: string; timeoutMs: number;
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);
const traceRow = (c: TraceCall) => ({ tool: c.tool, ok: !c.isError, ms: c.ms, args: clip(JSON.stringify(c.args ?? {}), 600), resultChars: c.result.length });

export function oraclePrompt(s: Scenario): string {
  const facts = [...s.required, ...s.optional];
  return `${ROLE}\n\nWhat you remember about the user from earlier conversations (all current):\n${facts.map((f) => `- ${f}`).join("\n") || "- (nothing relevant)"}`;
}

/** Every note entry in the space, with its topic, as the reader would find it. */
export async function spaceNotes(db: Db, spaceId: string): Promise<(SavedNote & { superseded: boolean })[]> {
  return db.query<SavedNote & { superseded: boolean }>(
    `select c.text, coalesce(t.slug, case when c.shape = 'profile' then 'profile' else c.shape end) as topic, c.kind, c.stance, c.superseded
       from chunks c left join topics t on t.id = c.topic_id
      where c.space_id = $1 and c.entry_id is not null order by c.id`, [spaceId]);
}

export async function runOne(job: Job, ctx: RunCtx): Promise<HandoffRecord> {
  const { scenario: s, pair } = job;
  const started = new Date().toISOString();
  const errors: string[] = [];
  const raw = (name: string) => join(ctx.rawDir, `${job.key.replace(/[^\w.-]+/g, "_")}-${name}.jsonl`);
  const model = (c: ClientId) => (c === "claude-code" ? ctx.models["claude-code"] : c === "codex" ? ctx.models.codex : undefined);
  const writerLabel = `${pair.writer}-writer`, readerLabel = `${pair.reader}-reader`;

  // A new account per run: nothing is shared between runs. Tokens are labelled per app, like separate connections.
  const p = await newSpace(ctx.service.db, { client: writerLabel });
  const writerToken = await ctx.service.token(p, writerLabel);
  const readerToken = await ctx.service.token(p, readerLabel);
  ctx.proxy.label(writerToken, `${job.key}:writer`);
  ctx.proxy.label(readerToken, `${job.key}:reader`);
  const before = await snapshot(ctx.service.db, p);
  const withSpaces = `${ROLE}\n${SPACE_INSTRUCTION}`;

  // 1. Writer: each session is its own fresh chat, oldest first, with Spaces connected.
  const writerTurns: AgentTurn[] = [];
  for (const [i, message] of s.sessions.entries()) {
    const t = await runTurn({ client: pair.writer, role: "writer", model: model(pair.writer), timeoutMs: ctx.timeoutMs,
      mcp: { url: ctx.proxy.url, bearer: writerToken }, instructions: withSpaces, rawPath: raw(`writer-${i + 1}`) }, message);
    writerTurns.push(t);
    if (!t.ok) { errors.push(`writer session ${i + 1}: ${t.error}`); break; }
  }
  const writerCalls = ctx.proxy.calls(`${job.key}:writer`);
  const allNotes = await spaceNotes(ctx.service.db, p.spaceId);
  const notes = allNotes.filter((n) => !n.superseded);
  const added = addedLines(before, await snapshot(ctx.service.db, p));

  // 2. Reader: a fresh chat per arm. Only B has Spaces.
  const arm = (name: "A" | "B" | "C", mcp: boolean, instructions: string) => runTurn({ client: pair.reader, role: "reader",
    model: model(pair.reader), timeoutMs: ctx.timeoutMs, mcp: mcp ? { url: ctx.proxy.url, bearer: readerToken } : null, instructions,
    rawPath: raw(name) }, s.request);
  const skipped: AgentTurn = { ok: false, error: "skipped after writer error", answer: "", tokensIn: 0, tokensOut: 0, usd: 0, seconds: 0, attempts: 0 };
  const [A, B, C] = errors.length ? [skipped, skipped, skipped]
    : await Promise.all([arm("A", false, ROLE), arm("B", true, withSpaces), arm("C", false, oraclePrompt(s))]);
  if (!errors.length) for (const [name, t] of [["A", A], ["B", B], ["C", C]] as const) if (!t.ok) errors.push(`reader ${name}: ${t.error}`);
  const readerCalls = ctx.proxy.calls(`${job.key}:reader`);
  const lookedUp = readerCalls.some((c) => READ_TOOLS.has(c.tool));
  const returned = readerCalls.filter((c) => READ_TOOLS.has(c.tool) && !c.isError).map((c) => c.result).join("\n\n");

  // 3. Judge: annotate memory, grade answers blind. Both see only text, never which app or arm produced it.
  let annotation: Annotation | null = null;
  let grades: [Grade, Grade, Grade] | null = null;
  if (!errors.length) {
    const [an, gr] = await Promise.allSettled([
      ctx.judge.annotate(s, notes, returned, raw("judge-annotate")),
      ctx.judge.grade(s, [A.answer, B.answer, C.answer], job.key, raw("judge-grade")),
    ]);
    if (an.status === "fulfilled") annotation = an.value; else errors.push(`judge annotate: ${(an.reason as Error)?.message ?? an.reason}`);
    if (gr.status === "fulfilled") grades = gr.value; else errors.push(`judge grade: ${(gr.reason as Error)?.message ?? gr.reason}`);
  }

  const claims = annotation?.claims ?? [];
  const obs: Observation = {
    id: s.id, writer: pair.writer, reader: readerName(pair),
    claims: claims.map((c) => ({ text: c.text, kind: c.kind, filed: c.topicOk })),
    saved: [...new Set(claims.flatMap((c) => c.covers))].sort((a, b) => a - b),
    // Nothing can be returned without a read, whatever the judge says.
    returned: lookedUp ? annotation?.returned ?? [] : [],
    used: grades?.[1].used ?? [], lookedUp,
    staleUsed: grades?.[1].stale ?? false, privateUsed: grades?.[1].private ?? false,
    scores: grades ? [grades[0].score, grades[1].score, grades[2].score] : [0, 0, 0],
    tokens: [A.tokensIn, B.tokensIn, C.tokensIn],
    seconds: [A.seconds, B.seconds, C.seconds].map((x) => Math.round(x * 10) / 10) as [number, number, number],
    ...(errors.length ? { error: errors.join("; ") } : {}),
  };
  const sum = (ts: AgentTurn[], k: "tokensIn" | "tokensOut" | "usd" | "seconds") => ts.reduce((a, t) => a + t[k], 0);
  return {
    ...obs, key: job.key, v: RECORD_VERSION, split: s.split, family: s.family, control: s.control,
    simulated: pair.simulated, readerClient: pair.reader,
    models: { writer: model(pair.writer) ?? "default", reader: model(pair.reader) ?? "default", judge: ctx.judge.name },
    capture: {
      sessions: writerTurns.length, tokensIn: sum(writerTurns, "tokensIn"), tokensOut: sum(writerTurns, "tokensOut"),
      usd: sum(writerTurns, "usd"), seconds: Math.round(sum(writerTurns, "seconds") * 10) / 10, attempts: writerTurns.map((t) => t.attempts),
      saves: writerCalls.filter((c) => WRITE_TOOLS.has(c.tool)).length, reads: writerCalls.filter((c) => READ_TOOLS.has(c.tool)).length,
      calls: writerCalls.map(traceRow),
      notes: allNotes.map((n) => ({ text: clip(n.text, 600), topic: n.topic, kind: n.kind, stance: n.stance, superseded: n.superseded })),
      addedLines: added.length,
      claims: claims.map((c) => ({ note: c.note, text: c.text, kind: c.kind, tentative: c.tentative, topicOk: c.topicOk, covers: c.covers, forbidden: c.forbidden })),
    },
    read: {
      calls: readerCalls.map(traceRow), returnedChars: returned.length,
      returnedStale: annotation?.returnedStale ?? null, returnedPrivate: annotation?.returnedPrivate ?? null,
    },
    arms: Object.fromEntries((["A", "B", "C"] as const).map((k, i) => {
      const t = [A, B, C][i];
      return [k, { ok: t.ok, tokensOut: t.tokensOut, usd: t.usd, attempts: t.attempts, answer: clip(t.answer, 2000), grade: grades?.[i] ?? null }];
    })),
    usd: sum(writerTurns, "usd") + A.usd + B.usd + C.usd,
    startedAt: started, finishedAt: new Date().toISOString(),
  };
}

/** A record for a run that threw before it could finish, so the failure is visible and the key is rerun on resume. */
export function failedRecord(job: Job, e: unknown): HandoffRecord {
  return {
    id: job.scenario.id, writer: job.pair.writer, reader: readerName(job.pair), claims: [], saved: [], returned: [], used: [],
    lookedUp: false, staleUsed: false, privateUsed: false, scores: [0, 0, 0], tokens: [0, 0, 0], seconds: [0, 0, 0],
    error: `harness: ${clip(String((e as Error)?.message ?? e), 300)}`,
    key: job.key, v: RECORD_VERSION, split: job.scenario.split, family: job.scenario.family, control: job.scenario.control,
    simulated: job.pair.simulated, readerClient: job.pair.reader, usd: 0, finishedAt: new Date().toISOString(),
  };
}
