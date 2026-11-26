# Spaces end-to-end suite

Black-box tests of the real deployments: the MCP server (`mcp.spacesmem.com`, plus the legacy
`spaces.stardust.builders` that the Claude and ChatGPT directory listings use) and the website (`spacesmem.com`).
Signed-in web flows run against a local copy of the web app, because WorkOS sign-in needs a human.
Findings are in [FINDINGS.md](FINDINGS.md), and the latest run's numbers are in [results/SUMMARY.md](results/SUMMARY.md).

## Run it

```bash
npm run e2e            # everything: prod (MCP + public web), then local (signed-in web app). ~10 min
npm run e2e:prod       # prod only: MCP protocol/OAuth/memory/indexing/isolation/oddities/perf + public website
npm run e2e:local      # everything against the local harness (no prod access needed)
npm run e2e:cleanup    # delete leftover e2e accounts (add -- --dry-run to list them)
npm run e2e:harness    # start the local harness and keep it up (then E2E_REUSE_HARNESS=1 for fast reruns)
npm run e2e:typecheck
```

To run one file or one test, use `E2E_TARGET=prod E2E_SUITES=mcp npx vitest run -c e2e/vitest.config.ts e2e/mcp/memory -t "replaces_id"`.

### Environment

| Var | Default | Meaning |
| --- | --- | --- |
| `E2E_TARGET` | `prod` | `prod` or `local` |
| `E2E_SUITES` | prod: `mcp,web-public`; local: all three | which of `e2e/mcp`, `e2e/web-public`, `e2e/web-app` to run |
| `E2E_ENV_FILE` | `./.env.prod.readonly` | prod secrets (only `DATABASE_URL` is used). Mode 0600, gitignored. Never printed |
| `E2E_MCP_HOSTS` | the two prod MCP origins | comma-separated MCP origins |
| `E2E_WEB` | `https://spacesmem.com` | website origin (prod) |
| `E2E_PERF_SAMPLES` | `20` | sequential samples per tool in the latency test |
| `E2E_CALL_TIMEOUT_MS` | `30000` | per-MCP-call client timeout (see "Stalls") |
| `E2E_REUSE_HARNESS` | unset | `1` = use an already-running local harness |
| `E2E_KEEP` | unset | `1` = skip cleanup, so you can inspect the DB; run `npm run e2e:cleanup` afterwards |
| `CHROME` | `/usr/bin/google-chrome` | Chrome/Chromium for playwright-core |

The prod DB is reached through `@neondatabase/serverless` (WebSocket Pool). Plain TCP Postgres hangs from some
networks. The connection uses the owner role (bypasses RLS), so every suite query is filtered by a test account id.

## How it stays safe on production

- **Only throwaway accounts.** Each test file creates accounts through the real library code: `createAccount` with the
  Getting Started seed, exactly as a signup provisions one, plus `issueToken` (1-day `spc_` tokens, one per client label,
  to simulate separate apps). Emails are always `e2e+<run>-<tag>@spacesmem.test`. Cleanup matches only
  `^e2e\+[a-z0-9-]+@spacesmem\.test$` and refuses to delete anything else, so real accounts can't match.
- **Cleanup runs three times:** each file's `afterAll`; the global teardown, which removes this run's accounts plus any
  e2e account older than 2h, then checks this run left zero rows in accounts, spaces, documents, revisions, chunks,
  topics, tool_calls, calls, agents, api_tokens, librarian_runs, identities and `acct:<id>` rate-limit rows; and the
  global setup, which removes stale accounts older than 2h from a crashed run. A parallel run's live accounts are never
  touched. `npm run e2e:cleanup` removes every e2e account. The e2e-email check runs inside the deleting transaction,
  on rows locked `FOR UPDATE`, and the final `delete from accounts` repeats the pattern.
