import { disconnectAgents } from "../src/app-access.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { scoped, type Db } from "../src/db.js";
import * as core from "../src/core.js";
import { remember } from "../src/context.js";
import { BearerTokenAuthenticator, issueToken, rotateToken } from "../src/auth.js";
import { createHandler } from "../src/handler.js";
import { freshDb, newPrincipal } from "./helpers.js";
import type { Principal } from "../src/core.js";

let db: Db;
let A: Principal;
let B: Principal;
let bDoc: string;
let bTopic: string;

beforeAll(async () => {
  db = await freshDb();
  A = await newPrincipal(db, "alice");
  B = await newPrincipal(db, "bob");
  const r: any = await scoped(db, B, (tx) => core.write(tx, B, {
    stance: "confirmed", shape: "overview", create_topic: { title: "Bob secret", slug: "bob-secret", confirm: true },
    fields: { title: "Bob secret", body: "# Bob secret\\n\\nBob's diagnosis: classified." } }));
  bDoc = r.id; bTopic = r.topic_id;
});
afterAll(() => db?.close());

const as = <T>(p: Principal, fn: (tx: Db) => Promise<T>) => scoped(db, p, fn);

describe("tenant isolation (row-level security)", () => {
  it("an unfiltered query inside A's scope only sees A's rows", async () => {
    const docs = await as(A, (tx) => tx.query("select account_id from documents"));
    expect(docs.length).toBeGreaterThan(0);
    expect(docs.every((d: any) => d.account_id === A.accountId)).toBe(true);
    for (const t of ["topics", "revisions", "spaces", "accounts", "api_tokens", "agents", "calls", "tool_calls"]) {
      const rows = await as(A, (tx) => tx.query(`select * from ${t}`));
      expect(rows.every((r: any) => (r.account_id ?? r.id) === A.accountId), t).toBe(true);
    }
  });

  it("librarian runs (cost log) stay inside their space", async () => {
    await db.query("insert into librarian_runs (account_id, space_id, trigger, cost_usd) values ($1,$2,'manual',0.5)", [B.accountId, B.spaceId]);
    expect(await as(A, (tx) => tx.query("select * from librarian_runs"))).toEqual([]);
    expect(await as(A, (tx) => tx.query("update librarian_runs set cost_usd=0 where space_id=$1 returning id", [B.spaceId]))).toEqual([]);
    await expect(as(A, (tx) => tx.query(
      "insert into librarian_runs (account_id, space_id, trigger) values ($1,$2,'manual')", [B.accountId, B.spaceId]))).rejects.toThrow();
    expect((await as(B, (tx) => tx.query("select cost_usd::float c from librarian_runs")))[0].c).toBe(0.5);
  });

  it("librarian settings are operator-only: a tenant transaction can't read or change them", async () => {
    await db.query("insert into librarian_settings (id, monthly_usd) values (1, 5) on conflict (id) do nothing");
    await expect(as(A, (tx) => tx.query("select * from librarian_settings"))).rejects.toThrow();
    await expect(as(A, (tx) => tx.query("update librarian_settings set monthly_usd=1000"))).rejects.toThrow();
    expect((await db.query("select monthly_usd::float m from librarian_settings"))[0].m).toBe(5);
  });

  it("A cannot read, update or delete B's document by id", async () => {
    expect(await as(A, (tx) => tx.query("select * from documents where id=$1", [bDoc]))).toEqual([]);
    expect(await as(A, (tx) => tx.query("update documents set body='pwned' where id=$1 returning id", [bDoc]))).toEqual([]);
    expect(await as(A, (tx) => tx.query("delete from revisions where document_id=$1 returning id", [bDoc]))).toEqual([]);
    expect((await as(A, (tx) => core.read(tx, A, { id: bDoc }))) as any).toMatchObject({ error: "not_found" });
    const [still] = await db.query("select body from documents where id=$1", [bDoc]);
    expect(still.body).toContain("classified");
  });

  it("A cannot insert rows into B's space, even with a forged principal", async () => {
    await expect(as(A, (tx) => tx.query(
      "insert into documents (account_id, space_id, shape, title, slug, path) values ($1,$2,'artifact','x','x','/x')", [B.accountId, B.spaceId]))).rejects.toThrow();
    // Principal mixing A's account with B's space sees nothing and can write nothing.
    const mixed = { ...A, spaceId: B.spaceId };
    expect(await as(mixed, (tx) => tx.query("select id from documents"))).toEqual([]);
    const w: any = await as(mixed, (tx) => core.write(tx, mixed, { id: bDoc, expected_revision: 1, stance: "confirmed", append: { body: "x" } }));
    expect(w.error).toBe("not_found");
  });

  it("search, export and remember stay inside the caller's space", async () => {
    const s: any = await as(A, (tx) => core.search(tx, A, { query: "classified" }));
    expect(s.results).toEqual([]);
    const files = await as(A, (tx) => core.exportSpace(tx, A));
    expect(Object.values(files).join("\\n")).not.toContain("classified");
    const r: any = await as(A, (tx) => remember(tx, A, { note: "Alice note", topic: "bob-secret" }));
    expect(r.status).toBe("saved");
    const [bobLog] = await db.query("select count(*)::int n from documents where topic_id=$1 and shape='log'", [bTopic]);
    expect(bobLog.n).toBe(0); // Alice's 'bob-secret' is her own topic, not Bob's
  });

  it("without a scope the app role sees nothing", async () => {
    const rows = await db.transaction(async (tx) => { await tx.exec("set local role spaces_app"); return tx.query("select id from documents"); });
    expect(rows).toEqual([]);
  });
});

