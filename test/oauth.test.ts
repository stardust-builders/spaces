import { disconnectAgents } from "../src/app-access.js";
import { connectedApps, hasConnectedApp } from "../src/connect-status.js";
import { scoped } from "../src/scope.js";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from "jose";
import type { Db } from "../src/db.js";
import { BearerTokenAuthenticator, issueToken } from "../src/auth.js";
import { createAccount } from "../src/core.js";
import { GENERIC_INSTRUCTIONS } from "../src/mcp.js";
import { createHandler } from "../src/handler.js";
import { CompositeAuthenticator, OAuthAuthenticator, oauthConfigFromEnv, type OAuthConfig } from "../src/oauth.js";
import { ALIAS_MCP_BASE_URL, DEFAULT_MCP_BASE_URL, DEFAULT_MCP_URL, LEGACY_MCP_BASE_URL, LEGACY_SPACES_MCP_BASE_URL } from "../src/public-urls.js";
import { resolveAccount } from "../src/identity.js";
import { updateSetup } from "../src/onboarding.js";
import { generateCodes } from "../src/invites.js";
import { freshDb } from "./helpers.js";

let db: Db;
let handle: (r: Request) => Promise<Response>;
let sign: (claims: Record<string, unknown>, opts?: { iss?: string; aud?: string; issuedAt?: number }) => Promise<string>;
let staticToken: string;
let existingAccount: string;
const legacyResource = `${LEGACY_MCP_BASE_URL}/mcp`;
const aliasResource = `${ALIAS_MCP_BASE_URL}/mcp`;
const spacesResource = `${LEGACY_SPACES_MCP_BASE_URL}/mcp`;
const cfg: Omit<OAuthConfig, "jwks"> = {
  issuer: "https://test.authkit.app", fallbackIssuers: ["https://staging.authkit.app"],
  baseUrl: DEFAULT_MCP_BASE_URL, resource: DEFAULT_MCP_URL, extraAudiences: [spacesResource, aliasResource, legacyResource],
};

beforeAll(async () => {
  db = await freshDb();
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" };
  sign = (claims, o = {}) => new SignJWT(claims).setProtectedHeader({ alg: "RS256", kid: "k1" })
    .setIssuer(o.iss ?? cfg.issuer).setAudience(o.aud ?? cfg.resource).setIssuedAt(o.issuedAt ?? Math.floor(Date.now() / 1000)).setExpirationTime("5m").sign(privateKey);
  const oauth: OAuthConfig = { ...cfg, jwks: createLocalJWKSet({ keys: [jwk] }) };
  existingAccount = (await createAccount(db, { email: "Michael@Example.com" })).accountId;
  staticToken = await issueToken(db, existingAccount, "claude-code");
  handle = createHandler(db, new CompositeAuthenticator(new BearerTokenAuthenticator(db), new OAuthAuthenticator(db, oauth)), oauth);
});

const rpc = (token: string | undefined, method: string, params?: Record<string, unknown>, host = new URL(cfg.baseUrl).host, userAgent?: string) => handle(new Request(cfg.resource, {
  method: "POST",
  headers: { host, "content-type": "application/json", accept: "application/json, text/event-stream", ...(token ? { authorization: `Bearer ${token}` } : {}), ...(userAgent ? { "user-agent": userAgent } : {}) },
  body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
}));
const mcpList = (token?: string) => rpc(token, "tools/call", { name: "get_context", arguments: {} });

