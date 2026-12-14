import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { scoped, type Db } from "../src/db.js";
import type { Principal } from "../src/core.js";
import { ensureInbox, getContext, remember } from "../src/context.js";
import { retrieve } from "../src/retrieval.js";
import { afterRemember, costUsd, gatewayModel, LIBRARIAN, LibrarianError, librarianConfig, PROFILE_SYSTEM, PRUNE_SYSTEM, REFILE_SYSTEM, REVIEW_SYSTEM, sweep, tidy, type LibrarianModel, type Usage } from "../src/librarian.js";
import { freshDb, newPrincipal } from "./helpers.js";

const dbs: Db[] = [];
afterAll(async () => { for (const d of dbs) await d.close(); });
const ENV = { ...process.env };
beforeEach(() => { process.env.LIBRARIAN_MONTHLY_USD = "5"; process.env.LIBRARIAN_SPACE_DAILY_USD = "1"; });
afterEach(() => { process.env = { ...ENV }; });

type Note = { id: string; date: string; text: string };
const parseNotes = (user: string): Note[] =>
  [...user.matchAll(/^\[(n_[0-9a-f]{10})\] (\S+) · \w+ — (.*)$/gm)].map((m) => ({ id: m[1], date: m[2], text: m[3] }));

/** Scripted model: `refile` and `summary` turn the notes it was shown into a reply; usage is fixed per call. */
function fakeModel(o: { prune?: (n: Note[], user: string) => any; refile?: (n: Note[]) => any; summary?: (n: Note[], user: string) => any; review?: (user: string) => any; profile?: (user: string) => any; usage?: Usage } = {}) {
  const calls: { kind: string; user: string }[] = [];
  const usage = o.usage ?? { input: 2000, output: 300, cacheRead: 0, cacheWrite: 0 };
  const model: LibrarianModel = {
    name: "claude-haiku-5-5",
    async json(system, user) {
      const kind = system === PRUNE_SYSTEM ? "prune" : system === REFILE_SYSTEM ? "refile" : system === REVIEW_SYSTEM ? "review" : system === PROFILE_SYSTEM ? "profile" : "summary";
      calls.push({ kind, user });
      const notes = parseNotes(user);
      const data = kind === "prune" ? (o.prune?.(notes, user) ?? { drop: [] })
        : kind === "refile" ? (o.refile?.(notes) ?? { moves: [] })
        : kind === "review" ? (o.review?.(user) ?? { merges: [], done: [] })
        : kind === "profile" ? (o.profile?.(user) ?? { core: [], outdated: [] })
        : (o.summary?.(notes, user) ?? { summary: "", current: [], open_questions: [], outdated: [] });
      return { data, usage };
    },
  };
  return { model, calls };
}

async function setup() {
  const db = await freshDb(); dbs.push(db);
  const p = await newPrincipal(db, "claude");
  const as = <T>(fn: (tx: Db) => Promise<T>) => scoped(db, p, fn);
  return { db, p, as };
}

const save = (db: Db, p: Principal, note: string, topic?: string, at?: string) =>
  scoped(db, p, (tx) => remember(tx, p, { note, topic, at, stance: "confirmed" }));

async function unsorted(db: Db, p: Principal, notes: string[]) {
  await scoped(db, p, (tx) => ensureInbox(tx, p));
  for (const n of notes) expect(((await save(db, p, n, "inbox")) as any).where).toBe("/topics/inbox/log");
}

const topicNotes = async (db: Db, p: Principal, slug: string) => scoped(db, p, (tx) => tx.query(
  "select l.body from topics t join documents l on l.topic_id=t.id and l.shape='log' where t.space_id=$1 and t.slug=$2", [p.spaceId, slug]))
  .then((r) => (r[0]?.body as string | undefined) ?? "");

