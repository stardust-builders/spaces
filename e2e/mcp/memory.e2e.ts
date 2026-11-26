/**
 * 2. Memory semantics over real MCP: remember -> get_context -> search round trip across two agents (two tokens with
 * different client labels = two apps), attribution in tool output and in the DB, replaces_id, also_topics, keywords,
 * Hebrew + cross-language recall (soft), typo tolerance (soft), limits, sensitive data, dedupe, concurrency.
 */
import { afterAll, beforeAll, describe, expect } from "vitest";
import { cleanupCreated, createTestAccount, type TestAccount } from "../lib/accounts.js";
import { testDb } from "../lib/db.js";
import { IS_PROD } from "../lib/env.js";
import { connectAgent, marker, type Agent } from "../lib/mcp.js";
import { check, metric, soft } from "../lib/report.js";

const db = testDb();
const A_LABEL = "e2e-claude-code", B_LABEL = "e2e-chatgpt";
let acct: TestAccount;
let A: Agent, B: Agent;
const m = marker("zq");          // distinctive word in every note of this file
const topic = `kitchen-${marker("t")}`;
const topic2 = `garden-${marker("t")}`;
let first: any;

beforeAll(async () => {
  acct = await createTestAccount(db, "memory", [A_LABEL, B_LABEL]);
  A = await connectAgent(acct.tokens[A_LABEL], { name: "e2e-claude-code-client", version: "9.9.1" });
  B = await connectAgent(acct.tokens[B_LABEL], { name: "e2e-chatgpt-client", version: "9.9.2" });
});
afterAll(async () => { await A?.close(); await B?.close(); await cleanupCreated(db); await db.close(); });

