/**
 * The production runtime role (migration 010): every entry point works as spaces_runtime, and outside a tenant scope
 * it can't read note content or run DDL. (The emulation here keeps a superuser session underneath, so it can't test
 * that spaces_runtime is unable to SET ROLE back to the owner; in production the session user IS spaces_runtime.)
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Db } from "../src/db.js";
import { scoped } from "../src/db.js";
import { BearerTokenAuthenticator, issueToken } from "../src/auth.js";
import { createHandler } from "../src/handler.js";
import { resolveAccount } from "../src/identity.js";
import { generateCodes } from "../src/invites.js";
import { deleteAccount } from "../src/manage.js";
import { purgeExpired } from "../src/maintenance.js";
import { sweep } from "../src/librarian.js";
import { createWebSession, revokeWebSession, webSessionActive } from "../src/web-sessions.js";
import { newPrincipal, runtimeDb } from "./helpers.js";

let db: Db;
let owner: Db;
let server: Server;
let base: string;

beforeAll(async () => {
  ({ db, owner } = await runtimeDb());
  const handle = createHandler(db, new BearerTokenAuthenticator(db));
  server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
    const out = await handle(new Request(`http://localhost${req.url}`, { method: req.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined }));
    res.writeHead(out.status, Object.fromEntries(out.headers));
    res.end(Buffer.from(await out.arrayBuffer()));
  });
  await new Promise<void>((r) => server.listen(0, r));
  base = `http://localhost:${(server.address() as any).port}`;
});
afterAll(() => { server?.close(); });

describe("runtime role (spaces_runtime)", () => {
  it("runs as a role that can't bypass RLS", async () => {
    const [r] = await db.query<{ user: string; bypass: boolean; superuser: boolean }>(
      "select current_user as user, rolbypassrls as bypass, rolsuper as superuser from pg_roles where rolname = current_user");
    expect(r).toEqual({ user: "spaces_runtime", bypass: false, superuser: false });
  });

  it("signs up (seeding starter notes), serves the whole MCP surface, and deletes the account", async () => {
    const r = await resolveAccount(db, { sub: "user_rt", email: "rt@example.com" }, { source: "web" });
    expect(r.kind).toBe("account");
    const accountId = (r as { accountId: string }).accountId;
    expect((await owner.query("select count(*)::int n from documents where account_id=$1", [accountId]))[0].n).toBeGreaterThan(2);

    const token = await issueToken(db, accountId, "rt-app");
    const c = new Client({ name: "rt", version: "1.0.0" });
    await c.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
    const text = (x: any) => x.content[0].text as string;
    expect(text(await c.callTool({ name: "remember", arguments: { note: "Runtime role saves notes.", topic: "runtime", stance: "confirmed" } }))).toContain("saved");
    expect(text(await c.callTool({ name: "get_context", arguments: { task: "runtime role" } }))).toContain("Runtime role saves notes");
    expect(text(await c.callTool({ name: "search", arguments: { query: "runtime" } }))).toContain("Runtime role saves notes");
    await c.close();
    const auth = { headers: { authorization: `Bearer ${token}` } };
    expect(JSON.stringify(await (await fetch(`${base}/export`, auth)).json())).toContain("Runtime role saves notes");
    expect(await (await fetch(`${base}/context?task=runtime`, auth)).text()).toContain("Runtime role saves notes");

    const [sp] = await db.query("select id from spaces where account_id=$1", [accountId]);
    const p = { accountId, spaceId: sp.id, actorAccountId: accountId, agentClientId: "web" };
    const sid = await createWebSession(db, accountId);
    expect(await webSessionActive(db, sid, accountId)).toBe(true);
    await scoped(db, p, (tx) => deleteAccount(tx, p));
    expect(await webSessionActive(db, sid, accountId)).toBe(false);
    expect((await owner.query("select count(*)::int n from documents where account_id=$1", [accountId]))[0].n).toBe(0);
  });

  it("provisions through an invite code in invite-only mode", async () => {
    const prev = [process.env.INVITE_ONLY, process.env.ADMIN_EMAILS];
    Object.assign(process.env, { INVITE_ONLY: "1", ADMIN_EMAILS: "admin@example.com" });
    try {
      const admin = await newPrincipal(db, "admin");
      const [code] = await generateCodes(db, { createdBy: admin.accountId });
      expect(await resolveAccount(db, { sub: "user_inv", email: "inv@example.com" }, { source: "web" })).toMatchObject({ kind: "held" });
      expect(await resolveAccount(db, { sub: "user_inv", email: "inv@example.com" }, { invite: code, source: "web" })).toMatchObject({ kind: "account" });
    } finally {
      ["INVITE_ONLY", "ADMIN_EMAILS"].forEach((k, i) => { if (prev[i] === undefined) delete process.env[k]; else process.env[k] = prev[i]; });
    }
  });

  it("holds new signups on the waitlist once the account cap is reached", async () => {
    const prev = [process.env.INVITE_ONLY, process.env.SIGNUP_CAP, process.env.ADMIN_EMAILS];
    Object.assign(process.env, { INVITE_ONLY: "0", ADMIN_EMAILS: "admin@example.com" });
    try {
      const counted = (await owner.query("select count(*)::int n from accounts where email is null or email !~ '^e2e\\+[a-z0-9-]+@spacesmem\\.test$'"))[0].n;
      await owner.query("insert into accounts (email) values ('e2e+capcheck-x@spacesmem.test')");
      process.env.SIGNUP_CAP = String(counted + 1);
      expect(await resolveAccount(db, { sub: "user_cap1", email: "cap1@example.com" }, { source: "web" })).toMatchObject({ kind: "account" });
      expect(await resolveAccount(db, { sub: "user_cap2", email: "cap2@example.com" }, { source: "web" })).toMatchObject({ kind: "held" });
      // Known people and admins still get in at the cap, and an invite code lets a waiting person in.
      expect(await resolveAccount(db, { sub: "user_cap1", email: "cap1@example.com" }, { source: "web" })).toMatchObject({ kind: "account" });
      expect(await resolveAccount(db, { sub: "user_cap_admin", email: "admin@example.com" }, { source: "web" })).toMatchObject({ kind: "account" });
      const [code] = await generateCodes(db, { createdBy: (await resolveAccount(db, { sub: "user_cap_admin", email: "admin@example.com" }) as { accountId: string }).accountId });
      expect(await resolveAccount(db, { sub: "user_cap2", email: "cap2@example.com" }, { invite: code, source: "web" })).toMatchObject({ kind: "account" });
      // Raising the cap lets the next person straight in.
      process.env.SIGNUP_CAP = String(counted + 10);
      expect(await resolveAccount(db, { sub: "user_cap3", email: "cap3@example.com" }, { source: "mcp:x" })).toMatchObject({ kind: "account" });
    } finally {
      ["INVITE_ONLY", "SIGNUP_CAP", "ADMIN_EMAILS"].forEach((k, i) => { if (prev[i] === undefined) delete process.env[k]; else process.env[k] = prev[i]; });
    }
  });

  it("can't read or write note content outside a tenant scope", async () => {
    const p = await newPrincipal(db, "victim");
    expect((await owner.query("select count(*)::int n from documents where account_id=$1", [p.accountId]))[0].n).toBeGreaterThan(0);
    for (const t of ["documents", "revisions", "topics", "chunks"]) {
      expect((await db.query(`select count(*)::int n from ${t}`))[0].n, t).toBe(0);
    }
    await expect(db.query("insert into topics (account_id, space_id, slug, title) values ($1,$2,'x','x')", [p.accountId, p.spaceId]))
      .rejects.toThrow(/row-level security/);
    expect(await db.query("update documents set body='pwned' returning id")).toEqual([]);
    expect(await db.query("delete from revisions returning id")).toEqual([]);
  });

  it("can't run DDL or rewrite migrations", async () => {
    await expect(db.exec("create table evil (x int)")).rejects.toThrow(/permission denied/);
    await expect(db.exec("drop table documents")).rejects.toThrow(/must be owner/);
    await expect(db.exec("alter table accounts disable row level security")).rejects.toThrow(/must be owner/);
    await expect(db.query("delete from schema_migrations")).rejects.toThrow(/permission denied/);
  });

  it("runs the daily jobs: librarian sweep finds spaces by id only, purge, sessions", async () => {
    expect(await sweep(db, { model: { name: "noop" } as any, maxSpaces: 0 })).toEqual({ spaces: 0, results: [] });
    const rows = await db.query("select * from librarian_spaces_with_new_notes('librarian', 50)");
    for (const r of rows) expect(Object.keys(r).sort()).toEqual(["account_id", "space_id"]);
    expect(await purgeExpired(db)).toMatchObject({ calls: expect.any(Number), web_sessions: expect.any(Number) });
    const p = await newPrincipal(db, "sess");
    const sid = await createWebSession(db, p.accountId);
    await revokeWebSession(db, sid);
    expect(await webSessionActive(db, sid, p.accountId)).toBe(false);
  });
});

describe("deploy bridge before migration 010", () => {
  it("the sweep still finds spaces (as the owner) when the function doesn't exist yet", async () => {
    const { freshDb } = await import("./helpers.js");
    const { remember } = await import("../src/context.js");
    const odb = await freshDb();
    const p = await newPrincipal(odb, "bridge");
    await scoped(odb, p, (tx) => remember(tx, p, { note: "Bridge note.", topic: "bridge", stance: "confirmed" }));
    const opts = { model: { name: "noop" } as any, maxSpaces: 50, deadlineMs: -1 }; // list spaces, run none
    expect((await sweep(odb, opts)).spaces).toBe(1);
    await odb.exec("drop function librarian_spaces_with_new_notes(text, int)");
    expect((await sweep(odb, opts)).spaces).toBe(1);
  });
});
