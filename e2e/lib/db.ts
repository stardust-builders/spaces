/**
 * Db adapter (src/db.ts interface) for the suite's own assertions and fixture setup.
 *  - prod: @neondatabase/serverless Pool (WebSocket; pg-compatible). Plain TCP Postgres hangs from this box.
 *  - local: node-postgres to the PGlite socket harness.
 * The DATABASE_URL owner role bypasses RLS, so every statement here MUST filter by a test account id.
 */
import type { Db } from "../../src/db.js";
import { DATABASE_URL, IS_PROD } from "./env.js";

type Client = { query: (s: string, p?: unknown[]) => Promise<{ rows: any[] }>; release?: () => void };
type Pool = { query: Client["query"]; connect: () => Promise<Client>; end: () => Promise<void> };

let poolP: Promise<Pool> | null = null;
async function pool(): Promise<Pool> {
  if (!DATABASE_URL) throw new Error("No DATABASE_URL: set E2E_ENV_FILE or E2E_DATABASE_URL (prod) / start the local harness (local)");
  if (IS_PROD) {
    const { Pool } = await import("@neondatabase/serverless");
    return new Pool({ connectionString: DATABASE_URL, max: 4 }) as unknown as Pool;
  }
  const { default: pg } = await import("pg");
  return new pg.Pool({ connectionString: DATABASE_URL, max: 1 }) as unknown as Pool;
}

const wrap = (c: Client) => ({
  query: async (s: string, p?: unknown[]) => (await c.query(s, p)).rows,
  exec: async (s: string) => { await c.query(s); },
});

export function testDb(): Db {
  poolP ??= pool();
  return {
    query: async (s, p) => wrap(await (poolP ??= pool())).query(s, p),
    exec: async (s) => wrap(await (poolP ??= pool())).exec(s),
    async transaction(fn) {
      const client = await (await (poolP ??= pool())).connect();
      try {
        await client.query("begin");
        const tx: Db = { ...wrap(client), transaction: (f) => f(tx), close: async () => {} };
        const out = await fn(tx);
        await client.query("commit");
        return out;
      } catch (e) {
        await client.query("rollback").catch(() => {});
        throw e;
      } finally {
        client.release?.();
      }
    },
    close: async () => { if (poolP) { const p = await poolP; poolP = null; await p.end(); } },
  };
}
