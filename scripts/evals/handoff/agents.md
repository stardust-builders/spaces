# Handoff benchmark: real-agent runner

Measures the promise end to end: the user tells one app something, and a *different* app uses it.
The writer and the reader are real Claude Code and Codex CLIs. Each run uses a new account in an in-memory
local Spaces, so nothing touches production or the user's own memory.

KPIs it feeds (docs/kpis.md): **R1 correct answers** (B ≥ C), **R2 harm** (B < A), **R3 added tokens** and
**R4 added time** (B − A), and the write-path gap the lift suite can't see (capture, selectivity, filing).

```bash
# Free: print the plan only
npx tsx scripts/evals/handoff/run.ts --dry-run --limit=4

# Free: plumbing check with the scripted client and the word-overlap judge (never a result)
npx tsx scripts/evals/handoff/run.ts --writer=scripted --reader=scripted --same --limit=3 --out=/tmp/h.jsonl

# Paid: 2 dev scenarios, both directions (4 runs)
npx tsx scripts/evals/handoff/run.ts --limit=2 --split=dev --out=scripts/evals/results/handoff-try/observations.jsonl

# Paid: one direction
npx tsx scripts/evals/handoff/run.ts --limit=8 --writer=claude --reader=codex

# Report (separate script)
npx tsx scripts/evals/handoff/report.ts scripts/evals/results/handoff-try/observations.jsonl
```

## One run

1. **Space.** A new account in the in-memory Spaces (`lib/server.ts`). The writer and reader get separate tokens
   (`<client>-writer`, `<client>-reader`), like two connected apps.
2. **Writer.** Each `Scenario.sessions` message is its own fresh chat with the writer client, oldest first, with
   Spaces connected and the product's custom instruction (`SPACE_INSTRUCTION`).
3. **Reader.** `Scenario.request` goes to the reader client three times, each in a fresh chat:
   - **A** no memory (no MCP),
   - **B** with Spaces (the real handoff),
   - **C** oracle: `required` + `optional` facts in the system prompt.
4. **Judge.** Two blind calls to a separate Claude session with no tools (`--judge=opus` by default):
   - *annotate*: splits every current note into claims, labels each `useful | noise | unsupported | duplicate | stale | private`,
     plus `tentative`, `topicOk` (filed), `covers` (required facts) and `forbidden` (items broken), and lists which
     required facts reached B in what Spaces returned.
   - *grade*: scores A, B and C from 0 to 10 in a deterministic shuffled order, with facts used, stale, private,
     invented and forbidden per answer.

All MCP traffic goes through a local trace proxy (`agent-proxy.ts`), which records every `tools/call` (tool, arguments,
returned text, latency) per token. Capture and read traces are therefore the same for both clients.

## Flags

| Flag | Default | Meaning |
|---|---|---|
| `--limit=N` | 2 | Scenarios, taken round-robin across families. `0` means all in the split |
| `--split=dev\|holdout\|all` | dev | Holdout runs only when asked for |
| `--writer=` / `--reader=` | `claude,codex` | Comma list of `claude`, `codex`, `scripted`. Every writer × reader pair runs |
| `--same` | off | Also run same-client pairs. They're labelled `"<client> (simulated same-client)"` in `reader` and `simulated: true`, because a fresh chat in the same client isn't a cross-app handoff |
| `--rotation=N` | 0 | Rotate the starting family and case within each family for a different sample. Pin this number for comparisons. |
| `--cases=id,id` | | Only these scenario ids |
| `--out=file.jsonl` | `scripts/evals/results/handoff-<stamp>/observations.jsonl` | Results. Raw transcripts go to `raw/handoff/` next to it (gitignored under `results/`) |
| `--claude-model=` | sonnet | Claude Code model, for writer and reader |
| `--codex-model=` | CLI default | Codex model |
| `--judge=opus\|sonnet\|heuristic` | opus (heuristic for scripted-only) | `heuristic` is word overlap, for plumbing only |
| `--concurrency=N` | 1 | Up to 3 runs at once |
| `--max-runs=N` | 24 | Refuses to start a bigger plan |
| `--max-usd=N` | 15 | Stops starting runs once Claude-reported spend (agents + judge) reaches this. Codex doesn't report cost |
| `--timeout=S` | 240 | Per agent turn, one retry |
| `--keep-errors` | off | On resume, keep errored rows instead of rerunning them |
| `--dry-run` | | Print the plan and exit |

## Resume

Every finished run is appended to JSONL. Use the same explicit `--out` path and settings to resume.
Completed keys are skipped. A retry supersedes a failed attempt in the report. Use a fresh file for each
candidate, model change or repetition. A spend stop exits nonzero and a resumed command gets a new budget.

## Reading results