describe("librarian", () => {
  it("bounds a 47-entry log and gives priority to its latest entries", async () => {
    const { db, p, as } = await setup();
    await save(db, p, "First interview scheduled.", "job-search");
    const body = Array.from({ length: 47 }, (_, i) =>
      `- 2026-12-01 · confirmed · fact — Interview ${i + 1}: ${"preparation details ".repeat(22)}`).join("\n");
    await as((tx) => tx.query("update documents set body=$2, revision=revision+1 where space_id=$1 and path='/topics/job-search/log'", [p.spaceId, body]));
    expect(body.length).toBeGreaterThan(22_000);
    const { model, calls } = fakeModel({ summary: (notes, user) => {
      if (user.length > LIBRARIAN.summaryChars) throw new LibrarianError("max_tokens");
      return { current: [{ text: "Latest interview details reviewed.", sources: [notes[0].id] }] };
    } });
    expect(await tidy(db, p, "manual", model)).toMatchObject({ summarized: 1 });
    const call = calls.find((c) => c.kind === "summary");
    expect(call?.user).toContain("Interview 47:");
    expect(call?.user).not.toContain("Interview 1:");
  });

  it.each(["max_tokens", "TimeoutError"])("records a partial run after %s and summarizes later topics", async (failure) => {
    const { db, p, as } = await setup();
    await save(db, p, "Chose matte quartz.", "kitchen");
    await save(db, p, "Signed the cabinet contract.", "kitchen");
    await save(db, p, "Had a screening interview.", "job-search");
    await save(db, p, "Completed the skills assessment.", "job-search");
    await as((tx) => tx.query("update topics set updated_at=now()+interval '1 day' where slug='job-search'"));
    const { model, calls } = fakeModel({ summary: (notes, user) => {
      if (user.includes("(job-search)")) {
        if (failure === "TimeoutError") throw new DOMException("Timed out", failure);
        throw Object.assign(new LibrarianError(failure), { usage: { input: 100, output: 16000, cacheRead: 0, cacheWrite: 0 } });
      }
      return { current: [{ text: "Chose matte quartz.", sources: [notes[0].id] }] };
    } });
    expect(await tidy(db, p, "manual", model)).toMatchObject({ summarized: 1, reason: `partial (summary:${failure})` });
    expect(calls.filter((c) => c.kind === "summary").map((c) => c.user.split("\n")[0]))
      .toEqual(["Topic: Job search (job-search)", "Topic: Kitchen (kitchen)"]);
    const [run] = await as((tx) => tx.query("select status, error, output_tokens from librarian_runs"));
    expect(run).toMatchObject({ status: "ok", error: `partial (summary:${failure})` });
    if (failure === "max_tokens") expect(run.output_tokens).toBeGreaterThan(16000);
  });

  it("is off unless switched on and credentials exist; LIBRARIAN=off beats the admin page", async () => {
    const { db, p } = await setup();
    for (const k of ["LIBRARIAN", "ANTHROPIC_API_KEY", "AI_GATEWAY_API_KEY", "VERCEL_OIDC_TOKEN", "VERCEL", "LIBRARIAN_MODEL"]) delete process.env[k];
    expect(await afterRemember(db, p)).toEqual({ ran: false, reason: "off" });
    process.env.LIBRARIAN = "on"; // default model goes through AI Gateway, which has no credentials here
    expect(await afterRemember(db, p)).toEqual({ ran: false, reason: "off" });
    process.env.AI_GATEWAY_API_KEY = "test";
    expect(await afterRemember(db, p)).toMatchObject({ reason: "not_enough_new_notes" });
    await db.query("insert into librarian_settings (id, enabled) values (1, false)");
    expect(await afterRemember(db, p)).toEqual({ ran: false, reason: "off" });
    await db.query("update librarian_settings set enabled=true");
    process.env.LIBRARIAN = "off";
    expect(await afterRemember(db, p)).toEqual({ ran: false, reason: "off" });
  });

  it("never runs on user notes with a direct Anthropic model, which skips the gateway's zero-retention check", async () => {
    const { db, p } = await setup();
    for (const k of ["LIBRARIAN", "ANTHROPIC_API_KEY", "AI_GATEWAY_API_KEY", "VERCEL_OIDC_TOKEN", "VERCEL", "LIBRARIAN_MODEL"]) delete process.env[k];
    try {
      Object.assign(process.env, { LIBRARIAN: "on", ANTHROPIC_API_KEY: "test", LIBRARIAN_MODEL: "claude-haiku-5-5" });
      expect(await afterRemember(db, p)).toEqual({ ran: false, reason: "off" });
      expect(await sweep(db)).toEqual({ spaces: 0, results: [] });
    } finally {
      for (const k of ["LIBRARIAN", "ANTHROPIC_API_KEY", "LIBRARIAN_MODEL"]) delete process.env[k];
    }
  });

  it("takes caps and model from the admin settings row, falling back to env", async () => {
    const { db } = await setup();
    process.env.LIBRARIAN_MONTHLY_USD = "7";
    let cfg = await librarianConfig(db);
    expect(cfg).toMatchObject({ model: "zai/glm-5.3-flash", monthlyUsd: 7, source: { monthlyUsd: "env", model: "env" } });
    await db.query("insert into librarian_settings (id, enabled, model, monthly_usd, space_daily_usd, space_monthly_usd, min_notes) values (1, true, 'deepseek/deepseek-v4-flash', 3, 0.2, 1.5, 4)");
    cfg = await librarianConfig(db);
    expect(cfg).toMatchObject({ enabled: true, model: "deepseek/deepseek-v4-flash", monthlyUsd: 3, spaceDailyUsd: 0.2, spaceMonthlyUsd: 1.5, minNotes: 4,
      source: { enabled: "admin", model: "admin", monthlyUsd: "admin" } });
  });

  it("calls AI Gateway with zero-data-retention routing and books the reported cost", async () => {
    const { db, p, as } = await setup();
    process.env.AI_GATEWAY_API_KEY = "gw-test-key";
    await save(db, p, "Chose quartz countertops.", "kitchen-renovation");
    await save(db, p, "Cabinets on March 3.", "kitchen-renovation");
    const sent: any[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (url: any, init: any) => {
      sent.push({ url: String(url), headers: init.headers, body: JSON.parse(init.body) });
      const ids = [...init.body.matchAll(/\[(n_[0-9a-f]{10})\]/g)].map((m: any) => m[1]);
      const content = JSON.stringify({ summary: "Kitchen.", current: [{ text: "Quartz counters.", sources: [ids[0]] }], open_questions: [], outdated: [] });
      return new Response(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: "```json\n" + content + "\n```" } }],
        usage: { prompt_tokens: 1200, completion_tokens: 80, prompt_tokens_details: { cached_tokens: 200 }, cost: 0.00042 } }), { status: 200 });
    }) as any;
    try {
      const r = await tidy(db, p, "manual", gatewayModel("zai/glm-5.3-flash"));
      expect(r).toMatchObject({ ran: true, summarized: 1 });
      expect(r.costUsd).toBeCloseTo(0.00084, 6); // prune + summary
    } finally { globalThis.fetch = realFetch; }
    expect(sent[0].url).toBe("https://ai-gateway.vercel.sh/v1/chat/completions");
    expect(sent[0].headers.authorization).toBe("Bearer gw-test-key");
    expect(sent[0].body).toMatchObject({ model: "zai/glm-5.3-flash", max_tokens: LIBRARIAN.gatewayOutputTokens, response_format: { type: "json_schema" },
      providerOptions: { gateway: { zeroDataRetention: true, disallowPromptTraining: true } } });
    const [run] = await as((tx) => tx.query("select input_tokens, cache_read_tokens, output_tokens, cost_usd::float cost, cost_reported from librarian_runs"));
    expect(run).toEqual({ input_tokens: 2000, cache_read_tokens: 400, output_tokens: 160, cost: 0.00084, cost_reported: true });
  });

  it("reports a gateway error by status only", async () => {
    const { db, p, as } = await setup();
    process.env.AI_GATEWAY_API_KEY = "gw-test-key";
    await save(db, p, "Chose quartz countertops.", "kitchen-renovation");
    await save(db, p, "Cabinets on March 3.", "kitchen-renovation");
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () => new Response("No providers with zero data retention for: Cabinets on March 3", { status: 400 })) as any;
    try { expect(await tidy(db, p, "manual", gatewayModel("zai/glm-5.3-flash"))).toMatchObject({ reason: "gateway_400" }); }
    finally { globalThis.fetch = realFetch; }
    const [run] = await as((tx) => tx.query("select status, error from librarian_runs"));
    expect(run).toEqual({ status: "error", error: "gateway_400" });
  });

  it("stops at the per-space monthly cap", async () => {
    const { db, p, as } = await setup();
    process.env.LIBRARIAN_SPACE_MONTHLY_USD = "0.3";
    await as((tx) => tx.query("insert into librarian_runs (account_id, space_id, trigger, status, cost_usd, started_at) values ($1,$2,'manual','ok',0.3, date_trunc('month', now()))",
      [p.accountId, p.spaceId]));
    await save(db, p, "Chose quartz countertops.", "kitchen-renovation");
    const { model, calls } = fakeModel();
    expect(await tidy(db, p, "manual", model)).toMatchObject({ ran: false, reason: "space_monthly_budget" });
    expect(calls).toHaveLength(0);
  });

  it("waits for enough new notes before an activity run, and runs a sweep on any new note", async () => {
    const { db, p } = await setup();
    process.env.LIBRARIAN_MIN_NOTES = "3";
    await save(db, p, "Chose quartz countertops from Caesarstone.", "kitchen-renovation");
    const { model, calls } = fakeModel();
    expect(await tidy(db, p, "activity", model)).toMatchObject({ ran: false, reason: "not_enough_new_notes" });
    expect(calls).toHaveLength(0);
    expect(await tidy(db, p, "sweep", model)).toMatchObject({ ran: true });
    // Nothing new since that run: the next sweep does nothing and costs nothing.
    expect(await tidy(db, p, "sweep", model)).toMatchObject({ ran: false, reason: "nothing_new" });
  });

  it("prunes notes that aren't memory, keeps history, and reviews old notes only on a manual run", async () => {
    const { db, p, as } = await setup();
    await save(db, p, "Decided to launch the beta with 20 users.", "launch");
    await save(db, p, "Merged PR #22 and deployed commit 3fa3012; the runner needs a reinstall.", "launch");
    await save(db, p, "Launch email drafted in full; next step is review.", "launch");
    // A superseded activity note (activity notes are off in this test process, so write the line directly).
    await as((tx) => tx.query("update documents d set body = body || $1 from topics t where t.id=d.topic_id and t.slug='launch' and d.shape='log'",
      ["- 2026-12-10 · proposed · activity — Drafting the launch email, first half done. (superseded 2026-12-11)\n"]));
    const { model, calls } = fakeModel({ prune: (notes) => ({ drop: notes.filter((n) => /Merged PR/.test(n.text)).map((n) => ({ id: n.id, reason: "changelog" })) }) });
    const r = await tidy(db, p, "manual", model);
    expect(r.pruned).toBe(2); // the changelog note, and the superseded activity note without a model call
    const pruneCalls = calls.filter((c) => c.kind === "prune");
    expect(pruneCalls).toHaveLength(1);
    expect(pruneCalls[0].user).not.toContain("Drafting the launch email");
    const log = await topicNotes(db, p, "launch");
    expect(log).toContain("Decided to launch the beta");
    expect(log).toContain("Launch email drafted in full");
    expect(log).not.toContain("Merged PR");
    expect(log).not.toContain("Drafting the launch email");
    const [rev] = await as((tx) => tx.query("select r.body, r.agent_client_id from revisions r join documents d on d.id=r.document_id where r.change_kind='prune'"));
    expect(rev.agent_client_id).toBe("librarian");
    const [before] = await as((tx) => tx.query("select body from revisions where change_kind<>'prune' and body like '%Merged PR%' limit 1"));
    expect(before).toBeTruthy(); // history keeps the removed line

    // An old note is not re-reviewed on an automatic run: only notes dated on or after the watermark are.
    await save(db, p, "Prefers launch emails under 120 words.", "launch", "2026-01-05");
    const again = fakeModel();
    await tidy(db, p, "sweep", again.model);
    for (const c of again.calls.filter((c) => c.kind === "prune")) expect(c.user).not.toContain("under 120 words");
  });

  it("does not save placeholder or test text", async () => {
    const { db, p } = await setup();
    for (const note of ["placeholder", "Test", "testing...", "TODO"]) expect(await save(db, p, note, "launch")).toMatchObject({ status: "skipped" });
    expect(await save(db, p, "Test drive of the Model Y is on May 4.", "car")).toMatchObject({ status: "saved" });
  });

  it("files unsorted notes into existing topics, and opens a new topic only when 3+ notes agree", async () => {
    const { db, p } = await setup();
    await save(db, p, "Chose quartz countertops from Caesarstone.", "kitchen-renovation");
    await unsorted(db, p, [
      "Cabinet installer booked for March 3.",
      "Tomatoes go in the south bed this year.",
      "Drip irrigation timer set to 6am.",
      "Bought mulch for the vegetable beds.",
      "Dentist appointment moved to April 2.",
    ]);
    const { model, calls } = fakeModel({
      refile: (notes) => ({ moves: notes.map((n) => ({
        id: n.id,
        topic: /cabinet/i.test(n.text) ? "kitchen-renovation" : /tomato|irrigation|mulch/i.test(n.text) ? "garden" : /dentist/i.test(n.text) ? "health" : "",
        new_topic_title: /tomato|irrigation|mulch/i.test(n.text) ? "Garden" : /dentist/i.test(n.text) ? "Health" : "",
      })) }),
    });
    const r = await tidy(db, p, "manual", model);
    expect(r).toMatchObject({ ran: true, refiled: 4, topicsCreated: 1 });
    expect(calls.filter((c) => c.kind !== "prune")[0].kind).toBe("refile");
    expect(await topicNotes(db, p, "kitchen-renovation")).toContain("Cabinet installer booked");
    const garden = await topicNotes(db, p, "garden");
    for (const s of ["Tomatoes", "Drip irrigation", "mulch"]) expect(garden).toContain(s);
    // One vote isn't enough for a new topic: the dentist note stays unsorted.
    expect(await topicNotes(db, p, "health")).toBe("");
    const inbox = await topicNotes(db, p, "inbox");
    expect(inbox).toContain("Dentist appointment");
    expect(inbox).not.toContain("Cabinet installer");
  });

  it("writes a cited summary, keeps only lines whose sources exist, and sets the topic's one-liner", async () => {
    const { db, p, as } = await setup();
    await save(db, p, "Chose quartz countertops from Caesarstone.", "kitchen-renovation", "2026-11-01");
    await save(db, p, "Cabinet installer booked for March 3.", "kitchen-renovation", "2026-11-02");
    const { model } = fakeModel({
      summary: (notes) => ({
        summary: "Kitchen renovation: quartz counters chosen, cabinets in March.",
        current: [
          { text: "Quartz countertops from Caesarstone.", sources: [notes.find((n) => /quartz/i.test(n.text))!.id] },
          { text: "Cabinets go in on March 3.", sources: [notes.find((n) => /Cabinet/.test(n.text))!.id, "n_0000000000"] },
          { text: "Invented fact with no real source.", sources: ["n_ffffffffff"] },
        ],
        open_questions: [],
        outdated: [],
      }),
    });
    expect(await tidy(db, p, "manual", model)).toMatchObject({ ran: true, summarized: 1 });
    const [o] = await as((tx) => tx.query(
      "select d.body, d.metadata, t.summary from documents d join topics t on t.id=d.topic_id where t.slug='kitchen-renovation' and d.shape='overview'"));
    expect(o.body).toMatch(/## Current state\n\n- Quartz countertops from Caesarstone\. \(n_[0-9a-f]{10}\)\n- Cabinets go in on March 3\. \(n_[0-9a-f]{10}\)/);
    expect(o.body).not.toContain("Invented fact");
    expect(o.body).not.toContain("n_0000000000");
    expect(o.summary).toBe("Kitchen renovation: quartz counters chosen, cabinets in March.");
    expect(o.metadata.librarian.cited).toHaveLength(2);
    const [rev] = await as((tx) => tx.query("select agent_client_id, change_kind, stance from revisions r join documents d on d.id=r.document_id where d.shape='overview' order by r.revision desc limit 1"));
    expect(rev).toEqual({ agent_client_id: "librarian", change_kind: "summarize", stance: "proposed" });

    // get_context shows the summary first, labeled, when the task is about the topic.
    const ctx = await as((tx) => getContext(tx, p, "kitchen renovation plans"));
    expect(ctx).toContain("## Summary: Kitchen renovation");
    expect(ctx.indexOf("Quartz countertops from Caesarstone.")).toBeLessThan(ctx.indexOf("## Relevant"));

    // Unchanged topic: the next run sends nothing to the model.
    const again = fakeModel();
    await save(db, p, "Unrelated: prefers window seats.", "profile");
    await tidy(db, p, "manual", again.model);
    expect(again.calls.filter((c) => c.kind === "summary")).toHaveLength(0);
  });

  it("marks a note outdated only when a newer note in the same topic replaces it", async () => {
    const { db, p } = await setup();
    await save(db, p, "Countertop delivery on January 12.", "kitchen-renovation", "2026-11-01");
    await save(db, p, "Backsplash tiles are white subway tiles.", "kitchen-renovation", "2026-11-02");
    await save(db, p, "Countertop delivery pushed to January 19.", "kitchen-renovation", "2026-11-05");
    const { model } = fakeModel({
      summary: (notes) => {
        const old = notes.find((n) => /January 12/.test(n.text))!, by = notes.find((n) => /January 19/.test(n.text))!;
        const tiles = notes.find((n) => /tiles/.test(n.text))!;
        return {
          summary: "Kitchen renovation.",
          current: [{ text: "Countertops arrive January 19.", sources: [by.id] }, { text: "Old date January 12.", sources: [old.id] }],
          open_questions: [],
          // The second pair is backwards (newer note "replaced" by an older one) and must be ignored.
          outdated: [{ id: old.id, replaced_by: by.id }, { id: by.id, replaced_by: tiles.id }],
        };
      },
    });
    expect(await tidy(db, p, "manual", model)).toMatchObject({ superseded: 1 });
    const log = await topicNotes(db, p, "kitchen-renovation");
    expect(log).toMatch(/January 12\.[^\n]*\(superseded \d{4}-\d{2}-\d{2}\)/);
    expect(log).not.toMatch(/January 19\.[^\n]*superseded/);
    const [o] = await scoped(db, p, (tx) => tx.query("select body from documents where shape='overview'"));
    expect(o.body).toContain("Countertops arrive January 19.");
    expect(o.body).not.toContain("Old date January 12."); // its only source is now outdated
  });

  it("books every call's cost and stops at the monthly cap", async () => {
    const { db, p, as } = await setup();
    const usage = { input: 1_000_000, output: 0, cacheRead: 0, cacheWrite: 0 }; // $0.10 on Haiku 5.5
    expect(costUsd("claude-haiku-5-5", usage)).toBeCloseTo(0.1);
    process.env.LIBRARIAN_MONTHLY_USD = "0.15";
    await save(db, p, "Chose quartz countertops.", "kitchen-renovation");
    await save(db, p, "Cabinets on March 3.", "kitchen-renovation");
    await save(db, p, "Tomatoes in the south bed.", "garden");
    await save(db, p, "Drip timer at 6am.", "garden");
    const { model, calls } = fakeModel({ usage, summary: (n) => ({ summary: "s", current: [{ text: "x", sources: [n[0].id] }], open_questions: [], outdated: [] }) });
    const r = await tidy(db, p, "manual", model);
    expect(calls).toHaveLength(2); // the third call would start over the cap
    expect(r.costUsd).toBeCloseTo(0.2);
    const [run] = await as((tx) => tx.query("select status, calls, input_tokens, cost_usd::float cost, error from librarian_runs"));
    expect(run).toMatchObject({ status: "ok", calls: 2, input_tokens: 2_000_000, error: "monthly_budget" }); // stopping at a cap is not a failure
    expect(run.cost).toBeCloseTo(0.2);
    await save(db, p, "One more note.", "garden");
    expect(await tidy(db, p, "manual", model)).toMatchObject({ ran: false, reason: "monthly_budget" });
  });

  it("stops at the per-space daily cap", async () => {
    const { db, p } = await setup();
    process.env.LIBRARIAN_SPACE_DAILY_USD = "0.05";
    await save(db, p, "Chose quartz countertops.", "kitchen-renovation");
    await save(db, p, "Cabinets on March 3.", "kitchen-renovation");
    const { model } = fakeModel({ usage: { input: 1_000_000, output: 0, cacheRead: 0, cacheWrite: 0 } });
    expect(await tidy(db, p, "manual", model)).toMatchObject({ ran: true });
    await save(db, p, "Tiles chosen.", "kitchen-renovation");
    expect(await tidy(db, p, "manual", model)).toMatchObject({ ran: false, reason: "space_daily_budget" });
  });

  it("records errors by class only, never note text", async () => {
    const { db, p, as } = await setup();
    await save(db, p, "Secret-ish project codename Bluebird.", "work");
    await save(db, p, "Bluebird launch on May 1.", "work");
    const model: LibrarianModel = { name: "claude-haiku-5-5", json: async () => { throw new TypeError("Bluebird leaked into a message"); } };
    expect(await tidy(db, p, "manual", model)).toMatchObject({ ran: true, reason: "TypeError" });
    const [run] = await as((tx) => tx.query("select status, error from librarian_runs"));
    expect(run).toEqual({ status: "error", error: "TypeError" });
  });

  it("sweeps every space with new notes", async () => {
    const { db, p } = await setup();
    const q = await newPrincipal(db, "chatgpt");
    await save(db, p, "Chose quartz countertops.", "kitchen-renovation");
    await save(db, q, "Tomatoes in the south bed.", "garden");
    const { model } = fakeModel();
    const r = await sweep(db, { model });
    expect(r.spaces).toBe(2);
    expect(r.results.every((x) => x.ran)).toBe(true);
  });
});

