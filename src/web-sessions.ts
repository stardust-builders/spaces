import { randomBytes } from "node:crypto";
import type { Db } from "./db.js";

/**
 * Server-side records for web sign-ins (migration 009). The session cookie is signed, but a signed cookie alone
 * can't be taken back: these rows let sign-out and account deletion end a session even if the cookie was copied.
 * Runs on the owner connection, before tenant scope exists.
 */
export const SESSION_DAYS = 14;
const ID_RE = /^[A-Za-z0-9_-]{43}$/;

/**
 * Deploy bridge: until migration 009 is applied in production, web_sessions doesn't exist (42P01). Then sign-in
 * issues no sid and the signed cookie alone decides, exactly as before this feature, instead of failing every page.
 * Once the table exists, revocation applies and cookies without a sid count as signed out. Remove after 009 ships.
 */
const tableMissing = (e: unknown) => (e as { code?: string })?.code === "42P01";

export async function createWebSession(db: Db, accountId: string): Promise<string | undefined> {
  const id = randomBytes(32).toString("base64url");
  try {
    await db.query("insert into web_sessions (id, account_id) values ($1, $2)", [id, accountId]);
  } catch (e) {
    if (tableMissing(e)) { console.error("web_sessions missing: apply migration 009"); return undefined; }
    throw e;
  }
  return id;
}

/** True while the session exists, isn't revoked, belongs to this account and is younger than SESSION_DAYS. */
export async function webSessionActive(db: Db, id: string | undefined, accountId: string): Promise<boolean> {
  let rows: { stale: boolean }[];
  try {
    rows = await db.query<{ stale: boolean }>(
      `select last_seen_at < now() - interval '1 hour' as stale from web_sessions
        where id=$1 and account_id=$2 and revoked_at is null and created_at > now() - make_interval(days => $3)`,
      [id && ID_RE.test(id) ? id : "", accountId, SESSION_DAYS]);
  } catch (e) {
    if (tableMissing(e)) return true; // before migration 009: the signed cookie alone, as before
    throw e;
  }
  const [row] = rows;
  if (!row) return false;
  if (row.stale) await db.query("update web_sessions set last_seen_at=now() where id=$1", [id]).catch(() => {});
  return true;
}

export async function revokeWebSession(db: Db, id: string | undefined): Promise<void> {
  if (!id || !ID_RE.test(id)) return;
  await db.query("update web_sessions set revoked_at=now() where id=$1 and revoked_at is null", [id]).catch((e) => { if (!tableMissing(e)) throw e; });
}

/** Ends every web session of an account (e.g. "sign out everywhere"). */
export async function revokeAllWebSessions(db: Db, accountId: string): Promise<number> {
  return (await db.query("update web_sessions set revoked_at=now() where account_id=$1 and revoked_at is null returning id", [accountId])).length;
}
