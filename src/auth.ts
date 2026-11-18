import { createHash, randomBytes } from "node:crypto";
import type { Db } from "./db.js";
import type { Principal } from "./core.js";

/**
 * Auth seam. The MCP layer only sees `Authenticator.authenticate(req) -> Principal | null`.
 * Today: opaque bearer tokens stored hashed in api_tokens (one per connected client, revocable).
 * Later: an OAuth (WorkOS AuthKit) authenticator that verifies the JWT access token, maps the
 * provider user id to accounts.external_id, and uses the token's client_id as agentClientId.
 */
export interface Authenticator {
  authenticate(req: Request): Promise<Principal | null>;
  /** Value for WWW-Authenticate on 401 (OAuth adds resource_metadata=...). */
  challenge(req: Request): string;
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export class BearerTokenAuthenticator implements Authenticator {
  constructor(private db: Db) {}
  async authenticate(req: Request): Promise<Principal | null> {
    const m = (req.headers.get("authorization") ?? "").match(/^Bearer\s+(\S+)$/i);
    if (!m) return null;
    const [row] = await this.db.query(
      "select id, account_id, space_id, client_label, last_used_at from api_tokens where token_hash=$1 and revoked_at is null and (expires_at is null or expires_at > now())",
      [sha256(m[1])]);
    if (!row) return null;
    if (!row.last_used_at || Date.now() - new Date(row.last_used_at).getTime() > 3_600_000)
      await this.db.query("update api_tokens set last_used_at=now() where id=$1", [row.id]).catch(() => {});
    return { accountId: row.account_id, spaceId: row.space_id, actorAccountId: row.account_id, agentClientId: row.client_label };
  }
  challenge(): string {
    return 'Bearer realm="spaces"';
  }
}

export const TOKEN_TTL_DAYS = 90;

/** Issue a static `spc_` access key (shown once; stored hashed). Expires after `ttlDays` (default 90). */
export async function issueToken(db: Db, accountId: string, clientLabel: string, ttlDays = TOKEN_TTL_DAYS): Promise<string> {
  const [sp] = await db.query("select id from spaces where account_id=$1 order by created_at limit 1", [accountId]);
  if (!sp) throw new Error("account has no space");
  const token = "spc_" + randomBytes(24).toString("base64url");
  await db.query("insert into api_tokens (account_id, space_id, token_hash, client_label, expires_at) values ($1,$2,$3,$4, now() + make_interval(days => $5))",
    [accountId, sp.id, sha256(token), clientLabel.slice(0, 60), ttlDays]);
  return token;
}

/** Rotate: issue a new key with the same label; the old one keeps working for `graceHours`, then expires. */
export async function rotateToken(db: Db, tokenId: string, accountId: string, graceHours = 24): Promise<string | null> {
  const [old] = await db.query("select id, client_label from api_tokens where id=$1 and account_id=$2 and revoked_at is null", [tokenId, accountId]);
  if (!old) return null;
  const token = await issueToken(db, accountId, old.client_label);
  await db.query("update api_tokens set expires_at = least(coalesce(expires_at, 'infinity'), now() + make_interval(hours => $2)) where id=$1", [tokenId, graceHours]);
  return token;
}

export async function revokeToken(db: Db, token: string): Promise<boolean> {
  const rows = await db.query("update api_tokens set revoked_at=now() where token_hash=$1 and revoked_at is null returning id", [sha256(token)]);
  return rows.length > 0;
}