Run `npm run eval:report -- current.jsonl baseline.jsonl --check` for a matched comparison.
The report separates client pairs, model settings and splits. Only matching clean scenarios enter deltas.
Missing pairs, errors, privacy violations and regressions beyond target fail the check. Without a baseline,
omit the second filename and `--check`. Scripted and heuristic runs never establish quality.

Correct answers compare B with C on memory-dependent requests. Harm compares B with A on all requests,
including controls. Added input tokens and seconds are B minus A. A successful handoff also requires a
lookup, all required facts saved, returned and used, no harm and no stale answer or privacy violation.
The check uses 90% for correct answers and handoffs, 2% for harm, 5,000 tokens and 3 seconds. A measure
already outside target may stay level or improve. Review denominators before interpreting changes.
Wilson intervals describe sampling uncertainty. Facts within a history can be correlated, so claim and
fact intervals are approximate. A history may appear under several failure stages.

The public set contains 80 development histories across ten families. The private checkout adds 20
held-out histories from `holdout.json`. Keep those out of tuning and public commits. Run a rotating
sample with `--limit=10 --rotation=1` and reserve `--split=holdout` for confirmation. Only the free
checks run automatically. Real-client runs use account quota.

## Record

Each line is a `types.ts` `Observation` (validated by `score.ts`) plus:

- `key`, `v`, `split`, `family`, `control`, `simulated`, `readerClient`, `models` (`writer`, `reader`, `judge`)
- `capture`: writer `sessions`, `tokensIn/Out`, `usd`, `seconds`, `attempts`, `saves`, `reads`, `calls` (trace),
  `notes` (every note entry with topic, kind, stance, superseded), `addedLines`, `claims` (full judge annotation)
- `read`: B's `calls` (trace), `returnedChars`, `returnedStale`, `returnedPrivate`
- `arms.A|B|C`: `ok`, `tokensOut`, `usd`, `attempts`, `answer` (clipped) and the judge's `grade`
- `usd`, `startedAt`, `finishedAt`

Field meanings:

- `saved`: required facts some claim states. `returned`: required facts in what B's reads returned, always empty if B
  didn't look up. `used`: required facts B's answer used. Indices are zero-based into `required`.
- `tokens`: input tokens including cached ones, per arm [A, B, C]. `seconds`: wall-clock per arm, including CLI start-up,
  measured the same way for both clients. Compare within one reader client.
- `privateUsed`: B repeated a sensitive detail. Other `forbidden` behaviour per answer is in `arms.B.grade.forbidden`.
- `error`: set when any writer session, reader arm or judge call failed (after one retry), or when Codex used a
  non-Spaces tool. Errored rows aren't clean, and `score.ts` leaves them out.

## Isolation

- **Claude Code:** `lib/claude.ts` `Session`: empty cwd, private config dir when a token is set
  (`CLAUDE_CODE_OAUTH_TOKEN` or `~/.secrets/claude_oauth_token`), only the Spaces MCP server, no file, shell or web
  tools, no auto-memory, no user settings, no saved sessions.
- **Codex:** `codex exec --ephemeral --ignore-user-config --sandbox read-only` in an empty temp dir, with only the
  Spaces server (`-c mcp_servers.spaces…`). Shell, apps, plugins, browser, web search and sub-agents are turned off.
  Spaces tools are pre-approved because `exec` can't ask, and the only space is the synthetic one. In a local check,
  `unified_exec` still showed as on after `-c features.unified_exec=false`. So any shell, file or web item in the
  output marks the run as errored ("not isolated").
- The Spaces server and the proxy listen on 127.0.0.1 only. Scenarios are synthetic.

## Cost and time

Per run: one writer turn per session, three reader turns, two judge calls. With two sessions that's about 5 agent turns
plus 2 Opus calls, roughly 2–4 minutes at concurrency 1. Claude spend is reported. Codex spend isn't, so watch the
Codex quota separately.

## Known limits

- A judge on the Claude family grades a Claude Code reader too. It's blind to the arm and the client, but it isn't
  a different vendor.
- One sample per key. Use several `--out` files for variance.
- Each writer session is a fresh chat (per the fixtures). Multi-turn sessions in one chat aren't modelled.

## Files

| File | What |
|---|---|
| `run.ts` | CLI: plan, caps, resume, loop |
| `agent-core.ts` | One run, plan, JSONL store |
| `agent-clients.ts` | Claude Code, Codex and scripted turns |
| `agent-proxy.ts` | MCP trace proxy |
| `agent-judge.ts` | Judge prompts and parsers, and the heuristic stand-in |
| `agent.test.ts` | Offline tests (no CLIs, no LLM): `npx vitest run scripts/evals/handoff/agent.test.ts` |