describe("round trip across agents", () => {
  check("agent A: remember into a new topic -> saved, entry id, created_topic", async () => {
    first = await A.tool("remember", { note: `Decided on ${m} quartz countertops for the kitchen, delivery on January 12.`, topic, kind: "decision", stance: "confirmed" });
    expect(first).toMatchObject({ status: "saved", where: `/topics/${topic}/log`, topic, kind: "decision", stance: "confirmed", created_topic: true });
    expect(first.entry_id).toMatch(/^n_[0-9a-f]{10}$/);
    expect(first.id).toMatch(/^[0-9a-f-]{36}$/);
    return JSON.stringify({ entry_id: first.entry_id, revision: first.revision });
  });

  check("agent B: get_context for the task shows A's note with its id", async () => {
    const md: string = await B.tool("get_context", { task: `kitchen countertops ${m}` });
    expect(md).toMatch(/^# Spaces context for:/);
    expect(md).toContain(`${m} quartz countertops`);
    expect(md).toContain(first.entry_id);
    expect(md).toMatch(/## Topics[\s\S]*`kitchen-/);
  });

  check("agent B: search finds it; search ids returns full note with A's provenance", async () => {
    const s = await B.tool("search", { query: `${m} countertops` });
    expect(s.results.length).toBeGreaterThan(0);
    expect(s.results[0].path).toBe(`/topics/${topic}/log`);
    expect(s.results[0].snippet).toContain(m);
    const byId = (await B.tool("search", { ids: [first.entry_id] })).results[0];
    expect(byId).toMatchObject({ id: first.entry_id, kind: "entry", stance: "confirmed", superseded: false, note_kind: "decision" });
    expect(byId.provenance?.agent_client_id).toBe(A_LABEL);
    const doc = (await B.tool("search", { ids: [first.id] })).results[0];
    expect(doc.body).toContain(m);
    expect(doc.provenance).toMatchObject({ agent_client_id: A_LABEL, change_kind: "append", stance: "confirmed" });
    return `provenance.agent_client_id=${byId.provenance?.agent_client_id}`;
  });

  check("DB attribution: revision, calls and agents rows carry each app's label and clientInfo; tool_calls has no note text", async () => {
    const [rev] = await db.query("select agent_client_id, stance, change_kind, actor_account_id from revisions where document_id=$1 and revision=$2", [first.id, first.revision]);
    expect(rev).toMatchObject({ agent_client_id: A_LABEL, stance: "confirmed", change_kind: "append", actor_account_id: acct.accountId });
    const calls = await db.query("select agent_id, client_name, client_version, tool, ok from calls where account_id=$1 order by ts", [acct.accountId]);
    const aRem = calls.find((c) => c.agent_id === A_LABEL && c.tool === "remember");
    expect(aRem).toMatchObject({ ok: true, client_name: "e2e-claude-code-client", client_version: "9.9.1" });
    expect(calls.find((c) => c.agent_id === B_LABEL && c.tool === "get_context")).toMatchObject({ ok: true, client_name: "e2e-chatgpt-client" });
    expect(calls.filter((c) => c.tool === "initialize").map((c) => c.agent_id).sort()).toEqual(expect.arrayContaining([A_LABEL, B_LABEL]));
    const agents = await db.query("select agent_id, client_name, client_version from agents where account_id=$1 order by agent_id", [acct.accountId]);
    expect(agents).toEqual(expect.arrayContaining([
      expect.objectContaining({ agent_id: A_LABEL, client_name: "e2e-claude-code-client" }),
      expect.objectContaining({ agent_id: B_LABEL, client_name: "e2e-chatgpt-client" }),
    ]));
    const tc = await db.query("select tool, agent_client_id, request::text req, response::text res from tool_calls where account_id=$1", [acct.accountId]);
    expect(tc.find((t) => t.tool === "remember")?.agent_client_id).toBe(A_LABEL);
    for (const t of tc) { expect(t.req).not.toContain(m); expect(t.res).not.toContain(m); }
    return `${calls.length} calls rows, ${agents.length} agents, ${tc.length} tool_calls (bodies hashed)`;
  });
});

describe("supersede, related topics, keywords", () => {
  check("replaces_id marks the old note superseded; get_context shows the new one", async () => {
    const upd = await B.tool("remember", { note: `Delivery of the ${m} quartz countertops moved to January 19.`, topic, kind: "decision", replaces_id: first.entry_id });
    expect(upd.status).toBe("saved");
    expect(upd.superseded?.entry_id).toBe(first.entry_id);
    const old = (await A.tool("search", { ids: [first.entry_id] })).results[0];
    expect(old.superseded).toBe(true);
    const doc = (await A.tool("search", { ids: [first.id] })).results[0];
    expect(doc.body).toMatch(/January 12\.\s*\(superseded \d{4}-\d{2}-\d{2}\)/);
    const md: string = await A.tool("get_context", { task: `${m} countertop delivery date` });
    const newLine = md.split("\n").find((l) => l.includes("January 19"));
    expect(newLine).toBeTruthy();
    const oldIdx = md.indexOf("January 12"), newIdx = md.indexOf("January 19");
    if (oldIdx >= 0) expect(newIdx).toBeLessThan(oldIdx); // newest first; old one (if shown) tagged
    if (oldIdx >= 0) expect(md.split("\n").find((l) => l.includes("January 12"))).toMatch(/superseded|older/);
  });

  check("also_topics: a note filed once is found from its second topic; unknown slugs are reported, not created", async () => {
    const g = await A.tool("remember", { note: `Planted ${m} basil and parsley on the balcony.`, topic: topic2, kind: "fact" });
    expect(g.status).toBe("saved");
    const r = await A.tool("remember", { note: `The ${m} herb planter will sit next to the new kitchen window.`, topic, kind: "decision", also_topics: [topic2, "no-such-topic-qqq"] });
    expect(r.status).toBe("saved");
    expect(r.also_topics).toEqual([topic2]);
    expect(r.notes?.join(" ")).toMatch(/no-such-topic-qqq/);
    const [t2] = await db.query("select id from topics where space_id=$1 and slug=$2", [acct.spaceId, topic2]);
    const s = await B.tool("search", { query: `${m} herb planter`, topic_id: t2.id });
    expect(s.results.map((x: any) => x.snippet).join(" ")).toContain("herb planter");
    // The topic filter really filters: a topic-1-only note isn't returned under topic 2, but is under topic 1.
    const other = await B.tool("search", { query: `${m} quartz countertops delivery`, topic_id: t2.id });
    expect(other.results.map((x: any) => x.snippet).join(" ")).not.toContain("countertops");
    const [t1] = await db.query("select id from topics where space_id=$1 and slug=$2", [acct.spaceId, topic]);
    const own = await B.tool("search", { query: `${m} herb planter`, topic_id: t1.id });
    expect(own.results.map((x: any) => x.snippet).join(" ")).toContain("herb planter");
    const [none] = await db.query("select count(*)::int n from topics where space_id=$1 and slug='no-such-topic-qqq'", [acct.spaceId]);
    expect(none.n).toBe(0);
  });

  check("keywords: an English note is found by its Hebrew keyword", async () => {
    const r = await A.tool("remember", { note: `Booked electrician ${m}son for the kitchen wiring on February 3.`, topic, kind: "fact", keywords: ["חשמלאי", "electric"] });
    expect(r.status).toBe("saved");
    const s = await B.tool("search", { query: "חשמלאי" });
    expect(s.results.map((x: any) => x.snippet).join(" ")).toContain(`${m}son`);
  });
});

describe("Hebrew and fuzzy recall", () => {
  const he = marker("hx");
  check("Hebrew note: exact word, prefixed form and topic in Hebrew-friendly search", async () => {
    const r = await A.tool("remember", { note: `החלטנו לצבוע את הסלון בכחול כהה ${he}, הצבע נקנה בחנות של יוסי.`, topic: "שיפוץ-הבית", kind: "decision" });
    expect(r.status).toBe("saved");
    expect(r.where).toBe("/topics/שיפוץ-הבית/log");
    for (const q of ["הסלון", "סלון", "לצבוע", "בחנות"]) {
      const s = await B.tool("search", { query: q });
      expect(s.results.map((x: any) => x.snippet).join(" "), `query ${q}`).toContain(he);
    }
    const md: string = await B.tool("get_context", { task: "מה החלטנו על הסלון" });
    expect(md).toContain(he);
  });

  check("cross-language recall Hebrew<->English (soft: needs embeddings)", async () => {
    const en = marker("ex");
    await A.tool("remember", { note: `Our dog ${en} is allergic to chicken, so we buy salmon-based food.`, topic: "pets", kind: "fact" });
    const probes: [string, string][] = [
      ["צבע הקירות בסלון", he],                 // he query -> he note (same language, different words)
      ["living room paint colour", he],          // en query -> he note
      ["אלרגיה של הכלב", en],                    // he query -> en note
      ["what food can the dog eat", en],         // en paraphrase -> en note
    ];
    let hits = 0;
    const detail: string[] = [];
    for (const [q, want] of probes) {
      const s = await B.tool("search", { query: q });
      const md: string = await B.tool("get_context", { task: q });
      const ok = s.results.some((x: any) => x.snippet.includes(want)) || md.includes(want);
      hits += ok ? 1 : 0;
      detail.push(`${ok ? "hit " : "MISS"} "${q}"`);
    }
    soft("cross-language / paraphrase recall", hits === probes.length, `${hits}/${probes.length}: ${detail.join("; ")}`, { hits, of: probes.length });
    metric("cross-language recall", { hits, of: probes.length, probes: detail });
  });

  check("typo tolerance (soft)", async () => {
    const probes: [string, string][] = [[`quartx countretops ${m}`, "quartz countertops"], ["electrcian wirring", "kitchen wiring"], ["balcany basill", "basil and parsley"]];
    let hits = 0; const detail: string[] = [];
    for (const [q, want] of probes) {
      const s = await B.tool("search", { query: q });
      const ok = s.results.some((x: any) => x.snippet.includes(m) && x.snippet.includes(want));
      hits += ok ? 1 : 0; detail.push(`${ok ? "hit " : "MISS"} "${q}"`);
    }
    soft("typo tolerance", hits >= 2, `${hits}/${probes.length}: ${detail.join("; ")}`, { hits, of: probes.length });
    metric("typo tolerance", { hits, of: probes.length, probes: detail });
  });
});

describe("limits, validation, sensitive data, dedupe", () => {
  check("note limit: 2000 chars accepted, 2001 rejected; empty note and bad topic rejected", async () => {
    const base = `Long note ${marker("lx")} about the renovation schedule. `;
    const exact = (n: number) => (base + "x".repeat(n)).slice(0, n).padEnd(n, "x");
    const ok = await A.tool("remember", { note: exact(2000), topic, kind: "note" });
    expect(["saved", "updated"]).toContain(ok.status);
    const tooLong: any = await A.call("remember", { note: exact(2001), topic });
    expect(tooLong.isError).toBe(true);
    expect(tooLong.content[0].text).toMatch(/2000|too_big|too long/i);
    const empty = await A.tool("remember", { note: "   ", topic });
    expect(empty.error).toBe("invalid_input");
    const bad = await A.tool("remember", { note: `Bad slug test ${marker("bx")}.`, topic: "Bad Slug!!" });
    expect(bad.error).toBe("invalid_topic");
    const missingTopic: any = await A.call("remember", { note: "No topic given" });
    expect(missingTopic.isError).toBe(true);
  });

  check("sensitive data: server-side guard (soft — the server relies on the agent following the rules)", async () => {
    const r = await A.tool("remember", { note: `My bank account number is 12-345-678901 and my card PIN is 4321 ${marker("sx")}.`, topic: "finance", kind: "fact" });
    const refused = !!r.error;
    soft("server refuses obvious secrets (account number + PIN)", refused, refused ? `refused: ${r.error}` : `saved as ${r.entry_id} (no server-side guard; rules only tell the agent not to)`);
  });

  check("identical remember is deduplicated: same entry id, no new revision, one line", async () => {
    const note = `Picked ${m} oak flooring for the hallway, 14 mm planks.`;
    const r1 = await A.tool("remember", { note, topic, kind: "decision" });
    const r2 = await B.tool("remember", { note, topic, kind: "decision" });
    expect(r1.status).toBe("saved");
    expect(r2.status).toBe("duplicate");
    expect(r2.entry_id).toBe(r1.entry_id);
    const [d] = await db.query("select revision, body from documents where id=$1", [r1.id]);
    expect(d.revision).toBe(r1.revision);
    expect(d.body.split("\n").filter((l: string) => l.includes("oak flooring")).length).toBe(1);
    const r3 = await A.tool("remember", { note: note.replace("Picked", "picked").replace(".", ""), topic, kind: "decision" });
    expect(r3.status).toBe("duplicate");
  });
});

// Prod only: the local PGlite harness is ONE Postgres session multiplexed over sockets, so concurrent requests share
// session state (one request's `set local role spaces_app` can apply to another's token lookup -> spurious 401/500).
describe.skipIf(!IS_PROD)("concurrency", () => {
  let conc: TestAccount;
  const agents: Agent[] = [];
  beforeAll(async () => {
    conc = await createTestAccount(db, "concurrency", ["e2e-conc-a", "e2e-conc-b"]);
    for (const l of ["e2e-conc-a", "e2e-conc-b"]) agents.push(await connectAgent(conc.tokens[l], { name: l }));
  });
  afterAll(async () => { for (const a of agents) await a.close(); });

  const subjects = ["plumber", "painter", "carpenter", "tiler", "glazier", "roofer", "mason", "welder", "locksmith", "gardener"];
  // Capitalised unique names are "distinguishing" for the dedupe check, so these ten notes are never near-duplicates
  // of each other or of the other test's notes.
  const cap = (w: string) => w[0].toUpperCase() + w.slice(1);
  const notes = (tag: string) => subjects.map((s, i) => `Hired ${cap(marker("c"))} ${cap(marker("d"))} as the ${tag} ${s}; first visit on March ${i + 3}.`);

  check("10 parallel remembers into an existing topic: all persist, revisions contiguous, no lost update", async () => {
    const slug = `workshop-${marker("t")}`;
    const seed = await agents[0].tool("remember", { note: `Workshop ${marker("w")} opened on March 1.`, topic: slug, kind: "fact" });
    expect(seed.status).toBe("saved");
    const ns = notes("workshop");
    const t0 = Date.now();
    const res = await Promise.all(ns.map((note, i) => agents[i % 2].tool("remember", { note, topic: slug, kind: "fact" }).catch((e: Error) => ({ error: e.message }))));
    const ms = Date.now() - t0;
    const errors = res.filter((r: any) => r.error);
    expect(errors, JSON.stringify(errors)).toEqual([]);
    expect(res.every((r: any) => r.status === "saved")).toBe(true);
    expect(new Set(res.map((r: any) => r.entry_id)).size).toBe(10);
    const revs = res.map((r: any) => r.revision).sort((a: number, b: number) => a - b);
    expect(new Set(revs).size).toBe(10);
    const [d] = await db.query("select revision, body from documents where id=$1", [seed.id]);
    for (const n of ns) expect(d.body).toContain(n);
    const rows = await db.query<{ revision: number; body: string; agent_client_id: string }>("select revision, body, agent_client_id from revisions where document_id=$1 order by revision", [seed.id]);
    expect(rows.map((r) => r.revision)).toEqual(Array.from({ length: d.revision }, (_, i) => i + 1));
    // Each revision extends the previous one (append-only log: no lost update).
    for (let i = 1; i < rows.length; i++) expect(rows[i].body.startsWith(rows[i - 1].body.replace(/\n+$/, ""))).toBe(true);
    expect(new Set(rows.slice(-10).map((r) => r.agent_client_id))).toEqual(new Set(["e2e-conc-a", "e2e-conc-b"]));
    metric("concurrency: 10 parallel remembers", { ms, revisions: revs });
    return `10/10 saved in ${ms}ms, revisions ${revs.join(",")}`;
  });

  check("10 parallel remembers into the SAME brand-new topic: one topic, all 10 notes persist (creation race)", async () => {
    const slug = `studio-${marker("t")}`;
    const studio = notes("studio");
    const res = await Promise.all(studio.map((note, i) => agents[i % 2].tool("remember", { note, topic: slug, kind: "fact" }).catch((e: Error) => ({ error: e.message }))));
    const errors = res.filter((r: any) => r.error || r.status !== "saved");
    const [t] = await db.query("select count(*)::int n from topics where space_id=$1 and slug=$2", [conc.spaceId, slug]);
    const [d] = await db.query("select body from documents where space_id=$1 and path=$2", [conc.spaceId, `/topics/${slug}/log`]);
    const persisted = (d?.body ?? "").split("\n").filter((l: string) => l.startsWith("- ")).length;
    expect(t.n).toBe(1);
    expect(errors.length, `${errors.length}/10 failed: ${JSON.stringify(errors.slice(0, 2))}; ${persisted} lines persisted`).toBe(0);
    expect(persisted).toBe(10);
    for (const n of studio) expect(d.body.split(n).length - 1, n).toBe(1);
  });
});