describe("notes about more than one topic", () => {
  it("saves once, links to existing related topics, and is found from each", async () => {
    const { db, p, as } = await setup();
    await save(db, p, "Interview loop at Acme on Dec 2.", "job-search");
    await save(db, p, "Dana's birthday dinner on Dec 2.", "family");
    const r: any = await as((tx) => remember(tx, p, { note: "Moved Dana's birthday dinner to Dec 3 because of the Acme interview.", topic: "family",
      also_topics: ["job-search", "no-such-topic", "family"], stance: "confirmed" }));
    expect(r).toMatchObject({ topic: "family", also_topics: ["job-search"] }); // "updated": it also supersedes the Dec 2 dinner note
    expect(r.notes.join(" ")).toContain("no-such-topic");
    expect(await topicNotes(db, p, "family")).toContain("(also: job-search)");
    expect(await topicNotes(db, p, "job-search")).not.toContain("Moved Dana");
    // Same id whether or not the line names related topics.
    const [{ id: jobId }] = await as((tx) => tx.query("select id from topics where slug='job-search'"));
    const hits = await as((tx) => retrieve(tx, p, "birthday dinner moved", { topicId: jobId, minCoverage: 0 }));
    const hit = hits.find((h) => /Moved Dana/.test(h.text))!;
    expect(hit).toBeTruthy();
    expect(hit.text).not.toContain("also:");
    expect(hit.entry_id).toBe(r.entry_id);
    // get_context for the related topic shows it too.
    const ctx = await as((tx) => getContext(tx, p, "job search"));
    expect(ctx).toContain("Moved Dana's birthday dinner");
  });

  it("feeds related notes into the related topic's summary", async () => {
    const { db, p } = await setup();
    await save(db, p, "Interview loop at Acme on Dec 2.", "job-search");
    await save(db, p, "Sent portfolio to Acme.", "job-search");
    await save(db, p, "Dana's birthday dinner on Dec 2.", "family");
    await as2(db, p, (tx) => remember(tx, p, { note: "Took Dec 2 off for the Acme interview.", topic: "family", also_topics: ["job-search"], stance: "confirmed" }));
    const { model, calls } = fakeModel();
    await tidy(db, p, "manual", model);
    const job = calls.find((c) => c.kind === "summary" && c.user.includes("(job-search)"))!;
    expect(job.user).toMatch(/· from topic family — Took Dec 2 off/);
  });
});

