# Spaces eval report — librarian-fake

commit `9b585b0+dirty` · 2026-11-26T05:47:09.496Z · suites: librarian · models: sonnet, haiku · 4s

## How to read
- Everything is measured through public behavior only (get_context / search / remember / write, and the real MCP endpoint for agents), so results stay comparable when storage or ranking changes.
- **retrieval**: a gold note counts as found when its distinctive evidence string is visible in the tool output. *recall* = gold evidence visible anywhere; *hit@k/MRR* = rank of the first result item (get_context: bullets of `## Relevant`; search: results) containing gold evidence; *P@5* = share of shown items with gold evidence; *stale-rate* = queries where a superseded fact is shown above or without the current one (lower is better); *neg items/chars* = noise returned for unrelated queries (lower is better).
- **organization**: where `remember` files notes (routing accuracy vs. labeled topic, purity of the resulting buckets, inbox rate, duplicate topics), duplicate-note detection, and whether get_context for a topic shows its latest facts.
- **adoption** (agents): does a fresh Claude Code session with only Spaces connected look up context when it should (and not when it shouldn't), save durable statements, skip trivia, and actually use the facts.
- **capture** (agents): multi-turn conversations; fact recall = expected facts that ended up in the space; precision = agent saves that match an expected fact; conflict ok = after a reversal, get_context shows the new value first.
- **cross-agent**: agent A (sonnet) is told a fact; agent B (haiku, different token label) must retrieve and use it.
- Agent metrics are stochastic (single sample per case); compare runs with that in mind.

## librarian

### Refile (model fake, effort low)

| when | notes | routing acc | unsorted | misfiled | new topics |
|---|---|---|---|---|---|
| after remember (server rules) | 60 | 0.28 | 0.60 | 0.12 | 0 |
| after one librarian pass | 60 | 0.28 | 0.60 | 0.12 | 0 |

### Summaries: get_context(task = topic name)

| when | latest-fact visibility | stale-shown rate | summary lines/topic | get_context chars |
|---|---|---|---|---|
| before | 1 | 0.11 | 0 | 4079 |
| after one librarian pass | 1 | 0.11 | 0 | 4079 |

### Freshness per topic, after

| topic | latest shown | stale shown | summary lines | chars |
|---|---|---|---|---|
| kesef-work | 1 | false | 0 | 4346 |
| job-search | 1 | false | 0 | 4045 |
| home-renovation | 1 | false | 0 | 4240 |
| japan-trip | 1 | false | 0 | 4022 |
| family-health | 1 | false | 0 | 4095 |
| finances-taxes | 1 | – | 0 | 3915 |
| side-project-app | 1 | false | 0 | 4179 |
| running-training | 1 | false | 0 | 4026 |
| car | 1 | false | 0 | 3552 |
| friends-and-people | 1 | true | 0 | 4371 |

### Cost (estimated from token usage)

| pass | runs | calls | input | output | cache_read | usd | errors | seconds |
|---|---|---|---|---|---|---|---|---|
| refile (60 notes, 10 topics) | 1 | 8 | 0 | 0 | 0 | 0 | – | 2 |
| summaries (fixture space) | 1 | 10 | 0 | 0 | 0 | 0 | – | – |

### Misfiled or wrongly outdated notes (7)

- misfiled into `profile` (expected `job-search`): "דנה לא מוכנה לעבודה עם יותר מיומיים במשרד בשבוע."
- misfiled into `family-health` (expected `japan-trip`): "Travelling: Dana, Yoav and Ari; Pita stays with Dana's parents in Ra'anana."
- misfiled into `kesef-work` (expected `finances-taxes`): "Kesef equity: 12,000 options on a 4-year vest; the cliff passed on 2026-02-01."
- misfiled into `job-search` (expected `side-project-app`): "Pricing: freemium with premium at 14.90 ILS per month."
- misfiled into `kesef-work` (expected `side-project-app`): "Noa Friedman is doing the Figma design system as a favor."
- misfiled into `family-health` (expected `friends-and-people`): "Yoav (Dana's partner) teaches high-school physics at Ironi Alef."
- misfiled into `kesef-work` (expected `friends-and-people`): "Best friend Maya Rosen moved to Berlin in March 2026 and works at N26."
