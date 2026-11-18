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
      "select account_id, space_id, client_label from api_tokens where token_hash=$1 and revoked_at is null", [sha256(m[1])]);
    if (!row) return null;
    return { accountId: row.account_id, spaceId: row.space_id, actorAccountId: row.account_id, agentClientId: row.client_label };
  }
  challenge(): string {
    return 'Bearer realm="spaces"';
  }
}

export async function issueToken(db: Db, accountId: string, clientLabel: string): Promise<string> {
  const [sp] = await db.query("select id from spaces where account_id=$1 order by created_at limit 1", [accountId]);
  if (!sp) throw new Error("account has no space");
  const token = "spc_" + randomBytes(24).toString("base64url");
  await db.query("insert into api_tokens (account_id, space_id, token_hash, client_label) values ($1,$2,$3,$4)", [accountId, sp.id, sha256(token), clientLabel]);
  return token;
}

export async function revokeToken(db: Db, token: string): Promise<boolean> {
  const rows = await db.query("update api_tokens set revoked_at=now() where token_hash=$1 and revoked_at is null returning id", [sha256(token)]);
  return rows.length > 0;
}
