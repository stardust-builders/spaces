import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Db } from "../src/db.js";
import { BearerTokenAuthenticator, issueToken, revokeToken } from "../src/auth.js";
import { connectedApps, hasConnectedApp } from "../src/connect-status.js";
import { createAccount } from "../src/core.js";
import { INSTRUCTIONS_LEAD, RULES } from "../src/rules.js";
import { GETTING_STARTED, MAINTAIN_SKILL } from "../src/seed.js";
import { createHandler } from "../src/handler.js";
import { freshDb, newPrincipal } from "./helpers.js";
import { DESCRIPTIONS, GENERIC_INSTRUCTIONS } from "../src/mcp.js";

let db: Db;
let handle: ReturnType<typeof createHandler>;
const base = "http://localhost";
const fetch: typeof globalThis.fetch = (input, init) => handle(new Request(input, init));
let tokenA: string;
let tokenB: string;
const originalWriteToolSetting = process.env.SPACES_WRITE_TOOL;
const setWriteTool = (value: string | undefined) => {
  if (value === undefined) delete process.env.SPACES_WRITE_TOOL;
  else process.env.SPACES_WRITE_TOOL = value;
};

beforeAll(async () => {
  setWriteTool(undefined);
  db = await freshDb();
  const a = await newPrincipal(db, "owner");
  tokenA = await issueToken(db, a.accountId, "claude-code");
  tokenB = await issueToken(db, a.accountId, "chatgpt");
  handle = createHandler(db, new BearerTokenAuthenticator(db));
});
afterAll(async () => {
  setWriteTool(originalWriteToolSetting);
  await db?.close();
});

async function connect(token: string, name = "test-client") {
  const client = new Client({ name, version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { fetch, requestInit: { headers: { authorization: `Bearer ${token}` } } }));
  return client;
}
const parse = (r: any) => JSON.parse(r.content[0].text);