const as2 = <T>(db: Db, p: Principal, fn: (tx: Db) => Promise<T>) => scoped(db, p, fn);

describe("topic review", () => {
  it("merges a duplicate topic: notes move, related tags follow, old slug keeps working", async () => {
    const { db, p, as } = await setup();
    await save(db, p, "Flights to Tokyo booked for April 3.", "japan-trip");
    await save(db, p, "Ryokan in Kyoto for April 6-8.", "kyoto-plans");
    await save(db, p, "Kyoto day trip to Nara.", "kyoto-plans");
    await save(db, p, "Took April 3-12 off work.", "job", undefined);
    await as((tx) => remember(tx, p, { note: "Asked manager for leave during the Japan trip.", topic: "job", also_topics: ["kyoto-plans"], stance: "confirmed" }));
    const { model, calls } = fakeModel({ review: () => ({ merges: [{ from: "kyoto-plans", into: "japan-trip" }], done: [] }) });
    const r = await tidy(db, p, "manual", model);
    expect(r).toMatchObject({ ran: true, merged: 1 });
    expect(calls.map((c) => c.kind)).toContain("review");
    const japan = await topicNotes(db, p, "japan-trip");
    for (const s of ["Flights to Tokyo", "Ryokan in Kyoto", "Nara"]) expect(japan).toContain(s);
    expect(await topicNotes(db, p, "kyoto-plans")).not.toContain("Ryokan");
    expect(await topicNotes(db, p, "job")).toContain("(also: japan-trip)");
    const [old] = await as((tx) => tx.query("select status, merged_into is not null merged from topics where slug='kyoto-plans'"));
    expect(old).toEqual({ status: "archived", merged: true });
    const saved: any = await save(db, p, "Bought a JR pass.", "kyoto-plans");
    expect(saved.topic).toBe("japan-trip");
    // A week has not passed: no second review (and no review call) on the next run.
    await save(db, p, "Packed the rail pass.", "japan-trip");
    const again = fakeModel();
    await tidy(db, p, "manual", again.model);
    expect(again.calls.map((c) => c.kind)).not.toContain("review");
  });

  it("ignores merges of unknown or identical topics, archives only empty topics, and marks done only quiet ones", async () => {
    const { db, p, as } = await setup();
    await save(db, p, "Kitchen tiles chosen.", "kitchen", "2026-01-01");
    await save(db, p, "Car serviced.", "car");
    await as((tx) => tx.query("insert into topics (account_id, space_id, slug, title, created_at) values ($1,$2,'empty-one','Empty one', now() - interval '30 days')", [p.accountId, p.spaceId]));
    const { model } = fakeModel({ review: () => ({ merges: [{ from: "kitchen", into: "kitchen" }, { from: "nope", into: "car" }], done: ["kitchen", "car"] }) });
    const r = await tidy(db, p, "manual", model);
    expect(r).toMatchObject({ merged: 0, archived: 1, finished: 1 });
    const rows = await as((tx) => tx.query("select slug, status from topics where kind='user' and slug<>'inbox' order by slug"));
    expect(rows).toEqual([{ slug: "car", status: "active" }, { slug: "empty-one", status: "archived" }, { slug: "kitchen", status: "done" }]);
  });
});

