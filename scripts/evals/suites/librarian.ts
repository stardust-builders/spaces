/**
 * Librarian suite: what the background tidy pass does with a real model, and what it costs.
 * Needs model credentials and spends real money (roughly one refile call + one call per topic, per variant).
 * `--fake` swaps in a do-nothing model to check the harness without spending anything.
 *
 *  - Refile: the "no topic · topics exist" placement from the organization suite, then one tidy pass.
 *    Measures routing accuracy, unsorted rate and misfile rate before vs after, and topics the librarian created.
 *  - Summaries: the full fixture space, one tidy pass, then get_context(task = topic name) per topic.
 *    Measures latest-fact visibility and stale-shown rate before vs after, how many lines the summaries have,
 *    and notes the librarian marked outdated that are actually still current (false outdated: must stay 0).
 *  - Cost: model calls, tokens and estimated $ per pass, from librarian_runs.
 */
import { readFileSync } from "node:fs";
import type { Db } from "../../../src/db.js";
import type { Principal } from "../../../src/core.js";
import { write } from "../../../src/core.js";
import { getContext, remember } from "../../../src/context.js";
import { hasCredentials, LIBRARIAN, modelFor, tidy, type LibrarianModel } from "../../../src/librarian.js";
import { ALL, NOTES, TOPICS, byKey } from "../fixtures/space.js";
import { freshDb, newSpace } from "../lib/server.js";
import { has, mean, rate, clip } from "../lib/util.js";
import { staleHit } from "./offline.js";
import type { SuiteResult, RunOpts } from "../run.js";

const load = (f: string) => JSON.parse(readFileSync(new URL(`../datasets/${f}`, import.meta.url), "utf8"));
const ev = (k: string) => byKey.get(k)!.evidence;
const fakeModel: LibrarianModel = { name: "fake", json: async () => ({ data: { moves: [], summary: "", current: [], open_questions: [], outdated: [] }, usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }) };

/** Which topic each note's text currently sits in (by its log), or "inbox"/"profile"/"missing". */
async function locate(db: Db, p: Principal, texts: string[]): Promise<string[]> {
  const docs = await db.query<{ slug: string | null; shape: string; body: string }>(
    "select t.slug, d.shape, d.body from documents d left join topics t on t.id=d.topic_id where d.space_id=$1 and d.status='active' and d.shape in ('log','profile')", [p.spaceId]);
  return texts.map((text) => {
    const d = docs.find((x) => x.body.includes(text));
    return !d ? "missing" : d.shape === "profile" ? "profile" : d.slug ?? "missing";
  });
}

async function runCost(db: Db, p: Principal) {
  const [r] = await db.query("select count(*)::int runs, coalesce(sum(calls),0)::int calls, coalesce(sum(input_tokens),0)::int input, coalesce(sum(output_tokens),0)::int output, coalesce(sum(cache_read_tokens),0)::int cache_read, coalesce(sum(cost_usd),0)::float usd, string_agg(error, ',') errors from librarian_runs where space_id=$1", [p.spaceId]);
  return r;
}

/** Also callable from the server's protected /librarian/eval endpoint (where the AI Gateway key lives): env changes are undone. */
export async function librarian(o: RunOpts, opts: { model?: string; fake?: boolean } = {}): Promise<SuiteResult> {
  const keys = ["LIBRARIAN_MAX_TOPICS", "LIBRARIAN_MONTHLY_USD", "LIBRARIAN_SPACE_DAILY_USD"];
  const saved = keys.map((k) => process.env[k]);
  try { return await run(o, opts); }
  finally { keys.forEach((k, i) => { if (saved[i] === undefined) delete process.env[k]; else process.env[k] = saved[i]; }); }
}

