# Database migrations

Production is one Neon Postgres database (free tier) shared by the MCP server, the web app and preview deployments.
Migrations are plain SQL files in `migrations/`, applied in filename order and recorded in `schema_migrations`.

## Rules
1. **Additive and backwards compatible.** The running code must keep working after the migration and before the deploy
   (add columns/tables/indexes; never drop or rename in the same release; backfill in the migration).
2. **Owner-safe.** The app connects as `neondb_owner` (bypasses RLS) and drops to `spaces_app` per transaction via `scoped()`.
   Any new tenant table needs: `grant ... to spaces_app`, `enable` + `force row level security`, and a `tenant` policy
   using `app_account()` / `app_space()` (see `003_security.sql`). Add a cross-tenant test in `test/security.test.ts`.
3. **Idempotent where cheap** (`if not exists`), one concern per file, named `NNN_short_name.sql`.

## Process
1. Write `migrations/NNN_name.sql`.
2. Test locally: `npm test` (every test boots PGlite and runs all migrations).
3. Dry run against prod (runs inside a transaction, then rolls back):
   `set -a && . .secrets/prod.env && set +a && npx tsx .secrets/neon-migrate.mts --dry-run`
4. Apply **before** deploying the code that needs it:
   `npx tsx .secrets/neon-migrate.mts` (WebSocket driver; from a normal network `npm run migrate` with `DATABASE_URL` also works).
5. Deploy the server (`npm run bundle`, deploy `.deploy/` as a preview, `VERCEL_BYPASS=… SPACES_URL=<preview>/mcp npm run smoke:remote`, then `vercel promote`)
   and the web app (`scripts/deploy-web.sh`, check the preview, `vercel promote`).
6. Run the remote smoke against production.

## Rollback
Code rollback = `vercel promote <previous deployment>` (migrations stay, which is why they must be additive).
Data: Neon free tier keeps point-in-time history (restore window per plan) via a branch from a past timestamp in the Neon console.
