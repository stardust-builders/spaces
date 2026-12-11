import type { Db } from "./db.js";

/** How long call logs are kept. The privacy policy promises 90 days; keep the two in sync. */
export const LOG_RETENTION_DAYS = 90;

/**
 * Daily cleanup (Vercel cron, /maintenance/purge): deletes call logs past the retention period and stale rate-limit
 * windows. Deletes in batches so a backlog never holds long locks. Runs as the owner: these tables hold no note content.
 */
export async function purgeExpired(db: Db, batch = 5_000): Promise<{ calls: number; tool_calls: number; rate_limits: number; web_sessions: number }> {
  const drain = async (sql: string) => {
    let total = 0;
    for (let i = 0; i < 200; i++) {
      const rows = await db.query(sql, [batch]);
      total += rows.length;
      if (rows.length < batch) break;
    }
    return total;
  };
  const days = `interval '${LOG_RETENTION_DAYS} days'`;
  return {
    calls: await drain(`delete from calls where ctid in (select ctid from calls where ts < now() - ${days} limit $1) returning 1`),
    tool_calls: await drain(`delete from tool_calls where id in (select id from tool_calls where at < now() - ${days} limit $1) returning 1`),
    rate_limits: await drain(`delete from rate_limits where ctid in (select ctid from rate_limits where window_start < now() - interval '2 days' limit $1) returning 1`),
    // Expired or signed-out web sessions, a month after they stopped working.
    web_sessions: await drain(`delete from web_sessions where id in (select id from web_sessions where coalesce(revoked_at, created_at + interval '14 days') < now() - interval '30 days' limit $1) returning 1`)
      .catch((e) => { if ((e as { code?: string })?.code === "42P01") return 0; throw e; }), // before migration 009
  };
}

/**
 * An error description that is safe to store or log: Postgres errors keep only their SQLSTATE, constraint and table
 * (their message and detail can quote row values, i.e. user content); other errors keep name, message and code frames.
 */
export function safeErrorDetail(e: unknown): string {
  const err = e as { name?: string; message?: string; stack?: string; code?: unknown; constraint?: string; table?: string; severity?: string };
  const frames = (err?.stack ?? "").split("\n").filter((l) => /^\s+at /.test(l)).slice(0, 4).map((l) => l.trim()).join(" | ");
  const isPg = typeof err?.code === "string" && /^[0-9A-Z]{5}$/.test(err.code) && (err.severity !== undefined || "constraint" in (err as object) || "table" in (err as object));
  const head = isPg
    ? `postgres ${err.code}${err.constraint ? ` constraint=${err.constraint}` : ""}${err.table ? ` table=${err.table}` : ""}`
    : `${err?.name ?? "Error"}: ${String(err?.message ?? e).slice(0, 200)}`;
  return `${head}${frames ? ` | ${frames}` : ""}`.slice(0, 500);
}

/** Tool diagnostics keep only data-independent message text. Drivers and providers can echo input in other errors. */
export function toolErrorDetail(error: unknown): string {
  if (!(error instanceof Error)) return "Error: operation failed";
  const { code } = error as Error & { code?: unknown };
  const name = /^[A-Za-z][A-Za-z0-9]*Error$/.test(error.name) || error.name === "Error" ? error.name : "Error";
  const message = error.message.match(/^(?:deadlock detected|canceling statement due to (?:statement|lock) timeout|invalid input syntax for type (?:uuid|bigint|integer)|value out of range|terminating connection due to administrator command|Connection terminated unexpectedly|timeout exceeded when trying to connect|The operation was aborted due to timeout|fetch failed|Maximum call stack size exceeded)(?=$|[:\n])/i)?.[0];
  const sqlState = typeof code === "string" && /^[0-9A-Z]{5}$/.test(code) ? ` [${code}]` : "";
  return `${name}${sqlState}: ${message ?? "operation failed (message omitted)"}`.slice(0, 200);
}
