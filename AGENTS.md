# Spaces — agent instructions

Shared memory for AI agents: a hosted MCP server plus a Next.js web app, both deployed from this repo.
README.md covers the tools, env vars and auth. This file holds only what the code doesn't tell you.

## Commands
- Test everything: `npm test` (vitest on in-memory PGlite, ~15s, no Postgres needed)
- One test file: `npx vitest run test/invites.test.ts`
- Typecheck server: `npm run typecheck`
- Typecheck / build web: `cd web && npx tsc --noEmit` / `cd web && npx next build`
- Local web app with seeded demo data: `npx tsx scripts/dev-web.mts --with-web` → http://localhost:3100.
  Sign in with the cookies in `.dev/` (WorkOS sign-in doesn't work locally). Details: docs/dev-web.md
- Screenshots + UX lint of every page (harness running): `node scripts/shots.mjs <outDir>`
- Join/signup flows end to end: `node scripts/fake-workos.mjs` + `node scripts/join-e2e.mjs <outDir>`
- Done = `npm test`, both typechecks and the web build all pass.

## Architecture gotchas
- One repo, two Vercel projects: `spaces` (MCP server, `api/index.ts`, mcp.spacesmem.com) and `spaces-web`
  (Next.js in `web/`, spacesmem.com). Both share one Neon database.
- `web/` imports server code from `../src` (`externalDir`). A change in `src/` ships in **both** services, so deploy both.
- Server imports use `.js` extensions (`./db.js`) under NodeNext; keep that.
- PGlite allows one process at a time: stop `npm run dev` before running `npm run admin` against the same dir.
- Env vars such as `INVITE_ONLY`, `INVITE_BYPASS_EMAILS` and `ADMIN_EMAILS` must match on both Vercel projects.

## Database
- Migrations are plain SQL in `migrations/NNN_name.sql` and must be **additive** (no drop or rename in the same release),
  because they're applied to prod before the code deploys and rollback is code-only. Full rules: docs/migrations.md
- Every new tenant table needs `grant ... to spaces_app`, forced RLS and a `tenant` policy (copy `003_security.sql`),
  plus a cross-tenant test in `test/security.test.ts`.
- Applying a migration to production is destructive-adjacent: confirm with Michael first.

## KPIs: read docs/kpis.md before starting work
Every task should move one KPI and keep the rest within target. Report results as KPI changes, not tests passed.
- **North star: weekly cross-app users.** Accounts where 2+ apps used Spaces this week and at least one read. Today: 2.
- **Product (`npm run ops:inspect -- kpis`):** activation within 24h ≥60% (38%), second app within 7 days ≥50%,
  week-4 retention ≥40%, reads per save ≥1.5 (0.8).
- **R&D (`npm run eval -- --agents --suite=lift`; B = Spaces vs A = no memory and C = perfect memory):** correct answers
  (B ≥ C) ≥90% (72%), harm (B < A) ≤2% (0%), added tokens ≤ +5k (+7.7k), added time ≤ +3s (+2.2s).
  Retrieval recall, lookup rate, stale-first, payload size, steps and dollars are diagnostics inside these, not targets.
- **Guardrails:** zero cross-tenant leaks, zero note content in logs, production errors ≤1%, hands-off.
- Biggest gaps now: **activation**, **correct answers** and **added tokens**. Notes saved, signups and pageviews are not KPIs.

## Product decisions (don't re-litigate)
- **Hands-off by default.** The server auto-files every note. No user-facing inbox, triage, Review page or approval
  queue, including for future team/shared memory. Viewing and editing notes is an optional advanced feature.
- One space per account, organized by topics. No multiple workspaces.
- Privacy: tool-call logs store metadata and hashed bodies only. Never log note content, and never add trackers.
- Copy is plain-language and short. Mobile tap targets are at least 44px. Pages must fit at 390px wide with no horizontal overflow.

## Domains — don't break the old ones
- Primary: spacesmem.com (web) and mcp.spacesmem.com/mcp (MCP). Use these in all new copy and links.
- Keep `stardust.builders`, `spaces.stardust.builders` and `mcp.stardust.builders` working: the Claude and ChatGPT
  directory listings point at `https://spaces.stardust.builders/mcp`, and OpenAI can't change it. Never remove those
  hosts, their OAuth audiences or their WorkOS callbacks.

## Design
- When given a mockup, match it pixel for pixel (sizes, spacing, copy, logos, fonts including optical size) on every
  screen it covers. Prove it with side-by-side screenshots before calling the work done.

## Workflow
- Michael reviews in production, not in PRs. When a change is finished and verified: commit to `master`, push, deploy
  both services to production, check the live site, then report what's live. Don't stop at a branch or PR.
- Still ask before anything destructive or hard to reverse: prod data, migrations, domains, deleting deployments.

## Keep ops docs in sync

Changes to deploys, databases or migrations, environment variables, domains, or admin tooling must update the matching skill and the runbook in `docs/ops/` in the same commit. Start with `docs/ops/README.md` and run `npm run ops:check`.
