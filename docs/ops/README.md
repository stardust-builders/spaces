# Spaces operations

Claude Code and Grok use this runbook and the skills in `.claude/skills/` from the same git checkout.

## Projects

Vercel scope `michaelimas1`, Hobby team `team_DTWQH9jTcdOZnxn3QBBwPhiS`.

| Project | ID | Production hosts |
| --- | --- | --- |
| spaces | `prj_807mzItUaPwoEEK0hCvfdtuKOnkO` | mcp.spacesmem.com, spaces.stardust.builders, mcp.stardust.builders, spaces-phi-nine.vercel.app |
| spaces-web | `prj_AP107knEEczRbkQtscgojMFGeVwv` | spacesmem.com, with www.spacesmem.com, stardust.builders, and www.stardust.builders redirecting to it |

Both projects share one Neon database. Changes in `src/` ship in both services. Deploy both.

## Domains

Use https://spacesmem.com for web and https://mcp.spacesmem.com/mcp for MCP. Keep the listing endpoint https://spaces.stardust.builders/mcp active. Preserve all stardust.builders hosts, OAuth audiences, and WorkOS callbacks.

## Env parity

Match `INVITE_ONLY`, `INVITE_BYPASS_EMAILS`, `ADMIN_EMAILS`, `AUTHKIT_DOMAIN`, `DATABASE_URL`, `RUNTIME_DATABASE_URL`, and `AI_GATEWAY_API_KEY` across both projects for Production, Preview, and Development as applicable. Use `vercel env pull` into a gitignored file if needed. Keep values out of logs and chat. Get Michael's approval for new keys, top-ups, or cap changes.

On the MCP server project, `write` is enabled by default. Set `SPACES_WRITE_TOOL` to `off`, `0`, `false`, or `no` to disable it.

## Scheduled jobs

Both jobs are Vercel crons on the `spaces` project (`vercel.json`). Each needs `CRON_SECRET` set on that project, since Vercel sends it as a bearer token.

| Path | Schedule (UTC) | What it does |
| --- | --- | --- |
| `/librarian/sweep` | 04:23 daily | Runs the librarian for spaces with new notes, within its spend caps. |
| `/maintenance/purge` | 03:47 daily | Deletes `calls` and `tool_calls` older than 90 days and rate-limit windows older than 2 days. The privacy policy promises the 90-day limit, so don't remove or lengthen this job without updating `legal/privacy.md`. |

## Database roles

`DATABASE_URL` is the Neon owner, which the Vercel Neon integration manages. Migrations, `npm run admin` and the ops scripts use it. Once `RUNTIME_DATABASE_URL` is set, both apps connect with it instead, as `spaces_runtime` (migration 010). That role can't bypass row-level security, can't run DDL, and can read note content only inside a tenant scope. Without the variable, the apps keep running as the owner.

