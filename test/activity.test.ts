// Activity prototype (SPACES_ACTIVITY=1, off in production): recent activity notes lead get_context, once.
import { afterAll, beforeAll, expect, it } from "vitest";
import type { Db } from "../src/db.js";
import { scoped } from "../src/db.js";
import { freshDb, newPrincipal } from "./helpers.js";

process.env.SPACES_ACTIVITY = "1";
const { getContext, remember, KINDS } = await import("../src/context.js");
const { RULES } = await import("../src/rules.js");

let db: Db;
beforeAll(async () => { db = await freshDb(); });
afterAll(async () => { await db?.close(); });

it("shows the newest activity note in full at the top, without repeating it under Relevant", async () => {
  expect(KINDS).toContain("activity");
  const activity = RULES.find((r) => r.includes("kind 'activity'"));
  expect(activity).toContain("decisions, open items and the next step");
  expect(activity).toContain("Never copy conversations or drafts.");
  const p = await newPrincipal(db, "claude-code");
  const plan = "Kyoto plan in progress: day 1 Fushimi Inari, day 2 Arashiyama, day 3 Railway Museum (Nara dropped). " + "Ryokan needs a crib and a private bath. ".repeat(10) + "Next: book the ryokan.";
  await scoped(db, p, (tx) => remember(tx, p, { note: "Japan trip in late March 2027.", topic: "japan-trip", kind: "fact", stance: "confirmed" }));
  await scoped(db, p, (tx) => remember(tx, p, { note: plan, topic: "japan-trip", kind: "activity", stance: "confirmed" }));
  const out = await scoped(db, p, (tx) => getContext(tx, p, "continue the Kyoto plan"));
  expect(out).toContain("## Recent activity");
  expect(out).toContain("Next: book the ryokan.");
  expect(out.split("Railway Museum").length - 1).toBe(1);
});
