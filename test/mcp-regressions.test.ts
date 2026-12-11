import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { search } from "../src/core.js";
import { scoped, type Db } from "../src/db.js";
import { withEmbeddingSettings } from "../src/embed.js";
import { buildMcpServer, runTool } from "../src/mcp.js";
import { looksSecret } from "../src/sensitive.js";
import { freshDb, newPrincipal } from "./helpers.js";

let db: Db;
beforeAll(async () => { db = await freshDb(); });
afterAll(async () => { await db.close(); });

it.each([
  "Authorization: Bearer abc123-opaque",
  "JWT eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.eightchars",
  "Slack token xoxb-1234-123456789",
  "AWS key AKIAABCDEFGHIJKLMNOP",
  "AWS account 123456789012",
  "AWS account ID: 1234-5678-9012",
  "random pA7wFm0VQscB2hR5qwMXtnD98jN4Yv",
  "-----BEGIN OPENSSH PRIVATE KEY-----",
  "PASSWORD=hunter2",
  "Card 4111-1111-1111-1111",
  "IBAN GB82 WEST 1234 5698 7654 32",
])("detects a credential or account number in %s", (value) => expect(looksSecret(value)).toBe(true));

it.each(["Released v3.12.42 on 2026-12-07", "Commits a1b2c3d and af012bc3d456", "התקבלה החלטה חדשה", "Use bearer authentication with the gateway"])(
  "accepts ordinary text in %s", (value) => expect(looksSecret(value)).toBe(false));

it("guards both MCP save tools without echoing blocked values", async () => {
  const principal = await newPrincipal(db, "guard-test");
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = buildMcpServer(db, { principal });
  const client = new Client({ name: "test", version: "1" });
  vi.stubEnv("LIBRARIAN", "off");
  try {
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    const call = async (name: string, args: Record<string, unknown>) => {
      const result = await client.callTool({ name, arguments: args });
      return JSON.parse((result.content as { text: string }[])[0].text);
    };
    const ownerEmail = "guard-test@example.com";
    const thirdParty = "friend@example.net";
    const artifact = { stance: "confirmed", shape: "skill", slug: "setup" };
    for (const [name, args, blocked, message] of [
      ["remember", { note: "Save this contact", topic: "contacts", keywords: [thirdParty] }, thirdParty, "email addresses"],
      ["remember", { note: "AWS account 123456789012", topic: "cloud" }, "123456789012", "account numbers"],
      ["write", { ...artifact, fields: { body: `Contact ${thirdParty}` } }, thirdParty, "email addresses"],
      ["write", { ...artifact, fields: { body: "Setup", metadata: { password: "fake-password" } } }, "fake-password", "passwords"],
    ] as const) {
      const result = await call(name, args);
      expect(result).toMatchObject({ error: "sensitive", message: expect.stringContaining(message) });
      expect(JSON.stringify(result)).not.toContain(blocked);
    }
    expect(await call("remember", { note: `My email is ${ownerEmail}.`, topic: "profile" })).toHaveProperty("entry_id");
    expect(await call("write", { ...artifact, fields: { title: "Setup", body: `---\nname: setup\ndescription: Setup steps\n---\nContact ${ownerEmail}` } })).toHaveProperty("id");
  } finally {
    await client.close();
    await server.close();
    vi.unstubAllEnvs();
  }
});

it("keeps seven concurrent searches available with malformed gateway vectors and handles invalid filters", async () => {
  const p = await newPrincipal(db, "search-test");
  const { remember } = await import("../src/context.js");
  vi.stubEnv("AI_GATEWAY_API_KEY", "test");
  const provider = vi.fn(async () => Response.json({ data: [{ embedding: ["1e999"] }] }));
  vi.stubGlobal("fetch", provider);
  try {
    await withEmbeddingSettings({ EMBEDDINGS: "gateway" }, async () => {
      await scoped(db, p, (tx) => remember(tx, p, { topic: "interviews", note: "Interview panel chose quartz and marble. חיפוש עבודה" }));
      const queries = Array.from({ length: 7 }, (_, i) => search(db, p, {
        any: true, query: `"Interview panel" — חיפוש עבודה! (round ${i})\0`, keywords: ["quartz", "marble", "חיפוש"],
      }, true));
      for (const result of await Promise.all(queries)) expect(result.results).toEqual([expect.objectContaining({ path: "/topics/interviews/log" })]);
      expect(provider).toHaveBeenCalled();
    });
    expect(await search(db, p, { query: "panel", topic_id: "interviews" }, true)).toMatchObject({ error: "invalid_input" });
    expect(await search(db, p, { cursor: "99999999999999999999" }, true)).toMatchObject({ error: "invalid_input" });
    expect((await search(db, p, { query: "Interview panel", include_archived: true }, true)).results).toContainEqual(expect.objectContaining({ path: "/topics/interviews/log" }));
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
});

it("writes bounded search diagnostics to both telemetry tables without input values", async () => {
  const principal = await newPrincipal(db, "logging-test");
  const value = "secret-query-marker";
  const error = Object.assign(new Error(`invalid input syntax for type uuid: "${value}"`), { code: "22P02" });
  await expect(runTool(db, { principal }, "search", { query: value }, async () => { throw error; }, true)).rejects.toBe(error);
  const [call] = await db.query("select detail from calls where account_id=$1", [principal.accountId]);
  const [toolCall] = await db.query("select response from tool_calls where account_id=$1", [principal.accountId]);
  expect(call.detail).toBe("Error [22P02]: invalid input syntax for type uuid");
  expect(toolCall.response.detail).toBe(call.detail);
});
