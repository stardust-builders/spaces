# Pre-beta security, privacy, trust and scale review

Started 2026-11-27. Owner: head of engineering & security. Michael decides go/no-go.

Beta: 20 users, invite-only, Vercel Hobby (no Pro move). An external pentest runs before go-live.

## Status

| # | Finding | Status |
|---|---|---|
| 1 | The privacy policy didn't disclose the librarian (note and profile text to an LLM via Vercel AI Gateway) and said embeddings were off. Production has `EMBEDDINGS=gateway` (since 2026-11-26): note text and search queries go to OpenAI embeddings via the Gateway. | **Fixed** 2026-11-27/28 (`legal/privacy.md`, "Automatic organizing" and "Semantic search"). Michael decided no user email (2026-11-28). |
| 2 | `/librarian/eval` rewrote `process.env.EMBEDDINGS*`, so live requests on the same instance could switch to an embeddings model or provider chosen by the eval. | **Fixed**: evals run in an `AsyncLocalStorage` scope (`withEmbeddingSettings` in `src/embed.ts`), covered by `test/embed.test.ts`. |
| 3 | The policy promises 90-day log retention, but no job enforced it. | **Fixed**: `/maintenance/purge` daily cron (`src/maintenance.ts`), covered by `test/maintenance.test.ts`. |
| 4 | A missing `email_verified` was treated as verified, and verified emails claim an existing account (`linkEmail`). | **Web fixed** (`=== true`, admin requires it). **MCP open**: check that AuthKit access tokens carry `email_verified` and that every fallback issuer requires verification, then make `src/oauth.ts` strict. |
| 5 | The runtime connected as the DB owner, which bypasses RLS; RLS applied only inside `scoped()`. | **Code shipped, switch pending**: migration 010 `spaces_runtime` (no BYPASSRLS, no DDL, note tables only via `scoped()`; cross-tenant metadata through 3 owner-run functions returning ids and counts). Account seeding now runs inside the new space's scope, and nested `scoped()` restores the caller's role. Verified as that role: `test/runtime-role.test.ts`, every web page (113 at 200), admin, and 48/48 join flows. Turns on when 010 is applied and `RUNTIME_DATABASE_URL` is set (docs/ops/README.md → Database roles). Approved 2026-11-28. `test/isolation-mcp.test.ts` now proves A can't read or change B's data through any tool, resource, prompt, `/export` or `/context`, even when holding B's ids and paths. |
| 6 | Notes saved by one app are replayed as context into another app (`initialize` instructions, the SessionStart hook), and the librarian runs an LLM over untrusted notes. | Open, Phase 1 |
| 7 | Web sessions were stateless HMAC cookies with no server-side revocation. | **Code shipped, migration pending**: `web_sessions` (migration 009, approved 2026-11-28). Sign-out revokes and account deletion deletes. Verified locally: after sign-out, the same cookie gets 307 to login and 401 on the API, and 48/48 join flows pass. Turns on when 009 is applied in production. |
| 8 | The top-level error handler stored and logged raw stacks, and Postgres messages quote row values. | **Fixed**: `safeErrorDetail` keeps only SQLSTATE, constraint and table for DB errors. |
| 9 | The web app sent no security headers beyond Vercel's HSTS. | **Fixed**: `frame-ancestors 'none'`, `base-uri`, `object-src`, `X-Frame-Options`, `nosniff`, `Referrer-Policy` and `Permissions-Policy` (`web/next.config.ts`). A script-src CSP with nonces is still open. |
| 10 | Rate limiting does about 3 Postgres upserts per request before auth and fails open. | Open, low priority at 20 users. The 1%-of-requests cleanup on the hot path moved into the daily purge. |
| 11 | Pool max 5 per instance, with no statement or idle timeouts. | Open, Phase 2 |
| 12 | Vercel Hobby. | Accepted for beta (decision 2026-11-27) |
| 13 | App attribution relies on `clientInfo` that the client reports itself. | Open, copy fix |
| 14 | A librarian model id like `claude-…` went to the Anthropic API directly, bypassing the gateway's zero-retention enforcement that the policy now describes. | **Fixed**: `mayServeUsers` runs the librarian on user notes only with gateway models, and the admin page rejects other ids. Evals on fixture data can still use direct ids. |

## Workstreams

1. **Tenant isolation:** inventory every SQL statement (scoped, intentionally pre-auth, or bug). Move the runtime to a login role without BYPASSRLS or DDL rights. Add a two-tenant test that calls every MCP tool and web action as A and asserts none of B's data comes back. Prove deletion covers every table.
2. **Identity:** finding 4 on MCP; account-linking threat model; session revocation; admin authz; `spc_` token lifecycle; fail closed on `OAUTH_SKIP_AUDIENCE` in production; cross-host audience replay.
3. **AI trust:** red-team corpus of about 30 injection notes as a regression eval (scripts/evals). Frame notes as quoted data with provenance everywhere they reach a model. Keep `proposed` notes out of `initialize` instructions. Give the librarian a narrow output schema. Close exfiltration paths (rendered links and images, published topics). Label self-reported app names.
4. **Privacy:** user notice for finding 1. Test deletion end to end against the 30+30-day promise. Check backup expiry on Neon. Prove export is complete. Record of processing and a DPA for each vendor. Check whether sensitive data is filtered server-side.
5. **Scale (20 users):** a smoke-level load test (10× expected peak) on a Neon branch. `statement_timeout` and idle timeouts. `EXPLAIN` the hot queries on a 5k-note space. Restore drill from Neon PITR. Degrade cleanly when AuthKit or the Gateway is down. Check that librarian caps hold against `remember` spam.
6. **Ops:** secrets inventory and rotation runbook, a read-only ops role that can't select bodies, `npm audit` for web, Dependabot, 5xx and auth-failure alerts, a breach playbook (72-hour notice), `security.txt`.

## Go/no-go gates

- No open high or blocker findings; mediums fixed or accepted in writing.
- The isolation test covers every tool and action, and the runtime role can't bypass RLS.
- The policy matches the code, the purge runs in production, and a deletion test passes.
- The injection eval passes.
- The load smoke test and restore drill are done.
- The pentest report is triaged.
- The incident playbook and disclosure contact are live.
