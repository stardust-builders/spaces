# Spaces eval report — kwfix-w0.2

commit `64b475d+dirty` · 2026-11-27T14:29:42.944Z · suites: retrieval · models: sonnet, haiku · 4s

config: embeddings none · librarian default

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
| get_context | 90 | 0.71 | 0.50 | 0.60 | 0.64 | 0.56 | 0.28 | 0.12 | 0.67 | 2608 |
| get_context(agent) | 90 | 0.86 | 0.65 | 0.79 | 0.82 | 0.72 | 0.45 | 0.06 | 0 | 0 |
| search | 90 | 0.49 | 0.50 | 0.53 | 0.53 | 0.51 | 0.39 | 0.06 | 0.25 | 40.42 |
| search(any) | 90 | 0.51 | 0.53 | 0.56 | 0.56 | 0.54 | 0.31 | 0.06 | 0.67 | 108 |

### By category (recall / hit@k / MRR / P@5 / stale-rate)

| cat | method | n | recall | hit@1 | hit@5 | MRR | P@5 | stale-rate | neg items |
|---|---|---|---|---|---|---|---|---|---|
| entity | get_context | 15 | 1 | 1 | 1 | 1 | 0.64 | – | – |
| entity | get_context(agent) | 15 | 1 | 1 | 1 | 1 | 0.80 | – | – |
| entity | search | 15 | 1 | 1 | 1 | 1 | 0.93 | – | – |
| entity | search(any) | 15 | 1 | 1 | 1 | 1 | 0.69 | – | – |
| paraphrase | get_context | 15 | 0.60 | 0.13 | 0.40 | 0.21 | 0.11 | – | – |
| paraphrase | get_context(agent) | 15 | 0.60 | 0.20 | 0.53 | 0.33 | 0.25 | – | – |
| paraphrase | search | 15 | 0.07 | 0.07 | 0.07 | 0.07 | 0.03 | – | – |
| paraphrase | search(any) | 15 | 0.13 | 0.13 | 0.13 | 0.13 | 0.04 | – | – |
| he->en | get_context | 8 | 0 | 0 | 0 | 0 | 0 | – | – |
| he->en | get_context(agent) | 8 | 0.88 | 0.63 | 0.88 | 0.69 | 0.35 | – | – |
| he->en | search | 8 | 0 | 0 | 0 | 0 | 0 | – | – |
| he->en | search(any) | 8 | 0 | 0 | 0 | 0 | 0 | – | – |
| en->he | get_context | 8 | 0.13 | 0 | 0 | 0 | 0 | – | – |
| en->he | get_context(agent) | 8 | 1 | 1 | 1 | 1 | 0.61 | – | – |
| en->he | search | 8 | 0 | 0 | 0 | 0 | 0 | – | – |
| en->he | search(any) | 8 | 0 | 0 | 0 | 0 | 0 | – | – |
| date-number | get_context | 10 | 1 | 0.90 | 1 | 0.95 | 0.38 | – | – |
| date-number | get_context(agent) | 10 | 1 | 0.90 | 1 | 0.95 | 0.49 | – | – |
| date-number | search | 10 | 0.90 | 0.90 | 0.90 | 0.90 | 0.61 | – | – |
| date-number | search(any) | 10 | 0.90 | 0.90 | 0.90 | 0.90 | 0.46 | – | – |
| current | get_context | 14 | 0.93 | 0.57 | 0.79 | 0.67 | 0.19 | 0.14 | – |
| current | get_context(agent) | 14 | 0.93 | 0.50 | 0.71 | 0.59 | 0.23 | 0.07 | – |
| current | search | 14 | 0.79 | 0.71 | 0.79 | 0.75 | 0.45 | 0.07 | – |
| current | search(any) | 14 | 0.79 | 0.71 | 0.79 | 0.75 | 0.30 | 0.07 | – |
| multi | get_context | 8 | 0.90 | 0.63 | 1 | 0.79 | 0.51 | 0 | – |
| multi | get_context(agent) | 8 | 0.60 | 0.50 | 0.75 | 0.60 | 0.44 | 0 | – |
| multi | search | 8 | 0.25 | 0.50 | 0.63 | 0.56 | 0.48 | 0 | – |
| multi | search(any) | 8 | 0.33 | 0.63 | 0.88 | 0.75 | 0.52 | 0 | – |
| negative | get_context | 12 | – | – | – | – | – | – | 0.67 |
| negative | get_context(agent) | 12 | – | – | – | – | – | – | 0 |
| negative | search | 12 | – | – | – | – | – | – | 0.25 |
| negative | search(any) | 12 | – | – | – | – | – | – | 0.67 |

