import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { Authenticator } from "./auth.js";
import type { Db } from "./db.js";
import { exportSpace } from "./core.js";
import { GENERIC_INSTRUCTIONS, buildMcpServer, logLite } from "./mcp.js";
import { getContext, userInstructions } from "./context.js";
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
    if (url.pathname !== "/mcp" && url.pathname !== "/export" && url.pathname !== "/context") return json({ error: "not_found" }, 404);

    const principal = await auth.authenticate(req);
    if (!principal) return json({ error: "unauthorized" }, 401, { "www-authenticate": auth.challenge(req) });

    if (url.pathname === "/export") {
      if (req.method !== "GET") return json({ error: "method_not_allowed" }, 405);
      return json({ files: await exportSpace(db, principal) });
    }

    if (url.pathname === "/context") {
      // For hooks (e.g. Claude Code SessionStart): GET /context?task=...&format=hook|text
      if (req.method !== "GET") return json({ error: "method_not_allowed" }, 405);
      const t0 = Date.now();
      const md = await getContext(db, principal, url.searchParams.get("task") ?? undefined);
      await logLite(db, { principal, reportedClient: req.headers.get("user-agent") }, "http:context", true, null, Date.now() - t0).catch(() => {});
      if (url.searchParams.get("format") === "hook")
        return json({ hookSpecificOutput: { hookEventName: url.searchParams.get("event") ?? "SessionStart", additionalContext: md } });
      return new Response(md, { headers: { "content-type": "text/markdown; charset=utf-8" } });
    }

    if (req.method !== "POST") return json({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed (stateless server)" }, id: null }, 405);
    // Stateless: only an initialize request gets per-user instructions + a clientInfo log row.
    const rpc = await req.clone().json().catch(() => null);
    const init = (Array.isArray(rpc) ? rpc : [rpc]).find((m: any) => m?.method === "initialize");
    const ctx = { principal, reportedClient: req.headers.get("user-agent"), clientInfo: init?.params?.clientInfo ?? null, instructions: undefined as string | undefined };
    if (init) {
      ctx.instructions = `${GENERIC_INSTRUCTIONS}\n\n${await userInstructions(db, principal).catch(() => "")}`.trim();
      await logLite(db, ctx, "initialize", true, null, 0).catch(() => {});
    }
    const server = buildMcpServer(db, ctx);
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await server.connect(transport);
    try {
      return await transport.handleRequest(req);
    } finally {
      void server.close();
    }
  };
}
