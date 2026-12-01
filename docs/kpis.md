# Spaces KPIs

Every agent working on Spaces keeps these in mind. Adopted 2026-12-01; targets are Michael's to change.

**The promise:** tell one AI something once, and every other AI you use already knows it, with no upkeep.

Each KPI below measures one part of that promise, and no KPI repeats another. Every other number we
collect is a **diagnostic**: a reason a KPI moved, never a separate target.

## Rules for every agent

1. Before starting work, name the KPI it should move. If it moves none, question the work.
2. A change ships only if it moves its KPI and keeps every other KPI within target or no worse.
3. Report results as KPI deltas with the run size (for example "correct answers 72% → 80%, 32 clean runs"),
   not as tests passed or notes saved.
4. Fix the biggest gap first. Today that's **activation** (product) and **correct answers** and **added tokens** (R&D).

## At a glance

| # | KPI | Target | Today (2026-12-01) | Measured by |
|---|---|---|---|---|
| ★ | Weekly cross-app users | grow every week | 2 | `npm run ops:inspect -- kpis` |
| P1 | Activation within 24h | ≥ 60% | 3 of 8 (38%) | same |
| P2 | Second app within 7 days | ≥ 50% | no account old enough yet | same |
| P3 | Week-4 retention | ≥ 40% | no account old enough yet | same |
| P4 | Reads per save | ≥ 1.5 | 0.8 (79 reads, 99 saves) | same |
| R1 | Correct answers | ≥ 90% | 72% (23 of 32) | `npm run eval -- --agents --suite=lift` |
| R2 | Harm | ≤ 2% | 0% (0 of 32) | same |
| R3 | Added tokens per answer | ≤ +5k | +7.7k (10.0k vs 2.3k) | same |
| R4 | Added time per answer | ≤ +3s | +2.2s ✓ | same |
| G | Guardrails | always hold | holding | `npm test`, `ops:inspect -- kpis` |

R&D baselines come from the 1 Dec lift run (`results/lift-tokens-20261201-1102`, 32 clean runs, Claude Sonnet),
after the "one `get_context` is usually enough" change. Before that change (73 clean runs, 29–30 Nov),
the figures were 58% correct, 2.7% harm, +28.7k tokens and +6.8s. Clean means no harness errors. None of the
clean runs were unrelated controls yet, so harm and cost on controls still need a run.

---

## Product KPIs: do real people rely on Spaces?

**How to measure:** `npm run ops:inspect -- kpis` (read-only; see the `prod-inspect` skill for the env file).
It counts real beta accounts only. It drops accounts whose email is in `ADMIN_EMAILS` or
`KPI_EXCLUDE_EMAILS` in the env file, and accounts used by demo, reviewer or eval clients.
"App" means one AI product: Claude chat, Claude Code, ChatGPT, Codex, Cursor or Grok, grouped by
`calls.client_name`.

### ★ North star: weekly cross-app users

- **What:** accounts where, in the last 7 days, 2 or more apps made successful tool calls and at least one
  of them read (`get_context` or `search`). Field: `north_star_weekly_cross_app_users`.
- **Why it matters:** this is the promise itself. A person using Spaces from one app gets nothing that
  app's built-in memory doesn't already give. Value starts when a second app reads what the first one saved.
- **Contains:** weekly active accounts, connected apps, and call volume.

### P1 Activation: first app connected within 24h of signup

- **What:** `activated_within_24h` ÷ `activation_eligible` (signups at least 24h old).
- **Why it matters:** a signup that never connects an app has seen a web page, not Spaces. Today most
  signups stop here, so it's the biggest leak in the product. Fix it before polishing anything else.
- **Contains:** onboarding steps completed, the connect-screen click-through.

### P2 Second app within 7 days

- **What:** `second_app_within_7d` ÷ `second_app_eligible` (accounts whose first app connected at least 7 days ago).
- **Why it matters:** the step from "a memory" to "a shared memory". It's the bridge from activation to the north star.

### P3 Week-4 retention

- **What:** `week4_retained` ÷ `week4_eligible`: activated accounts that made tool calls 21 to 28 days
  after their first call.
- **Why it matters:** proves Spaces keeps helping after the novelty wears off. Hands-off memory is only
  worth something if it's still in use a month later.

### P4 Reads per save

