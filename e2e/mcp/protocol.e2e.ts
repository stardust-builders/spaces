/**
 * 1. MCP protocol on every host (prod: mcp.spacesmem.com and the legacy spaces.stardust.builders that the Claude and
 * ChatGPT directory listings point at): health, 401 + WWW-Authenticate, .well-known metadata, initialize +
 * instructions, tools/list with valid JSON Schemas, prompts/resources, unlisted `read`, HTTP edge cases.
 */
import { afterAll, beforeAll, describe, expect } from "vitest";
import Ajv2020 from "ajv/dist/2020.js";
import AjvDraft7 from "ajv";
import { cleanupCreated, createTestAccount, type TestAccount } from "../lib/accounts.js";
import { testDb } from "../lib/db.js";
import { IS_PROD, MCP_HOSTS } from "../lib/env.js";
import { INIT, connectAgent, rpc, type Agent } from "../lib/mcp.js";
import { check } from "../lib/report.js";

const db = testDb();
let acct: TestAccount;
const token = () => acct.tokens["e2e-protocol"];

beforeAll(async () => { acct = await createTestAccount(db, "protocol", ["e2e-protocol"]); });
afterAll(async () => { await cleanupCreated(db); await db.close(); });

for (const base of MCP_HOSTS) {
  const host = new URL(base).host;
  describe(`MCP protocol @ ${host}`, () => {
    let agent: Agent;
    beforeAll(async () => { agent = await connectAgent(token(), { base, name: "e2e-protocol" }); });
    afterAll(async () => { await agent?.close(); });

    check(`${host}: /health reports the DB up`, async () => {
      const r = await fetch(`${base}/health`);
      const j = await r.json();
      expect(r.status).toBe(200);
      expect(j).toMatchObject({ ok: true, db: "up" });
      return `db ${j.ms}ms`;
    });

    check(`${host}: unauthenticated POST /mcp -> 401 with WWW-Authenticate`, async () => {
      const r = await rpc(base, INIT());
      expect(r.status).toBe(401);
      const wa = r.headers.get("www-authenticate") ?? "";
      expect(wa).toMatch(/^Bearer\b/);
      if (IS_PROD) expect(wa).toBe(`Bearer resource_metadata="${base}/.well-known/oauth-protected-resource"`);
      expect(r.json).toMatchObject({ error: "unauthorized" });
      return wa;
    });

    check(`${host}: invalid bearer token -> 401 (no account leak)`, async () => {
      const r1 = await rpc(base, INIT(), { authorization: "Bearer spc_definitely-not-a-real-token-000000" });
      // A forged RS256-shaped JWT from an unknown issuer reaches the app: 401 with the OAuth challenge.
      const r2 = await rpc(base, INIT(), { authorization: "Bearer eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ4IiwiaXNzIjoiaHR0cHM6Ly9ldmlsLmV4YW1wbGUifQ.c2ln" });
      // An unsigned alg=none JWT: the app answers 401; in prod Vercel's firewall may already deny it at the edge (403).
      const r3 = await rpc(base, INIT(), { authorization: "Bearer eyJhbGciOiJub25lIn0.eyJzdWIiOiJ4In0." });
      expect(r1.status).toBe(401);
      expect(r2.status).toBe(401);
      expect(r2.headers.get("www-authenticate")).toMatch(/^Bearer/);
      const edgeDenied = r3.status === 403 && r3.headers.get("x-vercel-mitigated") === "deny";
      expect(r3.status === 401 || edgeDenied, `alg=none -> ${r3.status}`).toBe(true);
      for (const r of [r1, r2, r3]) expect(r.text).not.toMatch(/account_id|space_id|stack|at \w+ \(/i);
      return `spc_ bad -> 401, forged RS256 -> 401, alg=none -> ${r3.status}${edgeDenied ? " (Vercel firewall)" : ""}`;
    });

    if (IS_PROD) {
      check(`${host}: /.well-known/oauth-protected-resource (RFC 9728) names this host's resource`, async () => {
        for (const path of ["/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/mcp"]) {
          const r = await fetch(`${base}${path}`);
          expect(r.status, path).toBe(200);
          const j = await r.json();
          expect(j.resource, path).toBe(`${base}/mcp`);
          expect(j.authorization_servers?.[0], path).toMatch(/^https:\/\//);
          expect(j.bearer_methods_supported).toContain("header");
        }
      });

      check(`${host}: /.well-known/oauth-authorization-server mirrors AuthKit (PKCE S256, DCR advertised)`, async () => {
        const prm = await (await fetch(`${base}/.well-known/oauth-protected-resource`)).json();
        const r = await fetch(`${base}/.well-known/oauth-authorization-server`);
        expect(r.status).toBe(200);
        const as = await r.json();
        expect(as.issuer).toBe(prm.authorization_servers[0]);
        expect(as.authorization_endpoint).toMatch(/^https:\/\//);
        expect(as.token_endpoint).toMatch(/^https:\/\//);
        expect(as.registration_endpoint).toMatch(/^https:\/\//);
        expect(as.code_challenge_methods_supported).toContain("S256");
        expect(as.response_types_supported).toContain("code");
        return `issuer=${as.issuer}`;
      });
    }

    check(`${host}: initialize returns serverInfo, capabilities and static instructions`, async () => {
      const info: any = agent.client.getServerVersion();
      expect(info).toMatchObject({ name: "spaces", title: "Spaces" });
      expect(info.version).toMatch(/^\d+\.\d+\.\d+/);
      const caps: any = agent.client.getServerCapabilities();
      expect(caps.tools).toBeTruthy();
      expect(caps.prompts).toBeTruthy();
      expect(caps.resources).toBeTruthy();
      const ins = agent.client.getInstructions() ?? "";
      expect(ins.length).toBeGreaterThan(600);
      expect(ins).toMatch(/get_context/);
      expect(ins).toMatch(/remember/);
      expect(ins).not.toMatch(/## (This user|Profile|Topics)/);
      expect(ins).toContain("ask before every save");
      // ChatGPT reads only the opening paragraph: it must stand alone in under 512 characters.
      const lead = ins.split(/\n\s*\n/)[0];
      expect(lead.length).toBeLessThanOrEqual(512);
      expect(lead).toMatch(/get_context|remember/);
      return `instructions ${ins.length} chars, lead ${lead.length}`;
    });

    check(`${host}: raw initialize negotiates a protocol version and returns JSON`, async () => {
      const r = await rpc(base, INIT(), { authorization: `Bearer ${token()}` });
      expect(r.status).toBe(200);
      expect(r.json?.result?.protocolVersion).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(r.json?.result?.serverInfo?.name).toBe("spaces");
      expect(r.json?.result?.instructions?.length).toBeGreaterThan(600);
    });

    check(`${host}: tools/list = get_context, remember, search, write; every inputSchema is valid JSON Schema`, async () => {
      const { tools } = await agent.client.listTools();
      const names = tools.map((t) => t.name).sort();
      expect(names).toEqual(["get_context", "remember", "search", "write"]);
      expect(names).not.toContain("read"); // deprecated, unlisted
      for (const t of tools as any[]) {
        expect(t.title, t.name).toBeTruthy();
        expect(t.annotations, t.name).toBeTruthy();
        expect(t.description.length, t.name).toBeLessThanOrEqual(600);
        // Clients show ~80 chars until they load the tool: the purpose needs to be clear.
        expect(t.description.slice(0, 80), t.name).toMatch(/^(use|saves) .*user/i);
        const schema = t.inputSchema;
        expect(schema.type, t.name).toBe("object");
        const ajv = String(schema.$schema ?? "").includes("2020-12")
          ? new (Ajv2020 as any)({ strict: false, allErrors: true }) : new (AjvDraft7 as any)({ strict: false, allErrors: true });
        expect(ajv.validateSchema(schema), `${t.name}: ${JSON.stringify(ajv.errors)}`).toBe(true);
        expect(() => ajv.compile(schema), t.name).not.toThrow();
      }
      const rem: any = tools.find((t) => t.name === "remember")!.inputSchema;
      expect(rem.required).toEqual(expect.arrayContaining(["note", "topic"]));
      expect(rem.properties.note.maxLength).toBe(2000);
      expect((tools.find((t) => t.name === "get_context") as any).annotations.readOnlyHint).toBe(true);
      expect((tools.find((t) => t.name === "search") as any).annotations.readOnlyHint).toBe(true);
      for (const name of ["remember", "write"]) {
        expect(tools.find((t) => t.name === name)?.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true, openWorldHint: false });
      }
      return names.join(",");
    });

    check(`${host}: prompt (start) and resources (guide, profile, topic template)`, async () => {
      const prompts = (await agent.client.listPrompts()).prompts.map((p) => p.name).sort();
      expect(prompts).toEqual(["start"]);
      const res = (await agent.client.listResources()).resources.map((r) => r.uri);
      expect(res).toEqual(expect.arrayContaining(["spaces://guide", "spaces://profile"]));
      const tpl = (await agent.client.listResourceTemplates()).resourceTemplates.map((r) => r.uriTemplate);
      expect(tpl).toContain("spaces://topic/{slug}");
      const guide: any = await agent.client.readResource({ uri: "spaces://guide" });
      expect(guide.contents[0].text).toMatch(/get_context/);
      const start: any = await agent.client.getPrompt({ name: "start", arguments: { task: "plan my week" } });
      expect(start.messages[0].content.text).toMatch(/get_context/);
    });

    check(`${host}: deprecated 'read' still answers tools/call`, async () => {
      const r = await agent.tool("read", { id: "/profile" });
      expect(r.path).toBe("/profile");
      expect((await agent.tool("read", { id: r.id })).path).toBe("/profile");
    });

    check(`${host}: GET /mcp -> 405, oversized body -> 413, unknown path -> 404`, async () => {
      const g = await fetch(`${base}/mcp`, { headers: { authorization: `Bearer ${token()}`, accept: "text/event-stream" } });
      expect(g.status).toBe(405);
      const big = await fetch(`${base}/mcp`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token()}` }, body: "x".repeat(600_000) });
      expect(big.status).toBe(413);
      const nf = await fetch(`${base}/definitely-not-here`);
      expect(nf.status).toBe(404);
    });

    check(`${host}: malformed JSON-RPC gets a JSON-RPC error, not a 500`, async () => {
      const r = await rpc(base, "{not json", { authorization: `Bearer ${token()}` });
      expect(r.status).toBeLessThan(500);
      expect(r.json?.error?.code).toBeTypeOf("number");
    });

    check(`${host}: GET /context (hook endpoint) serves get_context Markdown`, async () => {
      const r = await fetch(`${base}/context?task=hello&format=hook`, { headers: { authorization: `Bearer ${token()}` } });
      expect(r.status).toBe(200);
      const j = await r.json();
      expect(j.hookSpecificOutput.additionalContext).toMatch(/^# Spaces context/);
      const u = await fetch(`${base}/context`);
      expect(u.status).toBe(401);
    });
  });
}

check("get_context and search each return one result without a remember footer", async () => {
  const a = await connectAgent(token(), { name: "e2e-protocol" });
  try {
    for (const [name, args] of Object.entries({ get_context: {}, search: { query: "welcome" } })) {
      const result = await a.call(name, args);
      expect(result.content).toHaveLength(1);
      expect(JSON.stringify(result)).not.toContain("— Spaces: learned something durable");
    }
  } finally { await a.close(); }
});

check("initialize instructions are identical across hosts", async () => {
  if (MCP_HOSTS.length < 2) return "single host";
  const instructions: string[] = [];
  for (const base of MCP_HOSTS) {
    const a = await connectAgent(token(), { base, name: "e2e-protocol" });
    instructions.push(a.client.getInstructions() ?? "");
    await a.close();
  }
  expect(new Set(instructions).size).toBe(1);
});
