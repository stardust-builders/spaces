# Spaces KPIs

Adopted 2026-12-01. Two sets: **product KPIs** (do real people rely on Spaces?) and **R&D KPIs**
(does Spaces make answers better, and at what cost?). Every change should say which KPI it moves.
Don't trade a guardrail for growth.

The promise: **tell one AI something once, and every other AI you use already knows it, with no upkeep.**

---

## Part 1: Product KPIs (production data)

Count only real beta accounts. Exclude Michael's, reviewer, demo and eval accounts (clients such as
`Spaces demo ·`, `Reviewer sample setup`, `rv-*`, `Spaces scripted demo client`).

### North star

**Weekly cross-app users**: accounts where, in the last 7 days, at least **2 different apps** made
successful calls and at least one of them **read** (`get_context` or `search`).
Source: `calls` (account, client_name, tool, ok). Group client names into apps: Claude (`Anthropic/*`,
`claude-code`), ChatGPT/Codex (`openai-mcp*`, `codex-*`), Cursor, Grok, and so on.

### Funnel (where we lose people)

| KPI | Definition | Target | Baseline 2026-12-01 |
|---|---|---|---|
| Activation | Signups whose first app makes a successful call within 24h | ≥ 60% | 3 of 9 ever connected (33%); 6 never made a call |
| Second app | Activated accounts with a 2nd app calling within 7 days | ≥ 50% | 2 of 3 (one is internal) |
| Week-4 retention | Activated accounts still making calls in their 4th week | ≥ 40% | too early to measure |
| Reads per save | (`get_context` + `search`) ÷ (`remember` + `write`) per active account per week | ≥ 1.5 | ~1.1 overall, eval traffic included |

The biggest gap today is **activation**. Connect-flow and onboarding work comes before more
quality or security polish.

### Product guardrails (never regress)

- **Zero** cross-tenant leaks. `test/security.test.ts` must pass.
- **Zero** note content in logs. Metadata and hashes only.
- Production tool error rate ≤ 1% of calls.
- Hands-off: no feature that needs the user to file, triage or approve notes.

### Not KPIs

Notes saved, topics created, signups without a connected app, and pageviews.

---

## Part 2: R&D KPIs (evals, `scripts/evals`)

### First principles

For any request that depends on what the user told some AI before, the ideal Spaces is invisible:
the answer is **as good as if the AI already knew everything** (perfect memory, arm C), and it costs
**as little time and tokens as asking with no memory** (arm A). It must also **never make an answer
worse than no memory**. Everything we measure is either one of those four outcomes or a reason
behind one of them.

### The four KPIs

| # | KPI | Definition (lift suite: A = no memory, B = Spaces, C = perfect memory) | Target | Latest |
|---|---|---|---|---|
| 1 | **Correct answers** | Memory-dependent requests where the judge rates B at least as good as C | ≥ 90% | ~75% (rerun-b, 33 runs, noisy); facts used 0.79 vs 1.00 |
| 2 | **Harm** | Requests (unrelated controls included) where B is worse than A | ≤ 2% | 1 of 34 (3%) |
| 3 | **Added tokens** | Mean input tokens per answer, B − A, controls included | ≤ +5k | +29.4k (31.7k vs 2.3k) |
| 4 | **Added time** | Mean seconds to a finished answer, B − A, controls included | ≤ +3s | +7s (10s vs 3s) |

Why four and not fewer:
- **Correct answers** and **harm** are different failures. A miss means Spaces didn't help.
  Harm means Spaces made the answer worse (stale or invented facts, noise on unrelated requests).
  Harm destroys trust, so an average must never hide it.
- **Tokens** and **time** trade against each other. One bigger `get_context` adds tokens but saves
  steps and seconds; many small searches do the opposite. Cost in dollars is tokens × price, so we
  don't track it separately.

Run the cost KPIs over all requests, controls included. A lookup on "explain compound interest" is
pure overhead and must count.

### What each KPI contains (diagnostics, not separate KPIs)

Use these to find *why* a KPI moved. Don't set separate targets for them.

```
1 Correct answers  (B matches perfect memory)
  ├─ looked it up when it should      adoption: lookup rate on relevant prompts
  ├─ right notes came back            retrieval: recall, hit@k, MRR, P@5,
  │                                     reworded, Hebrew↔English, stale-first
  ├─ notes are true and current       summary claims supported, superseding/conflict handling
  ├─ AI used what came back           facts used, "returned, not used"
  └─ it was saved and filed right     capture: fact recall/precision, topic routing,
                                        duplicates (write path, see below)
2 Harm  (B worse than no memory)
  ├─ outdated fact used, invented facts
  └─ noise or lookups on unrelated requests (controls worse, controls looked up)
3 Added tokens
  ├─ get_context payload size (contract: under ~1,500 tokens)
  ├─ number of steps × context per step
  └─ dollars per answer
4 Added time
  ├─ number of steps (tool calls)
  └─ server latency (p95 get_context)
```

Old "win rate vs no memory" (≥ 70%, 97% interim) is also contained: it depends mostly on how many
requests in the dataset need memory. It stays as the public headline on /results, not as an R&D KPI.

### Known gap: the write path

The lift suite seeds the memory from fixtures, so KPI 1 tests reading, not saving. Until lift is
seeded by real conversations told to a *different* app (the cross-agent setup), also watch
**capture fact recall** (≥ 0.90; 1.0 on 8 easy cases, 19 Nov). Once lift seeds itself through
capture, drop it: KPI 1 will then cover the full promise, saved in one app and used correctly in another.

### Rules for R&D work

- A change ships only if it moves one KPI and leaves the others inside target or no worse.
- Report KPI deltas on a clean run (no harness errors), with run count, since agent runs are noisy.
- Today's biggest R&D gap is **cost**: +29k tokens and +7s per answer, from about 5 lookup steps.
  Correctness is close (facts used 0.79).
