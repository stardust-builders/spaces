import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import type { Db } from "./db.js";
import { createAccount, type Principal } from "./core.js";
import type { Authenticator } from "./auth.js";

export interface OAuthConfig {
  issuer: string;      // AuthKit domain, e.g. https://xyz.authkit.app
  resource: string;    // this MCP endpoint, e.g. https://host/mcp (expected token audience)
  baseUrl: string;     // public origin, for resource metadata
  checkAudience?: boolean;
  jwks?: JWTVerifyGetKey; // injectable for tests
}

export const resourceMetadataUrl = (c: OAuthConfig) => `${c.baseUrl}/.well-known/oauth-protected-resource`;

/** RFC 9728 protected-resource metadata. */
export const resourceMetadata = (c: OAuthConfig) => ({
  resource: c.resource,
  authorization_servers: [c.issuer],
  bearer_methods_supported: ["header"],
  resource_name: "Spaces",
});

/**
 * Verifies AuthKit-issued JWT access tokens (JWKS, issuer, audience) and maps the WorkOS user to an account:
 * accounts.external_id = sub; on first login an unclaimed account with the same (verified) email is claimed,
 * otherwise a new account + space is created. agentClientId = OAuth client id.
 */
export class OAuthAuthenticator implements Authenticator {
  private jwks: JWTVerifyGetKey;
  constructor(private db: Db, private cfg: OAuthConfig) {
    this.jwks = cfg.jwks ?? createRemoteJWKSet(new URL(`${cfg.issuer}/oauth2/jwks`));
  }
  async authenticate(req: Request): Promise<Principal | null> {
    const m = (req.headers.get("authorization") ?? "").match(/^Bearer\s+(\S+)$/i);
    if (!m) return null;
    let payload;
    try {
      ({ payload } = await jwtVerify(m[1], this.jwks, { issuer: this.cfg.issuer, ...(this.cfg.checkAudience !== false ? { audience: this.cfg.resource } : {}) }));
    } catch {
      return null;
    }
    if (!payload.sub) return null;
    const email = typeof payload.email === "string" ? payload.email.toLowerCase() : null;
    const clientId = (payload.client_id ?? payload.azp ?? null) as string | null;
    const accountId = await this.resolveAccount(payload.sub, email);
    const [sp] = await this.db.query("select id from spaces where account_id=$1 order by created_at limit 1", [accountId]);
    return { accountId, spaceId: sp.id, actorAccountId: accountId, agentClientId: clientId ? `oauth:${clientId}` : "oauth" };
  }
  private async resolveAccount(sub: string, email: string | null): Promise<string> {
    const [byId] = await this.db.query("select id from accounts where external_id=$1", [sub]);
    if (byId) return byId.id;
    if (email) {
      const [claimed] = await this.db.query(
        "update accounts set external_id=$1 where id=(select id from accounts where lower(email)=$2 and external_id is null order by created_at limit 1) returning id",
        [sub, email]);
      if (claimed) return claimed.id;
    }
    try {
      return (await createAccount(this.db, { email: email ?? undefined, externalId: sub })).accountId;
    } catch (e: any) {
      if (e?.code !== "23505") throw e; // concurrent first login: re-read
      const [row] = await this.db.query("select id from accounts where external_id=$1", [sub]);
      return row.id;
    }
  }
  challenge(): string {
    return `Bearer resource_metadata="${resourceMetadataUrl(this.cfg)}"`;
  }
}

/** Static spc_ tokens go to the bearer authenticator; everything else is treated as an OAuth JWT. */
export class CompositeAuthenticator implements Authenticator {
  constructor(private bearer: Authenticator, private oauth: Authenticator | null) {}
  authenticate(req: Request) {
    const isStatic = /^Bearer\s+spc_/i.test(req.headers.get("authorization") ?? "");
    return isStatic || !this.oauth ? this.bearer.authenticate(req) : this.oauth.authenticate(req);
  }
  challenge(req: Request) {
    return (this.oauth ?? this.bearer).challenge(req);
  }
}

export function oauthConfigFromEnv(): OAuthConfig | null {
  const issuer = process.env.AUTHKIT_DOMAIN?.replace(/\/$/, "");
  const baseUrl = process.env.PUBLIC_BASE_URL?.replace(/\/$/, "");
  if (!issuer || !baseUrl) return null;
  return { issuer, baseUrl, resource: `${baseUrl}/mcp`, checkAudience: process.env.OAUTH_SKIP_AUDIENCE !== "1" };
}
