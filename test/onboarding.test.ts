import { afterAll, beforeAll, expect, it } from "vitest";
import { scoped, type Db } from "../src/db.js";
import { remember } from "../src/context.js";
import { newestSetupNote, nextSetup, parseSetup, parseSetupUpdate, updateSetup } from "../src/onboarding.js";
import { freshDb, newPrincipal } from "./helpers.js";

const time = "2026-11-22T09:00:00.000Z";
const later = "2026-11-22T09:01:00.000Z";
let db: Db;
beforeAll(async () => { db = await freshDb(); });
afterAll(async () => { await db?.close(); });

it("validates setup updates and preserves the start time when resuming a step", () => {
  expect(parseSetupUpdate({ action: "visit", step: 4, app: "unknown" })).toBeNull();
  expect(parseSetupUpdate({ action: "visit", step: 6, app: "claude" })).toBeNull();
  expect(parseSetup({ step: 3, connected: ["claude", "bad", "claude"] })).toMatchObject({ step: 3, connected: ["claude"] });
  const connect = nextSetup({ connected: [] }, { action: "visit", step: 2, app: "claude" }, time);
  expect(nextSetup(connect, { action: "visit", step: 2, app: "claude" }, later).step_started_at).toBe(time);
  expect(nextSetup(connect, { action: "connected", app: "cursor" }, later)).toEqual(connect);
  const done = nextSetup(connect, { action: "connected", app: "claude" }, time);
  expect(done).toMatchObject({ step: 5, connected: ["claude"] });
  const trying = nextSetup(done, { action: "visit", step: 3, app: "claude" }, time);
  const preview = nextSetup(trying, { action: "visit", step: 4, app: "claude" }, later);
  expect(preview).toMatchObject({ note_started_at: time, step_started_at: later, step: 4 });
  expect(nextSetup(preview, { action: "skip" }, later).skipped_at).toBe(later);
  expect(nextSetup(preview, { action: "done" }, later).done_at).toBe(later);
});

it("persists each account's own skipped and completed setup progress", async () => {
  const p = await newPrincipal(db);
  const other = await newPrincipal(db);
  await updateSetup(db, p.accountId, { action: "visit", step: 2, app: "cursor" });
  await updateSetup(db, p.accountId, { action: "connected", app: "cursor" });
  const skipped = await updateSetup(db, p.accountId, { action: "skip" });
  expect(skipped).toMatchObject({ step: 5, connected: ["cursor"], skipped_at: expect.any(String) });
  const [account] = await db.query("select onboarding from accounts where id=$1", [p.accountId]);
  expect(account.onboarding).toEqual(JSON.parse(JSON.stringify(skipped)));
  expect(await db.query("select onboarding from accounts where id=$1", [other.accountId])).toEqual([{ onboarding: {} }]);
});

it("finds a newly saved note by the selected app without mixing in other accounts or apps", async () => {
  const p = await newPrincipal(db, "claude-web");
  const other = await newPrincipal(db, "claude-web");
  const since = new Date(Date.now() - 60000).toISOString();
  await scoped(db, p, async (tx) => {
    const saved = await remember(tx, p, { note: "Prefers short answers with the key point first.", kind: "preference" });
    await remember(tx, { ...p, agentClientId: "grok" }, { note: "Packing hiking boots." });
    expect(await newestSetupNote(tx, since, "claude")).toMatchObject({ id: saved.entry_id, slug: "@you", topic: "About you" });
    expect(await newestSetupNote(tx, since, "cursor")).toBeNull();
    expect(await newestSetupNote(tx, "2099-01-01", "claude")).toBeNull();
  });
  expect(await scoped(db, other, (tx) => newestSetupNote(tx, since, "claude"))).toBeNull();
});
