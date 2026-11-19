/** In-process Spaces: in-memory PGlite + the real HTTP handler on a random localhost port. */
import { createServer, type Server } from "node:http";
import { pgliteDb, migrate, type Db } from "../../../src/db.js";
import { createAccount, exportSpace, type Principal } from "../../../src/core.js";
import { BearerTokenAuthenticator, issueToken } from "../../../src/auth.js";
import { createHandler } from "../../../src/handler.js";
import { seedSpace } from "../fixtures/space.js";

// Evals hammer one IP/account far beyond production limits.
for (const k of ["SPACES_RATE_IP_MIN", "SPACES_RATE_ACCOUNT_MIN", "SPACES_RATE_ACCOUNT_DAY", "SPACES_RATE_AUTHFAIL_MIN"]) process.env[k] ??= "1000000";

export async function freshDb(): Promise<Db> {
  const db = await pgliteDb();
  await migrate(db);
  return db;
}

export async function newSpace(db: Db, opts: { seed?: boolean; client?: string } = {}): Promise<Principal> {
  const { accountId, spaceId } = await createAccount(db, {});
  const p: Principal = { accountId, spaceId, actorAccountId: accountId, agentClientId: opts.client ?? "eval-seed" };
  if (opts.seed) {
    const { warnings } = await seedSpace(db, p);
    if (warnings.length) console.warn("seed warnings:", warnings.join("; "));
  }
  return p;
}

export interface Spaces { db: Db; url: string; server: Server; token(p: Principal, label: string): Promise<string>; close(): Promise<void> }

export async function startSpaces(db?: Db): Promise<Spaces> {
  const d = db ?? (await freshDb());
  const handle = createHandler(d, new BearerTokenAuthenticator(d));
  const server = createServer(async (req, res) => {
    try {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v); else if (v) headers.set(k, v.join(", "));
      const body = chunks.length && req.method !== "GET" && req.method !== "HEAD" ? Buffer.concat(chunks) : undefined;
      const out = await handle(new Request(`http://127.0.0.1${req.url}`, { method: req.method, headers, body }));
      res.writeHead(out.status, Object.fromEntries(out.headers));
      res.end(Buffer.from(await out.arrayBuffer()));
    } catch (e) {
      console.error(e);
      res.writeHead(500).end("internal error");
    }
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${(server.address() as any).port}/mcp`;
  return {
    db: d, url, server,
    token: (p, label) => issueToken(d, p.accountId, label),
    close: async () => { await new Promise((r) => server.close(r)); await d.close(); },
  };
}

/** Flat snapshot of the space's Markdown (path -> body) for before/after diffs. */
export const snapshot = (db: Db, p: Principal) => exportSpace(db, p);

/** Lines present in `after` but not in `before` (per file), ignoring frontmatter. */
export function addedLines(before: Record<string, string>, after: Record<string, string>): { path: string; line: string }[] {
  const strip = (s: string) => s.replace(/^---\n[\s\S]*?\n---\n/, "");
  const out: { path: string; line: string }[] = [];
  for (const [path, body] of Object.entries(after)) {
    const old = new Set(strip(before[path] ?? "").split("\n"));
    for (const line of strip(body).split("\n")) if (line.trim() && !old.has(line)) out.push({ path, line });
  }
  return out;
}
