import { createRemoteJWKSet, decodeJwt, jwtVerify, type JWTVerifyGetKey } from "jose";
import type { Db } from "./db.js";
import type { Principal } from "./core.js";
import { resolveAccount } from "./identity.js";
import type { Authenticator, HeldPrincipal } from "./auth.js";
import { DEFAULT_MCP_BASE_URL, LEGACY_MCP_BASE_URL, requestHost } from "./public-urls.js";

export interface OAuthConfig {
  issuer: string;      // AuthKit domain, e.g. https://xyz.authkit.app (advertised to new clients)
  fallbackIssuers?: string[]; // older AuthKit domains still accepted (e.g. staging while moving to production)
  resource: string;    // this MCP endpoint, e.g. https://host/mcp (expected token audience)
  baseUrl: string;     // public origin, for resource metadata
  extraAudiences?: string[];
  checkAudience?: boolean;
  jwks?: JWTVerifyGetKey | Record<string, JWTVerifyGetKey>; // injectable for tests (per issuer)
}

function resourceForRequest(c: OAuthConfig, req: Request) {
  const host = requestHost(req);
  if (host !== new URL(c.baseUrl).host) {
    for (const audience of c.extraAudiences ?? []) {
      if (!URL.canParse(audience)) continue;
      const url = new URL(audience);
      if (url.host === host && audience === `${url.origin}/mcp`) {
        return { baseUrl: url.origin, resource: audience };
      }
    }
  }
  return c;
}

/** RFC 9728 protected-resource metadata. */
export const resourceMetadata = (c: OAuthConfig, req: Request) => ({
  resource: resourceForRequest(c, req).resource,
  authorization_servers: [c.issuer],
  bearer_methods_supported: ["header"],
  resource_name: "Spaces",
});

/**
 * Verifies AuthKit-issued JWT access tokens (JWKS, issuer, audience) and maps the WorkOS user to an account:
 * see resolveAccount() in identity.ts (sub, then verified email link, else new account). agentClientId = OAuth client id.
 */
export class OAuthAuthenticator implements Authenticator {
  private jwks = new Map<string, JWTVerifyGetKey>();
  private audiences: string[];
  constructor(private db: Db, private cfg: OAuthConfig) {
    this.audiences = [cfg.resource, ...(cfg.extraAudiences ?? [])];
    for (const iss of [cfg.issuer, ...(cfg.fallbackIssuers ?? [])]) {
      const j = typeof cfg.jwks === "function" ? cfg.jwks : cfg.jwks?.[iss];
      this.jwks.set(iss, j ?? createRemoteJWKSet(new URL(`${iss}/oauth2/jwks`)));
    }
  }
  async authenticate(req: Request): Promise<Principal | HeldPrincipal | null> {
    const m = (req.headers.get("authorization") ?? "").match(/^Bearer\s+(\S+)$/i);
    if (!m) return null;
    let payload, iss: string;
    try {
      iss = String(decodeJwt(m[1]).iss ?? "");
      const jwks = this.jwks.get(iss);
      if (!jwks) return null;
      ({ payload } = await jwtVerify(m[1], jwks, { issuer: iss, ...(this.cfg.checkAudience !== false ? { audience: this.audiences } : {}) }));
    } catch {
      return null;
    }
    if (!payload.sub) return null;
    const email = typeof payload.email === "string" ? payload.email.toLowerCase() : null;
    const client = payload.client_id ?? payload.azp;
    const clientId = typeof client === "string" && client ? client : null;
    const agentClientId = clientId ? `oauth:${clientId}` : "oauth";
    // AuthKit requires verified email in both environments, so the token's email claim is verified.
    const result = await resolveAccount(this.db, { sub: payload.sub, email, emailVerified: payload.email_verified !== false, issuer: iss },
      { source: `mcp:${clientId ?? "unknown"}` });
    if (result.kind === "held") return { held: true, sub: payload.sub, email, source: result.source, agentClientId };
    const { accountId } = result;
    const [sp] = await this.db.query("select id from spaces where account_id=$1 order by created_at limit 1", [accountId]);
    return { accountId, spaceId: sp.id, actorAccountId: accountId, agentClientId };
  }
  challenge(req: Request): string {
    const { baseUrl } = resourceForRequest(this.cfg, req);
    return `Bearer resource_metadata="${baseUrl}/.well-known/oauth-protected-resource"`;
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
  if (!issuer) return null;
  const baseUrl = process.env.PUBLIC_BASE_URL?.replace(/\/+$/, "") || DEFAULT_MCP_BASE_URL;
  const resource = `${baseUrl}/mcp`;
  const extraAudiences = new Set((process.env.OAUTH_EXTRA_AUDIENCES ?? "").split(",").map((value) => value.trim()).filter(Boolean));
  if (baseUrl === DEFAULT_MCP_BASE_URL || baseUrl === LEGACY_MCP_BASE_URL) {
    extraAudiences.add(`${DEFAULT_MCP_BASE_URL}/mcp`);
    extraAudiences.add(`${LEGACY_MCP_BASE_URL}/mcp`);
  }
  extraAudiences.delete(resource);
  const fallbackIssuers = (process.env.AUTHKIT_FALLBACK_DOMAINS ?? "").split(",").map((d) => d.trim().replace(/\/$/, "")).filter(Boolean);
  return { issuer, fallbackIssuers, baseUrl, resource, extraAudiences: [...extraAudiences], checkAudience: process.env.OAUTH_SKIP_AUDIENCE !== "1" };
}
