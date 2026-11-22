import { afterAll, beforeAll, expect, it } from "vitest";
import { createAccount, read, search, type Principal } from "../src/core.js";
import { getContext, remember, userInstructions, moveNote } from "../src/context.js";
import { entryHistory, noteId, type EntryRevision } from "../src/entry-history.js";
import { parseLog, restoreDeletedEntry, updateEntry } from "../src/manage.js";
import { ensureIndex, retrieve } from "../src/retrieval.js";
import { scoped, type Db } from "../src/db.js";
import { entryTitle } from "../web/lib/note-links.js";
import { freshDb, newPrincipal } from "./helpers.js";

let db: Db;
const as = <T>(p: Principal, fn: (tx: Db) => Promise<T>) => scoped(db, p, fn);
beforeAll(async () => { db = await freshDb(); });
afterAll(async () => { await db?.close(); });

it("titles notes from their first clause and trims on a word boundary", () => {
  expect(entryTitle("  chose oak countertops; delivery January 12.")).toBe("Chose oak countertops");
  expect(entryTitle("luz — visit next week")).toBe("Luz");
  expect(entryTitle("plans: start Monday")).toBe("Plans");
  expect(entryTitle("first sentence. Another")).toBe("First sentence");
  expect(entryTitle("")).toBe("Untitled note");
  expect(entryTitle("x".repeat(70))).toHaveLength(60);
  expect(entryTitle("old ".repeat(14) + "boundaries")).toBe("Old " + "old ".repeat(12) + "old");
});

it("reads old and new document references and indexed versioned entries only in their own space", async () => {
  const p = await newPrincipal(db, "chatgpt");
  const other = await newPrincipal(db, "other");
  const saved = await as(p, (tx) => remember(tx, p, { note: "Chose oak countertops; delivery January 12.", topic: "kitchen", keywords: ["renovation"] }));
  if (!saved.id || !saved.entry_id) throw new Error("The note was not saved");
  await as(p, async (tx) => {
    await ensureIndex(tx, p);
    // Simulate an already-indexed production document when the new column arrives.
    await tx.query("update documents set entry_indexed=false where id=$1", [saved.id]);
    await tx.query("update chunks set entry_id=null where document_id=$1", [saved.id]);
    expect(await read(tx, p, { id: 'spaces:`' + saved.entry_id + '`' })).toMatchObject({
      id: saved.entry_id, kind: "entry", note_kind: "note", text: "Chose oak countertops; delivery January 12.",
      superseded: false, document_id: saved.id, topic: { slug: "kitchen" }, provenance: { agent_client_id: "chatgpt" },
    });
    expect(await read(tx, p, { id: saved.id })).toMatchObject({ id: saved.id, shape: "log", path: "/topics/kitchen/log" });
    expect(await read(tx, p, { id: '"spaces:/topics/kitchen/log"' })).toMatchObject({ id: saved.id });
    expect(await read(tx, p, { id: `bad-${saved.entry_id}` })).toEqual({ error: "not_found" });
    await remember(tx, p, { note: "Countertop delivery moved to January 19.", topic: "kitchen", replaces: saved.entry_id });
    expect(await read(tx, p, { id: saved.entry_id })).toMatchObject({ superseded: true });
  });
  for (const id of [saved.entry_id, saved.id, "/topics/kitchen/log"]) {
    expect(await as(other, (tx) => read(tx, other, { id }))).toEqual({ error: "not_found" });
  }
});