Production switched on 2026-11-30 (migrations 009 and 010 applied, `RUNTIME_DATABASE_URL` set on both projects). To rotate the runtime password, repeat steps 2–4. Steps for a fresh setup (each needs Michael's approval):
1. Apply migrations 009 and 010 with the owner URL (`docs/migrations.md`).
2. In the Neon SQL editor, as the owner, run `alter role spaces_runtime login password '<new random password, 32+ characters>'`. Keep the password out of chat and logs.
3. Build the URL from the pooled `DATABASE_URL`, swapping in user `spaces_runtime` and the new password. Add it as a sensitive `RUNTIME_DATABASE_URL` (Production) on both `spaces` and `spaces-web`.
4. Redeploy both projects, then check: `/health`, a signed-in web page, `/admin`, an MCP `get_context` and `remember`, and the next day's `/librarian/sweep` and `/maintenance/purge`.
5. Roll back: delete `RUNTIME_DATABASE_URL` on both projects and redeploy. The apps go back to the owner, and nothing else changes.

Locally, `PG_SET_ROLE=spaces_runtime` makes the web app's connections run as that role on the dev harness. `test/runtime-role.test.ts` runs every entry point as `spaces_runtime`.

## Web sessions

Signing in to the web app creates a `web_sessions` row (migration 009), and the session cookie carries its id. Signing out revokes the row, and deleting the account deletes it, so a copied cookie stops working. To sign one person out everywhere, run `update web_sessions set revoked_at=now() where account_id='<id>' and revoked_at is null` (a production write, so get Michael's approval first). 009 is applied in production (2026-11-30).

## Safe inspect queries

- `npm run ops:inspect -- funnel` shows the 100 newest accounts, setup progress, connected apps, and activity counts.
- `npm run ops:inspect -- user <email-or-id>` shows one account, agent and token metadata, and 14-day counts by tool.
- `npm run ops:inspect -- usage` shows 14-day signup and call counts and month-to-date librarian spend in USD.
- `npm run ops:inspect -- kpis` shows the product KPIs from docs/kpis.md (north star, activation, second app, week-4 retention, reads per save) for real accounts only, plus the 7-day error rate and `get_context` p95 latency. It excludes emails in `ADMIN_EMAILS` or `KPI_EXCLUDE_EMAILS` from the env file, and accounts used by demo, reviewer or eval clients. Output is counts only, with no emails.

The database owner bypasses RLS. Use the allowlisted SELECT reports and never select document or revision bodies. Set `OPS_ENV_FILE` to a gitignored file or use .env.prod.readonly or .secrets/prod.env. The script also accepts `E2E_ENV_FILE` as a fallback before the default files.

## Safety rules

Get Michael's approval before production writes or charges. Keep secrets out of logs and chat. Apply only additive migrations and get approval before applying them in production. Apply migrations before code per `docs/migrations.md`. Roll back code with `request_rollback` or `vercel promote`. Use only throwaway e2e accounts. Keep listings and public contact details fixed during review unless Michael approves a change.

## Release checklist

1. Run `npm test`, `npm run typecheck`, `cd web && npx tsc --noEmit`, `cd web && npx next build`, and `npm run ops:check -- --local` (skip live probes so an already-down site does not block a recovery deploy).
2. If there are migrations, get Michael's approval and apply them before deploying code.
3. Follow the `/deploy` skill and run `npm run ops:health`. When GitHub releases are enabled, **Production release** runs after successful `master` checks. It stages, checks, and promotes each affected project, then verifies each live domain points to the promoted commit.
4. When the release flags a migration, obtain approval and apply it using the migration runbook. Then run **Production release** manually on `master` with **stage only** unchecked and **migration_commit** set to the full SHA. The workflow uses changes since the serving commit, so a later push still sees the pending migration.

To enable GitHub releases, create a `production` Actions environment restricted to `master` and store a dedicated project-team Vercel access token as `VERCEL_TOKEN`. Leave Vercel Git auto-deploy disabled and run the workflow manually with **stage only** checked. That tests protected staged deployments using Vercel CLI Automation Bypass without moving production domains. Once it passes, set the repository variable `VERCEL_RELEASE_ENABLED` to `true`.

While the repository variable is off, use the Vercel MCP fallback. Create a deployment on each affected project with `target: production` and a GitHub source pinned to the verified `master` SHA. Check the deployed SHA and run the live health checks above. After enabling the GitHub release, use the MCP fallback only with the workflow disabled to avoid releasing twice.
4. When the suite is present, run `npm run e2e:prod` and `npm run e2e:cleanup` per `e2e/README.md`.
5. Roll back if live checks fail. Report the SHA and what you checked.

## Weekly routine

From a current checkout of master, run `npm run ops:check`. That is the weekly command: it checks paths, scripts, project IDs, and live hosts. It uses public MCP health endpoints because the MCP routes require authentication. `npm run ops:check -- --local` skips the live HTTP probes.
