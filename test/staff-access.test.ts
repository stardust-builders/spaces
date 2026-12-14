// Staff access shows up in the user's own Activity access log, and only there.
import { afterAll, beforeAll, expect, it } from "vitest";
import type { Db } from "../src/db.js";
import { scoped } from "../src/db.js";
import { logStaffAccess, STAFF_TOOL } from "../src/staff.js";
import { freshDb, newPrincipal } from "./helpers.js";

let db: Db;
beforeAll(async () => { db = await freshDb(); });
afterAll(async () => { await db?.close(); });

const staffRows = (p: { accountId: string; spaceId: string }) =>
  scoped(db, p, (tx) => tx.query<{ n: number; detail: string }>("select count(*)::int n, max(detail) detail from calls where tool=$1", [STAFF_TOOL]));

it("logs staff access to the user's space as metadata, invisible to other tenants", async () => {
  const a = await newPrincipal(db, "claude-code");
  const b = await newPrincipal(db, "claude-code");
  await logStaffAccess(db, a.accountId, a.spaceId, "export");
  expect((await staffRows(a))[0]).toEqual({ n: 1, detail: "export" });
  expect((await staffRows(b))[0].n).toBe(0);
});
