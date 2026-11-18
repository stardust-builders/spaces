import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { Authenticator } from "./auth.js";
import type { Db } from "./db.js";
import { exportSpace } from "./core.js";
import { buildMcpServer } from "./mcp.js";
import { resourceMetadata, type OAuthConfig } from "./oauth.js";

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

/**
 * Web-standard handler (Request -> Response): runs on Vercel Functions and under the local Node server.
 * Stateless Streamable HTTP: a fresh server+transport per request, so no sticky sessions are needed.
 */
export function createHandler(db: Db, auth: Authenticator, oauth: OAuthConfig | null = null) {
  return async function handle(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === "/health") return json({ ok: true });
    if (oauth && url.pathname.startsWith("/.well-known/oauth-protected-resource")) return json(resourceMetadata(oauth), 200, { "access-control-allow-origin": "*" });
    if (oauth && url.pathname.startsWith("/.well-known/oauth-authorization-server")) {
      // Fallback for clients that look for AS metadata on the resource origin: mirror AuthKit's.
      const r = await fetch(`${oauth.issuer}/.well-known/oauth-authorization-server`);
      return new Response(await r.text(), { status: r.status, headers: { "content-type": "application/json", "access-control-allow-origin": "*" } });
    }
    if (url.pathname !== "/mcp" && url.pathname !== "/export") return json({ error: "not_found" }, 404);

    const principal = await auth.authenticate(req);
    if (!principal) return json({ error: "unauthorized" }, 401, { "www-authenticate": auth.challenge(req) });

    if (url.pathname === "/export") {
      if (req.method !== "GET") return json({ error: "method_not_allowed" }, 405);
      return json({ files: await exportSpace(db, principal) });
    }

    if (req.method !== "POST") return json({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed (stateless server)" }, id: null }, 405);
    const server = buildMcpServer(db, { principal, reportedClient: req.headers.get("user-agent") });
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await server.connect(transport);
    try {
      return await transport.handleRequest(req);
    } finally {
      void server.close();
    }
  };
}