it("restores and moves a single note without overwriting its neighbors", async () => {
  const p = await newPrincipal(db, "claude");
  const web = { ...p, agentClientId: "web" };
  await as(p, async (tx) => {
    const saved = await remember(tx, p, { note: "Book club chose Piranesi.", topic: "book-club" });
    await remember(tx, p, { note: "Meets every Wednesday.", topic: "book-club" });
    if (!saved.id) throw new Error("The note was not saved");
    const id = saved.id;
    const [doc] = await tx.query("select body, revision from documents where id=$1", [id]);
    const line = parseLog(doc.body)[0].line;
    await updateEntry(tx, web, { id, line, expected_revision: doc.revision, action: "edit", text: "Book club chose the paperback of Piranesi." });
    const [changed] = await tx.query("select body, revision from documents where id=$1", [id]);
    const history = entryHistory(parseLog(changed.body)[0], await tx.query<EntryRevision>(
      "select revision, body, change_kind, agent_client_id, created_at from revisions where document_id=$1 order by revision", [id]));
    expect(history.map((version) => version.entry.text)).toEqual(["Book club chose the paperback of Piranesi.", "Book club chose Piranesi."]);
    const wording = await updateEntry(tx, web, { id, line: parseLog(changed.body)[0].line, expected_revision: changed.revision, action: "edit", text: history[1].entry.text });
    expect(wording).not.toHaveProperty("error");
    const [restored] = await tx.query("select body, revision from documents where id=$1", [id]);
    expect(parseLog(restored.body).map((entry) => entry.text)).toEqual(["Book club chose Piranesi.", "Meets every Wednesday."]);
    const restoredLine = parseLog(restored.body)[0].line;
    const deletion = await updateEntry(tx, web, { id, line: restoredLine, expected_revision: restored.revision, action: "delete" });
    if ("error" in deletion) throw new Error(deletion.error);
    expect(await restoreDeletedEntry(tx, web, { id, line: restoredLine, revision: deletion.revision })).not.toHaveProperty("error");
    expect(await restoreDeletedEntry(tx, web, { id, line: restoredLine, revision: deletion.revision })).toHaveProperty("error", "conflict");
    const moved = await moveNote(tx, web, { id, line: restoredLine, target: "inbox" });
    if ("error" in moved) throw new Error(moved.error);
    expect(await read(tx, p, { id: noteId(moved.id, parseLog(restoredLine)[0]) })).toMatchObject({ topic: { slug: "inbox" } });
    const [remaining] = await tx.query("select body from documents where id=$1", [id]);
    expect(parseLog(remaining.body).map((entry) => entry.text)).toEqual(["Meets every Wednesday."]);
  });
});

it("surfaces Getting Started only for eligible new spaces and excludes it from related notes", async () => {
  const account = await createAccount(db, { gettingStarted: true });
  const p = { ...account, actorAccountId: account.accountId, agentClientId: "claude" };
  const older = await newPrincipal(db);
  await as(older, async (tx) => expect(await getContext(tx, older)).not.toContain("## New space"));
  await as(p, async (tx) => {
    expect(await getContext(tx, p)).toMatch(/getting-started[\s\S]+## New space/);
    expect(await userInstructions(tx, p)).toContain("getting-started");
    expect(await retrieve(tx, p, "Spaces oak countertops", { includeSystem: false, shapes: ["artifact"] })).toEqual([]);
    const [help] = await tx.query("select id from topics where slug='getting-started'");
    expect((await search(tx, p, { query: "oak countertops", topic_id: help.id })).results).not.toHaveLength(0);
    for (const note of ["Pack hiking boots", "Owns a ukulele", "Water the balcony mint", "Knitting a blue hat", "Choose rye bread"]) {
      expect(await remember(tx, p, { note, topic: "getting-started", stance: "confirmed" })).toMatchObject({ where: "/topics/inbox/log", status: "saved" });
    }
    expect(await getContext(tx, p)).not.toMatch(/getting-started|## New space/);
    expect(await userInstructions(tx, p)).not.toContain("getting-started");
    expect(await read(tx, p, { id: "/topics/getting-started/artifacts/for-ai-apps" })).toMatchObject({ title: "For AI apps: when to check Spaces" });
  });
});

it("reopens an archived inbox instead of saving notes nobody can find", async () => {
  const p = await newPrincipal(db, "claude");
  await as(p, async (tx) => {
    expect(await remember(tx, p, { note: "Owns a red ukulele", stance: "confirmed" })).toMatchObject({ where: "/topics/inbox/log", status: "saved" });
    await tx.query("update topics set status='archived' where slug='inbox'");
    expect(await remember(tx, p, { note: "Waters the balcony mint on Fridays", stance: "confirmed" })).toMatchObject({ where: "/topics/inbox/log", status: "saved" });
    const [inbox] = await tx.query("select status from topics where slug='inbox'");
    expect(inbox.status).toBe("active");
    expect(await retrieve(tx, p, "balcony mint", { shapes: ["log"] })).not.toHaveLength(0);
  });
});

it("stops surfacing Getting Started when hidden or the account is over 30 days old", async () => {
  const account = await createAccount(db, { gettingStarted: true });
  const p = { ...account, actorAccountId: account.accountId, agentClientId: "claude" };
  await as(p, async (tx) => {
    await tx.query("update topics set status='archived' where kind='system'");
    expect(await getContext(tx, p)).not.toContain("## New space");
    expect(await retrieve(tx, p, "About Spaces", { shapes: ["artifact"] })).toEqual([]);
    await tx.query("update topics set status='active' where kind='system'");
    await tx.query("update accounts set created_at=now()-interval '31 days'");
    expect(await getContext(tx, p)).not.toContain("## New space");
  });
});
