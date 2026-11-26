# Spaces final check + E2E suite — progress (Asia/Jerusalem)
Work tree: /workspace/spaces-e2e (branch e2e-suite from origin/master 6396aab = prod). Notes: /workspace/e2e-notes/.
Read-only prod DB helper: /tmp/neon/q.mjs (Neon HTTP; TCP pg hangs from box). Prod env: /workspace/spaces-prod/.env.prod.readonly (0600).

## Done
- 13:45 Diagnosis DB facts (Michael acct 151373c6…, space 0aa7b2c3…): ChatGPT (11:33), Claude (11:34) only `initialize`, ZERO tool calls. Grok Bot shows as client "Cursor" (oauth:client_01M8BTC97FF72P8M66CMPVZ475): get_context 11:40:11 (1120ms), remember 11:40:16 (726ms). Log doc 30e13be5 rev2, entry present in body; 0 chunks (lazy index, rebuilt on next read per Codex). display_name null; profile Name: michaelimas98. Friend idozit@gmail.com signed up 11:09, onboarding step 2, 0 calls.
- Codex diagnosis A-H: /workspace/e2e-notes/codex_out.txt (final answer at tail).
- Codex review of suite (P0 cleanup race/FK, P1 leak via error output, vacuous asserts, missing web/perf): /workspace/e2e-notes/codex_review.txt
## In progress
- 13:50 Claude Code Opus building suite (prompt claude_prompt.md; stdout only at exit; process still alive at 15:27, hard timeout ~15:47).
- 15:27 WIP checkpoint commit d7d4a0e on e2e-suite: e2e/{mcp/protocol,oauth,memory,indexing,isolation,oddities,perf; web-public; web-app/dashboard; cleanup; run.mjs}, npm scripts e2e/e2e:prod/e2e:local/e2e:cleanup. Raw results gitignored.
## Next
- Feed Codex review to Claude for fix pass; run full suite vs prod; verify zero leftover e2e accounts; commit; report.
- 15:35 Latest full prod run by Claude (results/2026-11-26T13-22-16-204Z-prod.json, 15:22 IST): 89 pass, 12 soft-pass, 5 soft-miss, 4 known-bug, 1 FAIL (10 parallel remembers into same NEW topic: 8/10 "Connection closed"), leftovers 0. Local web run (13-24-19 local.json): 16 pass, 1 known-bug (profile name = email handle). Perf p50/p95: get_context 364/1001ms, search 328/712, remember 851/1144.
## Next
- after Claude exits (~15:47): bounded Sonnet run to apply Codex P0/P1 (cleanup lock+FK scope, redaction of thrown errors, vacuous asserts) -> rerun -> FINDINGS.md -> commit.
- 15:42 Checkpoint commit f99090d (README, FINDINGS.md: no release blockers; F1 index lag, F2 intermittent response stalls, F3 name=email handle, F4 dup ids, ...). Claude (Opus) still doing a final `npm run e2e` (process timeout ~16:23).
- 15:55 Claude (Opus, same session) is applying Codex P0/P1 itself: cleanup check+delete in one locked txn with email guard in the final delete, run/stale/all cleanup scopes (won't hit live parallel runs), invite_codes cleanup, report.ts redaction, tightened asserts in indexing/isolation/memory/oddities. Final `npm run e2e` in flight.