describe("quotas and caps", () => {
  it("rejects writes once the space is over its byte quota", async () => {
    const C = await newPrincipal(db, "carol");
    await db.query("update spaces set bytes_used = 999999999 where id=$1", [C.spaceId]);
    const w: any = await as(C, (tx) => core.write(tx, C, { stance: "confirmed", shape: "inbox", fields: { title: "x", body: "y" } }));
    expect(w.error).toBe("quota_exceeded");
    const r: any = await as(C, (tx) => remember(tx, C, { note: "too much" }));
    expect(r.error).toBe("quota_exceeded");
  });
  it("tracks bytes_used from revisions", async () => {
    const [s] = await db.query("select bytes_used from spaces where id=$1", [B.spaceId]);
    expect(Number(s.bytes_used)).toBeGreaterThan(30);
  });
  it("remember can save a confirmed note", async () => {
    const r: any = await as(A, (tx) => remember(tx, A, { note: "User said: always use metric units", kind: "preference", stance: "confirmed" }));
    expect(r).toMatchObject({ status: "saved", stance: "confirmed", where: "/profile" });
  });
});

describe("static tokens", () => {
  const authFor = (t: string) => new BearerTokenAuthenticator(db).authenticate(new Request("http://x/mcp", { headers: { authorization: `Bearer ${t}` } }));
  it("disconnects only this account's OAuth agents and every key sharing its selected label", async () => {
    const first = await issueToken(db, A.accountId, "shared-label");
    const rotated = await issueToken(db, A.accountId, "shared-label");
    const otherAccount = await issueToken(db, B.accountId, "shared-label");
    const otherApp = await issueToken(db, A.accountId, "another-app");
    await db.query("insert into agents (account_id, agent_id) values ($1,'oauth:shared-client'),($2,'oauth:shared-client')", [A.accountId, B.accountId]);

    await as(A, (tx) => disconnectAgents(tx, ["shared-label", "oauth:shared-client"]));
    expect(await authFor(first)).toBeNull();
    expect(await authFor(rotated)).toBeNull();
    expect(await authFor(otherAccount)).not.toBeNull();
    expect(await authFor(otherApp)).not.toBeNull();
    const getDisconnect = (p: Principal) => as(p, (tx) => tx.query("select oauth_disconnected_at from agents where agent_id='oauth:shared-client'"));
    expect(await getDisconnect(A)).toEqual([{ oauth_disconnected_at: expect.anything() }]);
    expect(await getDisconnect(B)).toEqual([{ oauth_disconnected_at: null }]);
  });

  it("expire", async () => {
    const t = await issueToken(db, A.accountId, "cli");
    expect(await authFor(t)).not.toBeNull();
    await db.query("update api_tokens set expires_at = now() - interval '1 minute' where client_label='cli'");
    expect(await authFor(t)).toBeNull();
  });
  it("rotate: new key works, old one gets a short grace", async () => {
    const t = await issueToken(db, A.accountId, "rot");
    const [row] = await db.query("select id from api_tokens where client_label='rot'");
    const t2 = await rotateToken(db, row.id, A.accountId, 0);
    expect(t2).toMatch(/^spc_/);
    expect(await authFor(t2!)).not.toBeNull();
    expect(await authFor(t)).toBeNull();
    expect(await rotateToken(db, row.id, B.accountId)).toBeNull(); // not B's key
  });
});

