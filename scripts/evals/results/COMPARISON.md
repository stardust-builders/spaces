# Spaces v0.3 vs baseline (19 Nov 2026)

Baseline = master 30574f7 (`baseline-20261119-0910`). v0.3 = branch context-quality (`v03-20261119-0953`, embeddings off).
Agent suites (adoption / capture / cross-agent) were measured on the baseline; the v0.3 agent re-run is pending Claude Code quota.
`replay-capture-v03.md` re-applies the baseline agents' exact saves to the v0.3 server (agent behaviour held fixed).

| suite | metric | baseline | v0.3 |
|---|---|---|---|
| retrieval (90 q) | get_context answer recall | 0.33 | 0.64 |
| | get_context hit@1 / MRR | 0.27 / 0.30 | 0.49 / 0.53 |
| | "what's the current X" recall | 0.00 | 0.93 |
| | stale fact shown above/without current | 0.35 | 0.12 |
| | search recall | 0.24 | 0.49 |
| | noise items on unrelated queries | 0.42 | 0.33 |
| | get_context size (mean / p95 tokens) | 710 / 898 | 783 / 1004 |
| organization | topic freshness (latest facts visible) | 0.03 | 1.00 |
| | stale shown for a topic | 0.44 | 0.11 |
| | routing with agent-chosen slugs | 0.65 (10 twin topics) | 0.93 (2 twins) |
| | routing without a slug (topics exist) | 0.37 (47% inbox) | 0.45 (28% inbox) |
| | dedupe: identical / paraphrase / different-kept | 0.2 / 0.8 / 0.8 | 1.0 / 1.0 / 1.0 |
| capture (replay) | after a reversal, newest value shown first | 0/10 | 8/10 |
| adoption (baseline only) | get_context when relevant / false positives | sonnet 1.0 / 0, haiku 1.0 / 0 | pending |
| | saves durable statements | sonnet 1.0, haiku 0.88 | pending |
| cross-agent (baseline only) | A saves → B answers with it | 0.83 | pending |

Embeddings (local multilingual-e5-small, free): get_context recall 0.64 → 0.70, paraphrase 0.33 → 0.53, Hebrew↔English still ~0.
Cross-language recall needs either agents passing `keywords` (new, measured in the live agent run) or a stronger hosted embedding model.

## Agent suites, v0.3 live re-run (haiku, `v03-20261119-1501`, commit 5323e6a)

| suite | metric | baseline (haiku) | v0.3 (haiku) |
|---|---|---|---|
| adoption | get_context when relevant / false positives | 1.0 / 0 | 1.0 / 0 |
| | saves durable statements | 0.88 | 1.00 |
| | answer used the facts | 0.86 | 0.82 |
| capture | fact recall | 0.90 | 1.00 |
| | after a reversal, new value shown first | 0/5 | 3/5 |
| | topic accuracy | 0.93 | 0.71 (preferences and a project note filed under the wrong topic) |
| | duplicate saves | 0 | 2 (job-hebrew: the offer saved 3 ways) |
| cross-agent | A saves → B answers with it | 0.83 | 1.00 |

Single sample per case; agent numbers are noisy. Open: topic routing for preferences (should go to Profile), near-duplicate saves within one conversation, Hebrew reversal ordering.

## v0.4 (branch backend-fixes) vs master (v0.3), live agents, haiku — 19 Nov 2026

Fix = `v04`, `v04b`, `v04c` (commit 425e583). Master = `v03-20261119-1501` + `master-rerun-20261119-1905` (master code, v0.4 harness).
Capture re-checked after the reversal fix (`v04d-capture`, `v04e-capture`); offline suites unchanged by it (`v04d-offline` = `v04-offline`).

| metric | master (2 runs) | fix (3 runs) |
|---|---|---|
| answer used saved facts (all 22) | 37/44 = 0.84 | 52/66 = 0.79 |
| … excluding r19/r20 (Hebrew question, English note: cross-language) | 36/40 = 0.90 | 52/60 = 0.87 |
| capture topic accuracy | 0.71, 0.86 | 1.00, 1.00, 1.00 |
| capture: after a reversal, newest first | 0.6, 0.6 | 1.0, 1.0, 1.0 |
| capture duplicate saves | 2, 1 | 0, 1, 0 |
| capture fact recall | 1.00, 1.00 | 1.00, 0.95, 1.00 |
| cross-agent end-to-end | 1.00, 1.00 | 1.00, 1.00, 1.00 |

"Used facts" gap (3 pts excl. cross-language) is noise: r03 (pediatrician) also failed on master (v03), r05/r15 flip between runs on both,
and replaying the agents' exact get_context/search calls returns identical output on both branches.
Shared weakness found: search/get_context `keywords` are scored as extra required query terms, so a short query with many keywords
(`search("pediatrician", keywords=[6 terms])`) returns nothing on both branches — next retrieval fix.

Reversal fix (check-norepl PARA case): a note with an explicit reversal ("no longer", "changed my mind") by the same agent today now
supersedes the note it reverses in the same topic even when worded differently (looser subject match, wider candidate pool). 3/3 with the old note superseded.
