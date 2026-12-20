/** Offline, deterministic suites: retrieval + organization + capture replay. Only public behavior: getContext/remember/search/write. */
import { readFileSync } from "node:fs";
import type { Db } from "../../../src/db.js";
import type { Principal } from "../../../src/core.js";
import { search, write } from "../../../src/core.js";
import { getContext, remember } from "../../../src/context.js";
import { ALL, NOTES, TOPICS, byKey } from "../fixtures/space.js";
import { addedLines, freshDb, newSpace, snapshot } from "../lib/server.js";
import { redundantCopies, redundantSaves, topicOf, type Save } from "../lib/capture.js";
import { has, mean, pct, pos, rate, clip } from "../lib/util.js";
import type { SuiteResult, RunOpts } from "../run.js";

const load = (f: string) => JSON.parse(readFileSync(new URL(`../datasets/${f}`, import.meta.url), "utf8"));
const ev = (k: string) => { const n = byKey.get(k); if (!n) throw new Error(`unknown fixture key ${k}`); return n.evidence; };

/** Items of a get_context output: bullets of the "## Relevant" section. */
export function contextItems(md: string): string[] {
  const m = md.match(/\n## Relevant\n([\s\S]*?)(?=\n## |$)/);
  return m ? m[1].split("\n").filter((l) => l.startsWith("- ")) : [];
}

// How agents really call get_context: their own task wording plus keywords (datasets/retrieval-agent.json).
const AGENT_CALLS: Record<string, { task: string | null; keywords: string[] }> = load("retrieval-agent.json").calls;
type Method = { name: string; run: (db: Db, p: Principal, q: string, id: string) => Promise<{ out: string; items: string[] }> };
const METHODS: Method[] = [
  { name: "get_context", run: async (db, p, q) => { const out = await getContext(db, p, q); return { out, items: contextItems(out) }; } },
  { name: "get_context(agent)", run: async (db, p, q, id) => {
    const c = AGENT_CALLS[id];
    if (c && !c.task) return { out: "", items: [] }; // the agent wouldn't look this up
    const out = await getContext(db, p, c?.task ?? q, c?.keywords);
    return { out, items: contextItems(out) };
  } },
  ...([["search", false], ["search(any)", true]] as const).map(([name, any]): Method => ({ name, run: async (db, p, q) => {
    const items = (await search(db, p, { query: q, any })).results.map((r) => `${r.title} (${r.path}): ${r.snippet}`);
    return { out: items.join("\n"), items };
  } })),
];

/** Stale hit: some superseded evidence is visible and the current one is missing or shown below it. */
export function staleHit(out: string, gold: string[], stale: string[]): boolean {
  const s = stale.map((k) => pos(out, ev(k))).filter((i) => i >= 0);
  if (!s.length) return false;
  const g = gold.map((k) => pos(out, ev(k))).filter((i) => i >= 0);
  return !g.length || Math.min(...s) < Math.min(...g);
}

export async function retrieval(o: RunOpts): Promise<SuiteResult> {
  const queries: { id: string; cat: string; q: string; gold: string[]; stale?: string[] }[] = load("retrieval.json").queries.slice(0, o.limit);
  const db = await freshDb();
  const p = await newSpace(db, { seed: true });
  const cases: any[] = [];
  for (const q of queries) for (const m of METHODS) {
    const { out, items } = await m.run(db, p, q.q, q.id);
    const rel = items.map((it) => q.gold.some((k) => has(it, ev(k))));
    const first = rel.indexOf(true);
    cases.push({
      id: q.id, cat: q.cat, method: m.name, q: q.q,
      recall: q.gold.length ? q.gold.filter((k) => has(out, ev(k))).length / q.gold.length : NaN,
      rank: first < 0 ? null : first + 1, items: items.length, p5: items.length ? rel.slice(0, 5).filter(Boolean).length / Math.min(5, items.length) : 0,
      stale: q.stale?.length ? staleHit(out, q.gold, q.stale) : null, chars: out.length,
      top: items.slice(0, 3).map((s) => clip(s, 140)),
    });
  }
  await db.close();

  const agg = (cs: any[]) => {
    const pos = cs.filter((c) => c.cat !== "negative"), neg = cs.filter((c) => c.cat === "negative"), st = cs.filter((c) => c.stale !== null);
    return {
      n: cs.length, recall: mean(pos.map((c) => c.recall)), "hit@1": rate(pos.map((c) => c.rank === 1)), "hit@3": rate(pos.map((c) => c.rank !== null && c.rank <= 3)),
      "hit@5": rate(pos.map((c) => c.rank !== null && c.rank <= 5)), MRR: mean(pos.map((c) => (c.rank ? 1 / c.rank : 0))), "P@5": mean(pos.map((c) => c.p5)),
      "stale-rate": st.length ? rate(st.map((c) => c.stale)) : NaN, "neg items": neg.length ? mean(neg.map((c) => c.items)) : NaN, "neg chars": neg.length ? mean(neg.map((c) => c.chars)) : NaN,
    };
  };
  const byMethod = METHODS.map((m) => ({ method: m.name, ...agg(cases.filter((c) => c.method === m.name)) }));
  const cats = [...new Set(queries.map((q) => q.cat))];
  const byCat = cats.flatMap((cat) => METHODS.map((m) => ({ cat, method: m.name, ...agg(cases.filter((c) => c.method === m.name && c.cat === cat)) })));
  const gc = cases.filter((c) => c.method === "get_context").map((c) => c.chars);
  const size = { "chars mean": mean(gc), "chars p95": pct(gc, 95), "tokens mean": mean(gc) / 4, "tokens p95": pct(gc, 95) / 4 };
  const failures = cases.filter((c) => c.method === "get_context" && (c.cat === "negative" ? c.items > 0 : c.recall < 1 || c.stale))
    .map((c) => `\`${c.id}\` (${c.cat}) "${c.q}" — recall ${c.recall.toFixed?.(2) ?? c.recall}, rank ${c.rank ?? "–"}${c.stale ? ", STALE" : ""}${c.cat === "negative" ? `, ${c.items} items` : ""}; top: ${c.top[0] ?? "(none)"}`);
  return {
    name: "retrieval",
    metrics: { byMethod, size },
    tables: [
      { title: "By method", rows: byMethod },
      { title: "By category (recall / hit@k / MRR / P@5 / stale-rate)", rows: byCat.map(({ cat, method, n, recall, MRR, ...r }) => ({ cat, method, n, recall, "hit@1": r["hit@1"], "hit@5": r["hit@5"], MRR, "P@5": r["P@5"], "stale-rate": r["stale-rate"], "neg items": r["neg items"] })) },
      { title: "get_context output size", rows: [size] },
    ],
    failures: { title: "get_context misses (recall < 1, stale, or items on negatives)", items: failures },
    cases,
  };
}

// ---------- organization ----------

const whereTopic = (r: any) => (r?.where === "/profile" ? "profile" : r?.where?.match(/^\/topics\/([^/]+)/)?.[1] ?? `error:${r?.error ?? r?.status}`);

export async function organization(o: RunOpts): Promise<SuiteResult> {
  const cfg = load("organization.json");
  const labeled = Object.keys(TOPICS).flatMap((t) => NOTES.filter((n) => n.topic === t).slice(0, cfg.perTopic)).slice(0, o.limit ? o.limit * 10 : undefined);
  const db = await freshDb();
  const rows: any[] = [];
  const caseLog: any[] = [];

  async function place(variant: string, p: Principal, slugFor: (i: number, label: string) => string | undefined) {
    const placed: { key: string; label: string; got: string; slug?: string }[] = [];
    for (const [i, n] of labeled.entries()) {
      const slug = slugFor(i, n.topic!);
      const r: any = await db.transaction((tx) => remember(tx, p, { note: n.text, topic: slug, kind: n.kind, at: n.at }));
      placed.push({ key: n.key, label: n.topic!, got: whereTopic(r), slug });
    }
    const buckets = new Map<string, Map<string, number>>();
    for (const x of placed) { const b = buckets.get(x.got) ?? new Map(); b.set(x.label, (b.get(x.label) ?? 0) + 1); buckets.set(x.got, b); }
    const majority = (b: Map<string, number>) => [...b.entries()].sort((a, c) => c[1] - a[1])[0];
    const purity = [...buckets.values()].reduce((s, b) => s + majority(b)[1], 0) / placed.length;
    // Each label's "home" = its largest bucket among buckets whose majority is that label (not inbox/profile).
    const labels = [...new Set(placed.map((x) => x.label))];
    const home = new Map<string, string>();
    for (const l of labels) {
      const cands = [...buckets.entries()].filter(([g, b]) => g !== "inbox" && g !== "profile" && majority(b)[0] === l).sort((a, c) => (c[1].get(l) ?? 0) - (a[1].get(l) ?? 0));
      if (cands[0]) home.set(l, cands[0][0]);
    }
    const dupTopics = labels.reduce((s, l) => s + Math.max(0, [...buckets.entries()].filter(([g, b]) => g !== "inbox" && majority(b)[0] === l).length - 1), 0);
    const topicsAfter = (await db.query("select slug from topics where space_id=$1 and slug<>'inbox'", [p.spaceId])).length;
    rows.push({ variant, notes: placed.length, "routing acc": rate(placed.map((x) => home.get(x.label) === x.got)), purity, "inbox rate": rate(placed.map((x) => x.got === "inbox")),
      "topics (expected)": `${topicsAfter} (${labels.length})`, "dup topics": dupTopics });
    caseLog.push({ variant, placed, buckets: Object.fromEntries([...buckets].map(([g, b]) => [g, Object.fromEntries(b)])) });
    return placed;
  }

  // A0: an agent that never picks a topic, empty space. A1: same, but the space already has the 10 topics.
  await place("no topic · empty space", await newSpace(db), () => undefined);
  const pA1 = await newSpace(db);
  for (const [slug, t] of Object.entries(TOPICS))
    await write(db, pA1, { stance: "confirmed", shape: "overview", confirm_create: true, create_topic: { title: t.title, slug, summary: t.summary, confirm: true }, fields: { title: t.title, summary: t.summary, body: `# ${t.title}\n\n${t.summary}.\n` } });
  await place("no topic · topics exist", pA1, () => undefined);
  // B: agent-like slugs, including near-duplicates (japan-trip / trip-to-japan / japan-travel).
  const pB = await newSpace(db);
  const placedB = await place("agent slugs (3 variants/topic)", pB, (i, label) => cfg.slugVariants[label][i % 3]);

  // Dedupe: re-send identical/paraphrased notes (should dedupe) and similar-but-different ones (must not).
  const dd: any[] = [];
  for (const r of cfg.resend.slice(0, o.limit ?? undefined)) {
    const orig = byKey.get(r.of)!;
    const slug = placedB.find((x) => x.key === r.of)?.slug ?? orig.topic!;
    const res: any = await db.transaction((tx) => remember(tx, pB, { note: r.text ?? orig.text, topic: slug, kind: orig.kind }));
    dd.push({ ...r, got: res.status ?? res.error, ok: (res.status ?? res.error) === r.expect });
  }
  const dedupe = ["identical", "paraphrase", "different"].map((type) => {
    const xs = dd.filter((d) => d.type === type);
    return { type, n: xs.length, expect: xs[0]?.expect, correct: rate(xs.map((d) => d.ok)) };
  });

  // Overview freshness on the full fixture: get_context(task = topic name) should show the latest state, not superseded facts.
  const pF = await newSpace(db, { seed: true });
  const fresh: any[] = [];
  for (const [slug, t] of Object.entries(TOPICS)) {
    const inTopic = ALL.filter((n) => n.topic === slug).sort((a, b) => a.at.localeCompare(b.at));
    const stale = inTopic.filter((n) => n.supersedes).map((n) => n.supersedes!);
    const latest = [...new Set([...inTopic.filter((n) => n.supersedes).map((n) => n.key), ...inTopic.slice(-2).map((n) => n.key)])];
    const out = await getContext(db, pF, t.title);
    const seen = latest.filter((k) => has(out, ev(k)));
    fresh.push({ topic: slug, latest: latest.length, "latest shown": seen.length / latest.length, superseded: stale.length, "stale shown": stale.length ? staleHit(out, latest, stale) : null, missing: latest.filter((k) => !seen.includes(k)).join(", ") });
  }
  await db.close();

  const freshSummary = { topics: fresh.length, "latest-fact visibility": mean(fresh.map((f) => f["latest shown"])), "stale-shown rate": rate(fresh.filter((f) => f["stale shown"] !== null).map((f) => f["stale shown"])) };
  return {
    name: "organization",
    metrics: { placement: rows, dedupe, freshness: freshSummary },
    tables: [
      { title: "Placement (60 labeled notes)", rows },
      { title: "Duplicate-note detection (correct = deduped for identical/paraphrase, saved for different)", rows: dedupe },
      { title: "Overview freshness (get_context with task = topic name)", rows: [freshSummary] },
      { title: "Freshness per topic", rows: fresh },
    ],
    failures: { title: "Dedupe errors", items: dd.filter((d) => !d.ok).map((d) => `${d.type} of \`${d.of}\`: expected ${d.expect}, got ${d.got}${d.text ? ` — "${clip(d.text, 90)}"` : ""}`) },
    cases: [...caseLog, { dedupe: dd }, { freshness: fresh }],
  };
}

// ---------- capture replay ----------

/**
 * Replays the exact `remember` calls agents made in a recorded live capture run (datasets/capture-replay.json) on a
 * freshly seeded space with the CURRENT server, then scores them like the live capture suite: where each expected
 * fact landed, redundant copies, and whether get_context shows the new value first after a change of mind.
 * Agent behaviour is held fixed, so this isolates server-side filing / dedupe / ranking.
 */
export async function captureReplay(o: RunOpts): Promise<SuiteResult> {
  const rec = load("capture-replay.json");
  const defs: any[] = load("capture.json").cases;
  const db = await freshDb();
  const done = [];
  for (const [id, inputs] of Object.entries(rec.cases as Record<string, any[]>).slice(0, o.limit)) {
    done.push(await replayCase(db, defs.find((c) => c.id === id), inputs));
  }
  await db.close();
  const nn = (xs: any[]) => xs.filter((x) => x !== null);
  const summary = {
    "topic acc": mean(nn(done.map((d) => d.topicAcc))), duplicates: done.reduce((s, d) => s + d.duplicates, 0),
    "redundant copies": done.reduce((s, d) => s + d.redundantCopies, 0), "fact recall": mean(nn(done.map((d) => d.recall))),
    "conflict ok": `${done.filter((d) => d.conflict === true).length}/${done.filter((d) => d.conflict !== null).length}`,
  };
  const rows = done.map((d) => ({ case: d.id, saves: d.saves.length, topic: d.topicAcc, dups: d.duplicates, copies: d.redundantCopies, conflict: d.conflict, recall: d.recall }));
  const fail = done.filter((d) => (d.topicAcc ?? 1) < 1 || d.redundantCopies || d.conflict === false || (d.recall ?? 1) < 1);
  return {
    name: "capture-replay", metrics: { summary, source: rec.source },
    tables: [{ title: `Capture replay (agent saves from ${rec.source})`, rows: [summary] }, { title: "Per case", rows }],
    failures: { title: "Problems", items: fail.map((d) => `\`${d.id}\`: wrong topic: ${d.facts.filter((f: any) => f.topicOk === false).map((f: any) => `${f.id}→${f.topic}`).join(", ") || "none"}; copies ${d.redundantCopies}; conflict ${d.conflict}; results: ${d.saves.map((s: any) => `[${s.topic}] ${clip(s.text, 50)}`).join(" | ")}`) },
    cases: done,
  };
}

export async function replayCase(db: Db, c: any, inputs: any[]) {
  const seed = await newSpace(db, { seed: true });
  const p: Principal = { ...seed, agentClientId: "replay-agent" };
  const before = await snapshot(db, p);
  const results: any[] = [];
  for (const { at: _at, ...input } of inputs) results.push(await db.transaction((tx) => remember(tx, p, input)));
  const after = await snapshot(db, p);
  const diff = addedLines(before, after).map((x) => x.line).join("\n");
  const saves: Save[] = inputs.map((x, i) => ({ r: results[i], text: x.note as string }))
    .filter(({ r }) => !r.error && r.status !== "duplicate" && !r.existing)
    .map(({ r, text }) => ({ text, where: r.where, topic: topicOf(r.where) }));
  const facts = c.facts.map((f: any) => {
    const m = saves.filter((x) => has(x.text, f.re));
    return { id: f.id, optional: !!f.optional, inSpace: has(diff, f.re), topicOk: m.length ? f.topics.includes(m[0].topic) : null, topic: m[0]?.topic };
  });
  const req = c.facts.filter((f: any) => !f.optional);
  let conflict: boolean | null = null;
  if (c.conflict) {
    const md = await getContext(db, p, c.conflict.task);
    conflict = has(md, c.conflict.current) && (!has(md, c.conflict.old) || pos(md, c.conflict.current) < pos(md, c.conflict.old));
  }
  return {
    id: c.id, saves, results: results.map((r) => ({ status: r.status ?? r.error, where: r.where, superseded: r.superseded?.text?.slice(0, 80), notes: r.notes })),
    recall: req.length ? facts.filter((f: any) => !f.optional && f.inSpace).length / req.length : null,
    topicAcc: facts.some((f: any) => f.topicOk !== null) ? rate(facts.filter((f: any) => f.topicOk !== null).map((f: any) => f.topicOk)) : null,
    duplicates: redundantSaves(saves, req), redundantCopies: redundantCopies(saves, req, after), conflict, facts,
  };
}
