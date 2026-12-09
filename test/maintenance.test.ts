import { describe, expect, it } from "vitest";
import { freshDb, newPrincipal } from "./helpers.js";
import { purgeExpired, safeErrorDetail } from "../src/maintenance.js";

describe("log retention purge", () => {
  it("deletes call logs older than 90 days and stale rate-limit windows, and keeps recent ones", async () => {
    const db = await freshDb();
    const p = await newPrincipal(db);
    for (const days of [91, 200, 89, 0]) {
      await db.query(`insert into calls (account_id, tool, ok, ts) values ($1, 'search', true, now() - make_interval(days => $2))`, [p.accountId, days]);
      await db.query(`insert into tool_calls (account_id, tool, at) values ($1, 'search', now() - make_interval(days => $2))`, [p.accountId, days]);
    }
    await db.query(`insert into rate_limits (key, window_start, count) values ('ip:x', now() - interval '3 days', 1), ('ip:y', now(), 1)`);
    const before = (await db.query<{ n: number }>("select count(*)::int n from calls where tool='search'"))[0].n;

    expect(await purgeExpired(db, 1)).toEqual({ calls: 2, tool_calls: 2, rate_limits: 1, web_sessions: 0 });
    expect((await db.query<{ n: number }>("select count(*)::int n from calls where tool='search'"))[0].n).toBe(before - 2);
    expect((await db.query<{ n: number }>("select count(*)::int n from calls where ts < now() - interval '90 days'"))[0].n).toBe(0);
    expect((await db.query<{ n: number }>("select count(*)::int n from tool_calls where at < now() - interval '90 days'"))[0].n).toBe(0);
    expect((await db.query<{ key: string }>("select key from rate_limits")).map((r) => r.key)).toEqual(["ip:y"]);
    expect(await purgeExpired(db)).toEqual({ calls: 0, tool_calls: 0, rate_limits: 0, web_sessions: 0 });
  });
});

describe("safeErrorDetail", () => {
  it("drops Postgres messages and details, which can quote user content", async () => {
    const db = await freshDb();
    const secret = "my-secret-diagnosis";
    let caught: unknown;
    await db.query("create table t (v text unique)");
    await db.query("insert into t values ($1)", [secret]);
    try { await db.query("insert into t values ($1)", [secret]); } catch (e) { caught = e; }
    expect(caught).toBeTruthy();
    expect(JSON.stringify(caught, Object.getOwnPropertyNames(caught as object))).toContain(secret); // the raw error leaks it
    const detail = safeErrorDetail(caught);
    expect(detail).not.toContain(secret);
    expect(detail).toMatch(/^postgres 23505/);
  });

  it("keeps name, message and code frames for other errors", () => {
    const d = safeErrorDetail(new TypeError("x is not a function"));
    expect(d).toMatch(/^TypeError: x is not a function \| at /);
    expect(d.length).toBeLessThanOrEqual(500);
  });
});
