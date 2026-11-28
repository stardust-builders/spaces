import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";

/** Minimal DB surface so the core runs on node-postgres (Neon/prod) or PGlite (local/tests). */
export interface Db {
  query<T = any>(sql: string, params?: unknown[]): Promise<T[]>;
  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
  /** True on the handle passed to a transaction callback (scoped() uses it to restore the caller's role). */
  inTransaction?: boolean;
}

async function withSavepoint<T>(tx: Db, fn: (tx: Db) => Promise<T>): Promise<T> {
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

export async function pgDb(connectionString: string): Promise<Db> {
  const { default: pg } = await import("pg");
  const pool = new pg.Pool({ connectionString, max: 5 });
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

export async function pgliteDb(dataDir?: string): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { pg_trgm } = await import("@electric-sql/pglite/contrib/pg_trgm");
  const db = await PGlite.create(dataDir, { extensions: { pg_trgm } });
  const wrap = (c: any, nested = false): Db => {
    const conn: Db = {
      query: async (s, p) => (await c.query(s, p)).rows,
      exec: async (s) => { await c.exec(s); },
      transaction: (fn) => nested ? withSavepoint(conn, fn) : c.transaction((t: any) => fn(wrap(t, true))),
      close: async () => { if (c.close) await c.close(); },
      inTransaction: nested,
    };
    return conn;
  };
  return wrap(db);
}

/**
 * Postgres if a URL is set, otherwise embedded PGlite (PGLITE_DIR, default ./.data/pglite).
 * The running app passes `as: "runtime"`: RUNTIME_DATABASE_URL (the least-privilege spaces_runtime role, migration 010)
 * when set, else DATABASE_URL. Migrations and admin scripts use DATABASE_URL, the owner.
 */
export async function openDb(opts: { as?: "runtime" | "owner" } = {}): Promise<Db> {
  const url = (opts.as === "runtime" ? process.env.RUNTIME_DATABASE_URL : undefined) || process.env.DATABASE_URL;
  if (url) return pgDb(url);
  return pgliteDb(process.env.PGLITE_DIR ?? "./.data/pglite");
}

const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), "..", "migrations");

export async function migrate(db: Db): Promise<string[]> {
  await db.exec("create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())");
  const done = new Set((await db.query<{ name: string }>("select name from schema_migrations")).map((r) => r.name));
  const applied: string[] = [];
  for (const f of readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort()) {
    if (done.has(f)) continue;
    await db.transaction(async (tx) => {
      await tx.exec(readFileSync(join(migrationsDir, f), "utf8"));
      await tx.query("insert into schema_migrations (name) values ($1)", [f]);
    });
    applied.push(f);
  }
  return applied;
}

export { scoped, type Scope } from "./scope.js";
