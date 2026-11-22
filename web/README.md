# Spaces web

Landing (`/`) and onboarding (`/start`) for Spaces. Next.js App Router, plain CSS, no trackers.

- **Sign-in:** WorkOS AuthKit as a public client (authorization code + PKCE), so no WorkOS API key is needed.
  The WorkOS user maps to the same Spaces account as the MCP server (`lib/spaces.ts#resolveAccount` mirrors `src/oauth.ts`).
- **Onboarding writes** go through the MCP server's store code (`../src/core.ts` `write`) against the same Neon DB:
  space name, an `About` section in the profile (stance `confirmed`, agent `web:onboarding`), and one topic per listed topic.
- **Deploy:** Vercel project `spaces-web`, root directory `web`, files outside the root included (for `../src`).

Set `DATABASE_URL` (same as the MCP project), `SESSION_SECRET` (at least 32 chars), and `WORKOS_CLIENT_ID`. Set `PUBLIC_BASE_URL` to `https://stardust.builders` on the web project. In WorkOS, allow `/auth/callback` at both the canonical and original web origins.

`NEXT_PUBLIC_MCP_URL` overrides the connector address shown in setup and docs. It defaults to `https://spaces.stardust.builders/mcp`. `NEXT_PUBLIC_WEB_URL` overrides the base for admin invite links, which defaults to `https://stardust.builders` in production.

Set `REDIRECT_OLD_HOST=1` on the web project to permanently redirect the original web hostname to `https://stardust.builders` with the path and query intact. `/auth` and `/api` routes stay on the original host. A browser's existing session cookie remains scoped to its original host, so users may need to sign in on the new domain.
