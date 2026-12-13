import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { type Db } from "../src/db.js";
import { buildMcpServer } from "../src/mcp.js";
import { freshDb, newPrincipal } from "./helpers.js";
let db: Db;
beforeAll(async () => { db = await freshDb(); });
afterAll(async () => { await db.close(); });
it("search answers every odd input without an internal error", async () => {
  vi.stubEnv("LIBRARIAN", "off");
  const principal = await newPrincipal(db, "fuzz");
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await buildMcpServer(db, { principal }).connect(st);
  const client = new Client({ name: "t", version: "1" }); await client.connect(ct);
  const call = async (args: any) => { const t = ((await client.callTool({ name: "search", arguments: args })).content as any)[0].text; try { return JSON.parse(t); } catch { return { error: "proto", t }; } };
  await call({});
  await client.callTool({ name: "remember", arguments: { note: "Kitchen renovation budget is 40k, contractor Dana starts in March", topic: "kitchen" } });
  const qs = ["kitchen", "", "  ", "a", "%", "_", "\\", "'", "\"quoted\"", "a & b | !c", "kitchen:*", "(", "<->", "שיפוץ מטבח", "🙂🙂", "x".repeat(500), "café naïve", "C++ / C#", "foo\u0000bar", "SELECT * FROM", "a b c d e f g h i j k l m n o p q r s t u v w x y z", "1e309", "‮", "😀".repeat(200)];
  const bad: any[] = [];
  const variants = (q: string) => [{ query: q }, { query: q, keywords: "a,b" }, { query: q, include_archived: true }, { query: q, shape: "log" }, { query: q, cursor: "999999999999999999999" }, { query: q, cursor: "-5" }, { query: q, topic_id: "00000000-0000-0000-0000-000000000000" }, { query: q, topic_id: "kitchen" }, { query: q, topic_id: "/topics/kitchen" }, { query: q, keywords: ",,,%" }, { query: q, limit: 50 }];
  for (const q of qs) for (const v of variants(q)) { const r = await call(v); if (r.error === "internal") bad.push(v); }
  for (const v of [{ ids: ["n_doesnotexist"] }, { ids: ["/topics/x"] }, { ids: ["not-a-uuid"] }, { ids: ["00000000-0000-0000-0000-000000000000"] }, { ids: ["n_"] }, { ids: ["%"] }, { ids: ["/topics/kitchen/log"] }, { ids: ["n_" + "a".repeat(30)] }]) { const r = await call(v); if (r.error === "internal") bad.push(v); }
  expect(bad).toEqual([]);
}, 120000);
