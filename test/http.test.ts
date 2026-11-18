import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Db } from "../src/db.js";
import { BearerTokenAuthenticator, issueToken, revokeToken } from "../src/auth.js";
import { createHandler } from "../src/handler.js";
import { freshDb, newPrincipal } from "./helpers.js";

let db: Db;
let server: Server;
let base: string;
let tokenA: string;
let tokenB: string;

beforeAll(async () => {
  db = await freshDb();
  const a = await newPrincipal(db, "owner");
  tokenA = await issueToken(db, a.accountId, "claude-code");
  tokenB = await issueToken(db, a.accountId, "chatgpt");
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
});
afterAll(() => server?.close());

async function connect(token: string) {
  const client = new Client({ name: "test-client", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
  return client;
}
const parse = (r: any) => JSON.parse(r.content[0].text);

describe("MCP over Streamable HTTP", () => {
  it("rejects unauthenticated requests with 401 + WWW-Authenticate", async () => {
    const r = await fetch(`${base}/mcp`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    expect(r.status).toBe(401);
    expect(r.headers.get("www-authenticate")).toMatch(/^Bearer/);
  });

  it("lists exactly four tools plus the getting_started prompt and guide resource", async () => {
    const c = await connect(tokenA);
    expect((await c.listTools()).tools.map((t) => t.name).sort()).toEqual(["bootstrap", "read", "search", "write"]);
    expect((await c.listPrompts()).prompts.map((p) => p.name)).toEqual(["getting_started"]);
    expect(((await c.readResource({ uri: "spaces://guide" })).contents[0] as any).text).toContain("bootstrap");
    await c.close();
  });

  it("cross-client handoff: decision saved by one client is found and read by another", async () => {
    const claude = await connect(tokenA);
    const created = parse(await claude.callTool({ name: "write", arguments: {
      stance: "confirmed", shape: "log", create_topic: { title: "Kitchen renovation", slug: "kitchen-renovation", confirm: true },
      append: { body: "Decided: oak countertops, budget 40k ILS." } } }));
    expect(created.created).toBe(true);
    await claude.close();

    const gpt = await connect(tokenB);
    const boot = parse(await gpt.callTool({ name: "bootstrap", arguments: {} }));
    expect(boot.topics.map((t: any) => t.slug)).toContain("kitchen-renovation");
    const found = parse(await gpt.callTool({ name: "search", arguments: { query: "countertops" } }));
    const doc = parse(await gpt.callTool({ name: "read", arguments: { id: found.results[0].id } }));
    expect(doc.body).toContain("oak countertops");
    expect(doc.provenance).toMatchObject({ agent_client_id: "claude-code", stance: "confirmed" });
    const bad = await gpt.callTool({ name: "write", arguments: { id: doc.id, expected_revision: 99, stance: "confirmed", append: { body: "x" } } });
    expect(bad.isError).toBe(true);
    expect(parse(bad)).toMatchObject({ error: "conflict", current_revision: doc.revision });
    await gpt.close();
  });

  it("logs every tool call without document bodies", async () => {
    const rows = await db.query("select tool, agent_client_id, request, response, error_code from tool_calls order by id");
    expect(rows.map((r) => r.tool)).toEqual(expect.arrayContaining(["bootstrap", "search", "read", "write"]));
    const w = rows.find((r) => r.tool === "write" && !r.error_code);
    expect(w.agent_client_id).toBe("claude-code");
    expect(w.request.append.body).toMatchObject({ sha: expect.any(String), len: expect.any(Number) });
    expect(JSON.stringify(rows)).not.toContain("oak countertops");
    expect(rows.find((r) => r.error_code === "conflict")).toBeTruthy();
  });

  it("export endpoint returns the Markdown tree", async () => {
    const r = await fetch(`${base}/export`, { headers: { authorization: `Bearer ${tokenA}` } });
    const { files } = await r.json();
    expect(files["/topics/kitchen-renovation/log.md"]).toContain("oak countertops");
  });

  it("revoked credentials are rejected", async () => {
    expect(await revokeToken(db, tokenB)).toBe(true);
    await expect(connect(tokenB)).rejects.toThrow();
    const r = await fetch(`${base}/export`, { headers: { authorization: `Bearer ${tokenB}` } });
    expect(r.status).toBe(401);
  });
});