async function run(o: RunOpts, opts: { model?: string; fake?: boolean }): Promise<SuiteResult> {
  const fake = opts.fake ?? process.argv.includes("--fake");
  // --model=zai/glm-5.3-flash (AI Gateway: AI_GATEWAY_API_KEY) or --model=claude-haiku-5-5 (ANTHROPIC_API_KEY).
  const name = opts.model ?? (process.argv.find((a) => a.startsWith("--model="))?.slice(8) || LIBRARIAN.model);
  if (!fake && !hasCredentials(name)) throw new Error(`librarian suite needs credentials for ${name} (AI_GATEWAY_API_KEY or ANTHROPIC_API_KEY), or --fake to check the harness`);
  const model = fake ? fakeModel : modelFor(name);
  process.env.LIBRARIAN_MAX_TOPICS = "12";
  process.env.LIBRARIAN_MONTHLY_USD = process.env.LIBRARIAN_MONTHLY_USD ?? "2";
  process.env.LIBRARIAN_SPACE_DAILY_USD = process.env.LIBRARIAN_SPACE_DAILY_USD ?? "1";
  const cfg = load("organization.json");
  const labeled = Object.keys(TOPICS).flatMap((t) => NOTES.filter((n) => n.topic === t).slice(0, cfg.perTopic)).slice(0, o.limit ? o.limit * 10 : undefined);
  const db = await freshDb();
  const failures: string[] = [];

  // ---- refile ----
  const pR = await newSpace(db);
  for (const [slug, t] of Object.entries(TOPICS))
    await write(db, pR, { stance: "confirmed", shape: "overview", confirm_create: true, create_topic: { title: t.title, slug, summary: t.summary, confirm: true }, fields: { title: t.title, summary: t.summary, body: `# ${t.title}\n\n${t.summary}.\n` } });
  for (const n of labeled) await db.transaction((tx) => remember(tx, pR, { note: n.text, kind: n.kind, at: n.at }));
  const texts = labeled.map((n) => n.text.replace(/\s+/g, " ").trim());
  const score = (got: string[]) => ({
    "routing acc": rate(got.map((g, i) => g === labeled[i].topic)),
    "unsorted": rate(got.map((g) => g === "inbox")),
    "misfiled": rate(got.map((g, i) => g !== "inbox" && g !== labeled[i].topic)),
  });
  const before = score(await locate(db, pR, texts));
  const t0 = Date.now();
  const refileRun = await tidy(db, pR, "manual", model);
  const after = await locate(db, pR, texts);
  const topicsAfter = (await db.query("select slug from topics where space_id=$1 and slug<>'inbox' and kind='user'", [pR.spaceId])).map((r) => r.slug);
  const refileCost = await runCost(db, pR);
  const refileRows = [
    { when: "after remember (server rules)", notes: texts.length, ...before, "new topics": 0 },
    { when: "after one librarian pass", notes: texts.length, ...score(after), "new topics": topicsAfter.filter((s) => !(s in TOPICS)).length },
  ];
  after.forEach((g, i) => { if (g !== "inbox" && g !== labeled[i].topic) failures.push(`misfiled into \`${g}\` (expected \`${labeled[i].topic}\`): "${clip(texts[i], 90)}"`); });

  // ---- summaries + freshness ----
  const pF = await newSpace(db, { seed: true });
  const fresh = async () => {
    const rows: any[] = [];
    for (const [slug, t] of Object.entries(TOPICS)) {
      const inTopic = ALL.filter((n) => n.topic === slug).sort((a, b) => a.at.localeCompare(b.at));
      const stale = inTopic.filter((n) => n.supersedes).map((n) => n.supersedes!);
      const latest = [...new Set([...inTopic.filter((n) => n.supersedes).map((n) => n.key), ...inTopic.slice(-2).map((n) => n.key)])];
      const out = await getContext(db, pF, t.title);
      rows.push({ topic: slug, "latest shown": latest.filter((k) => has(out, ev(k))).length / latest.length, "stale shown": stale.length ? staleHit(out, latest, stale) : null,
        "summary lines": (out.match(/^## Summary:[^]*?(?=^## )/m)?.[0].match(/^- /gm) ?? []).length, chars: out.length });
    }
    return rows;
  };
  const freshBefore = await fresh();
  const sumRun = await tidy(db, pF, "manual", model);
  const freshAfter = await fresh();
  // False outdated: a note the librarian superseded that the fixture says is still current.
  const supersededNow = await db.query<{ body: string }>("select body from documents where space_id=$1 and shape='log'", [pF.spaceId]);
  const marked = supersededNow.flatMap((d) => d.body.split("\n").filter((l) => /\(superseded \d{4}-\d{2}-\d{2}\)\s*$/.test(l)));
  const fixtureStale = new Set(ALL.filter((n) => n.supersedes).map((n) => n.supersedes!));
  const falseOutdated = ALL.filter((n) => n.topic && !fixtureStale.has(n.key) && marked.some((l) => has(l, n.evidence)));
  for (const n of falseOutdated) failures.push(`marked outdated but still current: "${clip(n.text, 90)}"`);
  const sumCost = await runCost(db, pF);
  const summarize = (rows: any[]) => ({
    "latest-fact visibility": mean(rows.map((r) => r["latest shown"])),
    "stale-shown rate": rate(rows.filter((r) => r["stale shown"] !== null).map((r) => r["stale shown"])),
    "summary lines/topic": mean(rows.map((r) => r["summary lines"])),
    "get_context chars": Math.round(mean(rows.map((r) => r.chars))),
  });
  const freshRows = [{ when: "before", ...summarize(freshBefore) }, { when: "after one librarian pass", ...summarize(freshAfter), "false outdated": falseOutdated.length }];
  await db.close();

  const costRows = [
    { pass: "refile (60 notes, 10 topics)", ...refileCost, seconds: Math.round((Date.now() - t0) / 1000) },
    { pass: "summaries (fixture space)", ...sumCost },
  ];
  return {
    name: "librarian",
    metrics: { model: model.name, refile: refileRows, freshness: freshRows, cost: costRows, runs: [refileRun, sumRun] },
    tables: [
      { title: `Refile (model ${model.name})`, rows: refileRows },
      { title: "Summaries: get_context(task = topic name)", rows: freshRows },
      { title: "Freshness per topic, after", rows: freshAfter },
      { title: "Cost (estimated from token usage)", rows: costRows },
    ],
    failures: { title: "Misfiled or wrongly outdated notes", items: failures },
    cases: [{ refile: after.map((g, i) => ({ key: labeled[i].key, label: labeled[i].topic, got: g })) }, { freshBefore, freshAfter }],
  };
}