describe("OAuth (AuthKit) auth", () => {
  const metadataPath = "/.well-known/oauth-protected-resource";

  it("defaults to the new resource and keeps both audiences when either production origin is configured", () => {
    vi.stubEnv("AUTHKIT_DOMAIN", cfg.issuer);
    vi.stubEnv("OAUTH_EXTRA_AUDIENCES", " https://another.example/mcp, ");
    try {
      vi.stubEnv("PUBLIC_BASE_URL", undefined);
      expect(oauthConfigFromEnv()).toMatchObject({ baseUrl: cfg.baseUrl, resource: cfg.resource, extraAudiences: ["https://another.example/mcp", spacesResource, aliasResource, legacyResource] });
      vi.stubEnv("PUBLIC_BASE_URL", `${LEGACY_MCP_BASE_URL}/`);
      expect(oauthConfigFromEnv()).toMatchObject({ baseUrl: LEGACY_MCP_BASE_URL, resource: legacyResource, extraAudiences: ["https://another.example/mcp", cfg.resource, spacesResource, aliasResource] });
      vi.stubEnv("PUBLIC_BASE_URL", "https://preview.example/");
      expect(oauthConfigFromEnv()).toMatchObject({ baseUrl: "https://preview.example", resource: "https://preview.example/mcp", extraAudiences: ["https://another.example/mcp"] });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it.each([cfg.baseUrl, LEGACY_SPACES_MCP_BASE_URL, ALIAS_MCP_BASE_URL, LEGACY_MCP_BASE_URL])("serves matching RFC 9728 metadata and 401 challenges for %s", async (base) => {
    const host = new URL(base).host;
    for (const suffix of ["", "/mcp"]) {
      const r = await handle(new Request(cfg.baseUrl + metadataPath + suffix, { headers: { host } }));
      expect(r.status).toBe(200);
      expect(await r.json()).toEqual({ resource: `${base}/mcp`, authorization_servers: [cfg.issuer], bearer_methods_supported: ["header"], resource_name: "Spaces" });
    }
    const challenge = await rpc(undefined, "tools/list", undefined, host);
    expect(challenge.status).toBe(401);
    expect(challenge.headers.get("www-authenticate")).toBe(`Bearer resource_metadata="${base}${metadataPath}"`);
  });

  it("uses the configured resource when the Host is unknown", async () => {
    const headers = { host: "unknown.example", "x-forwarded-host": new URL(LEGACY_MCP_BASE_URL).host };
    const response = await handle(new Request(cfg.baseUrl + metadataPath, { headers }));
    expect(await response.json()).toMatchObject({ resource: cfg.resource });
    const legacy = await handle(new Request(LEGACY_MCP_BASE_URL + metadataPath));
    expect(await legacy.json()).toMatchObject({ resource: legacyResource });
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

  it("accepts tokens issued for either resource on either host", async () => {
    for (const aud of [cfg.resource, spacesResource, aliasResource, legacyResource]) {
      const token = await sign({ sub: "user_migration", email: "migration@example.com" }, { aud });
      for (const base of [cfg.baseUrl, LEGACY_SPACES_MCP_BASE_URL, ALIAS_MCP_BASE_URL, LEGACY_MCP_BASE_URL]) {
        const response = await rpc(token, "tools/list", undefined, new URL(base).host);
        expect(response.status).toBe(200);
        expect((await response.json()).result.tools).toHaveLength(4);
      }
    }
  });

  it("unknown user gets a fresh isolated account; static tokens still work", async () => {
    const r = await mcpList(await sign({ sub: "user_new", email: "new@example.com" }));
    expect(r.status).toBe(200);
    const [acc] = await db.query("select id from accounts where external_id='user_new'");
    expect(acc.id).not.toBe(existingAccount);
    expect((await mcpList(staticToken)).status).toBe(200);
  });

  it("waits for ChatGPT to use Spaces before completing setup", async () => {
    const p = await createAccount(db, { email: "directory@example.com", externalId: "user_directory" });
    const since = new Date(Date.now() - 1000).toISOString();
    const host = new URL(spacesResource).host;
    const discover = (token?: string) => rpc(token, "tools/list", undefined, host, "openai-mcp/1.0.0");
    expect((await discover()).status).toBe(401);
    expect(await connectedApps(db, p.accountId)).toEqual([]);

    const token = await sign({ sub: "user_directory", client_id: "client_01XYZ" }, { aud: spacesResource });
    expect((await rpc(token, "tools/list", undefined, host, "openai-mcp/1.0.0 (Codex)")).status).toBe(200);
    expect(await connectedApps(db, p.accountId)).toEqual([]);
    const response = await discover(token);
    expect((await response.json()).result.tools).toEqual(expect.arrayContaining([expect.objectContaining({ name: "get_context" })]));
    expect(await connectedApps(db, p.accountId)).toContain("chatgpt");
    expect(await connectedApps(db, p.accountId, { forSetup: true })).not.toContain("chatgpt");
    expect(await hasConnectedApp(db, p.accountId, "chatgpt", since)).toBe(false);
    await updateSetup(db, p.accountId, { action: "select", apps: ["chatgpt"], other_text: "" });
    expect(await updateSetup(db, p.accountId, { action: "connected", app: "chatgpt" })).toMatchObject({ connected: [] });
    expect(await updateSetup(db, p.accountId, { action: "done" })).toMatchObject({ done_at: undefined });
    expect(await updateSetup(db, p.accountId, { action: "skip" })).toMatchObject({ skipped_at: undefined });

    const codexToken = await sign({ sub: "user_directory", client_id: "client_codex" }, { aud: spacesResource });
    await rpc(codexToken, "tools/call", { name: "get_context", arguments: {} }, host, "openai-mcp/1.0.0 (Codex)");
    expect(await hasConnectedApp(db, p.accountId, "chatgpt", since)).toBe(false);
    const read = await rpc(token, "tools/call", { name: "get_context", arguments: {} }, host, "openai-mcp/1.0.0");
    expect((await read.json()).result).not.toHaveProperty("isError", true);
    expect(await connectedApps(db, p.accountId, { forSetup: true })).toContain("chatgpt");
    expect(await hasConnectedApp(db, p.accountId, "chatgpt", since)).toBe(true);
    expect(await updateSetup(db, p.accountId, { action: "done" })).toMatchObject({ done_at: expect.any(String) });
    const other = await createAccount(db, { email: "unconnected@example.com" });
    expect(await connectedApps(db, other.accountId)).toEqual([]);
  });

  it("blocks every old grant for a disconnected app and restores the app on fresh authorization", async () => {
    const p = await createAccount(db, { email: "reset@example.com", externalId: "user_reset" });
    const since = new Date(Date.now() - 60_000).toISOString();
    const first = { sub: "user_reset", client_id: "chatgpt_desktop" };
    const second = { ...first, client_id: "chatgpt_mobile" };
    const other = await sign({ ...first, client_id: "claude" });
    const old = [await sign(first), await sign(second, { aud: legacyResource })];
    for (const token of [...old, other]) expect((await mcpList(token)).status).toBe(200);
    expect(await connectedApps(db, p.accountId)).toEqual(expect.arrayContaining(["chatgpt", "claude"]));

    await scoped(db, p, (tx) => disconnectAgents(tx, ["oauth:chatgpt_desktop", "oauth:chatgpt_mobile"]));
    for (const token of old) expect((await mcpList(token)).status).toBe(401);
    expect((await mcpList(other)).status).toBe(200);
    expect(await connectedApps(db, p.accountId)).toEqual(["claude"]);
    expect(await hasConnectedApp(db, p.accountId, "chatgpt", since)).toBe(false);

    const [stamp] = await db.query<{ issued_at: number }>(
      "select ceil(extract(epoch from oauth_disconnected_at))::float as issued_at from agents where account_id=$1 and agent_id=$2",
      [p.accountId, "oauth:chatgpt_desktop"]);
    const renewed = await sign(first, { issuedAt: stamp.issued_at });
    expect((await mcpList(renewed)).status).toBe(200);
    expect((await mcpList(old[0])).status).toBe(401);
    expect(await hasConnectedApp(db, p.accountId, "chatgpt", since)).toBe(true);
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
    const meta = await (await handle(new Request(cfg.baseUrl + metadataPath))).json();
    expect(meta.authorization_servers).toEqual(["https://test.authkit.app"]);
  });

  it("does not link on an unverified email", async () => {
    const id = await resolveAccount(db, { sub: "user_unverified", email: "michael@example.com", emailVerified: false });
    expect(id).toMatchObject({ kind: "account", accountId: expect.not.stringMatching(existingAccount) });
  });

  it("does not link an OAuth token whose email_verified claim is false", async () => {
    const token = await sign({ sub: "user_unverified_jwt", email: "Michael@example.com", email_verified: false });
    expect((await mcpList(token)).status).toBe(200);
    const [acc] = await db.query("select id from accounts where external_id='user_unverified_jwt'");
    expect(acc.id).not.toBe(existingAccount);
    expect(await db.query("select sub from account_identities where sub='user_unverified_jwt'")).toEqual([]);
  });

  it("tells a person held at the signup cap that signups are full and they're on the waitlist", async () => {
    vi.stubEnv("INVITE_ONLY", "0");
    vi.stubEnv("SIGNUP_CAP", "0");
    vi.stubEnv("INVITE_BYPASS_EMAILS", "");
    vi.stubEnv("ADMIN_EMAILS", "");
    vi.stubEnv("PUBLIC_WEB_URL", "https://web.example/");
    try {
      const identity = { sub: "user_capped", email: "capped@example.com", client_id: "client_capped" };
      const token = await sign(identity);
      await rpc(token, "initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "claude-ai", version: "1" } });
      expect(await db.query("select source from waitlist where sub=$1", [identity.sub])).toEqual([{ source: "mcp:client_capped" }]);
      const { result } = await (await rpc(token, "tools/call", { name: "get_context", arguments: {} })).json();
      expect(result.isError).toBe(true);
      const text: string = result.content[0].text;
      expect(text).toContain("signups are full right now");
      expect(text).toContain("on the waitlist");
      expect(text).toContain("invite code");
      expect(text).toContain("https://web.example/activate");
      expect(text).not.toContain("invite-only");
      const otherRoute = await handle(new Request(cfg.baseUrl + "/export", { headers: { authorization: "Bearer " + token } }));
      expect(otherRoute.status).toBe(403);
      expect((await otherRoute.json()).message).toContain("signups are full right now");
    } finally {
      vi.unstubAllEnvs();
    }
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
      expect((await init.json()).result.instructions).toBe(GENERIC_INSTRUCTIONS);
      expect(await db.query("select source, client_name from waitlist where sub=$1", [identity.sub]))
        .toEqual([{ source: "mcp:client_held", client_name: "claude-ai" }]);
      expect(await db.query("select id from accounts where external_id=$1", [identity.sub])).toEqual([]);

      const heldTools = (await (await rpc(token, "tools/list")).json()).result.tools;
      const staticTools = (await (await rpc(staticToken, "tools/list")).json()).result.tools;
      expect(heldTools).toEqual(staticTools);
      expect(heldTools).toHaveLength(4);
      for (const [name, args] of Object.entries({ get_context: {}, remember: { note: "Book club meets Thursday", topic: "book-club" }, search: {}, write: {}, read: { id: "placeholder" } })) {
        const response = await rpc(token, "tools/call", { name, arguments: args });
        expect(response.status).toBe(200);
        expect(response.headers.get("www-authenticate")).toBeNull();
        const { result } = await response.json();
        expect(result.isError).toBe(true);
        expect(result.content).toEqual([{ type: "text", text: expect.stringContaining("this account isn't activated yet") }]);
        expect(result.content[0].text).toContain("https://web.example/activate");
        expect(result.content[0].text).not.toContain("held@example.com");
      }
      expect(await db.query("select account_id from calls where error_code='not_activated' and agent_id='oauth:client_held'"))
        .toEqual(Array.from({ length: 5 }, () => ({ account_id: null })));
      const otherRoute = await handle(new Request(cfg.baseUrl + "/export", { headers: { authorization: "Bearer " + token } }));
      expect(otherRoute.status).toBe(403);
      expect(otherRoute.headers.get("www-authenticate")).toBeNull();

      const [code] = await generateCodes(db, { createdBy: existingAccount });
      expect(await resolveAccount(db, identity, { invite: code })).toMatchObject({ kind: "account" });
      expect(await db.query("select sub from waitlist where sub=$1", [identity.sub])).toEqual([]);
      const activated = await mcpList(token);
      expect((await activated.json()).result).toMatchObject({ content: [expect.objectContaining({ text: expect.stringContaining("Spaces context") })] });
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
