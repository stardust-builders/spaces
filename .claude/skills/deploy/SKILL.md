---
name: deploy
description: Ship Spaces to production. Verifies, pushes master, deploys the MCP server and web app to Vercel through the Vercel MCP, and checks the live sites. Use when work is finished, or when asked to deploy, ship or make something live.
---
Read `docs/ops/README.md` first. Keep all stardust.builders hosts, OAuth audiences, and WorkOS callbacks active.

On the MCP server project, `write` is enabled by default. Set `SPACES_WRITE_TOOL` to `off`, `0`, `false`, or `no` to disable it.

1. Verify with `npm run ops:check -- --local` and the release checks: `npm test`, `npm run typecheck`, `cd web && npx tsc --noEmit`, `cd web && npx next build`. Stop and fix anything that fails.
2. If the change includes a new migration, stop and ask Michael before applying it to prod. Switching to the
   least-privilege database role (`RUNTIME_DATABASE_URL`) follows `docs/ops/README.md` → Database roles. Migrations go
   **before** the code. Follow `docs/migrations.md` and `docs/ops/README.md`.
3. Commit to `master` (fast-forward any branch) and run `git push origin master`. Note the full SHA from `git rev-parse HEAD`.
4. Deploy both projects with Vercel MCP `create_deployment`, teamId `team_DTWQH9jTcdOZnxn3QBBwPhiS`, `target: "production"`,
   `gitSource: {type: "github", org: "michaelimas1", repo: "spaces", ref: "master", sha: <SHA>}`:
   - MCP server: name `spaces`, project `prj_807mzItUaPwoEEK0hCvfdtuKOnkO` (deploy it if `src/`, `api/` or `migrations/` changed)
   - Web: name `spaces-web`, project `prj_AP107knEEczRbkQtscgojMFGeVwv` (deploy it if `web/` **or** `src/` changed)
5. Poll `get_deployment` until READY. On ERROR, read the build logs, fix, and go back to step 1.
6. Check live:
   - Run `npm run ops:health` to check the production MCP health endpoints and website.
   - `curl -s https://mcp.spacesmem.com/health` returns `{"ok":true,"db":"up"}`
   - The changed pages on https://spacesmem.com load (screenshot them with Playwright, at phone and desktop size for UI work)
   - If `vercel.json` crons changed, check that `get_project` for `spaces` lists every cron in `docs/ops/README.md` (Scheduled jobs)
   - Run `npm run smoke:remote` if `SPACES_TOKEN_CLAUDE_CODE` and `SPACES_TOKEN_CHATGPT` are set
7. Report what's live: the commit, the deployment URLs and what you checked. If something fails, roll back with
   `request_rollback`/promote the previous deployment and say so.
