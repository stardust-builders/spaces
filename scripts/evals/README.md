# Spaces evals

Measures how well Spaces works as a shared context layer, **only through public behavior** (`getContext`, `remember`, `search`, `write`, and the real HTTP MCP endpoint for agents), so results stay comparable when storage/ranking changes.

```bash
npm run eval:quality                  # CI regression checks, no model calls
npm run eval:handoff -- --dry-run     # plan a cross-app benchmark without spending quota
npm run eval                          # offline: retrieval + organization (deterministic, no LLM, ~10s)
npm run eval:agents                   # + adoption, capture, cross-agent (Claude Code headless)
npx tsx scripts/evals/transfer.ts      # Claude Code → Codex CLI using the real import prompt and local MCP
npm run eval -- --agents --suite=lift --models=sonnet  # Compares Spaces against no memory and perfect memory
npm run eval -- --agents --suite=adoption --models=haiku --limit=4 --concurrency=4 --label=try
```

See the [handoff benchmark](handoff/agents.md) for multi-session capture, blind answer grading,
failure attribution and matched comparisons. The offline check replays 90 queries, topic placement,
deduplication, freshness and seven recorded capture histories. Review any change to the thresholds in
`quality.ts` against the previous run. The context limit allows a small margin over the measured p95
of about 1,108 estimated tokens. The replay checks server behavior with fixed saves, so it cannot
measure whether an app chose to save or read.

Output: `results/<label>-<YYYYMMDD-HHMM>/{results.json,report.md}`, copied to `results/latest.{json,md}`. All outputs, including raw transcripts, stay gitignored.

| Path | What |
|---|---|
| `fixtures/space.ts` | Synthetic persona "Dana Levi" (139 notes over 10 topics + profile, ~25% Hebrew, superseding pairs, artifacts), seeded via `remember`/`write` |
| `datasets/retrieval.json` | 90 labeled queries (entity, paraphrase, he↔en, date/number, current-vs-stale, multi, negative) |
| `datasets/organization.json` | Slug variants per topic + dedupe probes |
| `datasets/adoption.json` | 44 single-turn prompts (relevant / unrelated / durable / trivia) |
| `datasets/capture.json` | 8 multi-turn conversations with expected facts, forbidden saves, conflicts |
| `datasets/cross-agent.json` | 6 A-tells / B-asks handoffs |
| `suites/offline.ts`, `suites/agents.ts` | Suite logic and metrics |
| `suites/lift.ts` | `--suite=lift`: answers with no memory (A), Spaces (B) and perfect memory (C), blind-judged. Reports cost per answer by arm: tokens in (new + cached, summed over steps), tokens out, cost, steps, time |
| `suites/resume.ts` | `--suite=resume [--runs=3]`: one app works with the user for a few turns, then another app gets "let's continue" (B), against no memory (A) and the same app continuing (C). Run it with and without `SPACES_ACTIVITY=1` to compare. Reports work state saved, quality, and tokens and time on both sides |
| `datasets/resume.json` | 8 resume conversations (1 Hebrew) plus 5 memory/control requests that run after an unrelated session |
| `suites/efficiency.ts` | `--suite=efficiency [--sizes=139,500,1000,2000] [--judge]`: tokens per answer with Spaces vs. pasting the whole memory into the prompt, per space size, and where they cross |
| `suites/task-cost.ts` | `--suite=task-cost [--followups=3]`: tokens to an answer the user accepts. A simulated user who knows their facts corrects each reply until DONE; counts all assistant turns and the messages the user had to type, per arm |
| `fixtures/large-space.ts` | The persona plus deterministic generated notes up to any size (14 extra topics, ~20% Hebrew, ~60 chars per note like the persona's) |
| `first-call.ts` | Offline, no LLM: replays agents' recorded first `get_context` calls (`datasets/lift-calls.json`) and scores how many gold facts one call returns. `--size=1000` for a large space |
| `spend-report.ts` | Cost per answer by arm for any past lift run, rebuilt from its raw transcripts |
| `lib/server.ts` | In-memory PGlite + real handler on a random port; per-case accounts/tokens |
| `lib/claude.ts` | `claude -p` runner: isolated cwd + `CLAUDE_CONFIG_DIR`, only Spaces MCP, built-in file/web/shell tools disallowed, stream-json parsing, 180s timeout, 1 retry |

Relevance is judged by each fixture note's distinctive `evidence` string being **visible in the tool output**; a superseded note's evidence shown above/without the current one is a *stale* hit. Agent suites need `~/.secrets/claude_oauth_token` (or `CLAUDE_CODE_OAUTH_TOKEN`); a full agent run takes roughly 30–60 min and costs a few dollars. Agent metrics are single-sample and noisy.

Known limits: cross-agent B uses a different token label (`chatgpt`) but is still Claude Code, so MCP `clientInfo` is the same for A and B; fact matching is regex-only (no LLM judge).

The transfer eval uses a new in-memory space and synthetic prior chat context. It checks the imported notes, a correction saved without a reminder, a fresh chat on the other client, and an unrelated question. Use `--writer=codex --reader=claude` to reverse direction. Both CLIs need a signed-in account. The Codex test explicitly allows `remember` on its local synthetic space. It prints total input and output tokens for the recall task with and without Spaces, plus separate setup and correction totals. Treat token counts as single-run diagnostics.
