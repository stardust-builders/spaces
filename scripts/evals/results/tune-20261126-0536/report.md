# Spaces eval report — tune

commit `9b585b0+dirty` · 2026-11-26T05:36:33.348Z · suites: organization · models: sonnet, haiku · 5s

## How to read
- Everything is measured through public behavior only (get_context / search / remember / write, and the real MCP endpoint for agents), so results stay comparable when storage or ranking changes.
- **retrieval**: a gold note counts as found when its distinctive evidence string is visible in the tool output. *recall* = gold evidence visible anywhere; *hit@k/MRR* = rank of the first result item (get_context: bullets of `## Relevant`; search: results) containing gold evidence; *P@5* = share of shown items with gold evidence; *stale-rate* = queries where a superseded fact is shown above or without the current one (lower is better); *neg items/chars* = noise returned for unrelated queries (lower is better).
- **organization**: where `remember` files notes (routing accuracy vs. labeled topic, purity of the resulting buckets, inbox rate, duplicate topics), duplicate-note detection, and whether get_context for a topic shows its latest facts.
- **adoption** (agents): does a fresh Claude Code session with only Spaces connected look up context when it should (and not when it shouldn't), save durable statements, skip trivia, and actually use the facts.
- **capture** (agents): multi-turn conversations; fact recall = expected facts that ended up in the space; precision = agent saves that match an expected fact; conflict ok = after a reversal, get_context shows the new value first.
- **cross-agent**: agent A (sonnet) is told a fact; agent B (haiku, different token label) must retrieve and use it.
- Agent metrics are stochastic (single sample per case); compare runs with that in mind.

## organization

### Placement (60 labeled notes)

| variant | notes | routing acc | purity | inbox rate | topics (expected) | dup topics |
|---|---|---|---|---|---|---|
| no topic · empty space | 60 | 0 | 0.12 | 0.98 | 0 (10) | 0 |
| no topic · topics exist | 60 | 0.20 | 0.33 | 0.73 | 10 (10) | 2 |
| agent slugs (3 variants/topic) | 60 | 0.97 | 1 | 0 | 11 (10) | 1 |

### Duplicate-note detection (correct = deduped for identical/paraphrase, saved for different)

| type | n | expect | correct |
|---|---|---|---|
| identical | 5 | duplicate | 1 |
| paraphrase | 5 | duplicate | 1 |
| different | 10 | saved | 1 |

### Overview freshness (get_context with task = topic name)

| topics | latest-fact visibility | stale-shown rate |
|---|---|---|
| 10 | 1 | 0.11 |

### Freshness per topic

| topic | latest | latest shown | superseded | stale shown | missing |
|---|---|---|---|---|---|
| kesef-work | 4 | 1 | 2 | false |  |
| job-search | 3 | 1 | 1 | false |  |
| home-renovation | 3 | 1 | 2 | false |  |
| japan-trip | 3 | 1 | 1 | false |  |
| family-health | 4 | 1 | 3 | false |  |
| finances-taxes | 2 | 1 | 0 | – |  |
| side-project-app | 3 | 1 | 2 | false |  |
| running-training | 3 | 1 | 1 | false |  |
| car | 2 | 1 | 1 | false |  |
| friends-and-people | 2 | 1 | 1 | true |  |

### Dedupe errors (0)

_none_
