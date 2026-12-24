import { external, isStorageError, unseal } from "./storage.js";
import type { Db } from "./db.js";

/** Tenant scope for one transaction: what row-level security (migration 003) checks. */
export interface Scope { accountId: string; spaceId: string }

/**
 * Run `fn` in a transaction as the non-bypass `spaces_app` role with app.account_id/app.space_id set,
 * so Postgres row-level security confines every statement to this tenant even if a query forgets its
 * filter. Nested calls use a savepoint within the outer transaction.
 */
export async function controlScope<T>(db: Db, s: Scope, fn: (tx: Db) => Promise<T>): Promise<T> {
  if (!s.accountId || !s.spaceId) throw new Error("scoped(): accountId and spaceId are required");
  const nested = db.inTransaction === true;
  return db.transaction(async (tx) => {
    // SET LOCAL lasts until the outer transaction ends, so a scope opened inside a caller's transaction (e.g. seeding a
    // new account while provisioning it) hands the caller's role and tenant settings back when it's done.
    const prev = nested ? (await tx.query<{ role: string; account: string | null; space: string | null }>(
      "select current_user as role, current_setting('app.account_id', true) as account, current_setting('app.space_id', true) as space"))[0] : null;
    await tx.query("select set_config('app.account_id', $1, true), set_config('app.space_id', $2, true)", [s.accountId, s.spaceId]);
    await tx.exec("set local role spaces_app");
    const out = await fn(tx);
    if (prev && prev.role !== "spaces_app") {
      await tx.query("select set_config('role', $1, true), set_config('app.account_id', $2, true), set_config('app.space_id', $3, true)",
        [prev.role, prev.account ?? "", prev.space ?? ""]);
    }
    return out;
  });
}

export async function storageLock(tx: Db, s: Scope, exclusive = false) {
  const lock = exclusive ? "pg_advisory_xact_lock" : "pg_advisory_xact_lock_shared";
  await tx.query(`select ${lock}(hashtextextended($1, 13))`, [s.spaceId]);
}

/** Hold the route stable until both transactions finish. Never fall back on external failure. */
export function scoped<T>(db: Db, s: Scope, fn: (tx: Db) => Promise<T>): Promise<T> {
  return controlScope(db, s, async control => {
    await storageLock(control, s);
    const [config] = await control.query("select sealed_url, provider from space_storage where space_id=$1", [s.spaceId]);
    if (!config) return fn(control);
    try {
      return await external(unseal(config.sealed_url, s), s, "use", async tx => {
        tx.control = control;
        return fn(tx);
      });
    } catch (e) {
      // Lets callers say which database paused without reading the URL again.
      if (isStorageError(e)) e.provider = config.provider;
      throw e;
    }
  });
}
