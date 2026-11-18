import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";

/** Minimal DB surface so the core runs on node-postgres (Neon/prod) or PGlite (local/tests). */
export interface Db {
  query<T = any>(sql: string, params?: unknown[]): Promise<T[]>;
  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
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
    close: () => pool.end(),
  };
}

export async function pgliteDb(dataDir?: string): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { pg_trgm } = await import("@electric-sql/pglite/contrib/pg_trgm");
  const db = await PGlite.create(dataDir, { extensions: { pg_trgm } });
  const wrap = (c: any): Db => ({
    query: async (s, p) => (await c.query(s, p)).rows,
    exec: async (s) => { await c.exec(s); },
    transaction: (fn) => c.transaction ? c.transaction((t: any) => fn(wrap(t))) : fn(wrap(c)),
    close: async () => { if (c.close) await c.close(); },
  });
  return wrap(db);
}

/** DATABASE_URL -> Postgres; otherwise embedded PGlite (PGLITE_DIR, default ./.data/pglite). */
export async function openDb(): Promise<Db> {
  if (process.env.DATABASE_URL) return pgDb(process.env.DATABASE_URL);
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

/** Tenant scope for one transaction: what row-level security (migration 003) checks. */
export interface Scope { accountId: string; spaceId: string }

/**
 * Run `fn` in a transaction as the non-bypass `spaces_app` role with app.account_id/app.space_id set,
 * so Postgres row-level security confines every statement to this tenant even if a query forgets its
 * filter. Nested calls reuse the outer transaction (and its scope).
 */
export async function scoped<T>(db: Db, s: Scope, fn: (tx: Db) => Promise<T>): Promise<T> {
  if (!s.accountId || !s.spaceId) throw new Error("scoped(): accountId and spaceId are required");
  return db.transaction(async (tx) => {
    await tx.query("select set_config('app.account_id', $1, true), set_config('app.space_id', $2, true)", [s.accountId, s.spaceId]);
    await tx.exec("set local role spaces_app");
    return fn(tx);
  });
}