- **What:** `reads_7d` ÷ `saves_7d`, where reads are `get_context`/`search` and saves are `remember`/`write`.
- **Why it matters:** a saved note is only worth something when an AI reads it back. Many saves with few reads
  means a write-only archive, or AIs that don't think to look.
- **Note:** today's 0.8 includes Michael's own testing; check it again once real usage dominates.

---

## R&D KPIs: does Spaces make answers better, at what cost?

**How to measure:** `npm run eval -- --agents --suite=lift --models=sonnet` (about 30 to 60 minutes on a Claude
subscription). The report opens with an **R&D KPIs** table, and results land in `scripts/evals/results/`.
Each request is answered three ways: **A** no memory, **B** with Spaces, **C** perfect memory (the relevant
facts handed over), and an Opus judge compares them. Count clean runs only, and always report how many.

**First principles:** the ideal Spaces is invisible. The answer is as good as C, costs as little as A, and
is never worse than A. That gives exactly four KPIs, and every other eval number sits inside one of them.

### R1 Correct answers

- **What:** share of memory-dependent requests where the judge rates B at least as good as C.
- **Why it matters:** this is the value we sell, the AI acting like it already knows you. We compare B to
  perfect memory rather than to no memory, because "better than nothing" mostly depends on how many test
  questions need memory at all. The old "win rate vs no memory ≥ 70%" stays as the public headline on
  /results only.
- **Contains (diagnostics):** looked it up when it should (adoption), the right notes came back
  (retrieval recall, hit@k, MRR, reworded, Hebrew↔English, stale-first), notes are true and current
  (summary claims supported, conflict handling), and the AI used what came back (facts used, "returned,
  not used").

### R2 Harm

- **What:** share of all requests, unrelated controls included, where the judge rates B worse than A.
- **Why it matters:** a miss means Spaces didn't help. Harm means Spaces made the answer worse, with a
  stale fact, an invented fact, or noise on an unrelated request. One harmful answer costs more trust than
  many good ones earn, so an average must never hide it.
- **Contains:** outdated facts used, invented facts, controls answered worse, and lookups on unrelated requests.

### R3 Added tokens per answer

- **What:** mean input tokens per answer, B minus A, controls included (cached and uncached tokens both count).
- **Why it matters:** this is cost for the user (their usage limits) and for us. An answer with Spaces costs
  about 4 times as many tokens as no memory (13 times before 1 Dec), while perfect memory costs almost nothing
  extra. So the overhead is how agents look things up, not the memory itself.
- **Contains:** dollars per answer (tokens × price), `get_context` payload size (contract: under about
  1,500 tokens), and number of lookup steps × context per step.

### R4 Added time per answer

- **What:** mean seconds to a finished answer, B minus A, controls included.
- **Why it matters:** this is what the user feels. Memory that makes every answer noticeably slower gets
  disconnected. It's within target today, so hold it there while improving R1 and R3.
- **Contains:** number of tool calls (steps) and server latency (`get_context_p95_ms_7d` from the
  production report).
- **Why it's separate from tokens:** they trade off. One bigger `get_context` costs more tokens but saves
  steps and seconds, and many small searches do the reverse.

### Known gap: the write path

The lift eval seeds memory from fixtures, so R1 tests reading, not saving. Until lift is seeded by
conversations told to a *different* app, also watch **capture fact recall** (`--suite=capture`, target
≥ 0.90; 1.0 on 8 easy cases, 19 Nov). Once lift seeds itself through capture, drop it: R1 will then
cover the whole promise, saved in one app and used correctly in another.

---

## Guardrails: never trade these away

| Guardrail | Why | How to check |
|---|---|---|
| Zero cross-tenant leaks | One leak ends the product | `npm test` (`test/security.test.ts`) |
| Zero note content in logs | Our privacy promise | code review; `calls`/`tool_calls` store metadata and hashes only |
| Production error rate ≤ 1% | Failed calls make AIs give up on Spaces | `ops:inspect -- kpis` → `error_rate_pct_7d` (0.89% today) |
| Hands-off | The product decision: no filing, triage or approval by the user | design review |

## Not KPIs

Notes saved, topics created, signups without a connected app, pageviews, tests passed and eval
suites run. They're easy to grow without users getting anything, so don't optimize them or report them as progress.
