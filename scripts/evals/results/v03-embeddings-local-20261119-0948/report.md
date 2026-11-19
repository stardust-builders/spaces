# Spaces eval report — v03-embeddings-local

commit `76948b0+dirty` · 2026-11-19T07:48:52.542Z · suites: retrieval · models: sonnet, haiku · 18s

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
| get_context | 90 | 0.67 | 0.51 | 0.63 | 0.65 | 0.57 | 0.30 | 0.12 | 0.33 | 2572 |
| search | 90 | 0.50 | 0.53 | 0.55 | 0.55 | 0.54 | 0.41 | 0.12 | 0 | 0 |
| search(any) | 90 | 0.53 | 0.53 | 0.58 | 0.58 | 0.55 | 0.33 | 0.12 | 0.33 | 55.75 |

### By category (recall / hit@k / MRR / P@5 / stale-rate)

| cat | method | n | recall | hit@1 | hit@5 | MRR | P@5 | stale-rate | neg items |
|---|---|---|---|---|---|---|---|---|---|
| entity | get_context | 15 | 1 | 1 | 1 | 1 | 0.63 | – | – |
| entity | search | 15 | 1 | 1 | 1 | 1 | 0.91 | – | – |
| entity | search(any) | 15 | 1 | 1 | 1 | 1 | 0.68 | – | – |
| paraphrase | get_context | 15 | 0.53 | 0.20 | 0.47 | 0.30 | 0.23 | – | – |
| paraphrase | search | 15 | 0.20 | 0.20 | 0.20 | 0.20 | 0.17 | – | – |
| paraphrase | search(any) | 15 | 0.27 | 0.20 | 0.27 | 0.23 | 0.20 | – | – |
| he->en | get_context | 8 | 0 | 0 | 0 | 0 | 0 | – | – |
| he->en | search | 8 | 0 | 0 | 0 | 0 | 0 | – | – |
| he->en | search(any) | 8 | 0 | 0 | 0 | 0 | 0 | – | – |
| en->he | get_context | 8 | 0 | 0 | 0 | 0 | 0 | – | – |
| en->he | search | 8 | 0 | 0 | 0 | 0 | 0 | – | – |
| en->he | search(any) | 8 | 0 | 0 | 0 | 0 | 0 | – | – |
| date-number | get_context | 10 | 1 | 0.90 | 1 | 0.95 | 0.41 | – | – |
| date-number | search | 10 | 0.90 | 0.90 | 0.90 | 0.90 | 0.61 | – | – |
| date-number | search(any) | 10 | 0.90 | 0.90 | 0.90 | 0.90 | 0.53 | – | – |
| current | get_context | 14 | 0.93 | 0.64 | 0.79 | 0.70 | 0.17 | 0.14 | – |
| current | search | 14 | 0.71 | 0.71 | 0.71 | 0.71 | 0.44 | 0.14 | – |
| current | search(any) | 14 | 0.79 | 0.71 | 0.79 | 0.75 | 0.29 | 0.14 | – |
| multi | get_context | 8 | 0.77 | 0.50 | 1 | 0.73 | 0.48 | 0 | – |
| multi | search | 8 | 0.29 | 0.50 | 0.75 | 0.63 | 0.46 | 0 | – |
| multi | search(any) | 8 | 0.29 | 0.50 | 0.75 | 0.63 | 0.42 | 0 | – |
| negative | get_context | 12 | – | – | – | – | – | – | 0.33 |
| negative | search | 12 | – | – | – | – | – | – | 0 |
| negative | search(any) | 12 | – | – | – | – | – | – | 0.33 |

### get_context output size

| chars mean | chars p95 | tokens mean | tokens p95 |
|---|---|---|---|
| 2978 | 3981 | 745 | 995 |

### get_context misses (recall < 1, stale, or items on negatives) (31)

