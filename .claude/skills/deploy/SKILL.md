---
name: deploy
description: Ship Spaces to production. Verifies, pushes master, deploys the MCP server and web app to Vercel through the GitHub production release workflow, and checks the live sites. Use when work is finished, or when asked to deploy, ship or make something live.
---
Read `docs/ops/README.md` first. Keep all stardust.builders hosts, OAuth audiences, and WorkOS callbacks active.

On the MCP server project, `write` is enabled by default. Set `SPACES_WRITE_TOOL` to `off`, `0`, `false`, or `no` to disable it.

1. Verify with `npm run ops:check -- --local` and the release checks: `npm test`, `npm run typecheck`, `cd web && npx tsc --noEmit`, `cd web && npx next build`. Stop and fix anything that fails.
2. If the change includes a new migration, stop and ask Michael before applying it to prod. Switching to the
   least-privilege database role (`RUNTIME_DATABASE_URL`) follows `docs/ops/README.md` → Database roles. Migrations go
   **before** the code. Follow `docs/migrations.md` and `docs/ops/README.md`.
3. Commit to `master` (fast-forward any branch) and run `git push origin master`. Note the full SHA from `git rev-parse HEAD`.
4. When GitHub releases are enabled, watch **Production release** after **Spaces checks** passes on `master`. It compares each serving revision with the new commit and stages only affected Vercel projects. Changes under `src/` affect both.
   - If migrations are required, get approval and apply them first. Then run **Production release** manually from `master`, uncheck **stage only**, and enter the full verified SHA in **migration_commit**.
   - While GitHub releases are disabled, use the existing Vercel MCP fallback in the [operations guide](../../../docs/ops/README.md#release-checklist).
   - The fallback uses team `team_DTWQH9jTcdOZnxn3QBBwPhiS`, project `spaces` (`prj_807mzItUaPwoEEK0hCvfdtuKOnkO`), and project `spaces-web` (`prj_AP107knEEczRbkQtscgojMFGeVwv`).
5. Confirm the GitHub run summary shows the expected targets live at the intended SHA. Inspect any failed target before proceeding.
6. Check live:
   - Run `npm run ops:health` to check the production MCP health endpoints and website.
   - `curl -s https://mcp.spacesmem.com/health` returns `{"ok":true,"db":"up"}`
   - The changed pages on https://spacesmem.com load (screenshot them with Playwright, at phone and desktop size for UI work)
   - If `vercel.json` crons changed, check that `get_project` for `spaces` lists every cron in `docs/ops/README.md` (Scheduled jobs)
   - Run `npm run smoke:remote` if `SPACES_TOKEN_CLAUDE_CODE` and `SPACES_TOKEN_CHATGPT` are set
7. Report what's live: the commit, the deployment URLs and what you checked. If something fails, roll back with
   `request_rollback`/promote the previous deployment and say so.
