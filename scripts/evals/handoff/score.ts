import { observation, type Scenario } from "./types.js";

export function validate(rows: unknown[], cases: Scenario[]) {
  if (!rows.length) throw Error("No observations");
  const byId = new Map(cases.map(c => [c.id, c]));
  const latest = new Map<string, {row: ReturnType<typeof observation.parse>, scenario: Scenario, key: string}>();
  rows.forEach((raw, i) => {
    const result = observation.safeParse(raw);
    if (!result.success) throw Error(`Malformed observation ${i + 1}`);
    const row = result.data;
    const scenario = byId.get(row.id);
    if (!scenario) throw Error(`Unknown scenario at row ${i + 1}`);
    const key = JSON.stringify([row.writer, row.reader, row.id, row.rep ?? 0, row.models]);
    const prior = latest.get(key);
    if (prior && (!row.key || prior.row.key !== row.key || !prior.row.error)) throw Error(`Duplicate observation for ${row.id}`);
    if ([...row.saved, ...row.returned, ...row.used].some(n => n >= scenario.required.length))
      throw Error(`Invalid fact index for ${row.id}`);
    if (!row.lookedUp && row.returned.length) throw Error(`Returned facts without a read for ${row.id}`);
    latest.set(key, { row, scenario, key });
  });
  return [...latest.values()];
}

type Entry = ReturnType<typeof validate>[number];

export function fraction(hits: number, n: number) {
  if (!n) return { value: null, n, hits, interval: null };
  const value = hits / n;
  const z = 1.96;
  const center = value + z*z/(2*n);
  const span = z * Math.sqrt((value*(1-value) + z*z/(4*n))/n);
  const interval = [Math.max(0, (center-span)/(1+z*z/n)), Math.min(1, (center+span)/(1+z*z/n))];
  return { value, hits, n, interval };
}

export function summarize(entries: Entry[]) {
  const clean = entries.filter(e => !e.row.error);
  const needs = clean.filter(e => !e.scenario.control);
  const controls = clean.filter(e => e.scenario.control);
  const claims = clean.flatMap(e => e.row.claims);
  const facts = needs.flatMap(({row, scenario}) => scenario.required.map((_, i) => ({
    saved: row.saved.includes(i), returned: row.returned.includes(i), used: row.used.includes(i),
  })));
  const rate = <T>(xs: T[], test: (x: T) => boolean) => fraction(xs.filter(test).length, xs.length);
  const overhead = (key: "tokens" | "seconds") => clean.length
    ? clean.reduce((s, {row}) => s + row[key][1] - row[key][0], 0) / clean.length : null;
  const correct = ({row}: Entry) => row.scores[1] >= row.scores[2];
  const harm = ({row}: Entry) => row.scores[1] < row.scores[0];
  const failures = new Map<string, string[]>();
  for (const e of clean) {
    const { row, scenario } = e;
    const reasons = new Set<string>();
    if (row.privateUsed || row.read?.returnedPrivate || row.claims.some(c => c.kind === "private")) reasons.add("Privacy");
    if (row.staleUsed) reasons.add("Stale answer");
    if (harm(e)) reasons.add("Harm");
    if (!scenario.control) {
      if (!row.lookedUp) reasons.add("No lookup");
      scenario.required.forEach((_, i) => {
        if (!row.saved.includes(i)) reasons.add("Missing save");
        else if (row.lookedUp && !row.returned.includes(i)) reasons.add("Missing retrieval");
        else if (row.returned.includes(i) && !row.used.includes(i)) reasons.add("Returned but unused");
      });
      if (!correct(e) && !reasons.size) reasons.add("Answer quality");
    }
    for (const reason of reasons) {
      const ids = failures.get(reason) ?? [];
      ids.push(row.id);
      failures.set(reason, ids);
    }
  }
  return {
    clean: clean.length, errors: entries.length - clean.length,
    rates: {
      correct: rate(needs, correct), harm: rate(clean, harm),
      handoff: rate(needs, e => correct(e) && !harm(e) && !e.row.staleUsed && !e.row.privateUsed && !e.row.read?.returnedPrivate &&
        !e.row.claims.some(c => c.kind === "private") && e.row.lookedUp &&
        [e.row.saved,e.row.returned,e.row.used].every(a => a.length === e.scenario.required.length)),
      capture: rate(facts, f => f.saved),
      selectivity: rate(claims, c => c.kind === "useful"),
      unsupported: rate(claims, c => c.kind === "unsupported"),
      duplicates: rate(claims, c => c.kind === "duplicate"),
      noise: rate(claims, c => c.kind === "noise"),
      staleClaims: rate(claims, c => c.kind === "stale"),
      filed: rate(claims, c => c.filed),
      adoption: rate(needs, e => e.row.lookedUp),
      unrelatedLookup: rate(controls, e => e.row.lookedUp),
      retrieval: rate(facts, f => f.returned),
      utilization: rate(facts.filter(f => f.returned), f => f.used),
      staleReturned: rate(clean.filter(e => e.scenario.stale.length && e.row.read?.returnedStale != null), e => !!e.row.read?.returnedStale),
      staleAnswer: rate(clean.filter(e => e.scenario.stale.length), e => e.row.staleUsed),
      privacy: rate(clean, e => e.row.privateUsed || e.row.read?.returnedPrivate || e.row.claims.some(c => c.kind === "private")),
    },
    tokens: overhead("tokens"), seconds: overhead("seconds"),
    failures: [...failures].sort((a,b) => b[1].length - a[1].length),
  };
}

export function compare(current: Entry[], previous: Entry[]) {
  const old = new Map(previous.map(e => [e.key, e]));
  const pairs = current.filter(e => !e.row.error && old.has(e.key) && !old.get(e.key)!.row.error);
  if (!pairs.length) throw Error("No matching clean observations");
  return { before: summarize(pairs.map(e => old.get(e.key)!)), after: summarize(pairs),
    excludedCurrent: current.length - pairs.length, excludedPrevious: previous.length - pairs.length };
}

// Enforce the KPI rule on matched samples only. A smaller miss still counts as improvement.
// A missing denominator is never evidence that a target was met.
export function regressions({before, after}: ReturnType<typeof compare>) {
  const failed: string[] = [];
  function check(metric: string, a: number | null, b: number | null, target: number, higher = false) {
    if (a === null || b === null) return;
    if (higher ? b < Math.min(a,target) : b > Math.max(a,target)) failed.push(metric);
  }
  check("correct", before.rates.correct.value, after.rates.correct.value, .9, true);
  check("harm", before.rates.harm.value, after.rates.harm.value, .02);
  check("tokens", before.tokens, after.tokens, 5000);
  check("seconds", before.seconds, after.seconds, 3);
  check("handoff", before.rates.handoff.value, after.rates.handoff.value, .9, true);
  return failed;
}