- **No spend.** The prod librarian (an LLM pass billed through AI Gateway) starts after 10 new notes in a space. Each
  test space gets a $0 `librarian_runs` row with status `running`, dated in the future. The librarian's "already
  running" gate then skips that space before any model call. The row doesn't count toward the spend caps, and it's
  deleted with the account. The only metered calls are the normal embedding requests that `remember`/`search` make
  (about 1,000 short texts per run, a fraction of a cent).
- **No real invites, no DCR, no deploys.** Invite creation and join flows run only locally. The OAuth test never calls
  the DCR `registration_endpoint`, because each call creates a permanent client in WorkOS.
- **Secrets are redacted.** `redact()` strips `spc_` tokens, JWTs, connection strings and every secret value from the
  env file from recorded evidence and metric data, and from the message, stack and diff of every failing assertion
  before vitest prints it. Tokens are never logged.

## What it covers

| # | File | What |
| --- | --- | --- |
| 1 | `mcp/protocol.e2e.ts` | Both hosts: `/health`. 401 + `WWW-Authenticate: Bearer resource_metadata=…` (host-specific). Bad, forged and `alg=none` tokens. `.well-known/oauth-protected-resource` (also `/mcp` suffix) and `oauth-authorization-server`. `initialize` (serverInfo, capabilities, static instructions, lead paragraph ≤ 512 chars). `tools/list` = get_context, remember, search, write, with every `inputSchema` validated as JSON Schema (Ajv 2020-12/draft-07). Descriptions open with their purpose. Annotations. Prompts and resources. Deprecated `read` still callable. 405/413/404. Malformed JSON-RPC. `/context` hook endpoint. |
| 1b | `mcp/oauth.e2e.ts` | 401 → resource metadata → AuthKit AS metadata → authorize with PKCE S256 + `resource`, using Claude.ai's public CIMD client id → AuthKit login page renders. A foreign `redirect_uri` is rejected. Authorize without PKCE (soft). |
| 2 | `mcp/memory.e2e.ts` | remember → get_context → search across two apps (two tokens, two client labels). Attribution in tool output (`provenance.agent_client_id`) and in the DB (revisions, calls with clientInfo, agents). tool_calls hold no note text. `replaces_id` supersede. `also_topics`. Hebrew `keywords`. Hebrew search (exact, prefixed form, get_context). Cross-language and paraphrase recall (soft). Typos (soft). 2000/2001-char limit, empty note, bad slug, missing topic. Sensitive data (soft). Dedupe of an identical note. 10 parallel remembers (existing topic and brand-new topic: all persist, revisions contiguous, every revision extends the last). |
| 3 | `mcp/indexing.e2e.ts` | A fresh entry gets chunk rows with its entry id right away (**known bug F1**). It's findable by search within seconds. Stable entry ids. Embeddings stored (soft). Another app sees it on the first get_context. |
| 4 | `mcp/isolation.e2e.ts` | User B uses A's note id, document id, profile id, path, topic id, a `spaces:` prefix and backticks: all not_found. Search, listing, get_context, deprecated read, resources, instructions, `/export` and `/context` leak nothing. `replaces_id` across tenants does nothing. A same-named topic stays separate. Nothing in A is attributed to B. Revoked and expired tokens get 401. |
| 5 | `mcp/oddities.e2e.ts` | (a) duplicate ids in get_context (**known bug**). (c) revision 2 for a new topic (by design). Empty profile listed as relevant (soft). |
| 5b | `web-app/dashboard.e2e.ts` | (b) profile Name = email handle (**known bug**, local signup via fake WorkOS without a first name). |
| 6 | `web-public/public.e2e.ts` | `/`, `/docs`, `/privacy`, `/terms`, `/join`, `/activate` at 390px and 1440px: 200, content, no console/page errors, no horizontal overflow, no third-party requests (no trackers), tap targets (soft). `/join?code=…` invalid. `/auth/login` → WorkOS with PKCE S256 (+ `screen_hint=sign-up`). Landing "Sign in" → AuthKit. `/space` signed out → redirect. `/connect.txt`, `/setup.txt`. 404. Legacy hosts answer. No stardust links in new copy. |
| 6b | `web-app/dashboard.e2e.ts` (local) | Which app saved each note. Note page: edit → earlier version + "Changed by You". Forget → deleted notes → restore. A note saved over MCP shows up at once as "Saved by Cursor". Onboarding through an invite link (named and unnamed). Admin creates an invite in the UI and the invitee's join page is prefilled. `scripts/join-e2e.mjs` (all ~50 join/invite/waitlist/activate flows). Signed-in pages at 390px. |
| 7 | `mcp/perf.e2e.ts` | p50/p95/max of get_context, search and remember (20 sequential samples each, after a warm-up), client and server side. |