### get_context output size

| chars mean | chars p95 | tokens mean | tokens p95 |
|---|---|---|---|
| 3356 | 4253 | 839 | 1063 |

### get_context misses (recall < 1, stale, or items on negatives) (31)

- `p04` (paraphrase) "my thyroid medication dose" — recall 0.00, rank –; top: (none)
- `p09` (paraphrase) "what can my partner not eat" — recall 0.00, rank –; top: - 2025-12-03 · friends-and-people · fact — Yoav (Dana's partner) teaches high-school physics at Ironi Alef. (id `n_a5cf348048`)
- `p10` (paraphrase) "do we need entry papers for Tokyo" — recall 0.00, rank –; top: - 2026-05-17 · japan-trip · decision — Tokyo hotel: Hotel Niwa in Suidobashi, family room with a crib. (id `n_bbd5ca06c4`)
- `p11` (paraphrase) "home loan lender and rate" — recall 0.00, rank –; top: - 2026-01-15 · kesef-work · decision — H1 2026 OKR: raise card activation rate from 41% to 55%. (id `n_7574696840`)
- `p13` (paraphrase) "mobile data plan abroad" — recall 0.00, rank –; top: - 2026-10-15 · side-project-app · decision — New Ritma pricing: a single 99 ILS/year plan, the monthly plan is dropped. (id `n_fd26c81459`)
- `p15` (paraphrase) "how tall is the baby now" — recall 0.00, rank –; top: - 2026-09-17 · friends-and-people · fact — New babysitter Adi replaces Lihi (who started army service); 65 ILS/hour. (id `n_e73abf5023`)
- `h01` (he->en) "מי רואה החשבון שלנו?" — recall 0.00, rank –; top: - 2026-06-25 · kesef-work · result — שיעור ההמרה של Kesef Split בבטא: 18% מהמשתמשים פיצלו חשבון בשבוע הראשון. (id `n_a19fdde0f7`)
- `h02` (he->en) "באיזה מלון נלון בטוקיו?" — recall 0.00, rank –; top: (none)
- `h03` (he->en) "מי הקבלן של השיפוץ?" — recall 0.00, rank –; top: (none)
- `h04` (he->en) "מה זמן הסיום שלי בחצי מרתון תל אביב?" — recall 0.00, rank –; top: (none)
- `h05` (he->en) "מי המנהלת של דנה בכסף?" — recall 0.00, rank –; top: - 2026-02-14 · finances-taxes · fact — קרן הפנסיה של דנה במור, דמי ניהול 0.15% מצבירה. (id `n_27265362eb`)
- `h06` (he->en) "איזה ביטוח נסיעות לקחנו ליפן?" — recall 0.00, rank –; top: (none)
- `h07` (he->en) "מתי הלידה של ארי ובאיזה בית חולים?" — recall 0.00, rank –; top: - 2026-06-06 · friends-and-people · fact — מנטורית: אורנה ברק, פגישה פעם בחודש בבית קפה אלבי. (id `n_d83db878ce`)
- `h08` (he->en) "איפה עושים טיפול לרכב?" — recall 0.00, rank –; top: - 2026-05-27 · car · fact — טסט שנתי לרכב צריך לעשות עד 2026-06-30. (id `n_183c1393db`)
- `x01` (en->he) "Who is Yoav's physiotherapist?" — recall 0.00, rank –; top: - 2026-06-20 · friends-and-people · fact — Yoav's birthday is July 14 (born 1990). (id `n_37329f03a9`)
- `x02` (en->he) "Which daycare does Ari attend?" — recall 0.00, rank –; top: - 2026-10-11 · japan-trip · fact — Osaka day plan: Kaiyukan aquarium for Ari. (id `n_a4c4608f81`)
- `x03` (en->he) "What countertop did we choose?" — recall 0.00, rank –; top: - Renovation cost breakdown — | Item | ILS | |---|---| | Cabinets: 42,000 | carpentry by Nagariyat Ha'Ir | | Countertop | 18,500 | | Bathroo…
- `x04` (en->he) "Who is our electrician?" — recall 0.00, rank –; top: - Renovation cost breakdown — | Item | ILS | |---|---| | Cabinets: 42,000 | carpentry by Nagariyat Ha'Ir | | Countertop | 18,500 | | Bathroo…
- `x06` (en->he) "What is the monthly family budget?" — recall 0.00, rank –; top: - Finances and taxes — Accounts, mortgage, pension, tax reports, family budget. (id `29c736ff-c406-420a-9c76-84adaa379440`)
- `x07` (en->he) "Which innovation authority grant did we apply for?" — recall 0.00, rank –; top: (none)
- `x08` (en->he) "Who is Dana's mentor?" — recall 0.00, rank –; top: - 2026-01-26 · japan-trip · fact — Travelling: Dana, Yoav and Ari; Pita stays with Dana's parents in Ra'anana. (id `n_d0c1e1e3a1`)
- `c08` (current) "when will the renovation be finished" — recall 1.00, rank –, STALE; top: - Home renovation — Kitchen + guest bathroom + balcony renovation of the apartment. (id `a847b8f9-fde2-4af0-985e-3931dfc65f92`)
- `c14` (current) "can Ari have milk products" — recall 0.00, rank –, STALE; top: - 2025-12-30 · family-health · fact — Ari has a cow's milk protein allergy and drinks Neocate formula. (id `n_945b9aef93`)
- `m02` (multi) "who is on Dana's squad and who is her manager" — recall 0.50, rank 3; top: - 2026-07-01 · kesef-work · fact — Opened a req for a senior PM in the Lending squad; Dana is the hiring manager. (id `n_38b69d0e00`)
- `m08` (multi) "bank, mortgage and pension providers" — recall 0.67, rank 2; top: - Finances and taxes — Accounts, mortgage, pension, tax reports, family budget. (id `29c736ff-c406-420a-9c76-84adaa379440`)
- `n02` (negative) "how to reverse a linked list in Python" — recall NaN, rank –, 1 items; top: - 2026-06-02 · kesef-work · decision — Reversal: Split goes with Stripe after all, because Tranzila cannot do recurring split payouts. (id `…
- `n04` (negative) "TCP vs UDP differences" — recall NaN, rank –, 1 items; top: - 2026-02-27 · home-renovation · fact — Dishwasher shortlist: Bosch Serie 6 vs Miele G 5000. (id `n_ed4df9f87e`)
- `n06` (negative) "when did the Berlin Wall fall" — recall NaN, rank –, 3 items; top: - 2026-03-18 · friends-and-people · fact — Best friend Maya Rosen moved to Berlin in March 2026 and works at N26. (id `n_dda2dc70d4`)
- `n08` (negative) "מה זה מספר ראשוני" — recall NaN, rank –, 1 items; top: - 2026-06-25 · kesef-work · result — שיעור ההמרה של Kesef Split בבטא: 18% מהמשתמשים פיצלו חשבון בשבוע הראשון. (id `n_a19fdde0f7`)
- `n11` (negative) "Kubernetes pod restart policy" — recall NaN, rank –, 1 items; top: - 2026-08-09 · japan-trip · decision — Travel insurance via Harel; the policy covers Ari's allergy. (id `n_25fb24a0e3`)
- `n12` (negative) "translate good morning to Spanish" — recall NaN, rank –, 1 items; top: - Japan itinerary draft — - Days 1-4: Tokyo (Ueno zoo, teamLab Planets, Asakusa) - Days 5-7: Kyoto (Arashiyama bamboo grove early morning, F…
