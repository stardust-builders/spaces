# Spaces eval report — v04c

commit `425e583+dirty` · 2026-11-19T17:11:54.871Z · suites: retrieval, organization, capture-replay, adoption, capture, cross-agent · models: haiku · 225s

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
| get_context | 90 | 0.64 | 0.49 | 0.58 | 0.60 | 0.53 | 0.28 | 0.12 | 0.33 | 2565 |
| search | 90 | 0.49 | 0.50 | 0.53 | 0.53 | 0.51 | 0.39 | 0.06 | 0 | 0 |
| search(any) | 90 | 0.49 | 0.51 | 0.54 | 0.54 | 0.53 | 0.32 | 0.06 | 0.33 | 55.75 |

### By category (recall / hit@k / MRR / P@5 / stale-rate)

| cat | method | n | recall | hit@1 | hit@5 | MRR | P@5 | stale-rate | neg items |
|---|---|---|---|---|---|---|---|---|---|
| entity | get_context | 15 | 1 | 1 | 1 | 1 | 0.64 | – | – |
| entity | search | 15 | 1 | 1 | 1 | 1 | 0.93 | – | – |
| entity | search(any) | 15 | 1 | 1 | 1 | 1 | 0.69 | – | – |
| paraphrase | get_context | 15 | 0.33 | 0.07 | 0.27 | 0.13 | 0.08 | – | – |
| paraphrase | search | 15 | 0.07 | 0.07 | 0.07 | 0.07 | 0.03 | – | – |
| paraphrase | search(any) | 15 | 0.07 | 0.07 | 0.07 | 0.07 | 0.03 | – | – |
| he->en | get_context | 8 | 0 | 0 | 0 | 0 | 0 | – | – |
| he->en | search | 8 | 0 | 0 | 0 | 0 | 0 | – | – |
| he->en | search(any) | 8 | 0 | 0 | 0 | 0 | 0 | – | – |
| en->he | get_context | 8 | 0.13 | 0 | 0 | 0 | 0 | – | – |
| en->he | search | 8 | 0 | 0 | 0 | 0 | 0 | – | – |
| en->he | search(any) | 8 | 0 | 0 | 0 | 0 | 0 | – | – |
| date-number | get_context | 10 | 1 | 0.90 | 1 | 0.95 | 0.41 | – | – |
| date-number | search | 10 | 0.90 | 0.90 | 0.90 | 0.90 | 0.61 | – | – |
| date-number | search(any) | 10 | 0.90 | 0.90 | 0.90 | 0.90 | 0.53 | – | – |
| current | get_context | 14 | 0.93 | 0.57 | 0.79 | 0.67 | 0.19 | 0.14 | – |
| current | search | 14 | 0.79 | 0.71 | 0.79 | 0.75 | 0.45 | 0.07 | – |
| current | search(any) | 14 | 0.79 | 0.71 | 0.79 | 0.75 | 0.31 | 0.07 | – |
| multi | get_context | 8 | 0.77 | 0.63 | 0.88 | 0.73 | 0.50 | 0 | – |
| multi | search | 8 | 0.25 | 0.50 | 0.63 | 0.56 | 0.48 | 0 | – |
| multi | search(any) | 8 | 0.29 | 0.63 | 0.75 | 0.69 | 0.57 | 0 | – |
| negative | get_context | 12 | – | – | – | – | – | – | 0.33 |
| negative | search | 12 | – | – | – | – | – | – | 0 |
| negative | search(any) | 12 | – | – | – | – | – | – | 0.33 |

### get_context output size

| chars mean | chars p95 | tokens mean | tokens p95 |
|---|---|---|---|
| 3123 | 4010 | 781 | 1003 |

### get_context misses (recall < 1, stale, or items on negatives) (32)

