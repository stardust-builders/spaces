import { describe, expect, it } from "vitest";
import { scoped } from "../src/db.js";
import { freshDb, newPrincipal } from "./helpers.js";
import { createWebSession, revokeAllWebSessions, revokeWebSession, webSessionActive } from "../src/web-sessions.js";
import { deleteAccount } from "../src/manage.js";
import { purgeExpired } from "../src/maintenance.js";

describe("server-side web sessions", () => {
  it("are active until signed out, and only for their own account", async () => {
    const db = await freshDb();
    const a = await newPrincipal(db, "alice");
    const b = await newPrincipal(db, "bob");
    const sid = await createWebSession(db, a.accountId);
    expect(sid).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await webSessionActive(db, sid, a.accountId)).toBe(true);
    expect(await webSessionActive(db, sid, b.accountId)).toBe(false); // a cookie re-signed for another account
    expect(await webSessionActive(db, undefined, a.accountId)).toBe(false); // legacy cookie without sid
    expect(await webSessionActive(db, "x' or '1'='1", a.accountId)).toBe(false);
    await revokeWebSession(db, sid);
    expect(await webSessionActive(db, sid, a.accountId)).toBe(false);
  });

  it("sign out everywhere ends every session of the account only", async () => {
    const db = await freshDb();
    const a = await newPrincipal(db, "alice");
    const b = await newPrincipal(db, "bob");
    const [a1, a2, b1] = [await createWebSession(db, a.accountId), await createWebSession(db, a.accountId), await createWebSession(db, b.accountId)];
    expect(await revokeAllWebSessions(db, a.accountId)).toBe(2);
    expect(await webSessionActive(db, a1, a.accountId)).toBe(false);
    expect(await webSessionActive(db, a2, a.accountId)).toBe(false);
    expect(await webSessionActive(db, b1, b.accountId)).toBe(true);
  });

  it("end when the account is deleted, and expire after 14 days", async () => {
    const db = await freshDb();
    const a = await newPrincipal(db, "alice");
    const b = await newPrincipal(db, "bob");
    const sid = await createWebSession(db, a.accountId);
    await scoped(db, a, (tx) => deleteAccount(tx, a));
    expect(await webSessionActive(db, sid, a.accountId)).toBe(false);
    expect((await db.query("select count(*)::int n from web_sessions where id=$1", [sid]))[0].n).toBe(0);

    const old = await createWebSession(db, b.accountId);
    await db.query("update web_sessions set created_at = now() - interval '15 days' where id=$1", [old]);
    expect(await webSessionActive(db, old, b.accountId)).toBe(false);
  });

  it("are invisible to the tenant app role and purged a month after they end", async () => {
    const db = await freshDb();
    const a = await newPrincipal(db, "alice");
    await createWebSession(db, a.accountId);
    await expect(scoped(db, a, (tx) => tx.query("select * from web_sessions"))).rejects.toThrow(/permission denied/);
    const gone = await createWebSession(db, a.accountId);
    await db.query("update web_sessions set revoked_at = now() - interval '31 days' where id=$1", [gone]);
    expect((await purgeExpired(db)).web_sessions).toBe(1);
    expect((await db.query("select count(*)::int n from web_sessions where account_id=$1", [a.accountId]))[0].n).toBe(1);
  });

  it("before migration 009 is applied, behave as before instead of breaking sign-in (deploy bridge)", async () => {
    const db = await freshDb();
    const a = await newPrincipal(db, "alice");
    await db.exec("drop table web_sessions");
    expect(await createWebSession(db, a.accountId)).toBeUndefined();
    expect(await webSessionActive(db, undefined, a.accountId)).toBe(true);
    await expect(revokeWebSession(db, "a".repeat(43))).resolves.toBeUndefined();
    expect((await purgeExpired(db)).web_sessions).toBe(0);
  });
});
