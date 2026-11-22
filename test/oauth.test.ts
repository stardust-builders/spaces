import { beforeAll, describe, expect, it, vi } from "vitest";
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from "jose";
import type { Db } from "../src/db.js";
import { BearerTokenAuthenticator, issueToken } from "../src/auth.js";
import { createAccount } from "../src/core.js";
import { createHandler } from "../src/handler.js";
import { CompositeAuthenticator, OAuthAuthenticator, type OAuthConfig } from "../src/oauth.js";
import { resolveAccount } from "../src/identity.js";
import { generateCodes } from "../src/invites.js";
import { freshDb } from "./helpers.js";

let db: Db;
let handle: (r: Request) => Promise<Response>;
let sign: (claims: Record<string, unknown>, opts?: { iss?: string; aud?: string }) => Promise<string>;
let staticToken: string;
let existingAccount: string;
const cfg: Omit<OAuthConfig, "jwks"> = { issuer: "https://test.authkit.app", fallbackIssuers: ["https://staging.authkit.app"], baseUrl: "https://spaces.example", resource: "https://spaces.example/mcp" };

beforeAll(async () => {
  db = await freshDb();
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" };
  sign = (claims, o = {}) => new SignJWT(claims).setProtectedHeader({ alg: "RS256", kid: "k1" })
    .setIssuer(o.iss ?? cfg.issuer).setAudience(o.aud ?? cfg.resource).setIssuedAt().setExpirationTime("5m").sign(privateKey);
  const oauth: OAuthConfig = { ...cfg, jwks: createLocalJWKSet({ keys: [jwk] }) };
  existingAccount = (await createAccount(db, { email: "Michael@Example.com" })).accountId;
  staticToken = await issueToken(db, existingAccount, "claude-code");
  handle = createHandler(db, new CompositeAuthenticator(new BearerTokenAuthenticator(db), new OAuthAuthenticator(db, oauth)), oauth);
});

const rpc = (token: string | undefined, method: string, params?: Record<string, unknown>) => handle(new Request("https://spaces.example/mcp", {
  method: "POST",
  headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(token ? { authorization: `Bearer ${token}` } : {}) },
  body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
}));
const mcpList = (token?: string) => rpc(token, "tools/call", { name: "get_context", arguments: {} });

