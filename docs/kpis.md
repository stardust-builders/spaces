# Spaces KPIs

Adopted 2026-12-01. Every change should say which KPI it moves. Don't trade a guardrail for growth.

The promise: **tell one AI something once, and every other AI you use already knows it, with no upkeep.**
So we count people who rely on that across apps, not notes, signups or pageviews.

Count only real beta accounts. Exclude Michael's, reviewer, demo and eval accounts (clients such as
`Spaces demo ·`, `Reviewer sample setup`, `rv-*`, `Spaces scripted demo client`).

## North star

**Weekly cross-app users**: accounts where, in the last 7 days, at least **2 different apps** made
successful calls and at least one of them **read** (`get_context` or `search`).
Source: `calls` (account, client_name, tool, ok). Group client names into apps: Claude (`Anthropic/*`,
`claude-code`), ChatGPT/Codex (`openai-mcp*`, `codex-*`), Cursor, Grok, and so on.

## Funnel (where we lose people)

| KPI | Definition | Target | Baseline 2026-12-01 |
|---|---|---|---|
| Activation | Signups whose first app makes a successful call within 24h | ≥ 60% | 3 of 9 ever connected (33%); 6 never made a call |
| Second app | Activated accounts with a 2nd app calling within 7 days | ≥ 50% | 2 of 3 (one is internal) |
| Week-4 retention | Activated accounts still making calls in their 4th week | ≥ 40% | too early to measure |
| Reads per save | (`get_context` + `search`) ÷ (`remember` + `write`) per active account per week | ≥ 1.5 | ~1.1 overall, eval traffic included |

The biggest gap today is **activation**. Connect-flow and onboarding work comes before more
quality or security polish.

## Quality bars (approved 2026-11-27; measured by `scripts/evals`, lift suite)

| KPI | Target | Latest |
|---|---|---|
| Better than no memory (judge win rate) | ≥ 70% | 97% (interim, 34 runs) |
| Harm (worse than no memory) | ≤ 3% | 3% |
| Relevant facts used | ≥ 0.80 | 0.79 |
| Agent looks up when it should | ≥ 90% | to measure on a clean run |

Other approved bars still apply: reworded recall ≥ 0.70, Hebrew↔English ≥ 0.60, stale-first ≤ 5%,
summary claims supported ≥ 98%.

## Guardrails (never regress)

- **Zero** cross-tenant leaks. `test/security.test.ts` must pass.
- **Zero** note content in logs. Metadata and hashes only.
- Tool error rate ≤ 1% of calls. p95 `get_context` latency ≤ 1.5s.
- Cost per answer: `get_context` stays under ~1,500 tokens. Answers with Spaces averaged 31.7k input
  tokens vs 2.3k without (2026-11-30), so don't let that grow.
- Hands-off: no feature that needs the user to file, triage or approve notes.

## Not KPIs

Notes saved, topics created, signups without a connected app, and pageviews. More notes isn't better,
and a signup that never connects an app hasn't used Spaces.