### Result types

- **pass / fail**: normal assertions. Any `fail` makes the command exit non-zero.
- **known bug** (`knownBug()` = vitest `test.fails`): the test asserts the *desired* behaviour and is expected to fail
  today. It shows as `✓ [KNOWN BUG id]`. Only an assertion failure counts as the bug: a crash, timeout or network error
  inside a known-bug test makes it fail for real. When the bug is fixed the test turns red as an unexpected pass, recorded as
  `bug-fixed?`. Then change `knownBug(` to `check(`.
- **soft**: quality metrics that are reported but never fail the run (semantic recall, typos, tap targets, budgets).
- **metric**: numbers such as the latency table.

Every run writes `e2e/results/<timestamp>-<target>.json`, gitignored, with every check, its evidence and the metrics,
and prints a summary. Screenshots from the local web flows go to `e2e/results/screens/`.

### Stalls

About 0.5–1% of prod MCP calls from this box got **no HTTP response at all** (not even headers) while the server
logged the call as done (FINDINGS F2). The client therefore times out each call at 30s. It records the HTTP trace and
the server's `calls` rows as a `reliability` soft-miss, then retries once. A `remember` retry can't double-write:
an identical note dedupes to the same entry id, and the suite hands back the original save marked
`recovered_after_stall`. Stalls show up in every summary, so they're never hidden.

## Manual OAuth step (can't be automated without a human)

The suite automates everything up to the AuthKit login screen. To finish the real flow by hand:

1. Run `E2E_SUITES=mcp npx vitest run -c e2e/vitest.config.ts e2e/mcp/oauth`, or add `https://mcp.spacesmem.com/mcp`
   as a custom connector in Claude.ai or ChatGPT (Developer mode).
2. Sign in on the AuthKit page with a **test** identity, for example a `+e2e` alias or a reviewer address in
   `INVITE_BYPASS_EMAILS`. A new identity without an invite is held on the waitlist and gets the activation message.
   That's a valid check too.
3. Back in the client, check that `get_context`, `remember` and `search` work. In the DB the agent id shows as
   `oauth:<client_id>` (for example `oauth:https://claude.ai/oauth/mcp-oauth-client-metadata`).
4. Afterwards, delete the account from Settings → Account in the web app. Test identities that aren't on
   `@spacesmem.test` aren't covered by `e2e:cleanup`.

## Local harness

`E2E_TARGET=local` starts `scripts/dev-web.mts --with-web` (in-memory PGlite on :5433 with demo data, `next dev` on
:3100), `e2e/lib/fake-workos.mjs` on :3199, and the MCP server (`tsx src/server.ts`) on :3300. The fake WorkOS is
`scripts/fake-workos.mjs` plus `POST /next {email, firstName: null}`, which simulates a WorkOS user without a profile
name. Logs go to `e2e/results/.harness-*.log`.

Local limitation: PGlite is a single Postgres session multiplexed over sockets. Concurrent requests share session
state: one request's `SET LOCAL ROLE spaces_app` can apply to another's token lookup, which gives spurious 401/500. So
the concurrency tests run on prod only. Embeddings are off locally, so cross-language soft metrics are lower there.
