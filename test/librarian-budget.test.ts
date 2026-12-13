import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { scoped, type Db } from "../src/db.js";
import type { Principal } from "../src/core.js";
import { remember } from "../src/context.js";
import * as m from "../src/manage.js";
import { tidy, type LibrarianModel } from "../src/librarian.js";
import { freshDb, newPrincipal } from "./helpers.js";

const dbs: Db[] = [];
afterAll(async () => { for (const d of dbs) await d.close(); });
const ENV = { ...process.env };
beforeEach(() => { process.env.LIBRARIAN_SPACE_DAILY_USD = "10"; process.env.LIBRARIAN_SPACE_MONTHLY_USD = "10"; });
afterEach(() => { process.env = { ...ENV }; vi.restoreAllMocks(); });

const save = (db: Db, p: Principal, note: string, topic: string) =>
  scoped(db, p, (tx) => remember(tx, p, { note, topic, stance: "confirmed" }));
const summary = { summary: "s", current: [], open_questions: [], outdated: [] };

/** A model priced like Opus 5 (unknown name): one call's worst-case estimate is about $0.40. Reports $0.30 per call.
 *  The first call waits for `release`, so a second run can try to start while it is in flight. */
function slowModel() {
  let release!: () => void;
  let inFlight!: () => void;
  const released = new Promise<void>((r) => { release = r; });
  const started = new Promise<void>((r) => { inFlight = r; });
  let calls = 0;
  const model: LibrarianModel = {
    name: "test-unpriced-model",
    async json() {
      if (calls++ === 0) { inFlight(); await released; }
      return { data: summary, usage: { input: 1000, output: 100, cacheRead: 0, cacheWrite: 0, cost: 0.3 } };
    },
  };
  return { model, release, started, calls: () => calls };
}

async function setup() {
  const db = await freshDb(); dbs.push(db);
  return db;
}
const runs = (db: Db, p: Principal) => scoped(db, p, (tx) => tx.query<{ status: string; calls: number; cost: number; error: string | null }>(
  "select status, calls, cost_usd::float cost, error from librarian_runs order by id"));

describe("librarian spend caps", () => {
  it("concurrent runs in different spaces can't overshoot the overall monthly cap", async () => {
    const db = await setup();
    process.env.LIBRARIAN_MONTHLY_USD = "0.5";
    const a = await newPrincipal(db, "a"); const b = await newPrincipal(db, "b");
    await save(db, a, "Chose quartz countertops.", "kitchen");
    await save(db, a, "Cabinets on March 3.", "kitchen");
    await save(db, b, "Tomatoes in the south bed.", "garden");
    await save(db, b, "Drip timer at 6am.", "garden");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const slow = slowModel();
    const runA = tidy(db, a, "manual", slow.model);
    await slow.started; // A's first call is in flight with its estimate reserved
    const rb = await tidy(db, b, "manual", slow.model);
    expect(rb).toMatchObject({ ran: true, reason: "monthly_budget" });
    expect(slow.calls()).toBe(1); // B never called the model
    slow.release();
    expect(await runA).toMatchObject({ ran: true });
    expect((await runs(db, a))[0]).toMatchObject({ status: "ok", calls: 1 });
    expect((await runs(db, a))[0].cost).toBeCloseTo(0.3); // reservation settled to the real cost
    expect((await runs(db, b))[0]).toMatchObject({ status: "ok", calls: 0, cost: 0, error: "monthly_budget" });
    expect(warn.mock.calls.map((c) => String(c[0])).some((l) => l.startsWith("[librarian] monthly budget reached"))).toBe(true);
  });

  it("two triggers for the same space start one run", async () => {
    const db = await setup();
    process.env.LIBRARIAN_MONTHLY_USD = "100";
    const a = await newPrincipal(db, "a");
    await save(db, a, "Chose quartz countertops.", "kitchen");
    await save(db, a, "Cabinets on March 3.", "kitchen");
    const slow = slowModel();
    const results = Promise.all([tidy(db, a, "manual", slow.model), tidy(db, a, "manual", slow.model)]);
    await slow.started;
    slow.release();
    const reasons = (await results).map((r) => r.ran ? "ran" : r.reason).sort();
    expect(reasons).toEqual(["already_running", "ran"]);
    expect(await runs(db, a)).toHaveLength(1);
  });

  it("keeps the month's spend when an account with librarian runs is deleted", async () => {
    const db = await setup();
    process.env.LIBRARIAN_MONTHLY_USD = "0.4";
    const gone = await newPrincipal(db, "gone");
    await scoped(db, gone, (tx) => tx.query("insert into librarian_runs (account_id, space_id, trigger, status, cost_usd) values ($1,$2,'manual','ok',0.4)",
      [gone.accountId, gone.spaceId]));
    await scoped(db, gone, (tx) => m.deleteAccount(tx, gone));
    expect(await db.query("select 1 from accounts where id=$1", [gone.accountId])).toHaveLength(0);
    const p = await newPrincipal(db, "stays");
    await save(db, p, "Chose quartz countertops.", "kitchen");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const slow = slowModel(); slow.release();
    expect(await tidy(db, p, "manual", slow.model)).toEqual({ ran: false, reason: "monthly_budget" });
    expect(slow.calls()).toBe(0);
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/^\[librarian\] monthly budget reached: space=\S+ spent=\$0\.4000 cap=\$0\.40$/));
  });

  it("logs a line when a space cap blocks a run", async () => {
    const db = await setup();
    process.env.LIBRARIAN_MONTHLY_USD = "100";
    process.env.LIBRARIAN_SPACE_DAILY_USD = "0.05";
    const p = await newPrincipal(db, "p");
    await scoped(db, p, (tx) => tx.query("insert into librarian_runs (account_id, space_id, trigger, status, cost_usd) values ($1,$2,'manual','ok',0.05)",
      [p.accountId, p.spaceId]));
    await save(db, p, "Chose quartz countertops.", "kitchen");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const slow = slowModel(); slow.release();
    expect(await tidy(db, p, "manual", slow.model)).toEqual({ ran: false, reason: "space_daily_budget" });
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/^\[librarian\] space daily budget reached: /));
  });
});
