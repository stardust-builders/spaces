import pg from "pg";
import type { Db } from "../../src/db";

// Minimal node-postgres adapter matching the MCP server's Db interface (same Neon database).
let pool: pg.Pool | null = null;
function getPool() {
  if (!pool) {
    // RUNTIME_DATABASE_URL: the least-privilege spaces_runtime role (migration 010); DATABASE_URL (owner) until it's set.
    const url = process.env.RUNTIME_DATABASE_URL || process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    pool = new pg.Pool({ connectionString: url, max: Number(process.env.PG_POOL_MAX ?? 3) });
    // Local checks only: run every connection as a lower-privilege role (e.g. spaces_runtime on the dev harness, whose
    // socket can't log in as other roles). It can only drop privileges, never add them.
    const role = process.env.PG_SET_ROLE;
    if (role && /^[a-z_]+$/.test(role)) pool.on("connect", (c) => { c.query(`set role ${role}`).catch(() => {}); });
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
        const tx: Db = { ...wrap(client), transaction: (f) => f(tx), close: async () => {}, inTransaction: true };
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
