import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { scoped, type Db } from "../src/db.js";
import { getContext, profileEssentials, remember } from "../src/context.js";
import { search } from "../src/core.js";
import { chunkDocument, covers, isDuplicate, retrieve, sameSubject, terms } from "../src/retrieval.js";
import { freshDb, newPrincipal } from "./helpers.js";
import type { Principal } from "../src/core.js";

let db: Db; let A: Principal; let B: Principal;
const rem = (p: Principal, input: any) => scoped(db, p, (tx) => remember(tx, p, input)) as Promise<any>;

beforeAll(async () => {
  db = await freshDb();
  A = await newPrincipal(db, "alice"); B = await newPrincipal(db, "bob");
  await rem(A, { note: "Ari's pediatrician is Dr. Yael Shapiro at Maccabi Ramat Aviv.", topic: "family-health", kind: "fact", at: "2025-12-09" });
  await rem(A, { note: "Renovation budget set at 160,000 ILS.", topic: "home-renovation", kind: "decision", at: "2026-01-09" });
  await rem(A, { note: "Switched Ari to a new pediatrician, Dr. Daniel Oren at Maccabi Dizengoff.", topic: "family-health", kind: "decision", at: "2026-05-25" });
  await rem(B, { note: "Bob's pediatrician is Dr. Secret.", topic: "family-health", kind: "fact" });
});
afterAll(() => db?.close());

describe("chunking", () => {
  it("splits log entries, profile bullets and overview sections; skips empty templates; reads markers", () => {
    const log = chunkDocument("log", "Log", "# T — log\n- 2026-01-01 · confirmed · decision — Chose oak. (keywords: עץ אלון)\n- 2026-02-01 · proposed · fact — Old fact (superseded 2026-03-01)\n");
    expect(log.map((c) => [c.entry_date, c.kind, c.text, c.keywords, c.superseded])).toEqual([
      ["2026-01-01", "decision", "Chose oak.", "עץ אלון", false], ["2026-02-01", "fact", "Old fact", null, true]]);
    expect(chunkDocument("overview", "Trip", "# Trip\n\n## Current state\n\n## Open questions\n")).toEqual([]);
    expect(chunkDocument("overview", "Trip", "# Trip\n\n## Current state\n\nBooked Kyoto.\n")[0]).toMatchObject({ heading: "Current state", text: "Booked Kyoto." });
  });
  it("tokenizes Hebrew prefixes and English plurals", () => {
    expect(terms("לחיפוש budgets")).toEqual(expect.arrayContaining(["חיפוש", "budget"]));
  });
});

