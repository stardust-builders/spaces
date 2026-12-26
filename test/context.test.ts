import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Db } from "../src/db.js";
import * as core from "../src/core.js";
import { getContext, profileEssentials, remember } from "../src/context.js";
import { resetEmbedder } from "../src/embed.js";
import { ensureIndex } from "../src/retrieval.js";
import { scoped } from "../src/scope.js";
import { freshDb, newPrincipal } from "./helpers.js";

let db: Db;
let p: core.Principal;
let topicId: string;
const saveCue = "If the user shares durable context, save it with remember.";

beforeAll(async () => {
  db = await freshDb();
  p = await newPrincipal(db, "claude-code");
  const r: any = await core.write(db, p, { stance: "confirmed", shape: "overview",
    create_topic: { title: "Kitchen renovation", slug: "kitchen-renovation", summary: "Renovating the kitchen in the Tel Aviv apartment", confirm: true },
    fields: { title: "Kitchen renovation", body: "# Kitchen renovation\n\n## Current state\n\nGetting quotes for countertops.\n" } });
  topicId = r.topic_id;
  const b: any = await core.bootstrap(db, p);
  const prof: any = await core.read(db, p, { id: b.profile.id });
  await core.write(db, p, { id: prof.id, expected_revision: prof.revision, stance: "confirmed", replace_section: { heading: "Preferences", body: "- Concise answers in English." } });
});