describe("MCP over Streamable HTTP", () => {
  it("rejects unauthenticated requests with 401 + WWW-Authenticate", async () => {
    const r = await fetch(`${base}/mcp`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    expect(r.status).toBe(401);
    expect(r.headers.get("www-authenticate")).toMatch(/^Bearer/);
  });

  it("lists four tools by default, the start prompt, and guide/profile/topic resources", async () => {
    const c = await connect(tokenA);
    const { tools } = await c.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["get_context", "remember", "search", "write"]);
    // Claude Code loads get_context up front instead of behind ToolSearch (one model step less per lookup).
    expect(tools.find((t) => t.name === "get_context")?._meta).toMatchObject({ "anthropic/alwaysLoad": true });
    expect(tools.find((t) => t.name === "search")?._meta?.["anthropic/alwaysLoad"]).toBeUndefined();
    for (const { name, title, annotations } of tools) {
      const readOnly = name === "get_context" || name === "search";
      expect(title, name).toMatch(/\S/);
      expect(annotations, name).toMatchObject({
        readOnlyHint: readOnly,
        destructiveHint: !readOnly,
        idempotentHint: readOnly,
        openWorldHint: false,
      });
    }
    expect((await c.listPrompts()).prompts.map((p) => p.name).sort()).toEqual(["start"]);
    expect((await c.listResources()).resources.map((r) => r.uri)).toEqual(expect.arrayContaining(["spaces://guide", "spaces://profile"]));
    expect((await c.listResourceTemplates()).resourceTemplates.map((r) => r.uriTemplate)).toEqual(["spaces://topic/{slug}"]);
    expect(c.getInstructions()).toBe(GENERIC_INSTRUCTIONS);
    expect(c.getServerVersion()).toMatchObject({ name: "spaces", title: "Spaces", description: expect.stringMatching(/\S/), icons: [expect.objectContaining({ src: expect.stringMatching(/logo\.png$/) })] });
    expect(((await c.readResource({ uri: "spaces://guide" })).contents[0] as any).text).toContain("get_context");
    await c.close();
  });

  it("serves Google's verification document only when configured", async () => {
    const url = `${base}/.well-known/google-connected-apps`;
    try {
      vi.stubEnv("GOOGLE_CONNECTED_APPS_VERIFICATION_TOKENS", "");
      expect((await fetch(url)).status).toBe(404);

      vi.stubEnv("GOOGLE_CONNECTED_APPS_VERIFICATION_TOKENS", "one, , two");
      const response = await fetch(url);
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("application/json");
      expect(await response.json()).toEqual({ verification_tokens: ["one", "two"] });
      const head = await fetch(url, { method: "HEAD" });
      expect(head.status).toBe(200);
      expect(await head.text()).toBe("");
      expect((await fetch(url, { method: "POST" })).status).toBe(405);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("tracks a Gemini MCP connection and shares its saved memory with another app", async () => {
    const p = await newPrincipal(db, "gemini-preview-owner");
    const geminiToken = await issueToken(db, p.accountId, "preview-client");
    const claudeToken = await issueToken(db, p.accountId, "claude");
    const since = new Date(Date.now() - 60_000).toISOString();
    const gemini = await connect(geminiToken, "Gemini");
    const claude = await connect(claudeToken, "Claude");
    try {
      expect(await connectedApps(db, p.accountId)).toContain("gemini");
      expect(await hasConnectedApp(db, p.accountId, "gemini", since)).toBe(true);
      const read = await gemini.callTool({ name: "get_context", arguments: {} });
      expect(read.isError).not.toBe(true);
      const note = "I grow red dahlias on the balcony.";
      const save = await gemini.callTool({ name: "remember", arguments: { note, topic: "gardening", stance: "confirmed" } });
      expect(save.isError).not.toBe(true);
      const recall = await claude.callTool({ name: "get_context", arguments: { task: "dahlias", keywords: ["dahlias"] } });
      expect(JSON.stringify(recall.content)).toContain(note);
      // Keywords are advertised as one comma-separated string (some clients emit arrays as invalid JSON); arrays still work.
      const viaString = await claude.callTool({ name: "get_context", arguments: { task: "dahlias", keywords: "dahlias, balcony" } });
      expect(JSON.stringify(viaString.content)).toContain(note);
      const { tools } = await claude.listTools();
      expect((tools.find((t) => t.name === "get_context")!.inputSchema.properties as any).keywords.type).toBe("string");
    } finally {
      await gemini.close();
      await claude.close();
    }
  });

  it("only runs the librarian sweep for Vercel cron's secret", async () => {
    const prev = process.env.CRON_SECRET;
    try {
      delete process.env.CRON_SECRET;
      expect((await fetch(`${base}/librarian/sweep`)).status).toBe(401);
      process.env.CRON_SECRET = "s3cret";
      expect((await fetch(`${base}/librarian/sweep`, { headers: { authorization: "Bearer nope" } })).status).toBe(401);
      const ok = await fetch(`${base}/librarian/sweep`, { headers: { authorization: "Bearer s3cret" } });
      expect(ok.status).toBe(200);
      expect(await ok.json()).toMatchObject({ spaces: 0, ran: 0 }); // librarian is off in tests
    } finally {
      if (prev === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = prev;
    }
  });

  it("only runs the log purge for Vercel cron's secret", async () => {
    const prev = process.env.CRON_SECRET;
    try {
      delete process.env.CRON_SECRET;
      expect((await fetch(`${base}/maintenance/purge`)).status).toBe(401);
      process.env.CRON_SECRET = "s3cret";
      expect((await fetch(`${base}/maintenance/purge`, { headers: { authorization: "Bearer nope" } })).status).toBe(401);
      const ok = await fetch(`${base}/maintenance/purge`, { headers: { authorization: "Bearer s3cret" } });
      expect(ok.status).toBe(200);
      expect(await ok.json()).toMatchObject({ deleted: { calls: expect.any(Number), tool_calls: expect.any(Number), rate_limits: expect.any(Number), web_sessions: expect.any(Number) } });
    } finally {
      if (prev === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = prev;
    }
  });

  it("runs evals on fixture data only for the operator secret", async () => {
    const prev = process.env.CRON_SECRET;
    try {
      process.env.CRON_SECRET = "s3cret";
      expect((await fetch(`${base}/librarian/eval?suite=retrieval`)).status).toBe(401);
      const auth = { headers: { authorization: "Bearer s3cret" } };
      expect(await (await fetch(`${base}/librarian/eval?suite=nope`, auth)).json()).toEqual({ error: "suite must be librarian, retrieval or refile" });
      expect(await (await fetch(`${base}/librarian/eval?suite=librarian&model=../../etc`, auth)).json()).toEqual({ error: "bad model" });
      const r = await (await fetch(`${base}/librarian/eval?suite=retrieval&embeddings=none&limit=5`, auth)).json();
      expect(r).toMatchObject({ suite: "retrieval", embeddings: "none" });
      expect(r.tables[0].rows.length).toBeGreaterThan(0);
      process.env.EVAL_SECRET = "evalonly";
      expect((await fetch(`${base}/librarian/eval?suite=nope`, { headers: { authorization: "Bearer evalonly" } })).status).toBe(200);
      expect((await fetch(`${base}/librarian/eval?suite=nope`, { headers: { authorization: "Bearer wrong" } })).status).toBe(401);
      delete process.env.EVAL_SECRET;
    } finally {
      if (prev === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = prev;
    }
  }, 60_000);

  it("requires a topic on remember", async () => {
    const c = await connect(tokenA);
    const { tools } = await c.listTools();
    expect(tools.find((t) => t.name === "remember")!.inputSchema.required).toEqual(expect.arrayContaining(["note", "topic"]));
    const r: any = await c.callTool({ name: "remember", arguments: { note: "Prefers aisle seats on long flights.", kind: "preference" } });
    expect(r.isError).toBe(true);
    const saved = parse(await c.callTool({ name: "remember", arguments: { note: "Prefers aisle seats on long flights.", kind: "preference", topic: "profile" } }));
    expect(saved.status).toBe("saved");
  });

  it.each(["off", "0", "false", "no"])("disables write when SPACES_WRITE_TOOL=%s", async (setting) => {
    setWriteTool(setting);
    const c = await connect(tokenA);
    try {
      expect((await c.listTools()).tools.map((t) => t.name).sort()).toEqual(["get_context", "remember", "search"]);
      expect((await c.callTool({ name: "write", arguments: {} })).isError).toBe(true);
    } finally {
      setWriteTool(undefined);
      await c.close();
    }
  });

  it("cross-client handoff: decision saved by one client is found and read by another", async () => {
    const claude = await connect(tokenA);
    const created = parse(await claude.callTool({ name: "write", arguments: {
      stance: "confirmed", shape: "log", create_topic: { title: "Kitchen renovation", slug: "kitchen-renovation", confirm: true },
      append: { body: "Decided: oak countertops, budget 40k ILS." } } }));
    expect(created.created).toBe(true);
    await claude.close();

    const gpt = await connect(tokenB);
    const ctx = await gpt.callTool({ name: "get_context", arguments: {} }) as any;
    expect(ctx.content[0].text).toContain("`kitchen-renovation`");
    const found = parse(await gpt.callTool({ name: "search", arguments: { query: "countertops" } }));
    const { results: [doc] } = parse(await gpt.callTool({ name: "search", arguments: { ids: [found.results[0].id] } }));
    expect(doc.body).toContain("oak countertops");
    // `read` is unlisted but still answers for one release (old clients cached it).
    expect(parse(await gpt.callTool({ name: "read", arguments: { id: doc.id } })).body).toContain("oak countertops");
    expect(parse(await gpt.callTool({ name: "search", arguments: { ids: ["nope"] } })).results).toEqual([{ id: "nope", error: "not_found" }]);
    expect(parse(await gpt.callTool({ name: "read", arguments: { id: doc.path } })).id).toBe(doc.id);
    expect(doc.provenance).toMatchObject({ agent_client_id: "claude-code", stance: "confirmed" });
    const bad = await gpt.callTool({ name: "write", arguments: { id: doc.id, expected_revision: 99, stance: "confirmed", append: { body: "x" } } });
    expect(bad.isError).toBe(true);
    expect(parse(bad)).toMatchObject({ error: "conflict", current_revision: doc.revision });
    await gpt.close();
  });

  it("logs every tool call with hashes in place of request arguments", async () => {
    const rows = await db.query("select tool, agent_client_id, request, response, error_code from tool_calls order by id");
    expect(rows.map((r) => r.tool)).toEqual(expect.arrayContaining(["get_context", "search", "read", "write"]));
    const calls = await db.query("select tool, client_name, client_version, ok from calls order by id");
    expect(calls.find((c) => c.tool === "initialize")).toMatchObject({ client_name: "test-client", client_version: "1.0.0" });
    expect(calls.find((c) => c.tool === "search")).toMatchObject({ client_name: "test-client", ok: true });
    expect(calls.find((c) => c.tool === "write" && !c.ok)).toBeTruthy();
    const w = rows.find((r) => r.tool === "write" && !r.error_code);
    expect(w.agent_client_id).toBe("claude-code");
    for (const row of rows) {
      expect(row.request).toEqual({ sha: expect.stringMatching(/^[a-f0-9]{64}$/), len: expect.any(Number) });
    }
    expect(JSON.stringify(rows)).not.toContain("oak countertops");
    expect(rows.find((r) => r.error_code === "conflict")).toBeTruthy();
  });

  it("get_context shows note ids, and remember replaces_id supersedes exactly that note", async () => {
    const c = await connect(tokenA);
    for (const note of ["Backsplash tile: white subway tile, glossy.", "Floor tile: grey porcelain, matte.", "Bathroom wall tile: green zellige."])
      await c.callTool({ name: "remember", arguments: { note, topic: "tiles", kind: "decision", stance: "confirmed" } });
    const md = (await c.callTool({ name: "get_context", arguments: { task: "which tiles did we pick" } }) as any).content[0].text as string;
    const idOf = (word: string) => md.split("\n").find((l) => l.includes(word))?.match(/\(id `(n_[0-9a-f]{10})`\)/)?.[1];
    const [subway, floor, zellige] = [idOf("subway"), idOf("grey porcelain"), idOf("zellige")];
    expect(subway && floor && zellige).toBeTruthy();
    const r = parse(await c.callTool({ name: "remember", arguments: { note: "Floor tile changed to oak-look porcelain.", topic: "tiles", kind: "decision", stance: "confirmed", replaces_id: floor } }));
    expect(r.superseded).toMatchObject({ entry_id: floor });
    const { results } = parse(await c.callTool({ name: "search", arguments: { ids: [subway, floor, zellige] } }));
    expect(results.map((x: any) => x.superseded)).toEqual([false, true, false]);
    await c.close();
  });

  it("GET /context returns markdown and the Claude Code hook envelope", async () => {
    const md = await (await fetch(`${base}/context?task=countertops`, { headers: { authorization: `Bearer ${tokenA}` } })).text();
    expect(md).toMatch(/^# Spaces context[\s\S]*oak countertops/);
    const hook = await (await fetch(`${base}/context?format=hook`, { headers: { authorization: `Bearer ${tokenA}` } })).json();
    expect(hook.hookSpecificOutput).toMatchObject({ hookEventName: "SessionStart", additionalContext: expect.stringContaining("## Topics") });
    expect((await fetch(`${base}/context`)).status).toBe(401);
  });

  it("export endpoint returns the Markdown tree", async () => {
    const r = await fetch(`${base}/export`, { headers: { authorization: `Bearer ${tokenA}` } });
    const { files } = await r.json();
    expect(files["/topics/kitchen-renovation/log.md"]).toContain("oak countertops");
  });

  it("uses identical initialize instructions for different users and keeps personal data in context", async () => {
    const other = await newPrincipal(db, "another-user");
    const a = await connect(tokenA);
    const b = await connect(await issueToken(db, other.accountId, "another-client"));
    try {
      expect(a.getInstructions()).toBe(GENERIC_INSTRUCTIONS);
      expect(b.getInstructions()).toBe(a.getInstructions());
      expect(b.getInstructions()).not.toMatch(/## (This user|Profile|Topics)|aisle seats|kitchen-renovation|another-user/);
      const aContext = await a.callTool({ name: "get_context", arguments: {} });
      const bContext = await b.callTool({ name: "get_context", arguments: {} });
      expect(JSON.stringify(aContext)).toContain("aisle seats");
      expect(JSON.stringify(aContext)).toContain("kitchen-renovation");
      expect(JSON.stringify(bContext)).not.toMatch(/aisle seats|kitchen-renovation/);
    } finally {
      await a.close();
      await b.close();
    }
  });

  it("serves policy-safe tool, prompt, resource and new-space text", async () => {
    const fresh = await createAccount(db, { gettingStarted: true });
    const c = await connect(await issueToken(db, fresh.accountId, "fresh-client"));
    const banned = /call .*first|even if|without asking|don't need to ask|custom instructions|past chats|CLAUDE\.md|chat history/i;
    try {
      const tools = await c.listTools();
      const prompts = await c.listPrompts();
      const resources = await c.listResources();
      const templates = await c.listResourceTemplates();
      const context = await c.callTool({ name: "get_context", arguments: { task: "plan my week" } });
      const contextText = (context as { content: { text: string }[] }).content[0].text;
      const importRequest = await c.callTool({
        name: "get_context", arguments: { task: "Bring what you already know about me into Spaces." },
      });
      expect(JSON.stringify(importRequest)).not.toContain("## Bring what you already know");
      expect(contextText).toMatch(/## Profile[\s\S]*## Topics[\s\S]*getting-started[\s\S]*## New space/);
      const texts = [
        c.getInstructions()?.replace("Never save or send the full conversation, chat history or transcripts.", ""),
        c.getServerVersion(), RULES, tools, prompts, resources, templates, contextText, importRequest,
        GETTING_STARTED.notes, MAINTAIN_SKILL,
        ...await Promise.all(prompts.prompts.map(({ name }) => c.getPrompt({ name }))),
        ...await Promise.all(resources.resources.map(({ uri }) => c.readResource({ uri }))),
      ];
      for (const value of texts) {
        expect(JSON.stringify(value)).not.toMatch(banned);
      }
    } finally {
      await c.close();
    }
  });

  it("returns a single result without the remember footer for each tool", async () => {
    const c = await connect(tokenA);
    try {
      for (const [name, args] of Object.entries({
        get_context: {}, search: {}, read: { id: "/profile" },
        remember: { note: "Prefers window seats on trains.", topic: "profile" },
        write: { id: "unknown", expected_revision: 1, stance: "confirmed" },
      })) {
        const result = await c.callTool({ name, arguments: args });
        expect(result.content, name).toHaveLength(1);
        expect(JSON.stringify(result), name).not.toContain("— Spaces: learned something durable");
      }
    } finally {
      await c.close();
    }
  });

  it("revoked credentials are rejected", async () => {
    expect(await revokeToken(db, tokenB)).toBe(true);
    await expect(connect(tokenB)).rejects.toThrow();
    const r = await fetch(`${base}/export`, { headers: { authorization: `Bearer ${tokenB}` } });
    expect(r.status).toBe(401);
  });
});

describe("tool descriptions and server instructions", () => {
  it("open every description with its purpose, within the ~80 characters some clients show", () => {
    for (const [name, text] of Object.entries(DESCRIPTIONS)) {
      const head = text.slice(0, 80).toLowerCase();
      expect(head, name).toMatch(/^(use|saves) .*user/);
      expect(text.length, name).toBeLessThanOrEqual(600);
    }
  });

  it("keep the routing rules inside the first 512 characters of the instructions", () => {
    const head = GENERIC_INSTRUCTIONS.split("\n\n")[0];
    expect(head).toBe(INSTRUCTIONS_LEAD);
    expect(head.length).toBeLessThan(512);
    for (const word of ["Spaces", "get_context", "search", "remember", "secrets"]) expect(head).toContain(word);
    expect(head).toContain("Never save or send the full conversation, chat history or transcripts.");
    for (const text of [head, DESCRIPTIONS.remember, DESCRIPTIONS.write]) {
      expect(text).toContain("the user states or asks to keep");
      expect(text).toContain("self-contained");
    }
    expect(head).toContain("ask before every save");
    expect(head).toContain("tell them in one line what was saved");
    expect(head).toMatch(/sensitive personal data\./);
  });
});
