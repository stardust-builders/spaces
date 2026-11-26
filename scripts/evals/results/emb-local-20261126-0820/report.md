# Spaces eval report — emb-local

commit `4335165` · 2026-11-26T06:20:19.506Z · suites: retrieval · models: sonnet, haiku · 65s

## How to read
- Everything is measured through public behavior only (get_context / search / remember / write, and the real MCP endpoint for agents), so results stay comparable when storage or ranking changes.
- **retrieval**: a gold note counts as found when its distinctive evidence string is visible in the tool output. *recall* = gold evidence visible anywhere; *hit@k/MRR* = rank of the first result item (get_context: bullets of `## Relevant`; search: results) containing gold evidence; *P@5* = share of shown items with gold evidence; *stale-rate* = queries where a superseded fact is shown above or without the current one (lower is better); *neg items/chars* = noise returned for unrelated queries (lower is better).
- **organization**: where `remember` files notes (routing accuracy vs. labeled topic, purity of the resulting buckets, inbox rate, duplicate topics), duplicate-note detection, and whether get_context for a topic shows its latest facts.
- **adoption** (agents): does a fresh Claude Code session with only Spaces connected look up context when it should (and not when it shouldn't), save durable statements, skip trivia, and actually use the facts.
- **capture** (agents): multi-turn conversations; fact recall = expected facts that ended up in the space; precision = agent saves that match an expected fact; conflict ok = after a reversal, get_context shows the new value first.
- **cross-agent**: agent A (sonnet) is told a fact; agent B (haiku, different token label) must retrieve and use it.
- Agent metrics are stochastic (single sample per case); compare runs with that in mind.

## retrieval

### By method

| method | n | recall | hit@1 | hit@3 | hit@5 | MRR | P@5 | stale-rate | neg items | neg chars |
|---|---|---|---|---|---|---|---|---|---|---|
| get_context | 90 | 0.83 | 0.51 | 0.71 | 0.73 | 0.60 | 0.28 | 0.18 | 2.25 | 3010 |
| search | 90 | 0.56 | 0.54 | 0.59 | 0.60 | 0.57 | 0.35 | 0.12 | 2.33 | 442 |
| search(any) | 90 | 0.56 | 0.54 | 0.59 | 0.60 | 0.57 | 0.29 | 0.12 | 2.67 | 498 |

### By category (recall / hit@k / MRR / P@5 / stale-rate)

| cat | method | n | recall | hit@1 | hit@5 | MRR | P@5 | stale-rate | neg items |
|---|---|---|---|---|---|---|---|---|---|
| entity | get_context | 15 | 1 | 1 | 1 | 1 | 0.51 | – | – |
| entity | search | 15 | 1 | 1 | 1 | 1 | 0.79 | – | – |
| entity | search(any) | 15 | 1 | 1 | 1 | 1 | 0.60 | – | – |
| paraphrase | get_context | 15 | 0.87 | 0.27 | 0.67 | 0.41 | 0.24 | – | – |
| paraphrase | search | 15 | 0.40 | 0.27 | 0.40 | 0.32 | 0.20 | – | – |
| paraphrase | search(any) | 15 | 0.40 | 0.27 | 0.40 | 0.32 | 0.20 | – | – |
| he->en | get_context | 8 | 0.38 | 0 | 0.38 | 0.17 | 0.13 | – | – |
| he->en | search | 8 | 0 | 0 | 0 | 0 | 0 | – | – |
| he->en | search(any) | 8 | 0 | 0 | 0 | 0 | 0 | – | – |
| en->he | get_context | 8 | 0.25 | 0 | 0 | 0 | 0 | – | – |
| en->he | search | 8 | 0 | 0 | 0 | 0 | 0 | – | – |
| en->he | search(any) | 8 | 0 | 0 | 0 | 0 | 0 | – | – |
| date-number | get_context | 10 | 1 | 0.90 | 1 | 0.95 | 0.39 | – | – |
| date-number | search | 10 | 0.90 | 0.90 | 0.90 | 0.90 | 0.53 | – | – |
| date-number | search(any) | 10 | 0.90 | 0.90 | 0.90 | 0.90 | 0.53 | – | – |
| current | get_context | 14 | 1 | 0.57 | 0.79 | 0.67 | 0.17 | 0.21 | – |
| current | search | 14 | 0.79 | 0.71 | 0.79 | 0.75 | 0.37 | 0.14 | – |
| current | search(any) | 14 | 0.79 | 0.71 | 0.79 | 0.75 | 0.25 | 0.14 | – |
| multi | get_context | 8 | 0.96 | 0.50 | 1 | 0.73 | 0.40 | 0 | – |
| multi | search | 8 | 0.29 | 0.50 | 0.75 | 0.63 | 0.25 | 0 | – |
| multi | search(any) | 8 | 0.29 | 0.50 | 0.75 | 0.63 | 0.24 | 0 | – |
| negative | get_context | 12 | – | – | – | – | – | – | 2.25 |
| negative | search | 12 | – | – | – | – | – | – | 2.33 |
| negative | search(any) | 12 | – | – | – | – | – | – | 2.67 |

### get_context output size

| chars mean | chars p95 | tokens mean | tokens p95 |
|---|---|---|---|
| 3577 | 4471 | 894 | 1118 |

### get_context misses (recall < 1, stale, or items on negatives) (26)

- `p02` (paraphrase) "how much did we hand the builder upfront" — recall 0.00, rank –; top: - 2026-02-11 · home-renovation · decision — Hired contractor Avi Mizrahi (Mizrahi Build); his quote was 145,000 ILS. (id `n_497c0f681d`)
- `p11` (paraphrase) "home loan lender and rate" — recall 0.00, rank –; top: - 2026-01-15 · kesef-work · decision — H1 2026 OKR: raise card activation rate from 41% to 55%. (id `n_8543b94b72`)
- `h01` (he->en) "מי רואה החשבון שלנו?" — recall 0.00, rank –; top: - 2026-06-25 · kesef-work · result — שיעור ההמרה של Kesef Split בבטא: 18% מהמשתמשים פיצלו חשבון בשבוע הראשון. (id `n_532560e0ab`)
- `h02` (he->en) "באיזה מלון נלון בטוקיו?" — recall 0.00, rank –; top: (none)
- `h03` (he->en) "מי הקבלן של השיפוץ?" — recall 0.00, rank –; top: (none)
- `h05` (he->en) "מי המנהלת של דנה בכסף?" — recall 0.00, rank –; top: - 2026-02-25 · job-search · preference — דנה לא מוכנה לעבודה עם יותר מיומיים במשרד בשבוע. (id `n_a330b54251`)
- `h06` (he->en) "איזה ביטוח נסיעות לקחנו ליפן?" — recall 0.00, rank –; top: (none)
- `x01` (en->he) "Who is Yoav's physiotherapist?" — recall 0.00, rank –; top: - 2026-06-20 · friends-and-people · fact — Yoav's birthday is July 14 (born 1990). (id `n_d273a4fc66`)
- `x02` (en->he) "Which daycare does Ari attend?" — recall 0.00, rank –; top: - 2026-10-11 · japan-trip · fact — Osaka day plan: Kaiyukan aquarium for Ari. (id `n_dcfabfa0e7`)
- `x03` (en->he) "What countertop did we choose?" — recall 0.00, rank –; top: - Renovation cost breakdown — | Item | ILS | |---|---| | Cabinets: 42,000 | carpentry by Nagariyat Ha'Ir | | Countertop | 18,500 | | Bathroo…
- `x06` (en->he) "What is the monthly family budget?" — recall 0.00, rank –; top: - Finances and taxes — Accounts, mortgage, pension, tax reports, family budget. (id `cffde7be-e985-4ba3-a82d-49d8ef0c3642`)
- `x07` (en->he) "Which innovation authority grant did we apply for?" — recall 0.00, rank –; top: (none)
- `x08` (en->he) "Who is Dana's mentor?" — recall 0.00, rank –; top: - Friends and people — Family, friends, helpers and important people in Dana's life. (id `67a60c8b-cbd3-4f6c-a517-aa3de7be81bb`)
- `c08` (current) "when will the renovation be finished" — recall 1.00, rank –, STALE; top: - Home renovation — Kitchen + guest bathroom + balcony renovation of the apartment. (id `b7e64d9d-ebef-438a-8d6f-1621b312483b`)
- `c13` (current) "are we replacing the car" — recall 1.00, rank 3, STALE; top: - Car — The family car: insurance, service, charging, future plans. (id `fb075d23-743e-4b6e-b709-395951234782`)
- `c14` (current) "can Ari have milk products" — recall 1.00, rank –, STALE; top: - 2025-12-30 · family-health · fact — Ari has a cow's milk protein allergy and drinks Neocate formula. (id `n_c5d3ac9151`)
- `m08` (multi) "bank, mortgage and pension providers" — recall 0.67, rank 2; top: - Finances and taxes — Accounts, mortgage, pension, tax reports, family budget. (id `cffde7be-e985-4ba3-a82d-49d8ef0c3642`)
- `n02` (negative) "how to reverse a linked list in Python" — recall NaN, rank –, 1 items; top: - 2026-06-02 · kesef-work · decision — Reversal: Split goes with Stripe after all, because Tranzila cannot do recurring split payouts. (id `…
- `n03` (negative) "photosynthesis explained simply" — recall NaN, rank –, 1 items; top: - 2026-06-02 · kesef-work · decision — Reversal: Split goes with Stripe after all, because Tranzila cannot do recurring split payouts. (id `…
- `n04` (negative) "TCP vs UDP differences" — recall NaN, rank –, 2 items; top: - 2026-06-02 · kesef-work · decision — Reversal: Split goes with Stripe after all, because Tranzila cannot do recurring split payouts. (id `…
- `n06` (negative) "when did the Berlin Wall fall" — recall NaN, rank –, 3 items; top: - 2026-03-18 · friends-and-people · fact — Best friend Maya Rosen moved to Berlin in March 2026 and works at N26. (id `n_e7c1490dc4`)
- `n07` (negative) "regex for US ZIP codes" — recall NaN, rank –, 3 items; top: - 2026-06-02 · kesef-work · decision — Reversal: Split goes with Stripe after all, because Tranzila cannot do recurring split payouts. (id `…
- `n08` (negative) "מה זה מספר ראשוני" — recall NaN, rank –, 1 items; top: - 2026-06-25 · kesef-work · result — שיעור ההמרה של Kesef Split בבטא: 18% מהמשתמשים פיצלו חשבון בשבוע הראשון. (id `n_532560e0ab`)
- `n09` (negative) "convert Celsius to Fahrenheit" — recall NaN, rank –, 8 items; top: - 2026-02-06 · running-training · fact — Uses a Garmin Forerunner 265 synced to Strava. (id `n_dfb9d9549d`)
- `n11` (negative) "Kubernetes pod restart policy" — recall NaN, rank –, 1 items; top: - 2026-09-20 · side-project-app · result — Analytics on self-hosted PostHog; D7 retention in the beta is 31%. (id `n_dfefb0bc3b`)
- `n12` (negative) "translate good morning to Spanish" — recall NaN, rank –, 7 items; top: - Side project app — Evening side project: a Hebrew-first habit tracker app. (id `7935819d-f45d-4f6f-b4ca-698f1c56fcc2`)