describe("get_context", () => {
  it("full overview: profile essentials, topic map, compact", async () => {
    const md = await getContext(db, p);
    expect(md).toContain("Concise answers in English.");
    expect(md).not.toContain("## Constraints"); // empty sections dropped
    expect(md).toContain("- `kitchen-renovation` — Renovating the kitchen");
    expect(md.endsWith(saveCue)).toBe(true);
    expect(md.length).toBeLessThan(6100);
  });
  it("task: relevant snippets via any-word search, relevant skills", async () => {
    const md = await getContext(db, p, "help me compare countertops quotes");
    expect(md).toMatch(/## Relevant[\s\S]*Kitchen renovation[\s\S]*countertops/);
    expect(md.endsWith(saveCue)).toBe(true);
    const md2 = await getContext(db, p, "how should I maintain context placement");
    expect(md2).toMatch(/## Skills[\s\S]*maintaining-context/);
  });
  it("includes the save cue once when no notes match", async () => {
    const md = await getContext(db, p, "quasars and neutrinos");
    expect(md).toContain("**Coverage:** no matching notes.");
    expect(md.split(saveCue)).toHaveLength(2);
  });
  it("lists each matching section document once in Relevant", async () => {
    const principal = await newPrincipal(db, "context-sections");
    const doc: any = await core.write(db, principal, { stance: "confirmed", shape: "inbox",
      fields: { title: "Equipment", body: "# Equipment\n\n## Storage\n\nCalipers are in the drawer.\n\n## Maintenance\n\nCalipers need monthly calibration." } });
    const context = await getContext(db, principal, "calipers");
    const relevant = context.split("\n## Relevant\n")[1].split("\n## ")[0];
    expect(relevant.match(new RegExp(doc.id, "g"))).toHaveLength(1);
    expect(context.endsWith(saveCue)).toBe(true);
  });
  it("shows only one bullet for an artifact with dated sections", async () => {
    const principal = await newPrincipal(db, "context-dated-artifact");
    const doc = await core.write(db, principal, { stance: "confirmed", shape: "artifact", slug: "equipment",
      create_topic: { title: "Workshop", slug: "workshop", confirm: true },
      fields: { title: "Equipment", body: "# Equipment\n\n### 2026-01-01 · confirmed\nCalipers are in the drawer.\n\n### 2026-01-02 · confirmed\nCalipers need monthly calibration." } });
    const context = await getContext(db, principal, "calipers");
    const relevant = context.split("\n## Relevant\n")[1].split("\n## ")[0];
    expect(relevant.match(new RegExp(doc.id!, "g"))).toHaveLength(1);
  });
  it("profileEssentials drops empty headings", () => {
    expect(profileEssentials("# P\n\n## A\n\n## B\n- x\n")).toBe("**B**\n- x");
  });
});

describe("get_context: one call is enough", () => {
  let q: core.Principal;
  const save = (note: string, topic: string, at: string) => db.transaction((tx) => remember(tx, q, { note, topic, kind: "fact", stance: "confirmed", at }));
  beforeAll(async () => {
    q = await newPrincipal(db, "context-one-call");
    await save("Dana lives in Tel Aviv with her partner Yoav and their son Ari.", "family", "2025-12-01");
    await save("Yoav has celiac disease, so restaurants must have gluten-free options.", "family", "2026-01-14");
    await save("Yoav's birthday is July 14.", "family", "2026-06-20");
    for (const [i, n] of ["Split launch moved to 2026-10-06 after the compliance review.", "Split goes with Stripe for payouts.",
      "Dana reports to Michal Ben-David (VP Product).", "The Split beta converted 18% of users in week one.", "Board meeting on 2026-11-20 covers Split."].entries())
      await save(n, "kesef-work", `2026-0${i + 1}-10`);
    for (let i = 0; i < 6; i++) await save(`Hike number ${i + 1} to Ein Kerem with Ari, picnic by the spring.`, "weekend-plans", `2026-0${i + 1}-03`);
  });

  it("finds notes about the person a role word refers to", async () => {
    const md = await getContext(db, q, "restaurant for dinner with my partner", ["restaurant", "dinner", "partner", "food"]);
    expect(md).toContain("celiac");
  });
  it("lists every current note in the topic the task is about, then says what it covered", async () => {
    const md = await getContext(db, q, "Split launch status update", ["Split", "launch"]);
    for (const s of ["Michal Ben-David", "18% of users", "Board meeting", "Stripe"]) expect(md).toContain(s);
    expect(md).toMatch(/\*\*Coverage:\*\* the profile, every current note in `kesef-work`/);
  });
  it("fits a large topic in the task budget and reports partial coverage", async () => {
    const principal = await newPrincipal(db, "context-budget");
    const terms = ["baking", "candles", "drawing", "embroidery", "flutes", "gardening", "hiking",
      "instruments", "jewelry", "kayaks", "lanterns", "maps", "needles", "origami", "painting",
      "quilts", "rowing", "sketches", "tennis", "umbrellas", "violas", "watercolor", "yoga", "zippers"];
    const { where } = await remember(db, principal, {
      note: "The Meridian launch deadline is December 19.", topic: "meridian-launch", kind: "decision", at: "2026-11-18",
    }) as { where: string };
    const log = await core.read(db, principal, { id: where }) as { id: string; revision: number };
    for (const [i, term] of terms.entries()) {
      await core.write(db, principal, { id: log.id, expected_revision: log.revision + i, stance: "confirmed",
        append: { at: "2026-11-17", body: `${term} inventory from a Meridian planning discussion. ${term.repeat(36)}` } });
    }
    const md = await getContext(db, principal, "Meridian launch deadline");
    expect(md.length).toBeLessThanOrEqual(6000);
    expect(md).toMatch(/Meridian launch deadline is December 19.*id `n_[a-f0-9]{10}`/);
    expect(md).toMatch(/\*\*Coverage:\*\*.*of 25 notes in `meridian-launch`/);
    expect(md.endsWith(saveCue)).toBe(true);
  });

  it("returns the requested deadline at the end of a long entry and labels the excerpt", async () => {
    const principal = await newPrincipal(db, "context-excerpt");
    await remember(db, principal, { topic: "meridian-launch", kind: "fact", stance: "confirmed",
      note: "Meridian launch briefing. " + "Background details were recorded for the team. ".repeat(10) + "The actual deadline is December 19." });
    const md = await getContext(db, principal, "Meridian launch deadline");
    expect(md).toContain("The actual deadline is December 19.");
    expect(md).toContain("Some notes are excerpted");
    expect(md).not.toContain("every current note");
  });

  it("labels a capped topic scan even when the extra notes never enter the pack", async () => {
    const principal = await newPrincipal(db, "context-older-history");
    const saved = await remember(db, principal, { topic: "studio", note: "Studio booking policy." });
    const entries = Array.from({ length: 204 }, (_, i) => `- 2026-11-18 · confirmed · fact — Studio record ${i}.\n`);
    await db.query("update documents set body=body || $1, revision=revision+1 where id=$2", [entries.join(""), saved.id]);
    const md = await getContext(db, principal, "Studio");
    expect(md).toContain("older notes exist");
    expect(md).not.toMatch(/of 200 notes|every current note/);
  });

  it("a distinctive name is enough even when the rest of the request is generic", async () => {
    const md = await getContext(db, q, "Outline my board presentation deck on Split", ["Split", "deck", "directors"]);
    expect(md).toContain("Split launch moved");
  });
  it("a generic word in a topic name ('plans') doesn't pull that topic in", async () => {
    const md = await getContext(db, q, "kitchen renovation housewarming plans");
    expect(md).not.toContain("Ein Kerem");
    expect(md).not.toContain("every current note in `weekend-plans`");
  });
});

describe("remember", () => {
  const logBody = async (slug: string) => (await db.query("select d.body from documents d join topics t on t.id=d.topic_id where t.slug=$1 and d.shape='log'", [slug]))[0]?.body ?? "";
  it("explicit topic slug: appends a dated proposed line with provenance, no expected_revision", async () => {
    const r: any = await remember(db, p, { note: "Chose quartz countertops from Caesarstone.", topic: "kitchen-renovation", kind: "decision" });
    expect(r).toMatchObject({ status: "saved", where: "/topics/kitchen-renovation/log", kind: "decision" });
    expect(await logBody("kitchen-renovation")).toMatch(/^- \d{4}-\d{2}-\d{2} · proposed · decision — Chose quartz countertops from Caesarstone\.$/m);
    const [rev] = await db.query("select stance, agent_client_id, change_kind from revisions where document_id=$1 order by revision desc limit 1", [r.id]);
    expect(rev).toEqual({ stance: "proposed", agent_client_id: "claude-code", change_kind: "append" });
  });
  it("dedupes near-identical notes", async () => {
    const r: any = await remember(db, p, { note: "Chose quartz countertops from Caesarstone", topic: "kitchen-renovation" });
    expect(r.status).toBe("duplicate");
    expect((await logBody("kitchen-renovation")).match(/Caesarstone/g)).toHaveLength(1);
  });
  it("auto-places by best matching topic", async () => {
    const r: any = await remember(db, p, { note: "The kitchen renovation contractor starts on 5 January.", kind: "fact" });
    expect(r.where).toBe("/topics/kitchen-renovation/log");
  });
  it("preferences go to the profile", async () => {
    const r: any = await remember(db, p, { note: "Prefers metric units.", kind: "preference" });
    expect(r.where).toBe("/profile");
    const prof: any = await core.read(db, p, { id: r.id });
    expect(prof.body).toMatch(/## Remembered\n\n- .* · preference — Prefers metric units\./);
    expect(prof.body).toContain("Concise answers in English."); // nothing else rewritten
  });
  it("no topic and no match -> Inbox topic (created on demand)", async () => {
    const r: any = await remember(db, p, { note: "Zzyzx quarterly offsite idea" });
    expect(r).toMatchObject({ status: "saved", where: "/topics/inbox/log" });
  });
  it("unknown topic slug creates the topic (with overview) and appends there", async () => {
    const r: any = await remember(db, p, { note: "Spaces v0.2 shipped.", topic: "spaces-mvp", kind: "result" });
    expect(r).toMatchObject({ status: "saved", where: "/topics/spaces-mvp/log", created_topic: true });
    const [t] = await db.query("select title, visibility from topics where slug='spaces-mvp'");
    expect(t).toEqual({ title: "Spaces MVP", visibility: "private" });
    expect(await db.query("select path from documents d join topics t on t.id=d.topic_id where t.slug='spaces-mvp' order by path")).toEqual([{ path: "/topics/spaces-mvp/log" }, { path: "/topics/spaces-mvp/overview" }]);
    const again: any = await remember(db, p, { note: "Second note for the MVP topic.", topic: "spaces-mvp" });
    expect(again.created_topic).toBe(false);
  });
  it("ten concurrent remembers share one new topic, overview, and log", async () => {
    const topic = "observatory";
    const notes = [
      "Saturn appeared above the ridge.", "The spectrograph needs calibration.",
      "Clouds cleared shortly after midnight.", "Visitors collected maps at reception.",
      "Spare batteries are in drawer four.", "The west gate opens at dusk.",
      "A raccoon crossed the gravel road.", "Humidity reached eighty percent.",
      "The red flashlight uses a rechargeable cell.", "Tuesday's workshop starts indoors.",
    ];
    const results = await Promise.all(notes.map((note) =>
      scoped(db, p, (tx) => remember(tx, p, { note, topic }))));
    for (const result of results) expect(result).toMatchObject({ status: "saved", where: "/topics/observatory/log" });
    expect(results.map((result) => result.created_topic).sort()).toEqual([...Array(9).fill(false), true]);

    const topics = await db.query("select id from topics where space_id=$1 and slug=$2", [p.spaceId, topic]);
    expect(topics).toHaveLength(1);
    const docs = await db.query("select shape, body, revision from documents where topic_id=$1 order by shape", [topics[0].id]);
    expect(docs.map((doc) => doc.shape)).toEqual(["log", "overview"]);
    expect(docs[0].revision).toBe(11);
    for (const note of notes) expect(docs[0].body).toContain(note);
  });
  it("a near-duplicate new slug reuses the similar topic; invalid slugs are rejected", async () => {
    const r: any = await remember(db, p, { note: "Tiles chosen.", topic: "kitchen-renovations" });
    expect(r).toMatchObject({ where: "/topics/kitchen-renovation/log" });
    expect(r.notes[0]).toMatch(/similar existing topic 'kitchen-renovation'/);
    expect(await remember(db, p, { note: "x", topic: "Bad Slug!" })).toMatchObject({ error: "invalid_topic" });
  });
  it("concurrent remembers on one log all land (row lock, no conflicts)", async () => {
    const notes = ["Budget capped at 60k ILS", "Electrician visit on Sunday", "Sink stays where it is"];
    const res = await Promise.all(notes.map((note) => db.transaction((tx) => remember(tx, p, { note, topic: "kitchen-renovation" }))));
    expect(res.every((r: any) => r.status === "saved")).toBe(true);
    const body = await logBody("kitchen-renovation");
    for (const n of notes) expect(body).toContain(n);
  });
});


describe("write-through indexing", () => {
  it("saves to a log with an impossible date and leaves a failed inline index for the next read", async () => {
    const principal = await newPrincipal(db, "index-invalid-date");
    const save = (tx: Db, note: string) => remember(tx, principal, { note, topic: "warehouse" });
    const original = await scoped(db, principal, (tx) => save(tx, "Original warehouse inventory."));
    const malformed = "### 2026-13-45 · confirmed\nSpare shelves are in the annex.";
    await db.query("update documents set body=body || $1, revision=revision+1 where id=$2", [malformed + "\n", original.id]);
    const note = "The warehouse padlock was replaced.";
    let insertFailed = false;
    const saved = await scoped(db, principal, (tx) => {
      const withFailure: Db = {
        ...tx,
        transaction: (fn) => fn(withFailure),
        query: (sql, params) => {
          if (sql.includes("insert into chunks")) {
            insertFailed = true;
            return tx.query("select '2026-13-45'::date");
          }
          return tx.query(sql, params);
        },
      };
      return save(withFailure, note);
    });
    expect(insertFailed).toBe(true);
    expect(saved).toMatchObject({ status: "saved", id: original.id });
    expect(await db.query("select revision - indexed_revision as lag from documents where id=$1", [saved.id]))
      .toEqual([{ lag: 2 }]);
    const entry = await scoped(db, principal, (tx) => core.read(tx, principal, { id: saved.entry_id! }));
    expect(entry).toMatchObject({ text: note });
    expect(await db.query("select entry_date from chunks where document_id=$1 and text=$2",
      [saved.id, "Spare shelves are in the annex."])).toEqual([{ entry_date: null }]);
  });

  it("publishes lexical entries and backfills their vectors in place on read", async () => {
    const principal = await newPrincipal(db, "index-writes");
    const save = (input: Parameters<typeof remember>[2]) => scoped(db, principal, (tx) => remember(tx, principal, input));
    const vector = [1, 0, 0];
    vi.stubEnv("EMBEDDINGS", "gateway");
    vi.stubEnv("EMBEDDINGS_URL", "http://localhost/embeddings");
    vi.stubEnv("EMBEDDINGS_API_KEY", "test");
    const fetchMock = vi.fn<typeof fetch>(async (_url, request) =>
      Response.json({ data: JSON.parse(String(request?.body)).input.map(() => ({ embedding: vector })) }));
    vi.stubGlobal("fetch", fetchMock);
    resetEmbedder();
    try {
      const old: any = await save({ note: "Atlas inspection scheduled for Monday.", topic: "warehouse", at: "2026-01-01" });
      const current: any = await save({ note: "Atlas inspection moved to Friday.", topic: "inspection-calendar", replaces_id: old.entry_id });
      expect(current.id).not.toBe(old.id);
      const chunks = await db.query(
        `select c.id, c.entry_id, c.embedding, c.superseded, d.entry_indexed, d.indexed_revision, d.revision
         from chunks c join documents d on d.id=c.document_id where c.entry_id=any($1::text[])`,
        [[old.entry_id, current.entry_id]]);
      expect(chunks).toHaveLength(2);
      for (const chunk of chunks) {
        expect(chunk).toMatchObject({ embedding: null, entry_indexed: false, superseded: chunk.entry_id === old.entry_id });
        expect(chunk.indexed_revision).toBe(chunk.revision);
      }
      await db.query("update chunks set embedding=array[0,1,0]::real[] where entry_id=$1", [current.entry_id]);
      // A new note preserves its neighbor's vector while publishing the new lexical entry.
      const appended: any = await save({ note: "Rental van booked for next week.", topic: "inspection-calendar" });
      expect(appended.id).toBe(current.id);
      const [existing] = await db.query("select id, embedding from chunks where entry_id=$1", [current.entry_id]);
      expect(existing.embedding).toEqual([0, 1, 0]);
      const [before] = await db.query("select id, embedding from chunks where entry_id=$1", [appended.entry_id]);
      expect(before).toMatchObject({ embedding: null });
      expect(fetchMock).not.toHaveBeenCalled();
      const result = await scoped(db, principal, (tx) => core.search(tx, principal, { query: "rental van" }));
      expect(result.results).toContainEqual(expect.objectContaining({ id: appended.id, snippet: expect.stringContaining("Rental van booked") }));
      expect(await db.query("select id, embedding from chunks where entry_id=$1", [appended.entry_id]))
        .toEqual([{ id: before.id, embedding: vector }]);
      expect(await db.query("select id, embedding from chunks where entry_id=$1", [current.entry_id]))
        .toEqual([{ id: existing.id, embedding: [0, 1, 0] }]);
      expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).input.join(" ")).not.toContain("moved to Friday");
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
      resetEmbedder();
    }
  });

  it("keeps lexical chunks available while failed embeddings back off, then retries", async () => {
    const principal = await newPrincipal(db, "index-outage");
    const other = await newPrincipal(db, "index-outage-other-space");
    const pending = await scoped(db, principal, (tx) => core.write(tx, principal, {
      stance: "confirmed", shape: "inbox", fields: { title: "Catalog", body: "Workshop catalog." },
    }));
    vi.stubEnv("EMBEDDINGS", "gateway");
    vi.stubEnv("EMBEDDINGS_URL", "http://localhost/embeddings");
    vi.stubEnv("EMBEDDINGS_API_KEY", "test");
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", fetchMock);
    const now = vi.spyOn(Date, "now");
    resetEmbedder();
    try {
      const saved: any = await scoped(db, principal, (tx) =>
        remember(tx, principal, { note: "Magnetic calipers are in drawer seven.", topic: "tool-inventory" }));
      const state = () => db.query(
        `select d.entry_indexed, c.id, c.embedding from documents d join chunks c on c.document_id=d.id where c.entry_id=$1`,
        [saved.entry_id]);
      expect(fetchMock).not.toHaveBeenCalled();
      const [before] = await state();
      expect(before).toMatchObject({ entry_indexed: false, embedding: null });
      const context = await scoped(db, principal, (tx) => getContext(tx, principal, "magnetic calipers"));
      expect(context).toContain(saved.entry_id);
      expect(await state()).toEqual([before]);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(await db.query(
        "select c.embedding, d.entry_indexed from documents d join chunks c on c.document_id=d.id where d.id=$1",
        [pending.id])).toEqual([{ embedding: null, entry_indexed: false }]);

      await scoped(db, other, (tx) => remember(tx, other, { note: "The brass compass is in storage." }));
      await scoped(db, other, (tx) => ensureIndex(tx, other));
      expect(fetchMock).toHaveBeenCalledTimes(2);

      now.mockReturnValue(Date.now() + 31_000);
      fetchMock.mockImplementation(async (_url, request) =>
        Response.json({ data: JSON.parse(String(request?.body)).input.map(() => ({ embedding: [1, 0, 0] })) }));
      await scoped(db, principal, (tx) => ensureIndex(tx, principal, [saved.id]));
      expect(await state()).toEqual([{ id: before.id, entry_indexed: true, embedding: [1, 0, 0] }]);
    } finally {
      now.mockRestore();
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
      resetEmbedder();
    }
  });
});
