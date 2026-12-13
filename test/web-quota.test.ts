import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { scoped, type Db } from "../src/db.js";
import * as core from "../src/core.js";
import { remember } from "../src/context.js";
import * as m from "../src/manage.js";
import { freshDb, newPrincipal } from "./helpers.js";
import type { Principal } from "../src/core.js";

let db: Db;
const as = <T>(p: Principal, fn: (tx: Db) => Promise<T>) => scoped(db, p, fn);
const web = (p: Principal): Principal => ({ ...p, agentClientId: "web" });
const saved = process.env.SPACES_QUOTA_BYTES;

beforeAll(async () => { db = await freshDb(); });
afterEach(() => { if (saved === undefined) delete process.env.SPACES_QUOTA_BYTES; else process.env.SPACES_QUOTA_BYTES = saved; });

/** Make the space exactly full: the quota equals the bytes already stored. */
async function fill(p: Principal) {
  const [s] = await as(p, (tx) => tx.query("select bytes_used::bigint b from spaces where id=$1", [p.spaceId]));
  process.env.SPACES_QUOTA_BYTES = String(Number(s.b));
}
const revisions = async (p: Principal, id: string) => (await as(p, (tx) => tx.query("select revision from documents where id=$1", [id])))[0].revision;

describe("web edits respect the space byte quota", () => {
  it("rejects growing writes when full, still allows deletes, archives, discards and export", async () => {
    const A = web(await newPrincipal(db, "quota-web"));
    await as(A, (tx) => remember(tx, A, { note: "Kitchen started", topic: "kitchen", kind: "note" }));
    const [kitchen] = await as(A, (tx) => tx.query("select id from topics where slug='kitchen'"));
    const doc: any = await as(A, (tx) => core.write(tx, A, { stance: "confirmed", shape: "artifact", topic_id: kitchen.id, slug: "notes", fields: { title: "Notes", body: "v1" } }));
    const v2: any = await as(A, (tx) => m.editDocument(tx, A, { id: doc.id, expected_revision: 1, body: "v2" }));
    const proposed: any = await as(A, (tx) => core.write(tx, { ...A, agentClientId: "agent" }, { stance: "proposed", id: doc.id, expected_revision: v2.revision, fields: { body: "v3 by agent" } }));
    expect(proposed.revision).toBe(3);
    const r1: any = await as(A, (tx) => remember(tx, A, { note: "Chose oak for the kitchen", topic: "kitchen", kind: "decision" }));
    await as(A, (tx) => remember(tx, A, { note: "Budget is 40k", topic: "kitchen", kind: "fact" }));
    const log: any = await as(A, (tx) => core.read(tx, A, { id: r1.id }));
    const entries = m.parseLog(log.body);
    const other: any = await as(A, (tx) => core.write(tx, A, { stance: "confirmed", shape: "artifact", topic_id: kitchen.id, slug: "other", fields: { title: "Other", body: "x" } }));

    await fill(A);
    const full = { error: "quota_exceeded" };
    expect(await as(A, (tx) => m.editDocument(tx, A, { id: doc.id, expected_revision: 3, body: "bigger body" }))).toMatchObject(full);
    expect(await as(A, (tx) => m.restoreRevision(tx, A, { id: doc.id, revision: 1 }))).toMatchObject(full);
    expect(await as(A, (tx) => m.confirmDocument(tx, A, { id: doc.id, expected_revision: 3 }))).toMatchObject(full);
    expect(await as(A, (tx) => m.updateEntry(tx, A, { id: log.id, expected_revision: log.revision, line: entries[0].line, action: "edit", text: "Chose walnut" }))).toMatchObject(full);
    expect(await as(A, (tx) => m.updateEntry(tx, A, { id: log.id, expected_revision: log.revision, line: entries[0].line, action: "confirm" }))).toMatchObject(full);
    expect(await revisions(A, doc.id)).toBe(3);
    expect(await revisions(A, log.id)).toBe(log.revision);

    // Removing or hiding content still works.
    const del: any = await as(A, (tx) => m.updateEntry(tx, A, { id: log.id, expected_revision: log.revision, line: entries[1].line, action: "delete" }));
    expect(del.revision).toBe(log.revision + 1);
    const discarded: any = await as(A, (tx) => m.restoreRevision(tx, A, { id: doc.id, revision: 2 }, { discard: true }));
    expect(discarded.revision).toBe(4);
    expect(await as(A, (tx) => m.setDocumentStatus(tx, A, { id: other.id, status: "archived" }))).toMatchObject({ revision: 2 });
    expect(await as(A, (tx) => m.setDocumentStatus(tx, A, { id: other.id, status: "active" }))).toMatchObject(full);
    const files = await as(A, (tx) => core.exportSpace(tx, A));
    expect(Object.keys(files).length).toBeGreaterThan(0);
    expect(await as(A, (tx) => m.deleteDocument(tx, A, other.id))).toEqual({ deleted: other.id });

    // Under the quota again, edits go through.
    delete process.env.SPACES_QUOTA_BYTES;
    expect(await as(A, (tx) => m.editDocument(tx, A, { id: doc.id, expected_revision: 4, body: "bigger body" }))).toMatchObject({ revision: 5 });
  });

  it("rejects moving notes and documents when full without changing anything", async () => {
    const A = web(await newPrincipal(db, "quota-move"));
    const r: any = await as(A, (tx) => remember(tx, A, { note: "Paint is sage green", topic: "kitchen", kind: "decision" }));
    await as(A, (tx) => remember(tx, A, { note: "Garden beds go south", topic: "garden", kind: "fact" }));
    const src: any = await as(A, (tx) => core.read(tx, A, { id: r.id }));
    const [garden] = await as(A, (tx) => tx.query("select d.id from documents d join topics t on t.id=d.topic_id where t.slug='garden' and d.shape='log'"));
    const [kitchen] = await as(A, (tx) => tx.query("select id from topics where slug='kitchen'"));
    const [gardenTopic] = await as(A, (tx) => tx.query("select id from topics where slug='garden'"));
    const art: any = await as(A, (tx) => core.write(tx, A, { stance: "confirmed", shape: "artifact", topic_id: kitchen.id, slug: "plan", fields: { title: "Plan", body: "a plan" } }));
    expect(art.id).toBeTruthy();
    await fill(A);
    const line = m.parseLog(src.body)[0].line;
    expect(await as(A, (tx) => m.moveEntryBetweenDocs(tx, A, { id: src.id, targetId: garden.id, line }))).toMatchObject({ error: "quota_exceeded" });
    expect(await as(A, (tx) => m.moveArtifact(tx, A, { id: art.id, topicId: gardenTopic.id }))).toMatchObject({ error: "quota_exceeded" });
    const [after] = await as(A, (tx) => tx.query("select path, revision from documents where id=$1", [art.id]));
    expect(after).toEqual({ path: "/topics/kitchen/artifacts/plan", revision: 1 });
  });
});
