/**
 * Local harness for E2E_TARGET=local (signed-in web flows can't run against prod without a human at WorkOS):
 *  - scripts/dev-web.mts --with-web: in-memory PGlite on :5433 (Postgres wire) with demo data + `next dev` on :3100,
 *    pointed at the fake WorkOS below (WORKOS_API_URL).
 *  - e2e/lib/fake-workos.mjs on :3199.
 *  - the MCP server (tsx src/server.ts) on :3300 against the same DB (no OAuth, no embeddings, librarian off).
 * Logs go to e2e/results/.harness-*.log. Set E2E_REUSE_HARNESS=1 to use one you already started.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, openSync } from "node:fs";
import { createConnection } from "node:net";
import { join } from "node:path";
import { FAKE_WORKOS, LOCAL_DB_URL, LOCAL_MCP_PORT, LOCAL_WEB, ROOT } from "./env.js";

const procs: ChildProcess[] = [];

const portOpen = (port: number) => new Promise<boolean>((ok) => {
  const s = createConnection({ host: "127.0.0.1", port }, () => { s.end(); ok(true); });
  s.on("error", () => ok(false));
});
async function waitFor(what: string, fn: () => Promise<boolean>, timeoutMs: number) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) { if (await fn().catch(() => false)) return; await new Promise((r) => setTimeout(r, 500)); }
  throw new Error(`[e2e harness] ${what} did not come up within ${timeoutMs / 1000}s (see e2e/results/.harness-*.log)`);
}
const httpOk = (url: string) => async () => (await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(60_000) })).status < 500;

function start(name: string, cmd: string, args: string[], env: Record<string, string>, cwd = ROOT) {
  mkdirSync(join(ROOT, "e2e", "results"), { recursive: true });
  const log = openSync(join(ROOT, "e2e", "results", `.harness-${name}.log`), "w");
  const p = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: ["ignore", log, log], detached: true });
  procs.push(p);
  return p;
}

export async function startHarness(opts: { mcp: boolean; web: boolean }) {
  if (process.env.E2E_REUSE_HARNESS === "1") return;
  for (const port of [5433, 3100, 3199, LOCAL_MCP_PORT]) {
    if (await portOpen(port)) throw new Error(`[e2e harness] port ${port} is busy: stop the running dev harness or set E2E_REUSE_HARNESS=1`);
  }
  const fwPort = new URL(FAKE_WORKOS).port;
  start("fake-workos", process.execPath, [join(ROOT, "e2e/lib/fake-workos.mjs")], { FAKE_WORKOS_PORT: fwPort });
  start("dev-web", "npx", ["tsx", "scripts/dev-web.mts", "--with-web"], { WORKOS_API_URL: FAKE_WORKOS, NODE_ENV: "development" });
  await waitFor("fake WorkOS", () => portOpen(Number(fwPort)), 15_000);
  await waitFor("PGlite harness DB (:5433)", () => portOpen(5433), 180_000);
  if (opts.mcp) {
    start("mcp", "npx", ["tsx", "src/server.ts"], {
      DATABASE_URL: LOCAL_DB_URL, PORT: String(LOCAL_MCP_PORT), EMBEDDINGS: "none", LIBRARIAN: "off",
      AUTHKIT_DOMAIN: "", PUBLIC_WEB_URL: LOCAL_WEB, SPACES_RATE_ACCOUNT_MIN: "100000", SPACES_RATE_IP_MIN: "100000",
    });
    await waitFor("local MCP server", httpOk(`http://localhost:${LOCAL_MCP_PORT}/health`), 60_000);
  }
  if (opts.web) {
    await waitFor("next dev (:3100)", () => portOpen(3100), 120_000);
    // First request compiles the page; warm the main routes so test timeouts measure the app, not webpack.
    for (const path of ["/", "/join", "/space", "/start"]) await httpOk(`${LOCAL_WEB}${path}`)().catch(() => false);
  }
}

export async function stopHarness() {
  for (const p of procs.splice(0)) {
    try { if (p.pid) process.kill(-p.pid, "SIGTERM"); } catch { /* gone */ }
  }
}
