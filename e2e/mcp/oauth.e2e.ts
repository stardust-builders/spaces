/**
 * OAuth discovery + authorization as Claude.ai / ChatGPT do it, automated up to the human login (see e2e/README.md for
 * the manual step). 401 -> resource_metadata -> AuthKit AS metadata -> authorize with PKCE S256 + RFC 8707 resource ->
 * AuthKit hosted login page.
 *
 * Client identity: AuthKit advertises client_id_metadata_document_supported, so we use Claude.ai's public CIMD client
 * (https://claude.ai/oauth/mcp-oauth-client-metadata, its own registered redirect URI). Opening an authorize URL only
 * starts a short-lived login session, exactly like a person clicking "Connect". We do NOT call the DCR
 * registration_endpoint: every call creates a permanent OAuth client in the WorkOS environment (persistent garbage).
 */
import { createHash, randomBytes } from "node:crypto";
import { describe, expect } from "vitest";
import { IS_PROD, MCP_HOSTS } from "../lib/env.js";
import { INIT, rpc } from "../lib/mcp.js";
import { check, soft } from "../lib/report.js";

const CLAUDE_CIMD = "https://claude.ai/oauth/mcp-oauth-client-metadata";
const b64url = (b: Buffer) => b.toString("base64url");

describe.skipIf(!IS_PROD)("OAuth (AuthKit) discovery and authorize", () => {
  for (const base of MCP_HOSTS) {
    const host = new URL(base).host;

    check(`${host}: 401 -> resource metadata -> AS metadata -> authorize(PKCE S256, resource) -> AuthKit login`, async () => {
      // 1. Unauthenticated MCP request: challenge points at this host's protected-resource metadata.
      const r = await rpc(base, INIT());
      const prmUrl = (r.headers.get("www-authenticate") ?? "").match(/resource_metadata="([^"]+)"/)?.[1];
      expect(prmUrl).toBe(`${base}/.well-known/oauth-protected-resource`);
      // 2. RFC 9728 metadata -> authorization server.
      const prm = await (await fetch(prmUrl!)).json();
      const issuer: string = prm.authorization_servers[0];
      expect(prm.resource).toBe(`${base}/mcp`);
      // 3. RFC 8414 metadata from the AS itself (what clients fetch next).
      const as = await (await fetch(`${issuer}/.well-known/oauth-authorization-server`)).json();
      expect(as.issuer).toBe(issuer);
      expect(as.code_challenge_methods_supported).toContain("S256");
      expect(as.client_id_metadata_document_supported).toBe(true);
      expect(as.registration_endpoint).toMatch(/^https:\/\//); // DCR advertised (not called: see header)
      expect(as.scopes_supported).toEqual(expect.arrayContaining(["openid", "offline_access"]));
      // 4. The CIMD client document Claude.ai uses.
      const cimd = await (await fetch(CLAUDE_CIMD)).json();
      expect(cimd.client_id).toBe(CLAUDE_CIMD);
      const redirect = cimd.redirect_uris[0];
      // 5. Authorization request with PKCE S256 and the resource indicator.
      const verifier = b64url(randomBytes(48));
      const challenge = b64url(createHash("sha256").update(verifier).digest());
      const state = b64url(randomBytes(12));
      const u = new URL(as.authorization_endpoint);
      for (const [k, v] of Object.entries({ response_type: "code", client_id: CLAUDE_CIMD, redirect_uri: redirect, code_challenge: challenge,
        code_challenge_method: "S256", state, scope: "openid profile email offline_access", resource: `${base}/mcp` })) u.searchParams.set(k, v);
      const a = await fetch(u, { redirect: "manual" });
      expect(a.status).toBe(302);
      const loc = new URL(a.headers.get("location")!, issuer);
      // Lands on the AuthKit hosted login (same origin as the issuer), with a session and our state; not on the client.
      expect(loc.origin).toBe(new URL(issuer).origin);
      expect(loc.searchParams.get("authorization_session_id")).toBeTruthy();
      expect(loc.searchParams.get("state")).toBe(state);
      expect(loc.pathname).not.toMatch(/error/);
      // 6. The login page renders.
      const page = await fetch(loc, { redirect: "follow" });
      expect(page.status).toBe(200);
      expect(page.headers.get("content-type")).toMatch(/html/);
      return `${loc.origin}${loc.pathname} (session ${loc.searchParams.get("authorization_session_id")?.slice(0, 8)}…)`;
    });
  }

  check("authorize rejects a redirect_uri the client did not register", async () => {
    const issuer = (await (await fetch(`${MCP_HOSTS[0]}/.well-known/oauth-protected-resource`)).json()).authorization_servers[0];
    const as = await (await fetch(`${issuer}/.well-known/oauth-authorization-server`)).json();
    const u = new URL(as.authorization_endpoint);
    const challenge = b64url(createHash("sha256").update("x".repeat(50)).digest());
    for (const [k, v] of Object.entries({ response_type: "code", client_id: CLAUDE_CIMD, redirect_uri: "https://evil.example/cb", code_challenge: challenge,
      code_challenge_method: "S256", state: "s", resource: `${MCP_HOSTS[0]}/mcp` })) u.searchParams.set(k, v);
    const a = await fetch(u, { redirect: "manual" });
    const loc = a.headers.get("location") ?? "";
    expect(loc).not.toMatch(/^https:\/\/evil\.example/);
    expect(loc).toMatch(/error=invalid_redirect_uri/);
  });

  check("authorize without PKCE (soft: AuthKit should require S256 for public clients)", async () => {
    const issuer = (await (await fetch(`${MCP_HOSTS[0]}/.well-known/oauth-protected-resource`)).json()).authorization_servers[0];
    const as = await (await fetch(`${issuer}/.well-known/oauth-authorization-server`)).json();
    const u = new URL(as.authorization_endpoint);
    for (const [k, v] of Object.entries({ response_type: "code", client_id: CLAUDE_CIMD, redirect_uri: "https://claude.ai/api/mcp/auth_callback", state: "s",
      resource: `${MCP_HOSTS[0]}/mcp` })) u.searchParams.set(k, v);
    const a = await fetch(u, { redirect: "manual" });
    const loc = a.headers.get("location") ?? "";
    const rejected = /error/.test(loc) || a.status >= 400;
    soft("AuthKit rejects authorize without code_challenge", rejected,
      rejected ? `rejected: ${loc.slice(0, 80)}` : "accepted (login page shown); PKCE may still be enforced at the token endpoint, which needs a human login to test");
  });
});
