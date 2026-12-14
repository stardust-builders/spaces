# How Spaces works

The technical reference for Spaces: MCP tools, local setup, environment variables, auth, client setup, code layout and deploys. For the product overview, see the [README](../README.md).

Hosted remote MCP server that gives all of your AI agents (ChatGPT, Claude Code, Grok Bot, …) one shared, versioned Markdown context space: a profile, skills (`SKILL.md`), an inbox, and topics with an overview, an append-only log and artifacts.

Spaces is in free early access (open signup). The web app is at [spacesmem.com](https://spacesmem.com), and the hosted MCP endpoint is `https://mcp.spacesmem.com/mcp`. The hosted service uses Vercel, Neon and WorkOS AuthKit.

## Tools (v0.3)

| Tool | What it does |
| --- | --- |
| `get_context(task?, keywords?)` | For requests about the user’s saved projects, plans, people or preferences. Returns compact Markdown (under ~1,500 tokens): profile essentials, topic map (slug and one line each), top matching notes for the task (each with its note id `n_…`), and relevant skills. An empty task returns the full overview. |
| `remember(note, topic, kind?, replaces_id?, replaces?)` | Saves one durable fact, decision or preference the user stated or asks to keep. Supply a topic slug. The server skips near-duplicates and records provenance. `replaces_id` or the free-text fallback `replaces` may mark an older note superseded. Its history remains available in the web app. |
| `search(query?, ids?)` | Full-text search (`simple` config, safe for Hebrew) plus `pg_trgm` fuzzy matching. Filters by shape and topic; `limit` 1–50. An empty query returns a list. `ids` (note ids, document ids or paths) returns each one in full with its revision and provenance. |
| `write` | Enabled by default. Set `SPACES_WRITE_TOOL` to `off`, `0`, `false`, or `no` to disable it. Creates topics or documents, appends dated entries, replaces sections or whole documents, and changes fields such as archive status and topic visibility. Document updates check `expected_revision` for conflicts. |

`read` was folded into `search` (`ids`). It's left out of `tools/list` but still answers calls for one release; those calls are logged under tool `read`.

Every description opens with its purpose, because some clients show the model only the first ~80 characters. Tool annotations are set (`readOnlyHint` on `get_context` and `search`, `destructiveHint` on `remember` and `write`), so ChatGPT doesn't ask to confirm reads. `serverInfo` carries a title, description, website and icon.

On `initialize`, every account receives the same instructions. A self-contained opening of under 512 characters is followed by detailed rules. `get_context` returns the saved profile and topics as data.

**Prompts:** `start` (looks up saved notes with `get_context`). **Resources:** `spaces://guide`, `spaces://profile`, and `spaces://topic/{slug}` (the topic's overview).

**HTTP:** `GET /context?task=&format=hook|text` (authenticated) serves the same output as `get_context`, for hooks. See [docs/claude-code-hooks.md](claude-code-hooks.md).

**Logging:** `tool_calls` stores request and response metadata for evals, with bodies hashed. `calls` stores timestamp, account, agent, client name and version (from `initialize`, inherited by later calls), tool, ok/error and latency, with no payloads.

Paths: `/guide`, `/profile`, `/skills/<slug>/SKILL.md`, `/inbox/<YYYY-MM-DD>`, `/topics/<topic>/overview`, `/topics/<topic>/log`, `/topics/<topic>/artifacts/<slug>`. Shapes, templates and guards live in `src/config.ts`.

## Run locally

Use Node.js 22.12 or later on a supported LTS release. You don't need Postgres installed: when `DATABASE_URL` is unset, the server uses embedded PGlite (real Postgres 17 compiled to WASM, with `pg_trgm`).

```bash
npm ci
npm test                                        # in-memory PGlite
npm run admin -- create-account you@example.com # prints {accountId, spaceId}; seeds guide, profile, skill
npm run admin -- issue-token <accountId> claude-code   # one token per client; printed once
npm run dev                                     # http://localhost:3000/mcp
```

Copy the printed token and use it as a bearer token in a Streamable HTTP MCP client at `http://127.0.0.1:3000/mcp`. For a quick check, set `SPACES_TOKEN` in your shell and run:

```sh
curl --fail --silent --show-error -H "Authorization: Bearer $SPACES_TOKEN" http://127.0.0.1:3000/context
```

For the web app, use the [seeded web harness](dev-web.md). PGlite allows only one process at a time, so stop `npm run dev` before running admin commands against the same `PGLITE_DIR`. To use real Postgres instead, set `DATABASE_URL` and run `npm run migrate`.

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
| `SIGNUP_CAP` | With `INVITE_ONLY=0`, the most accounts open signup creates (throwaway e2e accounts don't count). Past it, new people join the waitlist, and an invite code still lets them in. Unset means no cap. Set the same value on both services. |
| `INVITE_BYPASS_EMAILS` | Comma-separated verified reviewer emails that can join without a code. Set it on both services. |
| `ADMIN_EMAILS` | Comma-separated admin emails for the web admin pages and the CLI issuer. When unset, no email receives admin access. |
| `OAUTH_EXTRA_AUDIENCES` | Additional comma-separated full JWT audiences (`https://host/mcp`). All four production MCP resources (mcp.spacesmem.com, spaces.stardust.builders, mcp.stardust.builders, spaces-phi-nine.vercel.app) are accepted automatically when a production origin is configured. |
| `SPACES_ACTIVITY` | `1` turns on the activity log (an `activity` note kind, a Recent activity section in `get_context`, and `remember` loaded without ToolSearch), so another app can resume work in progress. Set to `1` on both services in production since 2026-12-13; delete it on both and redeploy to turn it off. |
| `OAUTH_SKIP_AUDIENCE` | `1` disables the token-audience check (debug only). |
| `HOST`, `PORT` | Listen address and port for the Node server (default `127.0.0.1:3000`). |

## Auth

- **OAuth (WorkOS AuthKit):** `GET /.well-known/oauth-protected-resource` (RFC 9728) points clients at AuthKit, and a 401 carries `WWW-Authenticate: Bearer resource_metadata=...`. Each production MCP hostname advertises its own resource. MCP clients self-register with AuthKit (DCR or CIMD), the user signs in, and the server verifies the JWT against AuthKit's JWKS, checking issuer and allowed audiences. Known subjects and verified email matches keep their existing Spaces accounts. In invite-only mode, new users can enter an invite at `/join` or `/activate`. A connected app can resume with the same token after activation. Agent identity is `oauth:<client_id>`.
- **Static tokens:** tokens starting with `spc_` keep working for tests and CLI clients.

Admins issue and revoke one-use codes at `/admin/invites` and review the waitlist at `/admin/waitlist`. Codes default to 30 days. For CLI issuance, run `npm run admin -- invite "Book club" --days 30 --count 1`. The CLI uses the first matching account in `ADMIN_EMAILS` as the issuer.

Staff access: `admin export` and `admin tidy` can show a user's notes, so each logs a `staff_access` row in `calls`
(metadata only) before reading (`src/staff.ts`). The user sees it in the Activity access log. No other staff tool or admin
page reads note text. Keep it that way: any new tool that reads a user's notes must call `logStaffAccess` first.

## Connecting clients

The [hosted connection guide](https://spacesmem.com/docs) covers ChatGPT, Claude and other clients. To connect to your own instance, use its `/mcp` URL. A client that runs remotely needs a reachable HTTPS URL. For clients with custom headers, issue a separate bearer token per client. For clients that use OAuth, configure your own WorkOS AuthKit instance.

## Layout

```
migrations/001_init.sql  schema: accounts, spaces, api_tokens, topics, documents (+tsvector/trgm), revisions, tool_calls
src/config.ts            organization model as config (shapes, paths, guards, limits)
src/core.ts              document logic (search/read/write/export, topic map)
src/context.ts           Agent memory tools: get_context and remember
src/mcp.ts               MCP server: tool schemas, prompt, resource, atomic tool-call logging
src/auth.ts              Authenticator interface + bearer-token stub (hashed, revocable)
src/handler.ts           Web-standard Request→Response handler (stateless Streamable HTTP)
src/server.ts            local Node server;  api/index.ts  Vercel function
scripts/admin.ts         migrate / accounts / tokens / export
```

## Self-hosting

1. Create a Postgres database that supports `pg_trgm`. From the repository root, install dependencies with `npm ci` and run `npm run migrate` with the database owner connection in `DATABASE_URL`.
2. Configure the `spaces_runtime` login created by the [runtime-role migration](../migrations/010_runtime_role.sql) with a unique password. Use its connection URL as `RUNTIME_DATABASE_URL` for both services. Keep the owner connection for migration and admin commands.
3. Run the MCP service with `npm run dev` behind an HTTPS reverse proxy, or deploy the root directory to Vercel using the supplied `vercel.json`. Set `PUBLIC_BASE_URL` to your MCP origin and `PUBLIC_WEB_URL` to your web origin. For OAuth, set `AUTHKIT_DOMAIN` to your own AuthKit issuer. Configure the issuer to require email verification before issuing access tokens and register your MCP resource (`<origin>/mcp`).
4. For the web app, see the [web setup](../web/README.md). Use the same invite settings for both services. Set `ADMIN_EMAILS` explicitly to enable invite issuance and administration.
5. If using Vercel, set a unique `CRON_SECRET` for the scheduled maintenance. On another host, schedule an authenticated request to `/maintenance/purge` daily. [Librarian](../src/librarian-config.ts) and [embeddings](../src/embed.ts) integrations are optional and have separate provider settings.

The hosted service's [privacy policy](https://spacesmem.com/privacy) and [terms](https://spacesmem.com/terms) apply to spacesmem.com. Review your own obligations before accepting other people's data on a self-hosted instance.
