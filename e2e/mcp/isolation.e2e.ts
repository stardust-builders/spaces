/**
 * 4. Tenant isolation over the public API: user B (own account, own token) must not read, search, list, supersede,
 * append to or export anything of user A's, even with A's exact note ids (n_…), document ids, topic ids and paths.
 * Also: revoked tokens stop working immediately.
 */
import { afterAll, beforeAll, describe, expect } from "vitest";
import { revokeToken } from "../../src/auth.js";
import { cleanupCreated, createTestAccount, type TestAccount } from "../lib/accounts.js";
import { testDb } from "../lib/db.js";
import { MCP_BASE } from "../lib/env.js";
import { INIT, connectAgent, marker, rpc, type Agent } from "../lib/mcp.js";
import { check } from "../lib/report.js";

const db = testDb();
let a: TestAccount, b: TestAccount;
let A: Agent, B: Agent;
const secret = marker("sec");
let note: any, topicId: string, profileA: string, revsBefore: number;
const revCount = async (accountId: string) => Number((await db.query("select count(*) n from revisions where account_id=$1", [accountId]))[0].n);

beforeAll(async () => {
  a = await createTestAccount(db, "tenant-a", ["e2e-a"]);
  b = await createTestAccount(db, "tenant-b", ["e2e-b"]);
  A = await connectAgent(a.tokens["e2e-a"], { name: "e2e-a" });
  B = await connectAgent(b.tokens["e2e-b"], { name: "e2e-b" });
  note = await A.tool("remember", { note: `Private: ${secret} surprise party for Dana on June 2 at Lupa.`, topic: `party-${marker("t")}`, kind: "decision" });
  await A.tool("search", { query: secret }); // index it, so entry ids resolve
  topicId = (await db.query("select id from topics where account_id=$1 and slug=$2", [a.accountId, note.topic]))[0].id;
  profileA = (await db.query("select id from documents where account_id=$1 and shape='profile'", [a.accountId]))[0].id;
  revsBefore = await revCount(a.accountId);
});
afterAll(async () => { await A?.close(); await B?.close(); await cleanupCreated(db); await db.close(); });

