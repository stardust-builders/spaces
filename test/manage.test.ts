import { beforeAll, describe, expect, it } from "vitest";
import { scoped, type Db } from "../src/db.js";
import * as core from "../src/core.js";
import { remember } from "../src/context.js";
import * as m from "../src/manage.js";
import { agentLabel } from "../src/agents.js";
import { agentKind } from "../web/lib/agents.js";
import { freshDb, newPrincipal } from "./helpers.js";
import type { Principal } from "../src/core.js";

let db: Db;
let A: Principal;
let B: Principal;
const web = (p: Principal): Principal => ({ ...p, agentClientId: "web" });
const as = <T>(p: Principal, fn: (tx: Db) => Promise<T>) => scoped(db, p, fn);

beforeAll(async () => {
  db = await freshDb();
  A = await newPrincipal(db, "claude-code");
  B = await newPrincipal(db, "other");
});

describe("log entry review", () => {
  it("confirms, edits and deletes single entries with new revisions", async () => {
    const r1: any = await as(A, (tx) => remember(tx, A, { note: "Chose oak for the kitchen", topic: "kitchen", kind: "decision" }));
    await as(A, (tx) => remember(tx, A, { note: "Budget is 40k", topic: "kitchen", kind: "fact" }));
    const doc: any = await as(A, (tx) => core.read(tx, A, { id: r1.id }));
    const entries = m.parseLog(doc.body);
    expect(entries.map((e) => e.stance)).toEqual(["proposed", "proposed"]);

    const c: any = await as(web(A), (tx) => m.updateEntry(tx, web(A), { id: doc.id, expected_revision: doc.revision, line: entries[0].line, action: "confirm" }));
    expect(c.revision).toBe(doc.revision + 1);
    const stale: any = await as(web(A), (tx) => m.updateEntry(tx, web(A), { id: doc.id, expected_revision: doc.revision, line: entries[1].line, action: "delete" }));
    expect(stale.error).toBe("conflict");
    const e: any = await as(web(A), (tx) => m.updateEntry(tx, web(A), { id: doc.id, expected_revision: c.revision, line: entries[1].line, action: "edit", text: "Budget is 45k" }));
    const after: any = await as(A, (tx) => core.read(tx, A, { id: doc.id }));
    expect(m.parseLog(after.body).map((x) => `${x.stance}:${x.text}`)).toEqual(["confirmed:Chose oak for the kitchen", "confirmed:Budget is 45k"]);
    expect(after.provenance).toMatchObject({ agent_client_id: "web", stance: "confirmed", change_kind: "edit_entry" });
    const d: any = await as(web(A), (tx) => m.updateEntry(tx, web(A), { id: doc.id, expected_revision: e.revision, line: m.parseLog(after.body)[0].line, action: "delete" }));
    expect(d.revision).toBe(e.revision + 1);
  });
});

