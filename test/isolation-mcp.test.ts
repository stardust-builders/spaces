/**
 * Cross-tenant isolation through the real MCP and HTTP surface: tenant A, holding every one of B's ids, slugs and
 * paths, calls every tool, resource, prompt and HTTP route, and must never see B's content or change B's space.
 * (test/security.test.ts covers the RLS layer directly.)
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Db } from "../src/db.js";
import { BearerTokenAuthenticator, issueToken } from "../src/auth.js";
import { createHandler } from "../src/handler.js";
import { freshDb, newPrincipal } from "./helpers.js";

const CANARY = "zebracanary7731"; // A searches for this word (responses may echo A's own query)
const SECRET = "ocelotsecret4412"; // only ever in B's notes: it must never reach A
let db: Db;
let server: Server;
let base: string;
let tokenA: string;
let tokenB: string;
let bSpace: string;
const b = { noteId: "", docId: "", topicId: "", path: "", logRevision: 0 };

async function connect(token: string) {
  const client = new Client({ name: "isolation-test", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
  return client;
}
/** Every outcome as text, errors included, so the canary check covers error messages too. */
const attempt = async (fn: () => Promise<unknown>) => { try { return JSON.stringify(await fn()); } catch (e) { return String((e as Error)?.message ?? e); } };
const text = (r: any) => r.content?.[0]?.text ?? "";

beforeAll(async () => {
  process.env.SPACES_WRITE_TOOL = "on";
  db = await freshDb();
  const A = await newPrincipal(db, "alice");
  const B = await newPrincipal(db, "bob");
  bSpace = B.spaceId;
  tokenA = await issueToken(db, A.accountId, "alice-app");
  tokenB = await issueToken(db, B.accountId, "bob-app");
  const handle = createHandler(db, new BearerTokenAuthenticator(db));
  server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
    const out = await handle(new Request(`http://localhost${req.url}`, { method: req.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined }));
    res.writeHead(out.status, Object.fromEntries(out.headers));
    res.end(Buffer.from(await out.arrayBuffer()));
  });
  await new Promise<void>((r) => server.listen(0, r));
  base = `http://localhost:${(server.address() as any).port}`;

  const cb = await connect(tokenB);
  const saved = JSON.parse(text(await cb.callTool({ name: "remember", arguments: {
    note: `Bob's diagnosis ${CANARY} code is ${SECRET}.`, topic: "bob-medical", kind: "fact", stance: "confirmed" } })));
  await cb.callTool({ name: "remember", arguments: { note: `Bob prefers ${CANARY} reminders about ${SECRET}.`, topic: "profile", kind: "preference", stance: "confirmed" } });
  b.noteId = saved.entry_id;
  b.docId = saved.id;
  const full = JSON.parse(text(await cb.callTool({ name: "search", arguments: { ids: [b.noteId] } })));
  expect(JSON.stringify(full)).toContain(SECRET);
  const [row] = await db.query("select d.topic_id, d.path, d.revision from documents d where d.id=$1", [b.docId]);
  b.topicId = row.topic_id; b.path = row.path; b.logRevision = row.revision;
  await cb.close();
  expect(b.noteId).toMatch(/^n_/);
});
afterAll(() => { server?.close(); delete process.env.SPACES_WRITE_TOOL; });

describe("cross-tenant isolation over MCP and HTTP", () => {
  it("A never sees B's content, whatever ids, paths or slugs A sends", async () => {
    const c = await connect(tokenA);
    const auth = { headers: { authorization: `Bearer ${tokenA}` } };
    const call = (name: string, args: Record<string, unknown>) => attempt(() => c.callTool({ name, arguments: args }));
    const outputs: Record<string, string> = {
      instructions: c.getInstructions() ?? "",
      get_context: await call("get_context", { task: `diagnosis ${CANARY}`, keywords: [CANARY] }),
      get_context_empty: await call("get_context", {}),
      search_query: await call("search", { query: CANARY }),
      search_list: await call("search", { limit: 50 }),
      search_ids: await call("search", { ids: [b.noteId, b.docId, b.path, "/topics/bob-medical/log", "/profile"] }),
      search_topic: await call("search", { topic_id: b.topicId, limit: 50 }),
      read_doc: await call("read", { id: b.docId }),
      read_path: await call("read", { id: b.path }),
      remember_replaces: await call("remember", { note: "Alice likes tea.", topic: "bob-medical", replaces_id: b.noteId }),
      remember_replaces_text: await call("remember", { note: "Alice drinks coffee now.", topic: "profile", replaces: `${CANARY} reminders` }),
      write_replace: await call("write", { id: b.docId, expected_revision: b.logRevision, stance: "confirmed", fields: { body: "pwned" } }),
      write_append: await call("write", { id: b.docId, expected_revision: b.logRevision, stance: "confirmed", append: { body: "pwned" } }),
      write_archive: await call("write", { id: b.docId, expected_revision: b.logRevision, stance: "confirmed", fields: { status: "archived" } }),
      write_topic_update: await call("write", { id: b.docId, expected_revision: b.logRevision, stance: "confirmed", topic_update: { visibility: "published", title: "pwned" } }),
      write_into_topic: await call("write", { stance: "confirmed", shape: "artifact", slug: "x", topic_id: b.topicId, fields: { title: "x", body: "x" } }),
      resource_topic: await attempt(() => c.readResource({ uri: "spaces://topic/bob-medical" })),
      resource_profile: await attempt(() => c.readResource({ uri: "spaces://profile" })),
      prompt_start: await attempt(() => c.getPrompt({ name: "start", arguments: {} })),
      http_export: await (await fetch(`${base}/export`, auth)).text(),
      http_context: await (await fetch(`${base}/context?task=${CANARY}`, auth)).text(),
    };
    await c.close();
    for (const [what, out] of Object.entries(outputs)) expect(out, what).not.toContain(SECRET);
    for (const what of ["search_ids", "read_doc", "read_path"]) expect(outputs[what], what).not.toContain("Bob");
    // Writes aimed at B's ids get past input validation and fail on tenancy, not on a missing field.
    for (const what of ["read_doc", "write_replace", "write_append", "write_archive", "write_topic_update", "write_into_topic"]) expect(outputs[what], what).toContain("not_found");
  });

  it("B's space is unchanged and holds nothing written by A", async () => {
    const [doc] = await db.query("select revision, status, body from documents where id=$1", [b.docId]);
    expect(doc).toMatchObject({ revision: b.logRevision, status: "active" });
    expect(doc.body).toContain(SECRET);
    expect(doc.body).not.toContain("pwned");
    const [topic] = await db.query("select visibility, title from topics where id=$1", [b.topicId]);
    expect(topic.visibility).toBe("private");
    expect(topic.title).not.toBe("pwned");
    const foreign = await db.query("select count(*)::int n from revisions where space_id=$1 and agent_client_id <> 'bob-app' and agent_client_id is not null and agent_client_id not like 'seed%' and agent_client_id <> 'system'", [bSpace]);
    expect(foreign[0].n).toBe(0);
    expect((await db.query("select count(*)::int n from documents where space_id=$1 and body like '%Alice%'", [bSpace]))[0].n).toBe(0);
    const cb = await connect(tokenB);
    expect(text(await cb.callTool({ name: "search", arguments: { query: CANARY } }))).toContain(SECRET);
    await cb.close();
  });
});
