import pg from "pg";
import type { Db } from "../../src/db";

// Minimal node-postgres adapter matching the MCP server's Db interface (same Neon database).
let pool: pg.Pool | null = null;
function getPool() {
  if (!pool) {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: Number(process.env.PG_POOL_MAX ?? 3) });
  }
  return pool;
}
type Q = { query: (s: string, p?: unknown[]) => Promise<{ rows: any[] }> };
const wrap = (c: Q) => ({
  query: async (s: string, p?: unknown[]) => (await c.query(s, p)).rows,
  exec: async (s: string) => { await c.query(s); },
});

export function db(): Db {
  const p = getPool();
  return {
    ...wrap(p),
    async transaction(fn) {
      const client = await p.connect();
      try {
        await client.query("begin");
        const tx: Db = { ...wrap(client), transaction: (f) => f(tx), close: async () => {} };
        const out = await fn(tx);
        await client.query("commit");
        return out;
      } catch (e) {
        await client.query("rollback");
        throw e;
      } finally {
        client.release();
      }
    },
    close: async () => {},
  } as Db;
}
