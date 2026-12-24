import type pg from "pg";
import type { Db } from "./db.js";
export async function withSavepoint<T>(tx: Db, fn: (tx: Db) => Promise<T>): Promise<T> {
  await tx.query("savepoint spaces_nested");
  try {
    return await fn(tx);
  } catch (error) {
    await tx.query("rollback to savepoint spaces_nested");
    throw error;
  } finally {
    await tx.query("release savepoint spaces_nested");
  }
}

export function pooledDb(pool: pg.Pool): Db {
  const wrap = (c: { query: (s: string, p?: unknown[]) => Promise<{ rows: any[] }> }): Omit<Db, "transaction" | "close"> => ({
    query: async (s, p) => (await c.query(s, p)).rows,
    exec: async (s) => { await c.query(s); },
  });
  return {
    ...wrap(pool),
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        const tx: Db = { ...wrap(client), transaction: (f) => withSavepoint(tx, f), close: async () => {}, inTransaction: true };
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
    close: () => pool.end(),
  };
}

