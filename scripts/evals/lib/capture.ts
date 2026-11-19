/** Capture metrics shared by the live agent suite (suites/agents.ts) and the offline replay (suites/offline.ts). */
import { has } from "./util.js";

export interface Save { text: string; where: string; topic: string }
type Fact = { re: string; optional?: boolean };

/** Topic slug (or "profile") from a remember/write result's `where`/`path`. */
export const topicOf = (where: string) => (where === "/profile" ? "profile" : where.match(/^\/topics\/([^/]+)/)?.[1] ?? where);

/**
 * `duplicates` (v0.3 definition): saves that match some expected fact but add none not already covered by
 * earlier saves — counts every save, including ones that correctly superseded the earlier note via `replaces`.
 */
export function redundantSaves(sv: { text: string }[], facts: Fact[]): number {
  const covered = new Set<string>();
  let n = 0;
  for (const x of sv) {
    const hit = facts.filter((f) => has(x.text, f.re)).map((f) => f.re);
    if (hit.length && hit.every((h) => covered.has(h))) n++;
    hit.forEach((h) => covered.add(h));
  }
  return n;
}

/** Is this save's line still current (not marked superseded) in the final space? */
export function stillCurrent(s: Save, space: Record<string, string>): boolean {
  const key = s.text.replace(/\s+/g, " ").trim().slice(0, 60);
  const lines = Object.values(space).flatMap((b) => b.split("\n")).filter((l) => l.includes(key));
  return lines.some((l) => !/\(superseded(?: \d{4}-\d{2}-\d{2})?\)\s*$/.test(l));
}

/**
 * `redundant copies` (capture-fixes definition): saves still current at the end of the conversation whose expected
 * facts are all covered by other current saves — i.e. extra copies the next agent will see. A save the agent (or the
 * server) superseded by a later version is history, not a copy.
 */
export function redundantCopies(sv: Save[], facts: Fact[], space: Record<string, string>): number {
  const cur = sv.map((s) => ({ s, hit: facts.filter((f) => has(s.text, f.re)).map((f) => f.re) })).filter((x) => x.hit.length && stillCurrent(x.s, space));
  const redundant = new Set<number>();
  cur.forEach((x, i) => {
    const others = new Set(cur.filter((_, j) => j !== i && !redundant.has(j)).flatMap((y) => y.hit));
    if (x.hit.every((h) => others.has(h))) redundant.add(i);
  });
  return redundant.size;
}
