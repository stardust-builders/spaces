/**
 * Result recording. Every check lands in e2e/results/.run-<RUN_ID>/*.jsonl; the global teardown merges them into
 * e2e/results/<timestamp>.json and prints the summary.
 *
 *  check(name, fn)          a normal test: must pass.
 *  knownBug(id, name, fn)   asserts the DESIRED behaviour; vitest `test.fails`, so it shows as an expected failure
 *                           while the bug exists and turns red ("unexpected pass") once it is fixed: then promote it.
 *  soft(name, ok, detail)   quality metric that is reported but never fails the run (semantic recall, typos).
 *  metric(name, data)       numbers (latency tables etc.).
 */
import { appendFileSync, mkdirSync } from "node:fs";
import { basename, join } from "node:path";
import { test, expect } from "vitest";
import { ROOT, RUN_ID, TARGET, redact } from "./env.js";

export type Status = "pass" | "fail" | "known-bug" | "bug-fixed?" | "soft-pass" | "soft-miss" | "metric" | "skip";
export interface Entry { suite: string; name: string; status: Status; id?: string; evidence?: string; data?: unknown; ms?: number; target: string }

export const RUN_DIR = join(ROOT, "e2e", "results", `.run-${RUN_ID}`);

function suiteName(): string {
  const f = expect.getState().testPath ?? "unknown";
  return basename(f).replace(/\.e2e\.ts$/, "");
}

export function record(e: Omit<Entry, "target" | "suite"> & { suite?: string }) {
  mkdirSync(RUN_DIR, { recursive: true });
  const suite = e.suite ?? suiteName();
  const line: Entry = { ...e, suite, target: TARGET, evidence: e.evidence ? redact(e.evidence).slice(0, 1500) : undefined,
    data: e.data === undefined ? undefined : JSON.parse(redact(JSON.stringify(e.data))) };
  appendFileSync(join(RUN_DIR, `${suite}.jsonl`), JSON.stringify(line) + "\n");
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e)).split("\n").slice(0, 6).join(" ").slice(0, 1200);

/** Redact any value (strings, objects, arrays) by round-tripping through redacted JSON. */
function deepRedact(v: unknown): unknown {
  if (typeof v === "string") return redact(v);
  if (v === null || typeof v !== "object") return v;
  try { return JSON.parse(redact(JSON.stringify(v))); } catch { return redact(String(v)); }
}

/** Re-throw with secrets stripped from the message, stack and assertion diff (vitest prints all three). */
function redacted(e: unknown): Error {
  if (!(e instanceof Error)) return new Error(redact(String(e)));
  const out = new Error(redact(e.message));
  out.name = e.name;
  out.stack = redact(e.stack ?? "");
  for (const k of ["actual", "expected", "showDiff", "operator"] as const)
    if (k in e) (out as any)[k] = deepRedact((e as any)[k]);
  if ("diff" in e) (out as any).diff = deepRedact((e as any).diff);
  return out;
}
const isAssertion = (e: unknown) => e instanceof Error && (e.name === "AssertionError" || /^expected /.test(e.message));

export function check(name: string, fn: () => Promise<unknown> | unknown, timeout?: number) {
  test(name, async () => {
    const t0 = Date.now();
    try {
      const ev = await fn();
      record({ name, status: "pass", ms: Date.now() - t0, evidence: typeof ev === "string" ? ev : undefined });
    } catch (e) {
      record({ name, status: "fail", ms: Date.now() - t0, evidence: msg(e) });
      throw redacted(e);
    }
  }, timeout);
}

export function knownBug(id: string, name: string, fn: () => Promise<unknown> | unknown, timeout?: number) {
  test.fails(`[KNOWN BUG ${id}] ${name}`, async () => {
    const t0 = Date.now();
    try {
      await fn();
    } catch (e) {
      // Only an assertion failure is the known bug. A crash, timeout or network error is a real failure: it's recorded
      // as `fail` and NOT rethrown, so test.fails turns the test red instead of counting it as the bug.
      if (!isAssertion(e)) { record({ id, name, status: "fail", ms: Date.now() - t0, evidence: `not an assertion failure: ${msg(e)}` }); return; }
      record({ id, name, status: "known-bug", ms: Date.now() - t0, evidence: msg(e) });
      throw redacted(e);
    }
    record({ id, name, status: "bug-fixed?", ms: Date.now() - t0, evidence: "desired behaviour now holds: promote this to check()" });
  }, timeout);
}

export function soft(name: string, ok: boolean, evidence: string, data?: unknown) {
  record({ name, status: ok ? "soft-pass" : "soft-miss", evidence, data });
  if (!ok) console.warn(`[soft-miss] ${name}: ${redact(evidence)}`);
}

export function metric(name: string, data: unknown) {
  record({ name, status: "metric", data });
}

/** Percentile (nearest-rank) of a sample. */
export function pct(xs: number[], p: number): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))];
}