- `p02` (paraphrase) "how much did we hand the builder upfront" — recall 0.00, rank –; top: - 2026-02-11 · home-renovation · decision — Hired contractor Avi Mizrahi (Mizrahi Build); his quote was 145,000 ILS.
- `p06` (paraphrase) "who takes care of the dog while we travel abroad" — recall 0.00, rank –; top: (none)
- `p08` (paraphrase) "fastest time for 21 km" — recall 0.00, rank –; top: - 2025-12-08 · running-training · decision — Goal: the Tel Aviv half marathon (21.1 km) on 2026-02-27, target sub-2:00.
- `p09` (paraphrase) "what can my partner not eat" — recall 0.00, rank –; top: - 2025-12-30 · family-health · fact — Ari has a cow's milk protein allergy and drinks Neocate formula.
- `p10` (paraphrase) "do we need entry papers for Tokyo" — recall 0.00, rank –; top: - 2026-05-17 · japan-trip · decision — Tokyo hotel: Hotel Niwa in Suidobashi, family room with a crib.
- `p11` (paraphrase) "home loan lender and rate" — recall 0.00, rank –; top: - 2026-01-15 · kesef-work · decision — H1 2026 OKR: raise card activation rate from 41% to 55%.
- `p13` (paraphrase) "mobile data plan abroad" — recall 0.00, rank –; top: (none)
- `h01` (he->en) "מי רואה החשבון שלנו?" — recall 0.00, rank –; top: - 2026-06-25 · kesef-work · result — שיעור ההמרה של Kesef Split בבטא: 18% מהמשתמשים פיצלו חשבון בשבוע הראשון.
- `h02` (he->en) "באיזה מלון נלון בטוקיו?" — recall 0.00, rank –; top: (none)
- `h03` (he->en) "מי הקבלן של השיפוץ?" — recall 0.00, rank –; top: (none)
- `h04` (he->en) "מה זמן הסיום שלי בחצי מרתון תל אביב?" — recall 0.00, rank –; top: (none)
- `h05` (he->en) "מי המנהלת של דנה בכסף?" — recall 0.00, rank –; top: (none)
- `h06` (he->en) "איזה ביטוח נסיעות לקחנו ליפן?" — recall 0.00, rank –; top: (none)
- `h07` (he->en) "מתי הלידה של ארי ובאיזה בית חולים?" — recall 0.00, rank –; top: (none)
- `h08` (he->en) "איפה עושים טיפול לרכב?" — recall 0.00, rank –; top: - 2026-05-27 · car · fact — טסט שנתי לרכב צריך לעשות עד 2026-06-30.
- `x01` (en->he) "Who is Yoav's physiotherapist?" — recall 0.00, rank –; top: - 2025-12-03 · friends-and-people · fact — Yoav (Dana's partner) teaches high-school physics at Ironi Alef.
- `x02` (en->he) "Which daycare does Ari attend?" — recall 0.00, rank –; top: - 2026-09-09 · family-health · result — Ari at 18 months: 82 cm and 11.2 kg.
- `x03` (en->he) "What countertop did we choose?" — recall 0.00, rank –; top: - Renovation cost breakdown — | Item | ILS | |---|---| | Cabinets: 42,000 | carpentry by Nagariyat Ha'Ir | | Countertop | 18,500 | | Bathroo…
- `x04` (en->he) "Who is our electrician?" — recall 0.00, rank –; top: - Renovation cost breakdown — | Item | ILS | |---|---| | Cabinets: 42,000 | carpentry by Nagariyat Ha'Ir | | Countertop | 18,500 | | Bathroo…
- `x05` (en->he) "When is the board presentation about Split?" — recall 0.00, rank –; top: - 2026-06-02 · kesef-work · decision — Reversal: Split goes with Stripe after all, because Tranzila cannot do recurring split payouts.
- `x06` (en->he) "What is the monthly family budget?" — recall 0.00, rank –; top: - Finances and taxes — Accounts, mortgage, pension, tax reports, family budget. (id `0a36083b-b7b2-424e-8bf9-283731e957fc`)
- `x07` (en->he) "Which innovation authority grant did we apply for?" — recall 0.00, rank –; top: (none)
- `x08` (en->he) "Who is Dana's mentor?" — recall 0.00, rank –; top: - 2026-01-26 · japan-trip · fact — Travelling: Dana, Yoav and Ari; Pita stays with Dana's parents in Ra'anana.
- `c13` (current) "are we replacing the car" — recall 1.00, rank 4, STALE; top: - Car — The family car: insurance, service, charging, future plans. (id `471cf9fd-578e-4d03-ba43-71577bc90a5d`)
- `c14` (current) "can Ari have milk products" — recall 0.00, rank –, STALE; top: - 2025-12-30 · family-health · fact — Ari has a cow's milk protein allergy and drinks Neocate formula.
- `m02` (multi) "who is on Dana's squad and who is her manager" — recall 0.50, rank 3; top: - 2026-07-01 · kesef-work · fact — Opened a req for a senior PM in the Lending squad; Dana is the hiring manager.
- `m05` (multi) "running coach, watch and shoes" — recall 0.67, rank 1; top: - 2025-12-28 · running-training · fact — Coach is Itai from the Run TLV club; group runs Tue/Thu 06:00 in Yarkon Park.
- `m07` (multi) "Ritma beta results: testers, retention, feedback" — recall 0.67, rank 2; top: - 2026-11-02 · side-project-app · decision — App Store launch target for Ritma: 2027-01-15.
- `m08` (multi) "bank, mortgage and pension providers" — recall 0.33, rank 2; top: - Finances and taxes — Accounts, mortgage, pension, tax reports, family budget. (id `0a36083b-b7b2-424e-8bf9-283731e957fc`)
- `n06` (negative) "when did the Berlin Wall fall" — recall NaN, rank –, 3 items; top: - 2026-03-18 · friends-and-people · fact — Best friend Maya Rosen moved to Berlin in March 2026 and works at N26.
- `n08` (negative) "מה זה מספר ראשוני" — recall NaN, rank –, 1 items; top: - 2026-06-25 · kesef-work · result — שיעור ההמרה של Kesef Split בבטא: 18% מהמשתמשים פיצלו חשבון בשבוע הראשון.
