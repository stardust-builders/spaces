---
name: run-e2e
description: Run and interpret the live end-to-end suite for production, preview, or release verification.
---
1. Read `docs/ops/README.md`. Optionally run `npm run ops:check` first.
2. Check for `e2e/` and the required npm scripts. If the directory or a script needed for this run is missing, stop and report “e2e suite not in this checkout.” Read `e2e/README.md` for setup and target selection.
3. Use only throwaway accounts matching `e2e+…@spacesmem.test`. Keep .env.prod.readonly, tokens, and bypass values out of logs and chat. Avoid real invites and real-account DCR. Get Michael's approval before running `npm run eval:agents`, which incurs charges.
4. Run `npm run e2e` for the default target, `npm run e2e:prod` for production, or `npm run e2e:local` for local. For preview, if the smoke tokens and `VERCEL_BYPASS` are set, set `SPACES_URL` to the preview MCP endpoint and run `npm run smoke:remote` without echoing secrets.
5. Run `npm run e2e:cleanup` for the same suite target even after a failure. Report the target, failures, and cleanup result. Record findings in `e2e/FINDINGS.md` when present.