describe("core profile", () => {
  it("rebuilds a short cited core that get_context loads instead of the whole profile, and marks replaced preferences", async () => {
    const { db, p, as } = await setup();
    const prefs = ["Prefers short answers with the key point first.", "Works in Hebrew and English.", "Aisle seat on flights.",
      "Vegetarian.", "Uses TypeScript at work.", "Likes long-form essays on weekends.", "Allergic to nothing notable."];
    for (const [i, n] of prefs.entries()) await as((tx) => remember(tx, p, { note: n, topic: "profile", kind: "preference", at: `2026-01-0${i + 1}`, stance: "confirmed" }));
    await as((tx) => remember(tx, p, { note: "Window seat on flights now, not aisle.", topic: "profile", kind: "preference", at: "2026-02-01", stance: "confirmed" }));
    const { model } = fakeModel({ profile: (user) => {
      const id = (t: string) => user.match(new RegExp(`\\[(n_[0-9a-f]{10})\\][^\\n]*${t}`))![1];
      return { core: [{ text: "Short answers, key point first.", sources: [id("short answers")] }, { text: "Hebrew and English.", sources: [id("Hebrew")] },
        { text: "Invented line.", sources: ["n_ffffffffff"] }], outdated: [{ id: id("Aisle seat"), replaced_by: id("Window seat") }] };
    } });
    expect(await tidy(db, p, "manual", model)).toMatchObject({ profileRebuilt: true });
    const ctx = await as((tx) => getContext(tx, p, "plan a weekend in Berlin"));
    const profile = ctx.slice(ctx.indexOf("## Profile"), ctx.indexOf("## ", ctx.indexOf("## Profile") + 3));
    expect(profile).toContain("Short answers, key point first.");
    expect(profile).not.toContain("Invented line");
    expect(profile).not.toContain("TypeScript");
    const [d] = await as((tx) => tx.query("select body from documents where shape='profile'"));
    expect(d.body).toMatch(/Aisle seat on flights\.[^\n]*\(superseded/);
    // A profile line that matches the task still reaches get_context through retrieval.
    const travel = await as((tx) => getContext(tx, p, "book flights and pick a seat"));
    expect(travel).toContain("Window seat on flights");
  });
});
