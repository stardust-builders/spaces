# Spaces evals

Measures how well Spaces works as a shared context layer, **only through public behavior** (`getContext`, `remember`, `search`, `write`, and the real HTTP MCP endpoint for agents), so results stay comparable when storage/ranking changes.

```bash
npm run eval                          # offline: retrieval + organization (deterministic, no LLM, ~10s)
npm run eval:agents                   # + adoption, capture, cross-agent (Claude Code headless)
npm run eval -- --agents --suite=lift --models=sonnet  # R&D KPIs (docs/kpis.md): first table in the report
npm run eval -- --agents --suite=adoption --models=haiku --limit=4 --concurrency=4 --label=try
```

Output: `results/<label>-<YYYYMMDD-HHMM>/{results.json,report.md}`, copied to `results/latest.{json,md}`. Raw stream-json transcripts go to `results/<run>/raw/` (gitignored).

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
| `suites/efficiency.ts` | `--suite=efficiency [--sizes=139,500,1000,2000] [--judge]`: tokens per answer with Spaces vs. pasting the whole memory into the prompt, per space size, and where they cross |
| `suites/task-cost.ts` | `--suite=task-cost [--followups=3]`: tokens to an answer the user accepts. A simulated user who knows their facts corrects each reply until DONE; counts all assistant turns and the messages the user had to type, per arm |
| `fixtures/large-space.ts` | The persona plus deterministic generated notes up to any size (14 extra topics, ~20% Hebrew, ~60 chars per note like the persona's) |
| `first-call.ts` | Offline, no LLM: replays agents' recorded first `get_context` calls (`datasets/lift-calls.json`) and scores how many gold facts one call returns. `--size=1000` for a large space |
| `spend-report.ts` | Cost per answer by arm for any past lift run, rebuilt from its raw transcripts |
| `lib/server.ts` | In-memory PGlite + real handler on a random port; per-case accounts/tokens |
| `lib/claude.ts` | `claude -p` runner: isolated cwd + `CLAUDE_CONFIG_DIR`, only Spaces MCP, built-in file/web/shell tools disallowed, stream-json parsing, 180s timeout, 1 retry |

Relevance is judged by each fixture note's distinctive `evidence` string being **visible in the tool output**; a superseded note's evidence shown above/without the current one is a *stale* hit. Agent suites need `~/.secrets/claude_oauth_token` (or `CLAUDE_CODE_OAUTH_TOKEN`); a full agent run takes roughly 30–60 min and costs a few dollars. Agent metrics are single-sample and noisy.

Known limits: cross-agent B uses a different token label (`chatgpt`) but is still Claude Code, so MCP `clientInfo` is the same for A and B; fact matching is regex-only (no LLM judge).
