import { isStorageError, spaceUnavailable } from "./storage.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { Authenticator } from "./auth.js";
import { scoped, type Db } from "./db.js";
import { RATE } from "./config.js";
import { clientIp, hit, peek } from "./ratelimit.js";
import { exportSpace } from "./core.js";
import { activationMessage, buildHeldServer, buildMcpServer, logLite } from "./mcp.js";
import { getContext } from "./context.js";
import { resourceMetadata, type OAuthConfig } from "./oauth.js";
import { sweep } from "./librarian.js";
import { purgeExpired, toolErrorDetail } from "./maintenance.js";

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
const tooMany = (retryAfter: number, what: string) =>
  json({ error: "rate_limited", message: `Too many requests (${what}). Retry in ${retryAfter}s.` }, 429, { "retry-after": String(retryAfter) });

/**
 * Web-standard handler (Request -> Response): runs on Vercel Functions and under the local Node server.
 * Stateless Streamable HTTP: a fresh server+transport per request, so no sticky sessions are needed.
 */
export function createHandler(db: Db, auth: Authenticator, oauth: OAuthConfig | null = null) {
  return async function handle(req: Request): Promise<Response> {
    try {
      return await route(req);
    } catch (e) {
      // Sentry-free error capture: one calls row, then a clean 500. Only a scrubbed description is stored or logged:
      // Postgres error messages can quote row values, i.e. note content.
      const pathname = new URL(req.url).pathname;
      const path = ["/export", "/context", "/mcp"].includes(pathname) ? pathname : "other";
      // A space on the member's own Postgres pauses while it is unreachable: say so, never a raw 500.
      if (isStorageError(e)) return json(spaceUnavailable(e.provider), 503, { "retry-after": "30" });
      const detail = toolErrorDetail(e);
      console.error("unhandled", path, detail);
      await db.query("insert into calls (tool, ok, error_code, detail) values ($1, false, 'internal', $2)",
        [`error:${path}`.slice(0, 80), detail]).catch(() => {});
      return json({ error: "internal", message: "Something went wrong on our side; it has been logged." }, 500);
    }
  };

  async function route(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === "/health") {
      const t0 = Date.now();
      const dbOk = await db.query("select 1").then(() => true, () => false);
      return json({ ok: dbOk, db: dbOk ? "up" : "down", ms: Date.now() - t0 }, dbOk ? 200 : 503);
    }
    // OpenAI directory domain verification: exact plain-text token, no trailing newline.
    if (url.pathname === "/.well-known/openai-apps-challenge") {
      if (req.method !== "GET" && req.method !== "HEAD") return json({ error: "method_not_allowed" }, 405);
      return new Response("Rs5X1vkMNN1dp5hCy78WgDk6CxHoLE0Lf7YrklIai9g", {
        status: 200,
        headers: { "content-type": "text/plain", "access-control-allow-origin": "*" },
      });
    }
    // Muse directory domain verification: exact plain-text challenge, no auth.
    if (url.pathname === "/.well-known/muse-challenge/cf4e42759f308bb72ed683520952eb26e36af723672411bb74aacbda88999902") {
      if (req.method !== "GET" && req.method !== "HEAD") return json({ error: "method_not_allowed" }, 405);
      return new Response("muse-challenge=cf4e42759f308bb72ed683520952eb26e36af723672411bb74aacbda88999902", {
        status: 200,
        headers: { "content-type": "text/plain" },
      });
    }
    if (url.pathname === "/.well-known/google-connected-apps") {
      const tokens = process.env.GOOGLE_CONNECTED_APPS_VERIFICATION_TOKENS?.split(",").map((token) => token.trim()).filter(Boolean);
      if (!tokens?.length) return json({ error: "not_found" }, 404);
      if (req.method !== "GET" && req.method !== "HEAD") return json({ error: "method_not_allowed" }, 405, { allow: "GET, HEAD" });
      const body = req.method === "HEAD" ? null : JSON.stringify({ verification_tokens: tokens });
      return new Response(body, { headers: { "content-type": "application/json", "cache-control": "no-store" } });
    }
    const ip = clientIp(req);
    if ((await hit(db, `ip:${ip}`, 60)) > RATE.ipPerMinute) return tooMany(60, "per IP");
    const len = Number(req.headers.get("content-length") ?? 0);
    if (len > RATE.maxRequestBytes) return json({ error: "too_large", message: `Request body over ${RATE.maxRequestBytes} bytes` }, 413);
    if (oauth && url.pathname.startsWith("/.well-known/oauth-protected-resource")) return json(resourceMetadata(oauth, req), 200, { "access-control-allow-origin": "*" });
    if (oauth && url.pathname.startsWith("/.well-known/oauth-authorization-server")) {
      // Fallback for clients that look for AS metadata on the resource origin: mirror AuthKit's.
      const r = await fetch(`${oauth.issuer}/.well-known/oauth-authorization-server`);
      return new Response(await r.text(), { status: r.status, headers: { "content-type": "application/json", "access-control-allow-origin": "*" } });
    }
    if (url.pathname === "/librarian/sweep") {
      // Daily Vercel cron (vercel.json). Vercel sends `Authorization: Bearer $CRON_SECRET`.
      const secret = process.env.CRON_SECRET;
      if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return json({ error: "unauthorized" }, 401);
      const r = await sweep(db);
      return json({ spaces: r.spaces, ran: r.results.filter((x) => x.ran).length,
        cost_usd: Number(r.results.reduce((a, x) => a + (x.costUsd ?? 0), 0).toFixed(4)), reasons: r.results.map((x) => x.reason ?? "ok") });
    }
    if (url.pathname === "/maintenance/purge") {
      // Daily Vercel cron (vercel.json): enforces the log retention promised in the privacy policy.
      const secret = process.env.CRON_SECRET;
      if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return json({ error: "unauthorized" }, 401);
      return json({ deleted: await purgeExpired(db) });
    }
    if (url.pathname === "/librarian/eval") {
      // Operator-only: runs an eval suite on synthetic fixture data in an in-memory database, here where the AI Gateway
      // key lives (it is a sensitive Vercel variable, unreadable elsewhere). Returns scores only. Accepts the cron's secret
      // or EVAL_SECRET, an eval-only secret an operator (or their agent) can hold without holding the cron's.
      const given = req.headers.get("authorization");
      const ok = [process.env.CRON_SECRET, process.env.EVAL_SECRET].some((s) => s && given === `Bearer ${s}`);
      if (!ok) return json({ error: "unauthorized" }, 401);
      const { runEval } = await import("./eval-endpoint.js");
      return json(await runEval(url.searchParams));
    }
    if (url.pathname !== "/mcp" && url.pathname !== "/export" && url.pathname !== "/context") return json({ error: "not_found" }, 404);

    if ((await peek(db, `authfail:${ip}`, 60)) >= RATE.authFailPerMinute) return tooMany(60, "failed sign-ins");
    const principal = await auth.authenticate(req);
    if (!principal) {
      if (req.headers.get("authorization")) await hit(db, `authfail:${ip}`, 60);
      return json({ error: "unauthorized" }, 401, { "www-authenticate": auth.challenge(req) });
    }
    if ("held" in principal) {
      if (url.pathname !== "/mcp") return json({ error: "not_activated", message: activationMessage() }, 403);
    } else {
      if ((await hit(db, `acct:${principal.accountId}:m`, 60)) > RATE.accountPerMinute) return tooMany(60, "per account per minute");
      if ((await hit(db, `acct:${principal.accountId}:d`, 86400)) > RATE.accountPerDay) return tooMany(3600, "per account per day");

      if (url.pathname === "/export") {
        if (req.method !== "GET") return json({ error: "method_not_allowed" }, 405);
        return json({ files: await scoped(db, principal, (tx) => exportSpace(tx, principal)) });
      }

      if (url.pathname === "/context") {
        // For hooks (e.g. Claude Code SessionStart): GET /context?task=...&format=hook|text
        if (req.method !== "GET") return json({ error: "method_not_allowed" }, 405);
        const t0 = Date.now();
        const md = await scoped(db, principal, (tx) => getContext(tx, principal, url.searchParams.get("task")?.slice(0, 1000) ?? undefined))
          .catch((e) => {
            // Session-start hooks still get a readable line, so the agent knows memory is paused rather than empty.
            if (isStorageError(e) && url.searchParams.get("format") === "hook") return spaceUnavailable(e.provider);
            throw e;
          });
        if (typeof md !== "string") return json({ hookSpecificOutput: { hookEventName: url.searchParams.get("event") ?? "SessionStart", additionalContext: md.message } });
        await logLite(db, { principal, reportedClient: req.headers.get("user-agent") }, "http:context", true, null, Date.now() - t0).catch(() => {});
        if (url.searchParams.get("format") === "hook")
          return json({ hookSpecificOutput: { hookEventName: url.searchParams.get("event") ?? "SessionStart", additionalContext: md } });
        return new Response(md, { headers: { "content-type": "text/markdown; charset=utf-8" } });
      }
    }

    if (req.method !== "POST") return json({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed (stateless server)" }, id: null }, 405);
    // Stateless: only an initialize request gets a clientInfo log row.
    const raw = await req.clone().text();
    if (Buffer.byteLength(raw) > RATE.maxRequestBytes) return json({ error: "too_large", message: `Request body over ${RATE.maxRequestBytes} bytes` }, 413);
    let rpc: any = null;
    try { rpc = JSON.parse(raw); } catch { /* the transport reports the parse error */ }
    const init = (Array.isArray(rpc) ? rpc : [rpc]).find((m: any) => m?.method === "initialize");
    const reportedClient = req.headers.get("user-agent");
    const clientInfo = init?.params?.clientInfo ?? null;
    let server;
    if ("held" in principal) {
      const name = typeof clientInfo?.name === "string" ? clientInfo.name.trim().slice(0, 80) : "";
      const source = "mcp:" + (principal.agentClientId === "oauth" ? "unknown" : principal.agentClientId.slice(6));
      if (name && source === principal.source) {
        await db.query("update waitlist set client_name=$2 where sub=$1 and source=$3 and client_name is distinct from $2",
          [principal.sub, name, source]).catch(() => {});
      }
      server = buildHeldServer(db, principal, reportedClient);
    } else {
      const ctx = { principal, reportedClient, clientInfo };
      if (init) {
        await logLite(db, ctx, "initialize", true, null, 0).catch(() => {});
      }
      server = buildMcpServer(db, ctx);
    }
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await server.connect(transport);
    try {
      return await transport.handleRequest(req);
    } finally {
      void server.close();
    }
  }
}
