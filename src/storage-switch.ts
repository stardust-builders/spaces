import type { Db } from "./db.js";
import { seedBasics, type Principal } from "./core.js";
import { controlScope, storageLock } from "./scope.js";
import { describe, external, health, probe, providerOf, seal, StorageError, unseal, type Health, type ProbeResult } from "./storage.js";

export function storageStatus(db: Db, p: Principal) {
  return controlScope(db, p, async tx => {
    const [row] = await tx.query<{provider: string}>("select provider from space_storage where space_id=$1", [p.spaceId]);
    return row?.provider ?? null;
  });
}

/** Readable checks for a URL before anything moves. Throws only if storage isn't configured on this server. */
export async function testConnection(raw: string, p: Principal): Promise<ProbeResult> {
  seal(raw, p);
  return probe(raw);
}

export interface StorageDetails {
  provider: string;
  host: string;
  database: string;
  region: string | null;
  health: Health;
}

/** Connected storage as the owner may see it (no credentials), with a live health check. Null when hosted. */
export async function storageDetails(db: Db, p: Principal, counts = false): Promise<StorageDetails | null> {
  const [row] = await controlScope(db, p, tx => tx.query<{ sealed_url: string; provider: string }>(
    "select sealed_url, provider from space_storage where space_id=$1", [p.spaceId]));
  if (!row) return null;
  let meta: Omit<StorageDetails, "health" | "provider"> = { host: "", database: "", region: null };
  try { const { host, database, region } = describe(unseal(row.sealed_url, p)); meta = { host, database, region }; } catch { /* reported by health */ }
  return { provider: row.provider, ...meta, health: await health(row.sealed_url, p, counts) };
}

/**
 * Replace the connection URL, e.g. after a password change. The new URL must open this space's existing
 * Spaces schema, so it cannot point Spaces at an empty or different database. Nothing is copied.
 */
export async function updateStorageUrl(db: Db, p: Principal, raw: string) {
  const encrypted = seal(raw, p);
  await external(raw, p, "use", async tx => {
    const rows = await tx.query("select 1 from storage_version where space_id=$1", [p.spaceId]);
    if (!rows.length) throw new StorageError("missing");
  });
  await controlScope(db, p, async tx => {
    await storageLock(tx, p, true);
    const [row] = await tx.query("delete from space_storage where space_id=$1 returning space_id", [p.spaceId]);
    if (!row) throw new StorageError("missing");
    await tx.query("insert into space_storage values ($1,$2,$3,$4)", [p.spaceId, p.accountId, encrypted, providerOf(new URL(raw).hostname)]);
  });
}

const tables = ["topics","documents","revisions","chunks"];
// Text JSONB preserves timestamp precision and bigint IDs through the JS boundary.
async function snapshot(tx: Db, table: string) {
  const [row] = await tx.query(`select coalesce(jsonb_agg(to_jsonb(t) - 'search' order by id),'[]')::text payload from ${table} t`);
  return row.payload as string;
}

export function connectStorage(db: Db, p: Principal, raw: string) {
  const encrypted = seal(raw, p);
  return controlScope(db, p, async tx => {
    await storageLock(tx, p, true);
    if ((await tx.query("select 1 from space_storage")).length) throw new StorageError();
    await tx.exec("set local timezone='UTC'");
    // Commit the destination first. A failure afterwards leaves hosted data intact.
    await external(raw, p, "connect", async dest => {
      for (const table of tables) {
        const data = await snapshot(tx, table);
        const [{ cols }] = await tx.query(`select string_agg(quote_ident(attname), ',' order by attnum) cols
          from pg_attribute where attrelid=$1::regclass and attnum>0 and not attisdropped and attgenerated=''`, [table]);
        await dest.query(`insert into ${table} (${cols}) select ${cols} from jsonb_populate_recordset(null::${table}, $1::jsonb)`, [data]);
        if (await snapshot(dest, table) !== data) throw new StorageError();
      }
      await dest.query("select setval('chunks_id_seq', coalesce(max(id),0)+1, false) from chunks");
    });
    // Reopen after COMMIT. A rolled-back transaction or a pooler routing to
    // another database must never be sufficient to authorize deletion.
    await external(raw, p, "use", async dest => {
      for (const table of tables) {
        if (await snapshot(dest, table) !== await snapshot(tx, table)) throw new StorageError();
      }
    });
    for (const table of [...tables].reverse()) {
      await tx.query(`delete from ${table} where space_id=$1`, [p.spaceId]);
      if ((await tx.query(`select 1 from ${table} limit 1`)).length) throw new StorageError();
    }
    await tx.query("delete from tool_calls where space_id=$1", [p.spaceId]);
    await tx.query("update calls set detail=null where detail is not null");
    await tx.query("insert into space_storage values ($1,$2,$3,$4)", [p.spaceId,p.accountId,encrypted,providerOf(new URL(raw).hostname)]);
  });
}

export function disconnectStorage(db: Db, p: Principal) {
  return controlScope(db, p, async tx => {
    await storageLock(tx, p, true);
    const rows = await tx.query("delete from space_storage where space_id=$1 returning space_id", [p.spaceId]);
    if (rows.length) await seedBasics(tx, p);
  });
}
