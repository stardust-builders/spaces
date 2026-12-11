import { afterAll, beforeAll, expect, it } from "vitest";
import { scoped, type Db } from "../src/db.js";
import { remember } from "../src/context.js";
import { looksSecret } from "../src/sensitive.js";
import { setupHaul } from "../src/onboarding.js";
import { freshDb, newPrincipal } from "./helpers.js";

let db: Db;
beforeAll(async () => { db = await freshDb(); });
afterAll(async () => { await db?.close(); });

it("refuses notes that hold a secret, and keeps ordinary numbers", async () => {
  for (const secret of [
    "My card is 4242 4242 4242 4242", "Work password: hunter2!", "OpenAI key sk-proj-abcdefghijklmnopqrstuvwx",
    "GitHub token ghp_abcdefghijklmnopqrstuvwxyz0123456789", "IBAN DE89 3704 0044 0532 0130 00", "SSN 123-45-6789",
    "הסיסמה: 12345678",
  ]) expect(looksSecret(secret), secret).toBe(true);
  for (const fine of [
    "Moved to Tel Aviv in 2024; flight LY 315 on 2026-12-03.", "Budget for the kitchen is 12,000 USD.",
    "Phone interviews on 2026-11-30 at 10:00.", "Prefers password managers over browser autofill.", "Order 1234567890123 arrived.",
  ]) expect(looksSecret(fine), fine).toBe(false);
  const p = await newPrincipal(db);
  const res: any = await scoped(db, p, (tx) => remember(tx, p, { note: "Bank login password is hunter2", topic: "money" }));
  expect(res.error).toBe("sensitive");
});

it("counts what each app brought since signup: current notes only, counted once", async () => {
  const p = await newPrincipal(db, "claude-web");
  const since = new Date(Date.now() - 60000).toISOString();
  const grok = { ...p, agentClientId: "grok" };
  await scoped(db, p, async (tx) => {
    await remember(tx, p, { note: "Works as a product designer at Acme.", topic: "work", kind: "fact" });
    const old: any = await remember(tx, p, { note: "Kitchen renovation starts in March 2027.", topic: "kitchen-renovation" });
    await remember(tx, p, { note: "Kitchen renovation now starts in April 2027.", topic: "kitchen-renovation", replaces_id: old.entry_id });
    await remember(tx, grok, { note: "Prefers short answers with the key point first.", topic: "profile", kind: "preference" });
    // A restatement by another app adds nothing.
    await remember(tx, grok, { note: "Works as a product designer at Acme.", topic: "work", kind: "fact" });
    const haul = await setupHaul(tx, since);
    expect(haul.total).toBe(3);
    expect(haul.byApp).toEqual({ claude: 2, grok: 1 });
    expect(haul.topics).toBe(3);
    // One transaction gives every save the same timestamp, so check membership rather than order here.
    expect(haul.recent).toContainEqual(expect.objectContaining({ app: "grok", slug: "@you", topic: "About you" }));
    expect(haul.recent.map((n) => n.text)).not.toContain("Kitchen renovation starts in March 2027.");
  });
  const other = await newPrincipal(db, "claude-web");
  expect((await scoped(db, other, (tx) => setupHaul(tx, since))).total).toBe(0);
});
