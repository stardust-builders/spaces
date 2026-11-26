import { afterAll, beforeAll, expect, it } from "vitest";
import { scoped, type Db } from "../src/db.js";
import { getContext, IMPORT_INTENT, looksSecret, remember, shouldOfferImport, userInstructions } from "../src/context.js";
import { setupHaul } from "../src/onboarding.js";
import { freshDb, newPrincipal } from "./helpers.js";

let db: Db;
beforeAll(async () => { db = await freshDb(); });
afterAll(async () => { await db?.close(); });

const logGetContext = (p: { accountId: string; agentClientId: string | null }) =>
  db.query("insert into calls (account_id, agent_id, tool, ok, latency_ms) values ($1,$2,'get_context',true,1)", [p.accountId, p.agentClientId]);

it("offers each new app to bring what it already knows, until it saves something", async () => {
  const p = await newPrincipal(db, "oauth:chatgpt");
  await scoped(db, p, async (tx) => {
    const ctx = await getContext(tx, p, "plan my week");
    expect(ctx).toContain("## Bring what you already know");
    expect(ctx).toMatch(/at most 20 items/);
    expect(ctx).toMatch(/Skip one-off questions[^\n]+sensitive \(health, money/);
  });
  await scoped(db, p, (tx) => remember(tx, p, { note: "Michael is building Spaces, a shared memory for AI apps.", topic: "spaces", stance: "confirmed" }));
  expect(await scoped(db, p, (tx) => getContext(tx, p, "plan my week"))).not.toContain("## Bring what you already know");
  // Another app on the same account still gets its own offer.
  const claude = { ...p, agentClientId: "oauth:claude" };
  expect(await scoped(db, claude, (tx) => shouldOfferImport(tx, claude))).toBe(true);
});

it("puts the offer in the server instructions, for apps that never call get_context", async () => {
  const p = await newPrincipal(db, "oauth:instructions");
  const text = await scoped(db, p, (tx) => userInstructions(tx, p));
  expect(text).toMatch(/## Bring what you already know\n[^\n]+offer once/);
  await scoped(db, p, (tx) => remember(tx, p, { note: "Lives in Haifa and works remotely.", topic: "profile", kind: "fact" }));
  expect(await scoped(db, p, (tx) => userInstructions(tx, p))).not.toContain("Bring what you already know");
});

it("gives the import steps whenever the user asks, even after the offer has lapsed", async () => {
  const p = await newPrincipal(db, "oauth:asked");
  await db.query("update accounts set created_at = now() - interval '90 days' where id=$1", [p.accountId]);
  await scoped(db, p, (tx) => remember(tx, p, { note: "Lives in Haifa and works remotely.", topic: "profile", kind: "fact" }));
  expect(await scoped(db, p, (tx) => getContext(tx, p, "plan my week"))).not.toContain("Bring what you already know");
  for (const task of ["Bring what you already know about me into Spaces.", "import your memories of me into Spaces", "save what you know about me to Spaces"]) {
    const ctx = await scoped(db, p, (tx) => getContext(tx, p, task));
    expect(ctx, task).toMatch(/## Bring what you already know\n+The user asked[\s\S]+at most 20 items/);
  }
  for (const task of ["What do you know about me?", "tell me everything you know about me", "move everything to next week", "import the CSV into my budget sheet"]) {
    expect(IMPORT_INTENT.test(task), task).toBe(false);
  }
});

it("stops offering after an app's first few get_context calls", async () => {
  const p = await newPrincipal(db, "oauth:grok");
  for (let i = 0; i < 2; i++) await logGetContext(p);
  expect(await scoped(db, p, (tx) => shouldOfferImport(tx, p))).toBe(true);
  await logGetContext(p);
  expect(await scoped(db, p, (tx) => shouldOfferImport(tx, p))).toBe(false);
});

it("doesn't offer in an older account or to the web app", async () => {
  const p = await newPrincipal(db, "oauth:older");
  await db.query("update accounts set created_at = now() - interval '45 days' where id=$1", [p.accountId]);
  expect(await scoped(db, p, (tx) => shouldOfferImport(tx, p))).toBe(false);
  const web = { ...(await newPrincipal(db, "x")), agentClientId: "web" };
  expect(await scoped(db, web, (tx) => shouldOfferImport(tx, web))).toBe(false);
});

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
