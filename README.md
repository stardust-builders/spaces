# Spaces

Hosted remote MCP server that gives all of your AI agents (ChatGPT, Claude Code, Grok Bot, …) one shared, versioned Markdown context space: a profile, skills (`SKILL.md`), an inbox, and topics with an overview, an append-only log and artifacts.

Spaces is in invite-only beta. The web app is at [spacesmem.com](https://spacesmem.com), and the hosted MCP endpoint is `https://mcp.spacesmem.com/mcp`. The hosted service uses Vercel, Neon and WorkOS AuthKit.

## Tools (v0.3: three, plus an opt-in fourth)

| Tool | What it does |
| --- | --- |
| `get_context(task?)` | **Call first.** Returns compact Markdown (under ~1,500 tokens): profile essentials, topic map (slug and one line each), top matching notes for the task (each with its note id `n_…`), relevant skills, and a write-back note. An empty task returns the full overview. |
| `remember(note, topic?, kind?, replaces_id?)` | One-call write-back. The server picks where the note goes: the given topic slug, else preferences go to the profile, else the best-matching topic, else the `inbox` topic. It skips near-duplicates and appends a dated `proposed` line with provenance. `replaces_id` (a note id from `get_context`/`search`) marks the older note superseded; free-text `replaces` is the fallback. |
| `search(query?, ids?)` | Full-text search (`simple` config, safe for Hebrew) plus `pg_trgm` fuzzy matching. Filters by shape and topic; `limit` 1–50. An empty query returns a list. `ids` (note ids, document ids or paths) returns each one in full with its revision and provenance. |
| `write` | **Opt-in** (`SPACES_WRITE_TOOL=on`; off by default). Advanced edits: create a document or topic, `replace_section`, full replace, or archive, with `expected_revision` checking for conflicts. |

`read` was folded into `search` (`ids`). It's left out of `tools/list` but still answers calls for one release; those calls are logged under tool `read`.

Every description opens with when to call it, because some clients show the model only the first ~80 characters. Tool annotations are set (`readOnlyHint` on `get_context` and `search`, `destructiveHint` on `write`), so ChatGPT doesn't ask to confirm reads. `serverInfo` carries a title, description, website and icon.

Every result except `remember`'s ends with a one-line nudge to call `remember`. On `initialize`, the server's `instructions` open with a self-contained routing paragraph (under 512 characters, as ChatGPT asks), then the detailed rules, a per-user profile summary and the topic list.

**Prompts:** `start` (loads `get_context`) and `save_session` (summarizes the conversation's durable items and calls `remember` for each). **Resources:** `spaces://guide`, `spaces://profile`, and `spaces://topic/{slug}` (the topic's overview).

**HTTP:** `GET /context?task=&format=hook|text` (authenticated) serves the same output as `get_context`, for hooks. See [docs/claude-code-hooks.md](docs/claude-code-hooks.md).

**Logging:** `tool_calls` stores request and response metadata for evals, with bodies hashed. `calls` stores timestamp, account, agent, client name and version (from `initialize`, inherited by later calls), tool, ok/error and latency, with no payloads.

Paths: `/guide`, `/profile`, `/skills/<slug>/SKILL.md`, `/inbox/<YYYY-MM-DD>`, `/topics/<topic>/overview`, `/topics/<topic>/log`, `/topics/<topic>/artifacts/<slug>`. Shapes, templates and guards live in `src/config.ts`.

## Run locally

Requires Node 20 or later. You don't need Postgres installed: when `DATABASE_URL` is unset, the server uses embedded PGlite (real Postgres 17 compiled to WASM, with `pg_trgm`).

```bash
npm install
npm test                                        # in-memory PGlite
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
| `AUTHKIT_DOMAIN` | AuthKit issuer. Setting it enables OAuth. |
| `PUBLIC_BASE_URL` | MCP origin, default `https://mcp.spacesmem.com`. The OAuth resource is `<base>/mcp`. Set this to your tunnel URL for local OAuth testing. |
| `PUBLIC_WEB_URL` | Web origin used in MCP activation messages and CLI invite links. Defaults to `https://spacesmem.com`. |
| `INVITE_ONLY` | Set to `1` to require an invite for new accounts or `0` to allow open signup. Defaults to `1` in production. Set the same value on both services. |
| `INVITE_BYPASS_EMAILS` | Comma-separated verified reviewer emails that can join without a code. Set it on both services. |
| `ADMIN_EMAILS` | Comma-separated admin emails for the web admin pages and the CLI issuer. Defaults to Michael's email. |
| `OAUTH_EXTRA_AUDIENCES` | Additional comma-separated full JWT audiences (`https://host/mcp`). All four production MCP resources (mcp.spacesmem.com, spaces.stardust.builders, mcp.stardust.builders, spaces-phi-nine.vercel.app) are accepted automatically when a production origin is configured. |
| `OAUTH_SKIP_AUDIENCE` | `1` disables the token-audience check (debug only). |
| `PORT` | Port for the local server (default 3000). |

## Auth

- **OAuth (WorkOS AuthKit):** `GET /.well-known/oauth-protected-resource` (RFC 9728) points clients at AuthKit, and a 401 carries `WWW-Authenticate: Bearer resource_metadata=...`. Each production MCP hostname advertises its own resource. MCP clients self-register with AuthKit (DCR or CIMD), the user signs in, and the server verifies the JWT against AuthKit's JWKS, checking issuer and allowed audiences. Known subjects and verified email matches keep their existing Spaces accounts. In invite-only mode, new users can enter an invite at `/join` or `/activate`. A connected app can resume with the same token after activation. Agent identity is `oauth:<client_id>`.
- **Static tokens:** tokens starting with `spc_` keep working for tests and CLI clients.

Admins issue and revoke one-use codes at `/admin/invites` and review the waitlist at `/admin/waitlist`. Codes default to 30 days. For CLI issuance, run `npm run admin -- invite "Book club" --days 30 --count 1`. The CLI uses the first matching account in `ADMIN_EMAILS` as the issuer.

## Connecting clients

Remote clients need a public HTTPS URL. Before the service is deployed, you can expose your local server with a tunnel, for example `cloudflared tunnel --url http://localhost:3000`, and use `<url>/mcp`.

- **Claude Code**: `claude mcp add --transport http spaces https://mcp.spacesmem.com/mcp`. To load context automatically, use the [SessionStart hook](docs/claude-code-hooks.md).
- **ChatGPT / Claude (OAuth):** add a custom connector with URL `https://mcp.spacesmem.com/mcp` and sign in through AuthKit when prompted. See the [Spaces connection guide](https://spacesmem.com/docs).
- **ChatGPT** (Settings → Connectors → Developer mode → custom MCP connector): as last known, the UI offers OAuth or "No authentication" and has no field for a static bearer header (re-check in M1), so **ChatGPT needs the OAuth step** below. Using "No auth" for a public server would be unsafe. Whether ChatGPT also needs `search`/`fetch`-named tools is an M1 check.
- **Grok Bot**: add it as a remote MCP connector with the URL. If the connector accepts a custom `Authorization` header, use a token issued with label `grok-bot`; otherwise it waits for OAuth. To be verified in M1.

Issue a separate token for each client (`claude-code`, `chatgpt`, `grok-bot`). The token label is recorded as `agent_client_id` on every revision and tool call.

## Layout

```
migrations/001_init.sql  schema: accounts, spaces, api_tokens, topics, documents (+tsvector/trgm), revisions, tool_calls
src/config.ts            organization model as config (shapes, paths, guards, limits)
src/core.ts              document logic (search/read/write/export, topic map)
src/context.ts           v0.2 agent layer: get_context, remember, per-user instructions
src/mcp.ts               MCP server: tool schemas, prompt, resource, atomic tool-call logging
src/auth.ts              Authenticator interface + bearer-token stub (hashed, revocable)
src/handler.ts           Web-standard Request→Response handler (stateless Streamable HTTP)
src/server.ts            local Node server;  api/index.ts  Vercel function
scripts/admin.ts         migrate / accounts / tokens / export
```

## Deploying

1. Create a Neon project and set `DATABASE_URL` to its pooled URL in Vercel. Run `DATABASE_URL=... npm run migrate` once, and again for each new migration.
2. `vercel deploy`. `vercel.json` sends every path to `api/index.ts` and includes `migrations/` in the bundle.
3. Set `AUTHKIT_DOMAIN` and register the production MCP resource in AuthKit. Keep the original MCP resource registered so existing clients can still authorize and refresh.
4. See [web/README.md](web/README.md) for the web origin, sign-in callbacks and optional redirect.
