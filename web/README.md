# Spaces web

Landing (`/`) and onboarding (`/start`) for Spaces. Next.js App Router, plain CSS, no trackers.

- **Sign-in:** WorkOS AuthKit as a public client (authorization code + PKCE), so no WorkOS API key is needed.
  The WorkOS user maps to the same Spaces account as the MCP server (`lib/spaces.ts#resolveAccount` mirrors `src/oauth.ts`).
- **Onboarding writes** go through the MCP server's store code (`../src/core.ts` `write`) against the same Neon DB:
  space name, an `About` section in the profile (stance `confirmed`, agent `web:onboarding`), and one topic per listed topic.
- **Deploy:** Vercel project `spaces-web`, root directory `web`, files outside the root included (for `../src`).

Env: `DATABASE_URL` (same as the `spaces` project), `SESSION_SECRET` (>=32 chars), `WORKOS_CLIENT_ID`, `PUBLIC_BASE_URL`.
WorkOS redirect URI: `${PUBLIC_BASE_URL}/auth/callback`.
