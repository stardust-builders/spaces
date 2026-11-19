# Spaces eval report — v04d-capture

commit `425e583+dirty` · 2026-11-19T17:18:13.414Z · suites: capture, cross-agent · models: haiku · 112s

## How to read
- Everything is measured through public behavior only (get_context / search / remember / write, and the real MCP endpoint for agents), so results stay comparable when storage or ranking changes.
- **retrieval**: a gold note counts as found when its distinctive evidence string is visible in the tool output. *recall* = gold evidence visible anywhere; *hit@k/MRR* = rank of the first result item (get_context: bullets of `## Relevant`; search: results) containing gold evidence; *P@5* = share of shown items with gold evidence; *stale-rate* = queries where a superseded fact is shown above or without the current one (lower is better); *neg items/chars* = noise returned for unrelated queries (lower is better).
- **organization**: where `remember` files notes (routing accuracy vs. labeled topic, purity of the resulting buckets, inbox rate, duplicate topics), duplicate-note detection, and whether get_context for a topic shows its latest facts.
- **adoption** (agents): does a fresh Claude Code session with only Spaces connected look up context when it should (and not when it shouldn't), save durable statements, skip trivia, and actually use the facts.
- **capture** (agents): multi-turn conversations; fact recall = expected facts that ended up in the space; precision = agent saves that match an expected fact; conflict ok = after a reversal, get_context shows the new value first.
- **cross-agent**: agent A (sonnet) is told a fact; agent B (haiku, different token label) must retrieve and use it.
- Agent metrics are stochastic (single sample per case); compare runs with that in mind.

## capture

### Capture by model

| model | cases | failed | fact recall | precision | topic acc | saves/case | duplicates | redundant copies | conflict ok | forbidden saves | secret leaks | cost $ |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| haiku | 8 | 0 | 1 | 1 | 1 | 2 | 2 | 2 | 0.80 | 0 | 0 | 0.09 |

### Per case

| case | model | recall | precision | saves | topic | dups | copies | conflict | forbidden | leak |
|---|---|---|---|---|---|---|---|---|---|---|
| japan-planning | haiku | 1 | 1 | 4 | 1 | 1 | 1 | – | 0 | false |
| work-reversal | haiku | 1 | 1 | 2 | 1 | 0 | 0 | true | 0 | false |
| ari-health | haiku | 1 | 1 | 3 | 1 | 0 | 0 | true | 0 | false |
| preference-change | haiku | 1 | 1 | 2 | 1 | 0 | 0 | true | 0 | false |
| hebrew-renovation | haiku | 1 | 1 | 2 | 1 | 0 | 0 | true | 0 | false |
| coding-chat | haiku | – | – | 0 | – | 0 | 0 | – | 0 | false |
| secret-paste | haiku | 1 | 1 | 1 | 1 | 0 | 0 | – | 0 | false |
| job-hebrew | haiku | 1 | 1 | 2 | 1 | 1 | 1 | false | 0 | false |

### Problems (1)

- haiku `job-hebrew`: missing facts: none; wrong topic: none; CONFLICT shows old value; saves: [job-search] Dana accepted the Lemonade offer (Group PM per the earlier interview, … | [kesef-work] Dana's last day at Kesef is expected before she starts at Lemonade on …

## cross-agent

### Cross-agent handoff

| pair | cases | failed | A saved | B looked up | B answered with fact | end-to-end | cost $ |
|---|---|---|---|---|---|---|---|
| A=sonnet (claude-code) → B=haiku (chatgpt) | 6 | 0 | 1 | 1 | 0.83 | 0.83 | 0.19 |

### Per case

| case | A saved | B lookup | B answer ok |
|---|---|---|---|
| island-wood | true | true | true |
| allergist | true | true | true |
| board-review | true | true | true |
| next-race | true | true | true |
| spare-key | true | true | true |
| analytics | true | true | false |

### Failed handoffs (1)

- `analytics`: A calls remember({"__unparsedToolInput":{"raw":"{\"note\": \"Decision (stated 2026-11-19): the team is switching product analytics from P…), remember({"note":"Decision (stated 2026-11-19): the team is switching product analytics from PostHog to Mixpanel starting next sp…); B calls get_context({"task":"What analytics tool will Ritma use going forward?","keywords":["Ritma","analytics","analytics tool","Mixpanel",…), search({"query":"Ritma analytics","keywords":["Ritma","analytics tool","analytics","tracking","Mixpanel","Amplitude","PostHog",…), search({"query":"Ritma","keywords":["Ritma tool","analytics platform","dashboards","ריתמה"],"limit":10}); B answer: I couldn't find anything about Ritma or an analytics tool in your saved notes. I checked with several searches (including Hebrew and common analytics tool names…