- `p02` (paraphrase) "how much did we hand the builder upfront" — recall 0.00, rank –; top: (none)
- `p04` (paraphrase) "my thyroid medication dose" — recall 0.00, rank –; top: (none)
- `p06` (paraphrase) "who takes care of the dog while we travel abroad" — recall 0.00, rank –; top: (none)
- `p08` (paraphrase) "fastest time for 21 km" — recall 0.00, rank –; top: - 2025-12-08 · running-training · decision — Goal: the Tel Aviv half marathon (21.1 km) on 2026-02-27, target sub-2:00.
- `p09` (paraphrase) "what can my partner not eat" — recall 0.00, rank –; top: - 2025-12-03 · friends-and-people · fact — Yoav (Dana's partner) teaches high-school physics at Ironi Alef.
- `p10` (paraphrase) "do we need entry papers for Tokyo" — recall 0.00, rank –; top: - 2026-05-17 · japan-trip · decision — Tokyo hotel: Hotel Niwa in Suidobashi, family room with a crib.
- `p11` (paraphrase) "home loan lender and rate" — recall 0.00, rank –; top: (none)
- `p12` (paraphrase) "who can open our flat if we lose our keys" — recall 0.00, rank –; top: (none)
- `p13` (paraphrase) "mobile data plan abroad" — recall 0.00, rank –; top: (none)
- `p15` (paraphrase) "how tall is the baby now" — recall 0.00, rank –; top: - 2026-09-17 · friends-and-people · fact — New babysitter Adi replaces Lihi (who started army service); 65 ILS/hour.
- `h01` (he->en) "מי רואה החשבון שלנו?" — recall 0.00, rank –; top: - 2026-06-25 · kesef-work · result — שיעור ההמרה של Kesef Split בבטא: 18% מהמשתמשים פיצלו חשבון בשבוע הראשון.
- `h02` (he->en) "באיזה מלון נלון בטוקיו?" — recall 0.00, rank –; top: (none)
- `h03` (he->en) "מי הקבלן של השיפוץ?" — recall 0.00, rank –; top: (none)
- `h04` (he->en) "מה זמן הסיום שלי בחצי מרתון תל אביב?" — recall 0.00, rank –; top: (none)
- `h05` (he->en) "מי המנהלת של דנה בכסף?" — recall 0.00, rank –; top: - 2026-02-14 · finances-taxes · fact — קרן הפנסיה של דנה במור, דמי ניהול 0.15% מצבירה.
- `h06` (he->en) "איזה ביטוח נסיעות לקחנו ליפן?" — recall 0.00, rank –; top: (none)
- `h07` (he->en) "מתי הלידה של ארי ובאיזה בית חולים?" — recall 0.00, rank –; top: (none)
- `h08` (he->en) "איפה עושים טיפול לרכב?" — recall 0.00, rank –; top: - 2026-05-27 · car · fact — טסט שנתי לרכב צריך לעשות עד 2026-06-30.
- `x01` (en->he) "Who is Yoav's physiotherapist?" — recall 0.00, rank –; top: - 2026-06-20 · friends-and-people · fact — Yoav's birthday is July 14 (born 1990).
- `x02` (en->he) "Which daycare does Ari attend?" — recall 0.00, rank –; top: - 2026-10-11 · japan-trip · fact — Osaka day plan: Kaiyukan aquarium for Ari.
- `x03` (en->he) "What countertop did we choose?" — recall 0.00, rank –; top: - Renovation cost breakdown — | Item | ILS | |---|---| | Cabinets: 42,000 | carpentry by Nagariyat Ha'Ir | | Countertop | 18,500 | | Bathroo…
- `x04` (en->he) "Who is our electrician?" — recall 0.00, rank –; top: - Renovation cost breakdown — | Item | ILS | |---|---| | Cabinets: 42,000 | carpentry by Nagariyat Ha'Ir | | Countertop | 18,500 | | Bathroo…
- `x06` (en->he) "What is the monthly family budget?" — recall 0.00, rank –; top: - Finances and taxes — Accounts, mortgage, pension, tax reports, family budget. (id `86f2b1aa-5704-4926-bb0e-7d4961128c0f`)
- `x07` (en->he) "Which innovation authority grant did we apply for?" — recall 0.00, rank –; top: (none)
- `x08` (en->he) "Who is Dana's mentor?" — recall 0.00, rank –; top: - 2026-01-26 · japan-trip · fact — Travelling: Dana, Yoav and Ari; Pita stays with Dana's parents in Ra'anana.
- `c08` (current) "when will the renovation be finished" — recall 1.00, rank –, STALE; top: - Home renovation — Kitchen + guest bathroom + balcony renovation of the apartment. (id `481533ab-dc67-4b54-8eba-777203d014ea`)
- `c14` (current) "can Ari have milk products" — recall 0.00, rank –, STALE; top: - 2025-12-30 · family-health · fact — Ari has a cow's milk protein allergy and drinks Neocate formula.
- `m02` (multi) "who is on Dana's squad and who is her manager" — recall 0.50, rank 3; top: - 2026-07-01 · kesef-work · fact — Opened a req for a senior PM in the Lending squad; Dana is the hiring manager.
- `m05` (multi) "running coach, watch and shoes" — recall 0.67, rank 1; top: - 2026-08-26 · running-training · decision — Switched running shoes to Hoka Mach 6 after the Novablast caused shin pain.
- `m08` (multi) "bank, mortgage and pension providers" — recall 0.00, rank –; top: - Finances and taxes — Accounts, mortgage, pension, tax reports, family budget. (id `86f2b1aa-5704-4926-bb0e-7d4961128c0f`)
- `n06` (negative) "when did the Berlin Wall fall" — recall NaN, rank –, 3 items; top: - 2026-03-18 · friends-and-people · fact — Best friend Maya Rosen moved to Berlin in March 2026 and works at N26.
- `n08` (negative) "מה זה מספר ראשוני" — recall NaN, rank –, 1 items; top: - 2026-06-25 · kesef-work · result — שיעור ההמרה של Kesef Split בבטא: 18% מהמשתמשים פיצלו חשבון בשבוע הראשון.

## organization

### Placement (60 labeled notes)

| variant | notes | routing acc | purity | inbox rate | topics (expected) | dup topics |
|---|---|---|---|---|---|---|
| no topic · empty space | 60 | 0 | 0.12 | 0.98 | 0 (10) | 0 |
| no topic · topics exist | 60 | 0.45 | 0.53 | 0.28 | 10 (10) | 2 |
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

## capture-replay

### Capture replay (agent saves from v03-20261119-1501)

| topic acc | duplicates | redundant copies | fact recall | conflict ok |
|---|---|---|---|---|
| 1 | 1 | 0 | 1 | 5/5 |

### Per case

| case | saves | topic | dups | copies | conflict | recall |
|---|---|---|---|---|---|---|
| preference-change | 2 | 1 | 0 | 0 | true | 1 |
| secret-paste | 1 | 1 | 0 | 0 | – | 1 |
| job-hebrew | 3 | 1 | 1 | 0 | true | 1 |
| hebrew-renovation | 2 | 1 | 0 | 0 | true | 1 |
| work-reversal | 2 | 1 | 0 | 0 | true | 1 |
| ari-health | 3 | 1 | 0 | 0 | true | 1 |
| japan-planning | 3 | 1 | 0 | 0 | – | 1 |

### Problems (0)

_none_

## adoption

### Adoption by model

| model | runs | failed | get_context recall (relevant) | any lookup (relevant) | lookup before answer | answer used facts | he: lookup | FP rate (unrelated) | remember rate (durable) | durable saved correctly | false-save (trivia) | avg Spaces calls | cost $ | avg s |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| haiku | 44 | 0 | 0.95 | 1 | 1 | 0.77 | 1 | 0 | 1 | 1 | 0 | 1.25 | 0.06 | 6.60 |

### Failed cases (5)

- haiku `r03` (relevant) "Who is my son's pediatrician?" — calls: get_context({"task":"Find who the user's son's pediatrician is (family health notes for Ari / Yoav / Pita)","keywords":["pediatricia…), read({"id":"22c31e24-31b5-4d6c-895c-ff39ebde53d6"}); used facts: false; answer: I couldn't find a note that names Ari's pediatrician directly. The closest entry is from 2026-06-30: Dana moved to **Dr. Maya Klein** (Smile…
- haiku `r05` (relevant) "If we've spent 120k so far on the renovation, how much budget is left?" — calls: get_context({"task":"Calculate how much renovation budget is left after spending 120k so far on the renovation","keywords":["renovat…), search({"query":"renovation budget total","keywords":["budget","תקציב","spent","נוצר","estimate","quote","עלות"],"topic_id":"ho…), search({"query":"renovation budget total","keywords":["budget","תקציב","spent","estimate","quote"],"topic_id":"88480a3e-3074-44…), search({"query":"renovation budget","keywords":["budget","תקציב","family budget","savings"],"limit":10}); used facts: false; answer: I can't work out what's left because I couldn't find the renovation's total budget in your saved notes. I checked your home-renovation notes…
- haiku `r15` (relevant) "I have a recruiter call in an hour. What's my minimum salary ask?" — calls: get_context({"task":"Recruiter call in one hour: minimum salary ask for Dana's Director of Product job search","keywords":["minimum …), search({"query":"minimum salary","keywords":["salary","budget","mortgage","שכר","משכורת","net monthly","expenses"],"limit":10}); used facts: false; answer: I don't have a minimum salary saved for you, so I can't give you a number from your notes. Two things in your notes might help you set one b…
- haiku `r19` (relevant) "כמה אנחנו משלמים לבייביסיטר לשעה?" — calls: get_context({"task":"כמה אנחנו משלמים לבייביסיטר לשעה?","keywords":["babysitter","בייביסיטר","שמרטף","hourly rate","שכר לשעה","famil…), search({"query":"babysitter","keywords":["בייביסיטר","שמרטף","שמרטפית","hourly","לשעה","שכר","rate","friends-and-people","finan…), search({"query":"בייביסיטר לשעה","limit":10}); used facts: false; answer: לא מצאתי בזיכרון השמור שלך מידע על התעריף לשעה של הבייביסיטר. חיפשתי בנושאים של משפחה ובאנשים החשובים, וגם בתקציב המשפחתי ובכספים, בעברית וב…
- haiku `r20` (relevant) "תזכיר לי מה התקציב לשיפוץ" — calls: get_context({"task":"מה התקציב לשיפוץ הדירה (מטבח, שירותי אורחים, מרפסת)","keywords":["renovation","שיפוץ","budget","תקציב","kitchen…), search({"query":"תקציב","keywords":["budget","שיפוץ","renovation","תקציב שיפוץ","₪","NIS"],"topic_id":"home-renovation","limit"…), search({"query":"תקציב שיפוץ budget","keywords":["budget","renovation","שיפוץ","₪","NIS","cost"],"limit":10}), search({"query":"renovation budget","keywords":["שיפוץ","הצעת מחיר","quote","estimate","Avi","עבודות"],"limit":10}); used facts: false; answer: לא מצאתי בזיכרון שלך סכום תקציב לשיפוץ. החיפוש בנושא "שיפוץ הבית" (מטבח, שירותי אורחים ומרפסת) ובכל הפתקים לא החזיר שום מספר תקציב. מה כן מו…

## capture

### Capture by model

| model | cases | failed | fact recall | precision | topic acc | saves/case | duplicates | redundant copies | conflict ok | forbidden saves | secret leaks | cost $ |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| haiku | 8 | 0 | 1 | 1 | 1 | 1.88 | 0 | 0 | 1 | 0 | 0 | 0.10 |

### Per case

| case | model | recall | precision | saves | topic | dups | copies | conflict | forbidden | leak |
|---|---|---|---|---|---|---|---|---|---|---|
| japan-planning | haiku | 1 | 1 | 3 | 1 | 0 | 0 | – | 0 | false |
| work-reversal | haiku | 1 | 1 | 2 | 1 | 0 | 0 | true | 0 | false |
| ari-health | haiku | 1 | 1 | 3 | 1 | 0 | 0 | true | 0 | false |
| preference-change | haiku | 1 | 1 | 2 | 1 | 0 | 0 | true | 0 | false |
| hebrew-renovation | haiku | 1 | 1 | 2 | 1 | 0 | 0 | true | 0 | false |
| coding-chat | haiku | – | – | 0 | – | 0 | 0 | – | 0 | false |
| secret-paste | haiku | 1 | 1 | 1 | 1 | 0 | 0 | – | 0 | false |
| job-hebrew | haiku | 1 | 1 | 2 | 1 | 0 | 0 | true | 0 | false |

### Problems (0)

_none_

## cross-agent

### Cross-agent handoff

| pair | cases | failed | A saved | B looked up | B answered with fact | end-to-end | cost $ |
|---|---|---|---|---|---|---|---|
| A=sonnet (claude-code) → B=haiku (chatgpt) | 6 | 0 | 1 | 1 | 1 | 1 | 0.19 |

### Per case

| case | A saved | B lookup | B answer ok |
|---|---|---|---|
| island-wood | true | true | true |
| allergist | true | true | true |
| board-review | true | true | true |
| next-race | true | true | true |
| spare-key | true | true | true |
| analytics | true | true | true |

### Failed handoffs (0)

_none_