describe("HTTP limits", () => {
  it("413 on oversized bodies and 429 after repeated failed sign-ins", async () => {
    const handle = createHandler(db, new BearerTokenAuthenticator(db));
    const big = await handle(new Request("http://x/mcp", { method: "POST", headers: { "content-length": "900000", "x-forwarded-for": "9.9.9.1" }, body: "x" }));
    expect(big.status).toBe(413);
    let last = 0;
    for (let i = 0; i < 32; i++) {
      const r = await handle(new Request("http://x/mcp", { method: "POST", headers: { authorization: "Bearer spc_wrong", "x-forwarded-for": "9.9.9.2" }, body: "{}" }));
      last = r.status;
    }
    expect(last).toBe(429);
    const other = await handle(new Request("http://x/mcp", { method: "POST", headers: { "x-forwarded-for": "9.9.9.3" }, body: "{}" }));
    expect(other.status).toBe(401);
  });
  it("health reports the database", async () => {
    const r = await createHandler(db, new BearerTokenAuthenticator(db))(new Request("http://x/health"));
    expect(await r.json()).toMatchObject({ ok: true, db: "up" });
  });
  it("serves the OpenAI domain challenge as exact text/plain", async () => {
    const handle = createHandler(db, new BearerTokenAuthenticator(db));
    const r = await handle(new Request("http://x/.well-known/openai-apps-challenge"));
    const body = Buffer.from(await r.arrayBuffer());
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toMatch(/^text\/plain\b/);
    expect(body.equals(Buffer.from("Rs5X1vkMNN1dp5hCy78WgDk6CxHoLE0Lf7YrklIai9g"))).toBe(true);
  });
  it("serves the Muse domain challenge as exact text/plain", async () => {
    const handle = createHandler(db, new BearerTokenAuthenticator(db));
    const r = await handle(new Request("http://x/.well-known/muse-challenge/cf4e42759f308bb72ed683520952eb26e36af723672411bb74aacbda88999902"));
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toMatch(/^text\/plain\b/);
    expect(await r.text()).toBe("muse-challenge=cf4e42759f308bb72ed683520952eb26e36af723672411bb74aacbda88999902");
  });
});

it("isolates encrypted storage settings and rejects cross-space configuration", async () => {
  const { controlScope } = await import("../src/scope.js");
  await controlScope(db, A, async tx => {
    await tx.query("insert into space_storage values ($1,$2,'opaque','Postgres')",[A.spaceId,A.accountId]);
  });
  try {
    expect(await controlScope(db,B,tx=>tx.query("select * from space_storage"))).toEqual([]);
    await expect(controlScope(db,B,tx=>tx.query("insert into space_storage values ($1,$2,'opaque','Neon')",[B.spaceId,A.accountId]))).rejects.toThrow(/row-level security/);
    await expect(as(A,tx=>tx.query("select * from documents"))).rejects.toThrow(/Postgres/);
  } finally {
    await controlScope(db,A,tx=>tx.query("delete from space_storage"));
  }
});