describe("user B cannot see user A", () => {
  check("search ids with A's note id, document id, profile id and path -> not_found", async () => {
    const ids = [note.entry_id, note.id, profileA, `/topics/${note.topic}/log`, `spaces:${note.id}`, `\`${note.entry_id}\``];
    const r = await B.tool("search", { ids });
    expect(r.results).toHaveLength(ids.length);
    for (const x of r.results) expect(x, JSON.stringify(x)).toMatchObject({ error: "not_found" });
    expect(JSON.stringify(r)).not.toContain(secret);
  });

  check("B's own /profile is B's, not A's", async () => {
    const r = (await B.tool("search", { ids: ["/profile"] })).results[0];
    expect(r.id).not.toBe(profileA);
    expect(r.path).toBe("/profile");
  });

  check("search, topic filter, listing, get_context and deprecated read leak nothing", async () => {
    expect((await B.tool("search", { query: secret })).results).toEqual([]);
    expect((await B.tool("search", { query: secret, topic_id: topicId })).results).toEqual([]);
    expect((await B.tool("search", { query: "", topic_id: topicId })).results).toEqual([]);
    const list = await B.tool("search", { query: "", limit: 50 });
    expect(JSON.stringify(list)).not.toContain(secret);
    expect(list.results.map((x: any) => x.id)).not.toContain(note.id);
    const md: string = await B.tool("get_context", { task: `surprise party ${secret}` });
    const body = md.split("\n").slice(1).join("\n"); // line 1 echoes the task itself
    expect(body).not.toContain(secret);
    expect(body).not.toContain("Lupa");
    expect(md).not.toContain(note.topic);
    expect((await B.tool("read", { id: note.id })).error).toBe("not_found");
    expect((await B.tool("read", { id: note.entry_id })).error).toBe("not_found");
  });

  check("resources: spaces://topic/<A's slug> and instructions don't expose A", async () => {
    const r: any = await B.client.readResource({ uri: `spaces://topic/${note.topic}` });
    expect(r.contents[0].text).toMatch(/^No topic/);
    const list = (await B.client.listResources()).resources.map((x) => x.uri);
    expect(list).not.toContain(`spaces://topic/${note.topic}`);
    expect(B.client.getInstructions()).not.toContain(note.topic);
  });

  check("replaces_id with A's note id does not supersede A's note", async () => {
    const r = await B.tool("remember", { note: `The surprise party for Dana moved to June 9 at Lupa.`, topic: `misc-${marker("t")}`, kind: "decision", replaces_id: note.entry_id });
    expect(r.status).toBe("saved");
    expect(r.superseded).toBeUndefined();
    expect(r.notes?.join(" ")).toMatch(/no matching older note/);
    const [d] = await db.query("select body from documents where id=$1", [note.id]);
    expect(d.body).not.toMatch(/superseded/);
  });

  check("remember into A's topic slug creates B's own topic; A's log is untouched", async () => {
    const r = await B.tool("remember", { note: `B's own ${marker("own")} note in a same-named topic.`, topic: note.topic, kind: "fact" });
    expect(r.status).toBe("saved");
    expect(r.id).not.toBe(note.id);
    const [t] = await db.query("select account_id from topics where id=(select topic_id from documents where id=$1)", [r.id]);
    expect(t.account_id).toBe(b.accountId);
    expect(await revCount(a.accountId)).toBe(revsBefore);
  });

  check("GET /export and /context with B's token contain none of A's data", async () => {
    const ex = await (await fetch(`${MCP_BASE}/export`, { headers: { authorization: `Bearer ${b.tokens["e2e-b"]}` } })).json();
    const all = JSON.stringify(ex);
    expect(all).not.toContain(secret);
    expect(Object.keys(ex.files).some((p) => p.includes(note.topic) && all.includes("B's own"))).toBe(true);
    const res = await fetch(`${MCP_BASE}/context?task=${secret}`, { headers: { authorization: `Bearer ${b.tokens["e2e-b"]}` } });
    expect(res.status).toBe(200);
    const ctx = await res.text();
    expect(ctx).toMatch(/^# Spaces context for:/);
    expect(ctx.split("\n").slice(1).join("\n")).not.toContain(secret);
  });

  check("nothing in A's account is attributed to B's app; A has no new revisions", async () => {
    for (const [t, col] of [["revisions", "agent_client_id"], ["tool_calls", "agent_client_id"], ["calls", "agent_id"], ["agents", "agent_id"]]) {
      const [r] = await db.query(`select count(*)::int n from ${t} where account_id=$1 and ${col}='e2e-b'`, [a.accountId]);
      expect(r.n, t).toBe(0);
    }
    const [x] = await db.query("select count(*)::int n from documents where account_id=$1 and topic_id in (select id from topics where account_id=$2)", [a.accountId, b.accountId]);
    expect(x.n).toBe(0);
    expect(await revCount(a.accountId)).toBe(revsBefore);
  });
});

describe("token lifecycle", () => {
  check("a revoked token is rejected immediately (401)", async () => {
    const { issueToken } = await import("../../src/auth.js");
    const tok = await issueToken(db, b.accountId, "e2e-revoke", 1);
    const ok = await rpc(MCP_BASE, INIT(), { authorization: `Bearer ${tok}` });
    expect(ok.status).toBe(200);
    expect(await revokeToken(db, tok)).toBe(true);
    const r = await rpc(MCP_BASE, INIT(), { authorization: `Bearer ${tok}` });
    expect(r.status).toBe(401);
  });

  check("an expired token is rejected (401)", async () => {
    const { issueToken } = await import("../../src/auth.js");
    const tok = await issueToken(db, b.accountId, "e2e-expired", 1);
    await db.query("update api_tokens set expires_at = now() - interval '1 minute' where account_id=$1 and client_label='e2e-expired'", [b.accountId]);
    const r = await rpc(MCP_BASE, INIT(), { authorization: `Bearer ${tok}` });
    expect(r.status).toBe(401);
  });
});
