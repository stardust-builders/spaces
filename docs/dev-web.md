# Local web harness

Run the web app against an in-memory database with realistic demo data — no Neon, no WorkOS.

```bash
npm ci
npm ci --prefix web
npx tsx scripts/dev-web.mts --with-web   # DB on 127.0.0.1:5433 + next dev on http://localhost:3100
PGPORT_DEV=5444 WEB_PORT_DEV=3144 npx tsx scripts/dev-web.mts --with-web   # a second harness on other ports
npx tsx scripts/dev-web.mts              # DB only; prints the `next dev` command line to run yourself
SPACES_ACTIVITY=1 npx tsx scripts/dev-web.mts --with-web   # like production: activity notes on (Home's "In progress" tag)
```

What it does:

- Starts an in-memory PGlite (pg_trgm, like `src/db.ts` `pgliteDb`) served over the Postgres wire protocol by
  `@electric-sql/pglite-socket` on `127.0.0.1:5433`. PGlite is a single session. The socket server runs one query
  at a time, and during a transaction it runs only that transaction's connection. It accepts several
  connections because `next dev` creates one `pg.Pool` per route bundle. Run the web app with `PG_POOL_MAX=1`.
- Runs `migrate()` and seeds through the real code paths (`createAccount`, `core.write`, `remember`, `getContext`,
  `mcp.runTool`/`logLite`, `manage.*`). A simulated clock spreads the activity over two weeks:
  - **demo@example.com** ("Dana Demo", `user_demo`): onboarded profile, 6 topics plus Inbox, overviews, logs with
    confirmed and proposed entries (some need review), artifacts, 3 skills, 4 agents (ChatGPT and Claude via OAuth
    client ids, Claude Code and Cursor via access keys), ~160 tool calls including a few errors, and 2 active keys
    plus 1 revoked.
  - **new@example.com** ("Noa New", `user_new`): a brand-new account with Getting Started, for first-run and empty states.
  - **setup@example.com** and **try@example.com**: fixtures for the first-note preview and waiting step.
  - **jules@example.com**: an account waiting to activate after connecting Claude. A second waitlist entry came from the website.
  - Invite fixtures cover unused (`K7QM-4TXD`), used (`P2KW-9HCN`), expired (`B4RT-7YEV`), and revoked codes.
- Writes signed session cookies (format from `web/lib/session.ts`) to `.dev/cookie-demo.txt` and `.dev/cookie-new.txt`.
  The cookie is `spaces_session`, `secure`. Chrome accepts secure cookies on `http://localhost`, so set it with
  Playwright `context.addCookies([{ name: "spaces_session", value, domain: "localhost", path: "/" }])`, or for curl
  with `-H "Cookie: spaces_session=$(cat .dev/cookie-demo.txt)"`.
  Use `.dev/cookie-pending.txt` as `spaces_pending` for the signed-in activation form. The harness enables invite-only mode.
- Web env: `DATABASE_URL=postgres://postgres@127.0.0.1:5433/postgres PG_POOL_MAX=1
  SESSION_SECRET=local-test-secret-0123456789abcdef0123456789 WORKOS_CLIENT_ID=client_dummy
  PUBLIC_BASE_URL=http://localhost:3100 ADMIN_EMAILS=demo@example.com` (the last one lets the demo user open `/admin`).
- Signed-in cookies carry a `sid` that must match a `web_sessions` row (migration 009). The harness creates one per
  cookie; a cookie from an earlier harness run points at a database that's gone, so restart the harness to refresh `.dev/`.

Everything is lost on exit, and each start reseeds from scratch. Sign-in via WorkOS doesn't work locally; use the cookies.

## Screenshots + UX lint

```bash
node scripts/shots.mjs <outDir> [--only=space,review]   # needs the harness running; BASE=http://localhost:3100
```

Visits every page signed out, as demo, and as new, at 390×844 (mobile, DPR 2, touch) and 1440×900. Writes
`<page>-<mobile|desktop>.png` (full page) and `report.json`. For each page the report records: HTTP status and
redirect hops, console and page errors, horizontal overflow with the offending elements, interactive elements
smaller than 44px on mobile, unlabeled images/inputs/buttons, and load time. Redirects to WorkOS end on a local stub
page. The `next dev` HMR websocket error is filtered out as harness noise.
The `activate-valid` screenshot redeems a separate code in each viewport. Restart the harness to repeat this capture.

## Signup / join end to end

`node scripts/fake-workos.mjs` stands in for WorkOS on :3199. Start `next dev` with `WORKOS_API_URL=http://localhost:3199`
(plus the env above and `INVITE_ONLY=1`), then `node scripts/join-e2e.mjs <outDir>` walks every join, invite-link,
waitlist/activate and returning-member path at desktop and phone size, with a screenshot per flow.
