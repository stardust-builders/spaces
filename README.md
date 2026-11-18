# Spaces

Hosted remote MCP server that gives all of your AI agents (ChatGPT, Claude Code, Grok Bot, …) one shared, versioned Markdown context space: a profile, skills (`SKILL.md`), an inbox, and topics with an overview, an append-only log and artifacts.

**Status: M1 spike, deployed at https://spaces-phi-nine.vercel.app/mcp (Vercel + Neon), OAuth via WorkOS AuthKit (staging).** It runs locally and the tests pass. It hasn't been deployed or tried with a real client yet. Auth is a bearer-token stub sitting behind an interface that OAuth can replace. Spec: `MVP-brief-v2.md` (kept outside this repo).

## Tools (exactly four)

| Tool | What it does |
| --- | --- |
| `bootstrap` | Returns the root guide, skill summaries, profile and today's inbox pointers, and the topic map (status, visibility, summary). Agents call it first. |
| `search` | Full-text search (`simple` config, safe for Hebrew) plus `pg_trgm` fuzzy matching. Filters by `shape` and `topic_id`. An empty query returns a list. Paginated with a cursor. |
| `read` | One document: its body, current revision, topic, and the provenance of its latest revision. |
| `write` | Creates a document (server builds the path; similar-title guard; a path collision returns the existing id and revision) or updates one (`expected_revision` is required and a stale value returns a conflict). Update modes: `append` (logs and inbox), `replace_section`, or a full `fields.body` replace (not allowed on logs or inbox). Every write needs `stance` (`confirmed` or `proposed`). |

The server also exposes an MCP prompt, `getting_started`, and a resource, `spaces://guide`. Every tool call goes to the `tool_calls` table with bodies stripped (only a hash and length are kept). This log is the future eval dataset.

Paths: `/guide`, `/profile`, `/skills/<slug>/SKILL.md`, `/inbox/<YYYY-MM-DD>`, `/topics/<topic>/overview`, `/topics/<topic>/log`, `/topics/<topic>/artifacts/<slug>`. Shapes, templates and guards live in `src/config.ts`.

## Run locally

Requires Node 20 or later. You don't need Postgres installed: when `DATABASE_URL` is unset, the server uses embedded PGlite (real Postgres 17 compiled to WASM, with `pg_trgm`).

```bash
npm install
npm test                                        # 23 tests, in-memory PGlite
npm run admin -- create-account you@example.com # prints {accountId, spaceId}; seeds guide, profile, skill
npm run admin -- issue-token <accountId> claude-code   # one token per client; printed once
npm run dev                                     # http://localhost:3000/mcp
```

PGlite allows only one process at a time, so stop `npm run dev` before running admin commands against the same `PGLITE_DIR`. To use real Postgres instead, set `DATABASE_URL` and run `npm run migrate`.

Other admin commands: `revoke-token <token>`, `export <accountId> <dir>` (writes a Markdown tree). Over HTTP, `GET /export` (authenticated) returns `{files: {path: markdown}}`.

### Env vars
| Var | Meaning |
| --- | --- |
| `DATABASE_URL` | Postgres connection string (Neon pooled URL in prod). Leave unset to use PGlite. |
| `PGLITE_DIR` | PGlite data dir (default `./.data/pglite`). |
| `AUTO_MIGRATE` | `1` runs migrations on cold start. Otherwise run `npm run migrate` during deploy. |
| `AUTHKIT_DOMAIN` | AuthKit issuer, e.g. `https://whimsical-pen-42-staging.authkit.app`. Together with `PUBLIC_BASE_URL` this enables OAuth. |
| `PUBLIC_BASE_URL` | Public origin; the OAuth resource is `<base>/mcp`. |
| `OAUTH_SKIP_AUDIENCE` | `1` disables the token-audience check (debug only). |
| `PORT` | Port for the local server (default 3000). |

## Auth

- **OAuth (WorkOS AuthKit):** `GET /.well-known/oauth-protected-resource` (RFC 9728) points clients at AuthKit, and a 401 carries `WWW-Authenticate: Bearer resource_metadata=...`. MCP clients self-register with AuthKit (DCR or CIMD), the user signs in, and the server verifies the JWT against AuthKit's JWKS, checking issuer and audience `<base>/mcp`. The WorkOS user maps to an account by `external_id`. On first login, an existing account with the same email and no `external_id` is claimed; otherwise a new account is created. Agent identity is `oauth:<client_id>`.
- **Static tokens:** tokens starting with `spc_` keep working for tests and CLI clients.

## Connecting clients

Remote clients need a public HTTPS URL. Before the service is deployed, you can expose your local server with a tunnel, for example `cloudflared tunnel --url http://localhost:3000`, and use `<url>/mcp`.

- **Claude Code**: `claude mcp add --transport http spaces https://<host>/mcp --header "Authorization: Bearer spc_..."`. Then tell it to call `bootstrap` at session start, or add that instruction to `CLAUDE.md`.
- **ChatGPT / Claude (OAuth):** add a custom connector with URL `https://spaces-phi-nine.vercel.app/mcp` and sign in through AuthKit when prompted.
- **ChatGPT** (Settings → Connectors → Developer mode → custom MCP connector): as last known, the UI offers OAuth or "No authentication" and has no field for a static bearer header (re-check in M1), so **ChatGPT needs the OAuth step** below. Using "No auth" for a public server would be unsafe. Whether ChatGPT also needs `search`/`fetch`-named tools is an M1 check.
- **Grok Bot**: add it as a remote MCP connector with the URL. If the connector accepts a custom `Authorization` header, use a token issued with label `grok-bot`; otherwise it waits for OAuth. To be verified in M1.

Issue a separate token for each client (`claude-code`, `chatgpt`, `grok-bot`). The token label is recorded as `agent_client_id` on every revision and tool call.

## Layout

```
migrations/001_init.sql  schema: accounts, spaces, api_tokens, topics, documents (+tsvector/trgm), revisions, tool_calls
src/config.ts            organization model as config (shapes, paths, guards, limits)
src/core.ts              tool logic, independent of transport (bootstrap/search/read/write/export)
src/mcp.ts               MCP server: tool schemas, prompt, resource, atomic tool-call logging
src/auth.ts              Authenticator interface + bearer-token stub (hashed, revocable)
src/handler.ts           Web-standard Request→Response handler (stateless Streamable HTTP)
src/server.ts            local Node server;  api/index.ts  Vercel function
scripts/admin.ts         migrate / accounts / tokens / export
```

## Deploying (not done yet)

1. Create a Neon project and set `DATABASE_URL` to its pooled URL in Vercel. Run `DATABASE_URL=... npm run migrate` once, and again for each new migration.
2. `vercel deploy`. `vercel.json` sends every path to `api/index.ts` and includes `migrations/` in the bundle.
3. Swap the auth stub for OAuth (see `REPORT.md`) before connecting ChatGPT.