describe("documents and topics", () => {
  it("saves web edits with impossible heading and entry dates", async () => {
    const actor = web(await newPrincipal(db, "web-invalid-date"));
    const { id } = await as(actor, (tx) => core.write(tx, actor, {
      stance: "confirmed", shape: "inbox", fields: { title: "Workshop inventory", body: "Original inventory." },
    }));
    const body = "### 2026-13-45 · confirmed\nLathe maintenance finished.\n- 2026-02-30 · confirmed · fact — Spare belts arrived.";
    expect(await as(actor, (tx) => m.editDocument(tx, actor, { id, expected_revision: 1, body })))
      .toMatchObject({ revision: 2 });
    expect(await as(actor, (tx) => core.read(tx, actor, { id }))).toMatchObject({ body });
    expect(await db.query("select text, entry_date from chunks where document_id=$1 order by ordinal", [id])).toEqual([
      { text: "Lathe maintenance finished.", entry_date: null },
      { text: "Spare belts arrived.", entry_date: null },
    ]);
  });

  it("edit, restore, confirm, archive and delete a document; others can't touch it", async () => {
    const w: any = await as(A, (tx) => core.write(tx, A, { stance: "proposed", shape: "inbox", fields: { title: "Note", body: "v1" } }));
    const e: any = await as(web(A), (tx) => m.editDocument(tx, web(A), { id: w.id, expected_revision: 1, body: "v2" }));
    expect(e.revision).toBe(2);
    const index = () => db.query(
      `select d.indexed_revision, d.entry_indexed, c.text from documents d
       left join chunks c on c.document_id=d.id where d.id=$1`, [w.id]);
    expect(await index()).toEqual([{ indexed_revision: 2, entry_indexed: true, text: "v2" }]);
    const r: any = await as(web(A), (tx) => m.restoreRevision(tx, web(A), { id: w.id, revision: 1 }));
    expect(r.revision).toBe(3);
    expect(await index()).toEqual([{ indexed_revision: 3, entry_indexed: true, text: "v1" }]);
    expect((await as(A, (tx) => core.read(tx, A, { id: w.id })) as any).body).toBe("v1");
    expect(((await as(B, (tx) => m.deleteDocument(tx, B, w.id))) as any).error).toBe("not_found");
    expect(((await as(web(A), (tx) => m.setDocumentStatus(tx, web(A), { id: w.id, status: "archived" }))) as any).revision).toBe(4);
    expect(await index()).toEqual([{ indexed_revision: 4, entry_indexed: true, text: null }]);
    await as(web(A), (tx) => m.deleteDocument(tx, web(A), w.id));
    expect(await index()).toEqual([]);
    expect(await db.query("select 1 from revisions where document_id=$1", [w.id])).toEqual([]);
  });

  it("refuses to delete the profile; deletes a whole topic with its history", async () => {
    const [prof] = await db.query("select id from documents where space_id=$1 and shape='profile'", [A.spaceId]);
    expect(((await as(A, (tx) => m.deleteDocument(tx, A, prof.id))) as any).error).toBe("forbidden");
    const [t] = await db.query("select id from topics where space_id=$1 and slug='kitchen'", [A.spaceId]);
    const before = Number((await db.query("select bytes_used from spaces where id=$1", [A.spaceId]))[0].bytes_used);
    await as(A, (tx) => m.deleteTopic(tx, A, t.id));
    expect(await db.query("select 1 from documents where topic_id=$1", [t.id])).toEqual([]);
    expect(Number((await db.query("select bytes_used from spaces where id=$1", [A.spaceId]))[0].bytes_used)).toBeLessThan(before);
  });

  it("deleteAccount erases everything for that account only", async () => {
    const C = await newPrincipal(db, "gone");
    await as(C, (tx) => remember(tx, C, { note: "temp" }));
    await as(C, (tx) => m.deleteAccount(tx, C));
    for (const t of ["accounts", "spaces", "documents", "revisions", "topics"])
      expect(await db.query(`select 1 from ${t} where ${t === "accounts" ? "id" : "account_id"}=$1`, [C.accountId]), t).toEqual([]);
    expect((await db.query("select count(*)::int n from documents where account_id=$1", [A.accountId]))[0].n).toBeGreaterThan(0);
  });
});

describe("agent names", () => {
  it.each([
    ["oauth:https://chatgpt.com/oauth/codex/client", "openai-mcp (Codex)", "Codex", "codex"],
    ["oauth:https://chatgpt.com/oauth/client", "openai-mcp (Codex)", "ChatGPT", "chatgpt"],
    ["oauth:https://chatgpt.com/oauth/client", "Codex", "ChatGPT", "chatgpt"],
    ["codex-cli", null, "Codex", "codex"],
  ])("classifies %s with client name %s", (id, clientName, label, kind) => {
    expect(agentLabel(id, clientName)).toBe(label);
    expect(agentKind(id, clientName)).toBe(kind);
  });

  it("maps client names and respects user overrides", async () => {
    expect(agentLabel("oauth:client_X", "claude-ai")).toBe("Claude");
    expect(agentLabel("claude-code", null)).toBe("Claude Code");
    expect(agentLabel("oauth:client_ABCD1234", "openai-mcp")).toBe("ChatGPT");
    expect(agentLabel("oauth:client_ABCD1234", null)).toBe("Agent 1234");
    expect(agentLabel("oauth:x", "Cursor", "Felix (Grok Bot)")).toBe("Felix (Grok Bot)");
    expect(agentLabel("oauth:x", "Cursor")).toBe("Grok Bot");
    expect(agentLabel("oauth:x", "cursor-vscode")).toBe("Cursor");
    await db.query("insert into agents (account_id, agent_id, client_name) values ($1,'oauth:z','Cursor')", [A.accountId]);
    expect(((await as(A, (tx) => m.renameAgent(tx, A, "oauth:z", "  Felix  "))) as any).display_name).toBe("Felix");
    expect(((await as(B, (tx) => m.renameAgent(tx, B, "oauth:z", "Mallory"))) as any).error).toBe("not_found");
  });
});