describe("OAuth (AuthKit) auth", () => {
  it("serves RFC 9728 protected-resource metadata", async () => {
    const r = await handle(new Request("https://spaces.example/.well-known/oauth-protected-resource"));
    expect(await r.json()).toEqual({ resource: "https://spaces.example/mcp", authorization_servers: ["https://test.authkit.app"], bearer_methods_supported: ["header"], resource_name: "Spaces" });
    expect((await handle(new Request("https://spaces.example/.well-known/oauth-protected-resource/mcp"))).status).toBe(200);
  });

  it("401 carries the resource_metadata hint", async () => {
    const r = await mcpList();
    expect(r.status).toBe(401);
    expect(r.headers.get("www-authenticate")).toBe('Bearer resource_metadata="https://spaces.example/.well-known/oauth-protected-resource"');
  });

  it("rejects wrong issuer, wrong audience, and garbage", async () => {
    expect((await mcpList(await sign({ sub: "user_x" }, { iss: "https://evil.example" }))).status).toBe(401);
    expect((await mcpList(await sign({ sub: "user_x" }, { aud: "https://other.example/mcp" }))).status).toBe(401);
    expect((await mcpList("not-a-jwt")).status).toBe(401);
  });

  it("first login claims the existing account by email; later logins map by sub; client id is the agent", async () => {
    const t = await sign({ sub: "user_michael", email: "michael@example.com", client_id: "client_chatgpt" });
    expect((await mcpList(t)).status).toBe(200);
    const [acc] = await db.query("select id, external_id from accounts where id=$1", [existingAccount]);
    expect(acc.external_id).toBe("user_michael");
    expect((await mcpList(await sign({ sub: "user_michael" }))).status).toBe(200);
    const [log] = await db.query("select account_id, agent_client_id from tool_calls order by id limit 1");
    expect(log).toEqual({ account_id: existingAccount, agent_client_id: "oauth:client_chatgpt" });
  });

  it("unknown user gets a fresh isolated account; static tokens still work", async () => {
    const r = await mcpList(await sign({ sub: "user_new", email: "new@example.com" }));
    expect(r.status).toBe(200);
    const [acc] = await db.query("select id from accounts where external_id='user_new'");
    expect(acc.id).not.toBe(existingAccount);
    expect((await mcpList(staticToken)).status).toBe(200);
  });

  it("accepts the fallback issuer and links a new subject to the same account by verified email", async () => {
    // staging identity already owns the account (claimed above as user_michael); production issues a new sub
    const prod = await sign({ sub: "user_michael_prod", email: "MICHAEL@example.com", client_id: "client_claude" });
    expect((await mcpList(prod)).status).toBe(200);
    const [link] = await db.query("select account_id, issuer from account_identities where sub='user_michael_prod'");
    expect(link).toEqual({ account_id: existingAccount, issuer: "https://test.authkit.app" });
    // old (staging) tokens keep working during the move
    expect((await mcpList(await sign({ sub: "user_michael" }, { iss: "https://staging.authkit.app" })))).toHaveProperty("status", 200);
    // later production calls without email still map by sub
    expect((await mcpList(await sign({ sub: "user_michael_prod" })))).toHaveProperty("status", 200);
    const [n] = await db.query("select count(*)::int n from accounts where lower(email)='michael@example.com'");
    expect(n.n).toBe(1);
    // metadata still advertises only the primary issuer
    const meta = await (await handle(new Request("https://spaces.example/.well-known/oauth-protected-resource"))).json();
    expect(meta.authorization_servers).toEqual(["https://test.authkit.app"]);
  });

  it("does not link on an unverified email", async () => {
    const id = await resolveAccount(db, { sub: "user_unverified", email: "michael@example.com", emailVerified: false });
    expect(id).toMatchObject({ kind: "account", accountId: expect.not.stringMatching(existingAccount) });
  });

  it("offers identical tools while held and accepts the existing JWT after activation", async () => {
    vi.stubEnv("INVITE_ONLY", "1");
    vi.stubEnv("INVITE_BYPASS_EMAILS", "");
    vi.stubEnv("ADMIN_EMAILS", "michael@example.com");
    vi.stubEnv("PUBLIC_WEB_URL", "https://web.example/");
    try {
      const identity = { sub: "user_held", email: "held@example.com", client_id: "client_held" };
      const token = await sign(identity);
      const init = await rpc(token, "initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "claude-ai", version: "1" } });
      expect(init.status).toBe(200);
      expect(init.headers.get("www-authenticate")).toBeNull();
      expect((await init.json()).result.instructions).toContain("https://web.example/activate");
      expect(await db.query("select source, client_name from waitlist where sub=$1", [identity.sub]))
        .toEqual([{ source: "mcp:client_held", client_name: "claude-ai" }]);
      expect(await db.query("select id from accounts where external_id=$1", [identity.sub])).toEqual([]);

      const heldTools = (await (await rpc(token, "tools/list")).json()).result.tools;
      const staticTools = (await (await rpc(staticToken, "tools/list")).json()).result.tools;
      expect(heldTools).toEqual(staticTools);
      expect(heldTools).toHaveLength(5);
      for (const [name, args] of Object.entries({ get_context: {}, remember: { note: "Book club meets Thursday" }, search: {}, read: { id: "placeholder" }, write: {} })) {
        const response = await rpc(token, "tools/call", { name, arguments: args });
        expect(response.status).toBe(200);
        expect(response.headers.get("www-authenticate")).toBeNull();
        const { result } = await response.json();
        expect(result.isError).toBe(true);
        expect(result.content).toEqual([{ type: "text", text: expect.stringContaining("this account (held@example.com) isn't activated yet") }]);
        expect(result.content[0].text).toContain("https://web.example/activate");
      }
      expect(await db.query("select account_id from calls where error_code='not_activated' and agent_id='oauth:client_held'"))
        .toEqual(Array.from({ length: 5 }, () => ({ account_id: null })));
      const otherRoute = await handle(new Request("https://spaces.example/export", { headers: { authorization: "Bearer " + token } }));
      expect(otherRoute.status).toBe(403);
      expect(otherRoute.headers.get("www-authenticate")).toBeNull();

      const [code] = await generateCodes(db, { createdBy: existingAccount });
      expect(await resolveAccount(db, identity, { invite: code })).toMatchObject({ kind: "account" });
      expect(await db.query("select sub from waitlist where sub=$1", [identity.sub])).toEqual([]);
      const activated = await mcpList(token);
      expect((await activated.json()).result).toMatchObject({ content: [expect.objectContaining({ text: expect.stringContaining("Spaces context") }), expect.anything()] });
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
