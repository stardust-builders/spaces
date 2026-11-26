/**
 * 3. Regression seen in prod: a note saved by `remember` into a NEW topic's log had documents.entry_indexed=true,
 * indexed_revision=1, revision=2 and ZERO chunks. Root cause (see e2e/FINDINGS.md F1): remember() creates the log
 * (rev 1, header only), then its dedupe step calls retrieve() -> ensureIndex(), which indexes that empty log and stamps
 * indexed_revision=1; the append then moves the document to rev 2 inside the same transaction. The index is lazy, so
 * the entry only gets chunks on the NEXT read in that space (get_context/search/initialize). Readers that query
 * `chunks` without ensureIndex (web notes list, note pages, topic counts) miss the note until then.
 */
import { afterAll, beforeAll, describe, expect } from "vitest";
import { cleanupCreated, createTestAccount, type TestAccount } from "../lib/accounts.js";
import { testDb } from "../lib/db.js";
import { IS_PROD } from "../lib/env.js";
import { connectAgent, marker, until, type Agent } from "../lib/mcp.js";
import { check, knownBug, metric, soft } from "../lib/report.js";

const db = testDb();
let acct: TestAccount;
let A: Agent;
const chunksFor = (docId: string, entryId: string) =>
  db.query<{ entry_id: string; has_emb: boolean }>("select entry_id, embedding is not null has_emb from chunks where document_id=$1 and entry_id=$2", [docId, entryId]);
const docState = async (id: string) => (await db.query("select revision, indexed_revision, entry_indexed from documents where id=$1", [id]))[0];

beforeAll(async () => {
  acct = await createTestAccount(db, "indexing", ["e2e-indexer"]);
  A = await connectAgent(acct.tokens["e2e-indexer"], { name: "e2e-indexer" });
});
afterAll(async () => { await A?.close(); await cleanupCreated(db); await db.close(); });

describe("fresh remember -> index", () => {
  let r1: any, r2: any, w1: string, w2: string;
  let stateAfterNew: any, chunksAfterNew: any[], stateAfterExisting: any, chunksAfterExisting: any[];

  beforeAll(async () => {
    w1 = marker("ix"); w2 = marker("iy");
    // Brand-new topic: the exact prod scenario. Snapshot the DB before ANY read touches the space.
    r1 = await A.tool("remember", { note: `The ${w1} boiler service is booked for April 4 with Termotec.`, topic: `boiler-${marker("t")}`, kind: "fact" });
    stateAfterNew = await docState(r1.id);
    chunksAfterNew = await chunksFor(r1.id, r1.entry_id);
    // Second note into the same (now existing) topic.
    r2 = await A.tool("remember", { note: `Termotec quoted ${w2} 180 euros for the yearly boiler check.`, topic: r1.topic, kind: "fact" });
    stateAfterExisting = await docState(r2.id);
    chunksAfterExisting = await chunksFor(r2.id, r2.entry_id);
  });

  check("remember into a new topic returns saved + created_topic (the scenario under test)", () => {
    expect(r1).toMatchObject({ status: "saved", created_topic: true });
    expect(r2).toMatchObject({ status: "saved" });
    return `new topic: rev ${stateAfterNew.revision}, indexed_revision ${stateAfterNew.indexed_revision}, entry_indexed ${stateAfterNew.entry_indexed}, chunks ${chunksAfterNew.length}`;
  });

  knownBug("F1-INDEX-LAG", "a freshly remembered entry (new topic) has chunk rows with its entry_id right after the call", () => {
    expect(chunksAfterNew.length, `documents: ${JSON.stringify(stateAfterNew)}; chunks for ${r1.entry_id}: 0`).toBe(1);
  });

  knownBug("F1-INDEX-LAG", "after remember the target document is indexed at its current revision (no indexed_revision lag)", () => {
    expect(stateAfterNew.indexed_revision, JSON.stringify(stateAfterNew)).toBe(stateAfterNew.revision);
    expect(stateAfterExisting.indexed_revision, JSON.stringify(stateAfterExisting)).toBe(stateAfterExisting.revision);
  });

  knownBug("F1-INDEX-LAG", "a second remember into an existing topic also has its chunk right away", () => {
    expect(chunksAfterExisting.length, `documents: ${JSON.stringify(stateAfterExisting)}`).toBe(1);
  });

  check("the entry is findable via search for a distinctive phrase within a few seconds (lazy reindex on read)", async () => {
    const { value, ms } = await until(async () => {
      const s = await A.tool("search", { query: `${w1} boiler service` });
      return s.results?.find((x: any) => x.snippet.includes(w1));
    }, 8000, 500);
    expect(value, "not found within 8s").toBeTruthy();
    metric("time to findable after remember (ms)", { ms });
    const after = await chunksFor(r1.id, r1.entry_id);
    expect(after.length).toBe(1);
    const st = await docState(r1.id);
    expect(st.indexed_revision).toBe(st.revision);
    return `found after ${ms}ms; chunks now ${after.length}, indexed_revision ${st.indexed_revision}=${st.revision}`;
  });

  check("after reindex every log entry has a stable entry_id equal to what remember returned", async () => {
    const rows = await db.query<{ entry_id: string }>("select entry_id from chunks where document_id=$1 and entry_id is not null order by ordinal", [r1.id]);
    expect(rows.map((r) => r.entry_id)).toEqual(expect.arrayContaining([r1.entry_id, r2.entry_id]));
  });

  check("embeddings are stored for the new chunks (prod: EMBEDDINGS=gateway; soft if the gateway failed closed)", async () => {
    const rows = await chunksFor(r1.id, r1.entry_id);
    if (!IS_PROD) return "local: embeddings off";
    soft("new entry chunk has an embedding", rows[0]?.has_emb === true, `has_emb=${rows[0]?.has_emb}`);
  });

  check("cross-agent: a different app finds the fresh note via get_context on the first try", async () => {
    // A brand-new note from app A, read immediately by app B.
    const w3 = marker("iz");
    const tok = (await createTestAccountToken());
    const B = await connectAgent(tok, { name: "e2e-indexer-b" });
    try {
      const r = await A.tool("remember", { note: `The ${w3} chimney sweep comes on May 9.`, topic: r1.topic, kind: "fact" });
      expect(r.status).toBe("saved");
      const md: string = await B.tool("get_context", { task: `${w3} chimney sweep` });
      const body = md.split("\n").slice(1).join("\n"); // line 1 echoes the task
      expect(body).toContain(`The ${w3} chimney sweep comes on May 9.`);
      expect(body).toContain(r.entry_id);
    } finally { await B.close(); }
  });
});

async function createTestAccountToken(): Promise<string> {
  const { issueToken } = await import("../../src/auth.js");
  return issueToken(db, acct.accountId, "e2e-indexer-b", 1);
}
