# M1 spike report — 18 Nov 2026 (Asia/Jerusalem)

## Done
- A TypeScript MCP server on the official `@modelcontextprotocol/sdk` 1.32. It uses stateless Streamable HTTP with a web-standard handler, the same code serving Vercel and the local Node server.
- Postgres schema per brief v2: accounts and spaces, api_tokens, topics (status, visibility defaulting to private, soft parent), documents (shape, server-built path that is unique per space, stored `tsvector` with the `simple` config, trigram indexes), immutable revisions (actor, agent_client_id, stance, change_kind), and tool_calls (no bodies stored).
- The four tools, matching brief §5:
  - create and update through one `write` tool;
  - an `expected_revision` mismatch returns `conflict`;
  - a path collision returns the existing id and revision;
  - a similar-title guard covers artifacts, skills and topics and returns `confirm_create` with candidates;
  - topic creation requires `confirm:true`;
  - `append` works on logs and inbox, which refuse full and section replaces;
  - `replace_section` is available;
  - archiving works for documents and topics;
  - skills are validated as `SKILL.md` (frontmatter `name` must equal the slug, plus a description);
  - structured errors: `invalid_path`, `unknown_shape`, `stance_required`, `not_found`, `append_only`, `invalid_skill`, `limit`.
- Isolation: every query is scoped by the principal's account and space, and the principal comes only from the credential. A cross-account request gets `not_found`, which doesn't reveal whether the document exists.
- Also built: the `getting_started` prompt, the `spaces://guide` resource, and Markdown export (CLI and `GET /export`). Each write, its revision row and its log row commit in one transaction.
- Seeded on account creation: the root guide, an empty profile, and the `maintaining-context` skill.

## Tests
`npm test`: **23/23 pass** in about 3s on in-memory PGlite, which is Postgres 17 with `pg_trgm`. `tsc --noEmit` is clean.

Coverage:
- each tool;
- path, shape and stance rejections;
- provenance;
- path collision;
- the similar-title confirm flow;
- topic creation (private by default, starter overview);
- skill validation;
- conflict, then re-read, then a successful write;
- section replace keeping the other sections;
- log append-only;
- in-place profile correction;
- archiving;
- search ranking, typo tolerance, filters, listing and pagination;
- **Hebrew** search: an exact word, a prefixed word (`חיפוש` matching `לחיפוש` through trigrams), and a title;
- cross-account isolation, including a forged space id;
- export;
- over real HTTP with the SDK client: 401 plus `WWW-Authenticate`, exactly 4 tools listed, a two-client handoff where a decision written with the claude-code token is read with the chatgpt token and shows provenance, body-free tool-call logging, and token revocation.

I also smoke-tested the local server with the admin CLI and curl, including a `bootstrap` call.

## Open issues / not verified
- Real Postgres or Neon hasn't been exercised (no server on the box). Only PGlite ran, so the `pg` driver path is written but untested. Hebrew handling was verified under the C locale. Neon's default locale should behave the same, but check it.
- The Vercel deploy is untested: the rewrite to `/api` and whether `req.url` keeps the original path, plus bundling of PGlite as an unused dynamic import.
- Stateless mode loses MCP `clientInfo` after `initialize`. Agent identity therefore comes from the credential (the token label now, the OAuth `client_id` later), and the User-Agent is stored only as reported metadata. That is arguably more trustworthy anyway.
- Search with a non-empty query uses offset pagination. That's fine at personal scale.
- No rate limits yet. Size limits exist: 200 KB per body and 200 characters per title.
- Seed copy (the guide and the skill) is a first pass. M3 should iterate on it.

## What OAuth (WorkOS AuthKit) needs
1. In WorkOS: create an AuthKit environment, enable **Dynamic Client Registration** (MCP clients register themselves) or CIMD if offered, and set the MCP server URL as the resource/audience.
2. Server:
   - `GET /.well-known/oauth-protected-resource` (RFC 9728) returning `{resource: "<base>/mcp", authorization_servers: ["https://<authkit-domain>"]}`.
   - A 401 response with `WWW-Authenticate: Bearer resource_metadata="<base>/.well-known/oauth-protected-resource"` (already sent through `Authenticator.challenge`).
   - Optionally proxy `/.well-known/oauth-authorization-server` for older clients.
3. A new `OAuthAuthenticator` implementing `src/auth.ts#Authenticator`:
   - verify the JWT through the AuthKit JWKS (`jose`), checking `iss`, `aud` and expiry;
   - map `sub` to `accounts.external_id`, creating the account and space on first login with `createAccount`;
   - use the `client_id` claim as `agentClientId`.

   About 60 lines. Nothing else changes.
4. Revocation through AuthKit sessions with short access-token lifetimes. Keep bearer tokens for CLI and testing, or drop them.
5. Env vars: `WORKOS_CLIENT_ID`, `WORKOS_API_KEY`, `AUTHKIT_DOMAIN`, `PUBLIC_BASE_URL`.

## Deploy (Vercel + Neon) needs
A Neon project, its pooled `DATABASE_URL` in Vercel env, one `npm run migrate` against Neon, a Vercel project linked to the repo, and a production domain. Michael's accounts and approval are needed, along with the GitHub repo.

## Cross-agent compatibility test (M1 gate) needs
- A deployed HTTPS URL with OAuth, since ChatGPT requires it.
- Then, per client: connect it, check whether it calls `bootstrap` unprompted or needs the prompt or an instruction, run a write → read handoff, check whether ChatGPT needs `search`/`fetch` aliases, and check whether any client honors narrower OAuth scopes. Record the results in a dated compatibility matrix.
- Claude Code and Grok Bot could be tried earlier through a tunnel plus a bearer token, if their connectors accept a custom header.
- Optional: connect one client to Basic Memory Cloud as a comparison for the store decision.