describe("ranking + versions", () => {
  it("shows the newest version first and tags the older one", async () => {
    const out = await scoped(db, A, (tx) => getContext(tx, A, "who is Ari's pediatrician"));
    expect(out.indexOf("Daniel Oren")).toBeGreaterThan(0);
    expect(out.indexOf("Daniel Oren")).toBeLessThan(out.indexOf("Yael Shapiro"));
    expect(out).toMatch(/Yael Shapiro[^\n]*\(older/);
    expect(out).not.toContain("Dr. Secret");
  });
  it("returns no items for unrelated tasks", async () => {
    const out = await scoped(db, A, (tx) => getContext(tx, A, "when did the Berlin Wall fall"));
    expect(out).toMatch(/no saved notes match/);
  });
  it("agent keywords bridge languages", async () => {
    const he = await scoped(db, A, (tx) => getContext(tx, A, "מה התקציב לשיפוץ", ["renovation budget"]));
    expect(he).toContain("160,000");
  });
  it("search returns entry-level snippets with entry metadata", async () => {
    const r: any = await scoped(db, A, (tx) => search(tx, A, { query: "renovation budget" }));
    expect(r.results[0]).toMatchObject({ entry_date: "2026-01-09", kind: "decision" });
    expect(r.results[0].snippet).toContain("160,000");
  });
});

describe("remember quality", () => {
  it("dedupes paraphrases but not notes about other people or numbers", () => {
    expect(isDuplicate("Ari's pediatrician: Dr. Yael Shapiro, Maccabi Ramat Aviv.", "Ari's pediatrician is Dr. Yael Shapiro at Maccabi Ramat Aviv.")).toBe(true);
    expect(isDuplicate("Yoav's dentist is also Dr. Ronen Levi on Dizengoff 99.", "Dana's dentist is Dr. Ronen Levi on Dizengoff 99.")).toBe(false);
    expect(isDuplicate("Budget: 45,000 ILS.", "Budget: 40,000 ILS.")).toBe(false);
    expect(sameSubject("Renovation budget raised to 185,000 ILS", "Renovation budget set at 160,000 ILS")).toBe(true);
  });
  it("reuses a similar topic instead of creating a twin", async () => {
    const r = await rem(A, { note: "Contractor is Avi Mizrahi.", topic: "renovation", kind: "fact" });
    expect(r).toMatchObject({ status: "saved", topic: "home-renovation" });
    expect(r.created_topic).toBe(false);
  });
  it("replaces marks the old entry superseded in the Markdown and hides it", async () => {
    const r = await rem(A, { note: "Renovation budget raised to 185,000 ILS.", topic: "home-renovation", kind: "decision", replaces: "budget 160,000" });
    expect(r.superseded).toMatchObject({ date: "2026-01-09" });
    const [d] = await db.query("select body from documents where space_id=$1 and path='/topics/home-renovation/log'", [A.spaceId]);
    expect(d.body).toMatch(/160,000 ILS\. \(superseded \d{4}-\d{2}-\d{2}\)/);
    const hits = await scoped(db, A, (tx) => retrieve(tx, A, "renovation budget"));
    expect(hits[0].text).toContain("185,000");
  });
  it("a vague replaces does not supersede an unrelated note", async () => {
    const r = await rem(A, { note: "Flights to Japan moved to April 2.", topic: "japan-trip", kind: "decision", replaces: "budget" });
    expect(r.superseded).toBeUndefined();
  });
  it("preferences changed later drop out of the profile summary", () => {
    const body = "# Profile\n\n## Remembered\n\n- 2025-12-10 · confirmed · preference — Dana prefers an aisle seat on flights.\n- 2026-09-02 · confirmed · preference — Dana now wants a window seat on flights.\n";
    const s = profileEssentials(body);
    expect(s).toContain("window seat"); expect(s).not.toContain("aisle");
  });
});

describe("chunks isolation", () => {
  it("RLS confines chunks to the tenant", async () => {
    const rows = await scoped(db, A, (tx) => tx.query("select distinct space_id from chunks"));
    expect(rows.map((r) => r.space_id)).toEqual([A.spaceId]);
    await expect(scoped(db, A, (tx) => tx.query("insert into chunks (account_id, space_id, document_id, shape, ordinal, text) select $1,$2,id,'log',0,'x' from documents limit 1", [B.accountId, B.spaceId]))).rejects.toThrow();
  });
});

describe("dedupe identifiers", () => {
  it("notes differing only in an id/code are not duplicates", () => {
    expect(isDuplicate("Smoke mwn9aqqw: chose quartz countertops.", "Smoke mwn98jiy: chose quartz countertops.")).toBe(false);
    expect(isDuplicate("Smoke mwn9aqqw: chose quartz countertops", "Smoke mwn9aqqw: chose quartz countertops.")).toBe(true);
  });
});

describe("notes that differ only by a name or a label are both kept", () => {
  const long = (who: string, part: string) => `${who} proofread handbook appendix ${part} and suggested shorter captions for the diagrams.`;
  it("a different person at the start", () => {
    expect(covers(long("Tobias", "B"), long("Ingrid", "B"))).toBe(false);
    expect(isDuplicate(long("Tobias", "B"), long("Ingrid", "B"))).toBe(false);
  });
  it("a different letter or code", () => {
    for (const [a, b] of [["B", "D"], ["A", "B"], ["B", "A"]]) {
      expect(covers(long("Tobias", a), long("Tobias", b))).toBe(false);
      expect(isDuplicate(long("Tobias", a), long("Tobias", b))).toBe(false);
    }
    expect(isDuplicate("The spring conference flight lands at JFK airport.", "The spring conference flight lands at LAX airport.")).toBe(false);
  });
  it("still skips real restatements", () => {
    expect(covers(long("Tobias", "B"), "Tobias proofread handbook appendix B.")).toBe(true);
    expect(covers("Prefers short answers with bullet points and working links in every chat.", "User prefers short answers with bullet points and working links.")).toBe(true);
    expect(isDuplicate("A budget of 45,000 ILS is approved for the kitchen.", "Budget of 45,000 ILS is approved for the kitchen.")).toBe(true);
  });
  it("remember saves both", async () => {
    expect((await rem(A, { note: long("Tobias", "B"), topic: "handbook", kind: "fact" })).status).toBe("saved");
    expect((await rem(A, { note: long("Ingrid", "D"), topic: "handbook", kind: "fact" })).status).toBe("saved");
    expect((await rem(A, { note: long("Ingrid", "D"), topic: "handbook", kind: "fact" })).status).toBe("duplicate");
  });
});

describe("gateway embeddings", () => {
  it("asks AI Gateway for zero-data-retention embeddings and degrades to words on failure", async () => {
    const { embedder, resetEmbedder } = await import("../src/embed.js");
    const env = { ...process.env };
    const realFetch = globalThis.fetch;
    const sent: any[] = [];
    try {
      Object.assign(process.env, { EMBEDDINGS: "gateway", AI_GATEWAY_API_KEY: "gw-key" });
      delete process.env.EMBEDDINGS_URL; delete process.env.EMBEDDINGS_API_KEY; delete process.env.EMBEDDINGS_MODEL;
      resetEmbedder();
      globalThis.fetch = (async (url: any, init: any) => {
        sent.push({ url: String(url), auth: init.headers.authorization, body: JSON.parse(init.body) });
        return new Response(JSON.stringify({ data: [{ embedding: [0.1, 0.2] }] }), { status: 200 });
      }) as any;
      const e = (await embedder())!;
      expect(await e.embed(["hello"], "query")).toEqual([[0.1, 0.2]]);
      expect(sent[0]).toMatchObject({ url: "https://ai-gateway.vercel.sh/v1/embeddings", auth: "Bearer gw-key",
        body: { model: "openai/text-embedding-3-small", input: ["hello"], providerOptions: { gateway: { zeroDataRetention: true } } } });
      globalThis.fetch = (async () => new Response("no ZDR provider", { status: 400 })) as any;
      await expect(e.embed(["hello"], "query")).rejects.toThrow("embeddings 400");
    } finally {
      globalThis.fetch = realFetch; process.env = env; resetEmbedder();
    }
  });
});
