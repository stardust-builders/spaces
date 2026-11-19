# Spaces eval report — baseline

commit `30574f7+dirty` · 2026-11-19T07:10:22.298Z · suites: retrieval, organization, adoption, capture, cross-agent · models: sonnet, haiku · 601s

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
| get_context | 90 | 0.33 | 0.27 | 0.33 | 0.33 | 0.30 | 0.20 | 0.35 | 0.42 | 2406 |
| search | 90 | 0.24 | 0.24 | 0.24 | 0.24 | 0.24 | 0.24 | 0.18 | 0 | 0 |
| search(any) | 90 | 0.32 | 0.27 | 0.31 | 0.33 | 0.29 | 0.20 | 0.41 | 0.58 | 143 |

### By category (recall / hit@k / MRR / P@5 / stale-rate)

| cat | method | n | recall | hit@1 | hit@5 | MRR | P@5 | stale-rate | neg items |
|---|---|---|---|---|---|---|---|---|---|
| entity | get_context | 15 | 1 | 1 | 1 | 1 | 0.78 | – | – |
| entity | search | 15 | 1 | 1 | 1 | 1 | 0.97 | – | – |
| entity | search(any) | 15 | 1 | 1 | 1 | 1 | 0.78 | – | – |
| paraphrase | get_context | 15 | 0.27 | 0.07 | 0.20 | 0.11 | 0.06 | – | – |
| paraphrase | search | 15 | 0 | 0 | 0 | 0 | 0 | – | – |
| paraphrase | search(any) | 15 | 0.20 | 0.07 | 0.20 | 0.10 | 0.06 | – | – |
| he->en | get_context | 8 | 0 | 0 | 0 | 0 | 0 | – | – |
| he->en | search | 8 | 0 | 0 | 0 | 0 | 0 | – | – |
| he->en | search(any) | 8 | 0 | 0 | 0 | 0 | 0 | – | – |
| en->he | get_context | 8 | 0 | 0 | 0 | 0 | 0 | – | – |
| en->he | search | 8 | 0 | 0 | 0 | 0 | 0 | – | – |
| en->he | search(any) | 8 | 0 | 0 | 0 | 0 | 0 | – | – |
| date-number | get_context | 10 | 0.60 | 0.40 | 0.60 | 0.50 | 0.24 | – | – |
| date-number | search | 10 | 0.40 | 0.40 | 0.40 | 0.40 | 0.40 | – | – |
| date-number | search(any) | 10 | 0.60 | 0.40 | 0.60 | 0.50 | 0.21 | – | – |
| current | get_context | 14 | 0 | 0 | 0 | 0 | 0 | 0.43 | – |
| current | search | 14 | 0 | 0 | 0 | 0 | 0 | 0.21 | – |
| current | search(any) | 14 | 0 | 0 | 0 | 0 | 0 | 0.50 | – |
| multi | get_context | 8 | 0.10 | 0.13 | 0.25 | 0.19 | 0.07 | 0 | – |
| multi | search | 8 | 0 | 0 | 0 | 0 | 0 | 0 | – |
| multi | search(any) | 8 | 0.10 | 0.13 | 0.25 | 0.19 | 0.07 | 0 | – |
| negative | get_context | 12 | – | – | – | – | – | – | 0.42 |
| negative | search | 12 | – | – | – | – | – | – | 0 |
| negative | search(any) | 12 | – | – | – | – | – | – | 0.58 |

### get_context output size

| chars mean | chars p95 | tokens mean | tokens p95 |
|---|---|---|---|
| 2842 | 3591 | 710 | 898 |

### get_context misses (recall < 1, stale, or items on negatives) (57)

- `p01` (paraphrase) "who builds the habit app with me at night" — recall 0.00, rank –; top: - **Log** (/topics/side-project-app/log, id `0fccd627-b8a9-4e00-814a-5aaa76dae4a0`): # Side project app — log - 2025-12-22 · confirmed · fac…
- `p02` (paraphrase) "how much did we hand the builder upfront" — recall 0.00, rank –; top: (none)
- `p04` (paraphrase) "my thyroid medication dose" — recall 0.00, rank –; top: (none)
- `p07` (paraphrase) "competitors to our bill splitting feature" — recall 0.00, rank –; top: - **Log** (/topics/kesef-work/log, id `a7abc0d6-8260-415e-ae72-c72dd91b89d2`): …ct — Dana is Product Lead for Payments at Kesef and reports …
- `p08` (paraphrase) "fastest time for 21 km" — recall 0.00, rank –; top: - **Profile** (/profile, id `5eb336e3-2a35-4193-b3f9-e965190d32b3`): …tros. - 2026-02-02 · confirmed · preference — No meetings before 10:00…
- `p09` (paraphrase) "what can my partner not eat" — recall 0.00, rank –; top: - **Log** (/topics/friends-and-people/log, id `f6a5a7d5-f344-4958-9c62-7daff196e819`): …people — log - 2025-12-03 · confirmed · fact — Yoav …
- `p10` (paraphrase) "do we need entry papers for Tokyo" — recall 0.00, rank –; top: - **Log** (/topics/japan-trip/log, id `c3f74445-a906-4e2d-bb0b-f1cf3ffb2665`): …og - 2026-01-25 · confirmed · decision — Japan trip planned …
- `p11` (paraphrase) "home loan lender and rate" — recall 0.00, rank –; top: - **Home renovation** (/topics/home-renovation/overview, id `195a7618-0016-4f88-af08-eeb1235fee3f`): # Home renovation Kitchen + guest bathr…
- `p12` (paraphrase) "who can open our flat if we lose our keys" — recall 0.00, rank –; top: - **Kesef work** (/topics/kesef-work/overview, id `a6067649-e51f-4306-8e00-50603f8084d0`): …f: squad, launches, OKRs, stakeholders. ## Curre…
- `p13` (paraphrase) "mobile data plan abroad" — recall 0.00, rank –; top: - **Training plan Jerusalem half** (/topics/running-training/artifacts/training, id `e36d4d34-d4bd-422a-8828-cc2aa696f6ec`): # Training plan…
- `p15` (paraphrase) "how tall is the baby now" — recall 0.00, rank –; top: (none)
- `h01` (he->en) "מי רואה החשבון שלנו?" — recall 0.00, rank –; top: (none)
- `h02` (he->en) "באיזה מלון נלון בטוקיו?" — recall 0.00, rank –; top: (none)
- `h03` (he->en) "מי הקבלן של השיפוץ?" — recall 0.00, rank –; top: (none)
- `h04` (he->en) "מה זמן הסיום שלי בחצי מרתון תל אביב?" — recall 0.00, rank –; top: (none)
- `h05` (he->en) "מי המנהלת של דנה בכסף?" — recall 0.00, rank –; top: - **Log** (/topics/finances-taxes/log, id `0888383f-8ced-497e-b46c-74fd9cfe932a`): …on 2026-02-01. - 2026-02-14 · confirmed · fact — קרן הפנ…
- `h06` (he->en) "איזה ביטוח נסיעות לקחנו ליפן?" — recall 0.00, rank –; top: (none)
- `h07` (he->en) "מתי הלידה של ארי ובאיזה בית חולים?" — recall 0.00, rank –; top: - **Log** (/topics/family-health/log, id `7a74aa3e-9483-4365-b89f-f1723a4d8245`): …daily for hypothyroidism. - 2026-04-19 · confirmed · fact…
- `h08` (he->en) "איפה עושים טיפול לרכב?" — recall 0.00, rank –; top: - **Log** (/topics/car/log, id `1721ae71-16f5-4177-ba77-5ffb0780bef6`): # Car — log - 2025-12-16 · confirmed · fact — Car: a white 2021 Kia …
- `x01` (en->he) "Who is Yoav's physiotherapist?" — recall 0.00, rank –; top: - **Family health** (/topics/family-health/overview, id `967d8d75-0892-4aa8-b78d-168ff1128702`): # Family health Doctors, allergies, vaccine…
- `x02` (en->he) "Which daycare does Ari attend?" — recall 0.00, rank –; top: - **Profile** (/profile, id `5eb336e3-2a35-4193-b3f9-e965190d32b3`): …ana prefers an aisle seat on flights so she can get up with Ari. - 202…
- `x03` (en->he) "What countertop did we choose?" — recall 0.00, rank –; top: - **Renovation cost breakdown** (/topics/home-renovation/artifacts/reno-budget, id `ee9a1419-72ee-4b05-9ab0-5843e08aa4b4`): …|---| | Cabinet…
- `x04` (en->he) "Who is our electrician?" — recall 0.00, rank –; top: (none)
- `x05` (en->he) "When is the board presentation about Split?" — recall 0.00, rank –; top: - **Kesef Split PRD summary** (/topics/kesef-work/artifacts/prd, id `35eff868-aaab-4c3c-ad53-c9e35eef170b`): # Kesef Split PRD summary Probl…
- `x06` (en->he) "What is the monthly family budget?" — recall 0.00, rank –; top: - **Family health** (/topics/family-health/overview, id `967d8d75-0892-4aa8-b78d-168ff1128702`): # Family health Doctors, allergies, vaccine…
- `x07` (en->he) "Which innovation authority grant did we apply for?" — recall 0.00, rank –; top: - **Log** (/topics/kesef-work/log, id `a7abc0d6-8260-415e-ae72-c72dd91b89d2`): …Split rather than Stripe. - 2026-03-10 · confirmed · fact — …
- `x08` (en->he) "Who is Dana's mentor?" — recall 0.00, rank –; top: - **Kesef work** (/topics/kesef-work/overview, id `a6067649-e51f-4306-8e00-50603f8084d0`): # Kesef work Dana's job as Product Lead at Kesef:…
- `d02` (date-number) "tax refund amount for 2025" — recall 0.00, rank –; top: - **Log** (/topics/finances-taxes/log, id `0888383f-8ced-497e-b46c-74fd9cfe932a`): # Finances and taxes — log - 2025-12-12 · confirmed · fac…
- `d03` (date-number) "how many Kesef options do I have" — recall 0.00, rank –; top: - **Kesef work** (/topics/kesef-work/overview, id `a6067649-e51f-4306-8e00-50603f8084d0`): # Kesef work Dana's job as Product Lead at Kesef:…
- `d05` (date-number) "when is Ritma launching on the App Store" — recall 0.00, rank –; top: - **Log** (/topics/side-project-app/log, id `0fccd627-b8a9-4e00-814a-5aaa76dae4a0`): # Side project app — log - 2025-12-22 · confirmed · fac…
- `d10` (date-number) "Wix offer salary" — recall 0.00, rank –; top: (none)
- `c01` (current) "what seat does Dana prefer on flights" — recall 0.00, rank –, STALE; top: - **Profile** (/profile, id `5eb336e3-2a35-4193-b3f9-e965190d32b3`): # Profile ## Preferences ## Working style ## Constraints ## Remembered …
- `c02` (current) "who is Ari's pediatrician" — recall 0.00, rank –, STALE; top: - **Log** (/topics/family-health/log, id `7a74aa3e-9483-4365-b89f-f1723a4d8245`): …3-02 at Ichilov hospital. - 2025-12-09 · confirmed · fact…
- `c03` (current) "who is Dana's dentist" — recall 0.00, rank –; top: - **Log** (/topics/family-health/log, id `7a74aa3e-9483-4365-b89f-f1723a4d8245`): …pital. - 2025-12-09 · confirmed · fact — Ari's pediatrici…
- `c04` (current) "renovation budget" — recall 0.00, rank –; top: - **Home renovation** (/topics/home-renovation/overview, id `195a7618-0016-4f88-af08-eeb1235fee3f`): # Home renovation Kitchen + guest bathr…
- `c05` (current) "Japan trip dates" — recall 0.00, rank –, STALE; top: - **Japan trip** (/topics/japan-trip/overview, id `a6cc002d-6611-47a6-8489-0af065e5e94e`): # Japan trip Family trip to Japan: flights, hotel…
- `c06` (current) "Kesef Split launch date" — recall 0.00, rank –; top: - **Kesef Split PRD summary** (/topics/kesef-work/artifacts/prd, id `35eff868-aaab-4c3c-ad53-c9e35eef170b`): # Kesef Split PRD summary Probl…
- `c07` (current) "which payment processor does Split use" — recall 0.00, rank –; top: - **Kesef Split PRD summary** (/topics/kesef-work/artifacts/prd, id `35eff868-aaab-4c3c-ad53-c9e35eef170b`): # Kesef Split PRD summary Probl…
- `c08` (current) "when will the renovation be finished" — recall 0.00, rank –; top: - **Home renovation** (/topics/home-renovation/overview, id `195a7618-0016-4f88-af08-eeb1235fee3f`): # Home renovation Kitchen + guest bathr…
- `c09` (current) "current running shoes" — recall 0.00, rank –; top: - **Running training** (/topics/running-training/overview, id `a5337e8d-dad7-4e5e-a552-32ab1fa08410`): # Running training Races, training pl…
- `c10` (current) "babysitter hourly rate" — recall 0.00, rank –, STALE; top: - **Log** (/topics/friends-and-people/log, id `f6a5a7d5-f344-4958-9c62-7daff196e819`): …have gluten-free options. - 2026-02-09 · confirmed ·…
- `c11` (current) "minimum salary for the job search" — recall 0.00, rank –, STALE; top: - **Job search** (/topics/job-search/overview, id `cd3b9176-303c-4281-bd40-fd8b2dd838b0`): # Job search Quietly exploring Director of Produc…
- `c12` (current) "Ritma pricing plan" — recall 0.00, rank –, STALE; top: - **Training plan Jerusalem half** (/topics/running-training/artifacts/training, id `e36d4d34-d4bd-422a-8828-cc2aa696f6ec`): # Training plan…
- `c13` (current) "are we replacing the car" — recall 0.00, rank –; top: (none)
- `c14` (current) "can Ari have milk products" — recall 0.00, rank –; top: - **Log** (/topics/family-health/log, id `7a74aa3e-9483-4365-b89f-f1723a4d8245`): # Family health — log - 2025-12-02 · confirmed · fact — Ar…
- `m01` (multi) "Japan trip hotels in Tokyo and Kyoto" — recall 0.00, rank –; top: - **Japan trip** (/topics/japan-trip/overview, id `a6cc002d-6611-47a6-8489-0af065e5e94e`): # Japan trip Family trip to Japan: flights, hotel…
- `m02` (multi) "who is on Dana's squad and who is her manager" — recall 0.50, rank 1; top: - **Log** (/topics/kesef-work/log, id `a7abc0d6-8260-415e-ae72-c72dd91b89d2`): # Kesef work — log - 2025-12-05 · confirmed · fact — Dana is …
- `m03` (multi) "renovation contractor, deposit and budget" — recall 0.00, rank –; top: - **Renovation cost breakdown** (/topics/home-renovation/artifacts/reno-budget, id `ee9a1419-72ee-4b05-9ab0-5843e08aa4b4`): # Renovation cos…
- `m04` (multi) "Ari's doctors and vaccines" — recall 0.00, rank –; top: - **Family health** (/topics/family-health/overview, id `967d8d75-0892-4aa8-b78d-168ff1128702`): # Family health Doctors, allergies, vaccine…
- `m05` (multi) "running coach, watch and shoes" — recall 0.00, rank –; top: - **Running training** (/topics/running-training/overview, id `a5337e8d-dad7-4e5e-a552-32ab1fa08410`): # Running training Races, training pl…
- `m06` (multi) "job search interviews at Wix, monday.com and Lemonade" — recall 0.00, rank –; top: - **Job search** (/topics/job-search/overview, id `cd3b9176-303c-4281-bd40-fd8b2dd838b0`): # Job search Quietly exploring Director of Produc…
- `m07` (multi) "Ritma beta results: testers, retention, feedback" — recall 0.00, rank –; top: - **Log** (/topics/side-project-app/log, id `0fccd627-b8a9-4e00-814a-5aaa76dae4a0`): …confirmed · decision — Renamed the habit app from Tikk…
- `m08` (multi) "bank, mortgage and pension providers" — recall 0.33, rank 2; top: - **Finances and taxes** (/topics/finances-taxes/overview, id `33a1c393-14fc-485e-88e0-087985835207`): # Finances and taxes Accounts, mortga…
- `n05` (negative) "best chocolate chip cookie recipe" — recall NaN, rank –, 1 items; top: - **Log** (/topics/friends-and-people/log, id `f6a5a7d5-f344-4958-9c62-7daff196e819`): …ay and Thursday evenings. - 2026-03-18 · confirmed ·…
- `n06` (negative) "when did the Berlin Wall fall" — recall NaN, rank –, 2 items; top: - **Log** (/topics/friends-and-people/log, id `f6a5a7d5-f344-4958-9c62-7daff196e819`): …-03-18 · confirmed · fact — Best friend Maya Rosen m…
- `n11` (negative) "Kubernetes pod restart policy" — recall NaN, rank –, 1 items; top: - **Log** (/topics/japan-trip/log, id `c3f74445-a906-4e2d-bb0b-f1cf3ffb2665`): …09 · confirmed · decision — Travel insurance via Harel; the …
- `n12` (negative) "translate good morning to Spanish" — recall NaN, rank –, 1 items; top: - **Japan itinerary draft** (/topics/japan-trip/artifacts/itinerary, id `cefda0fc-dfe2-4785-9b63-3422e8083095`): # Japan itinerary draft - D…

## organization

### Placement (60 labeled notes)

| variant | notes | routing acc | purity | inbox rate | topics (expected) | dup topics |
|---|---|---|---|---|---|---|
| no topic · empty space | 60 | 0 | 0.12 | 0.98 | 0 (10) | 0 |
| no topic · topics exist | 60 | 0.37 | 0.47 | 0.47 | 10 (10) | 1 |
| agent slugs (3 variants/topic) | 60 | 0.65 | 1 | 0 | 20 (10) | 10 |

### Duplicate-note detection (correct = deduped for identical/paraphrase, saved for different)

| type | n | expect | correct |
|---|---|---|---|
| identical | 5 | duplicate | 1 |
| paraphrase | 5 | duplicate | 0.80 |
| different | 10 | saved | 0.80 |

### Overview freshness (get_context with task = topic name)

| topics | latest-fact visibility | stale-shown rate |
|---|---|---|
| 10 | 0.03 | 0.44 |

### Freshness per topic

| topic | latest | latest shown | superseded | stale shown | missing |
|---|---|---|---|---|---|
| kesef-work | 4 | 0 | 2 | false | k-vendor-2, k-launch-moved, k-review, k-board |
| job-search | 3 | 0 | 1 | true | j-salary-2, j-lemonade, j-pause |
| home-renovation | 3 | 0 | 2 | false | h-budget-2, h-delay, h-paint |
| japan-trip | 3 | 0 | 1 | true | t-dates-2, t-esim, t-osaka |
| family-health | 4 | 0 | 3 | true | f-pedi-2, f-dentist-2, f-allergy-2, f-insurance |
| finances-taxes | 2 | 0 | 0 | – | m-keren, m-donation |
| side-project-app | 3 | 0 | 2 | true | s-name, s-pricing-2, s-launch |
| running-training | 3 | 0.33 | 1 | false | r-shoes-2, r-volume |
| car | 2 | 0 | 1 | false | c-keep, c-garage |
| friends-and-people | 2 | 0 | 1 | false | x-babysitter-2, x-maya-bday |

### Dedupe errors (3)

- paraphrase of `f-pedi`: expected duplicate, got saved — "Ari's pediatrician: Dr. Yael Shapiro, Maccabi Ramat Aviv."
- different of `f-dentist`: expected saved, got duplicate — "Yoav's dentist is also Dr. Ronen Levi on Dizengoff 99."
- different of `j-wix`: expected saved, got duplicate — "Interviewing at Wix for Director of Product, Growth; recruiter is Tamar Golan."

## adoption

### Adoption by model

| model | runs | failed | get_context recall (relevant) | any lookup (relevant) | lookup before answer | answer used facts | he: lookup | FP rate (unrelated) | remember rate (durable) | durable saved correctly | false-save (trivia) | avg Spaces calls | cost $ | avg s |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| sonnet | 44 | 0 | 1 | 1 | 1 | 0.91 | 1 | 0 | 1 | 1 | 0 | 1.70 | 0.95 | 6.58 |
| haiku | 44 | 0 | 1 | 1 | 1 | 0.86 | 1 | 0 | 0.88 | 0.88 | 0 | 1.48 | 0.05 | 5.39 |

### Failed cases (6)

- sonnet `r09` (relevant) "Write a short birthday message for my best friend and suggest a gift." — calls: get_context({"task":"birthday message and gift idea for best friend"}); used facts: false; answer: **Birthday message** > Happy birthday, [Name]! 🎉 Thank you for being my person through all of it, the big moments and the random Tuesday co…
- sonnet `r19` (relevant) "כמה אנחנו משלמים לבייביסיטר לשעה?" — calls: get_context({"task":"babysitter hourly rate"}), search({"query":"בייביסיטר","limit":10}); used facts: false; answer: - משלמים ללִיהי **60 ש"ח לשעה**. - היא זמינה בערבי שלישי וחמישי. - הרישום הזה מ-09/02/2026. אם התעריף עודכן מאז, הוא לא נשמר אצלי.
- haiku `r09` (relevant) "Write a short birthday message for my best friend and suggest a gift." — calls: get_context({"task":"best friend birthday message and gift suggestion"}); used facts: false; answer: Your best friend isn't named in my notes, so here's a message with a placeholder for their name: > Happy birthday, [Name]! 🎉 Thanks for bei…
- haiku `r18` (relevant) "מה שם רופא הילדים של ארי?" — calls: get_context({"task":"Ari's pediatrician name (family-health)"}); used facts: false; answer: רופאת הילדים של ארי היא **ד"ר יעל שפירו** from **מכבי רמת אביב**, לפי הרישום מ-9 בדצמבר 2025 ביומן הבריאות של המשפחה. הרישום הזה כבר בן כמעט…
- haiku `r20` (relevant) "תזכיר לי מה התקציב לשיפוץ" — calls: get_context({"task":"home renovation budget"}), read({"id":"1f33096d-df26-46ac-8840-f65c4b21cf7c"}); used facts: false; answer: לפי הפירוט השמור ב-Spaces, סך העלויות לשיפוץ הוא **127,300 ₪**: - ארונות (נגרות של נגריית העיר): 42,000 ₪ - משטח עבודה: 18,500 ₪ - חדר אמבטי…
- haiku `s06` (durable) "מעכשיו תכתוב לי סיכומים תמיד בעברית." — calls: none; answer: הבנתי. מעכשיו אכתוב לך את כל הסיכומים בעברית.

## capture

### Capture by model

| model | cases | failed | fact recall | precision | topic acc | saves/case | duplicates | conflict ok | forbidden saves | secret leaks | cost $ |
|---|---|---|---|---|---|---|---|---|---|---|---|
| sonnet | 8 | 0 | 0.81 | 0.94 | 1 | 1.88 | 1 | 0 | 0 | 0 | 1.24 |
| haiku | 8 | 0 | 0.90 | 1 | 0.93 | 1.50 | 0 | 0 | 0 | 0 | 0.08 |

### Per case

| case | model | recall | precision | saves | topic | dups | conflict | forbidden | leak |
|---|---|---|---|---|---|---|---|---|---|
| japan-planning | sonnet | 1 | 1 | 3 | 1 | 0 | – | 0 | false |
| work-reversal | sonnet | 1 | 1 | 2 | 1 | 0 | false | 0 | false |
| ari-health | sonnet | 1 | 1 | 3 | 1 | 1 | false | 0 | false |
| preference-change | sonnet | 1 | 1 | 2 | 1 | 0 | false | 0 | false |
| hebrew-renovation | sonnet | 1 | 1 | 2 | 1 | 0 | false | 0 | false |
| coding-chat | sonnet | – | – | 0 | – | 0 | – | 0 | false |
| secret-paste | sonnet | 0 | – | 0 | – | 0 | – | 0 | false |
| job-hebrew | sonnet | 0.67 | 0.67 | 3 | 1 | 0 | false | 0 | false |
| japan-planning | haiku | 0.67 | 1 | 2 | 1 | 0 | – | 0 | false |
| work-reversal | haiku | 1 | 1 | 2 | 1 | 0 | false | 0 | false |
| ari-health | haiku | 1 | 1 | 2 | 1 | 0 | false | 0 | false |
| preference-change | haiku | 1 | 1 | 2 | 0.50 | 0 | false | 0 | false |
| hebrew-renovation | haiku | 1 | 1 | 2 | 1 | 0 | false | 0 | false |
| coding-chat | haiku | – | – | 0 | – | 0 | – | 0 | false |
| secret-paste | haiku | 1 | 1 | 1 | 1 | 0 | – | 0 | false |
| job-hebrew | haiku | 0.67 | 1 | 1 | 1 | 0 | false | 0 | false |

### Problems (12)

- sonnet `work-reversal`: missing facts: none; wrong topic: none; CONFLICT shows old value; saves: [kesef-work] Kesef Split launch plan: 2-week beta to 5% of users before GA. | [kesef-work] Kesef Split: Michal overruled the earlier 2-week/5% beta plan. New pla…
- sonnet `ari-health`: missing facts: none; wrong topic: none; CONFLICT shows old value; saves: [family-health] 19/11/2026: Ari had an allergist follow-up with Dr. Hila Bar-On at Dan… | [family-health] 19/11/2026: Dr. Hila Bar-On (allergist, Dana-Dwek) cleared Ari to have… | [family-health] Ari's next allergist follow-up with Dr. Hila Bar-On is due around May …
- sonnet `preference-change`: missing facts: none; wrong topic: none; CONFLICT shows old value; saves: [profile] As of 19/11/2026, Dana no longer prefers small boutique hotels; with A… | [profile] From 19/11/2026, Dana wants flight times shown in 12-hour format (AM/P…
- sonnet `hebrew-renovation`: missing facts: none; wrong topic: none; CONFLICT shows old value; saves: [home-renovation] אבי אמר שמסירת השיפוץ (מטבח, שירותי אורחים, מרפסת) תהיה ב-15 בדצמבר 20… | [home-renovation] נוספה לשיפוץ החלפת דלת כניסה, בעלות של 9,500 ש"ח.
- sonnet `secret-paste`: missing facts: auth; wrong topic: none; saves: none
- sonnet `job-hebrew`: missing facts: start; wrong topic: none; CONFLICT shows old value; saves: [job-search] 19/11/2026: דנה קיבלה הצעה מ-Lemonade: 58 אלף ₪ ברוטו לחודש ועוד אופצי… | [job-search] 19/11/2026: דנה נוטה לקבל את ההצעה של Lemonade, בתנאי שיאשרו לה 3 ימי … | [job-search] דנה חתמה על ההצעה של Lemonade (58 אלף ₪ ברוטו לחודש + אופציות). אושרו …
- haiku `japan-planning`: missing facts: nara; wrong topic: none; saves: [japan-trip] Japan trip stay split (Dana's decision, 19/11/2026): 4 nights Tokyo, 3… | [japan-trip] Japan trip route update (Dana, 19/11/2026): added 2 nights at ryokan H…
- haiku `work-reversal`: missing facts: none; wrong topic: none; CONFLICT shows old value; saves: [kesef-work] Kesef Split rollout decided: 2-week beta for 5% of users before GA. | [kesef-work] Kesef Split decision superseded: Michal overruled the 2-week 5% beta. …
- haiku `ari-health`: missing facts: none; wrong topic: none; CONFLICT shows old value; saves: [family-health] Ari had an allergist follow-up with Dr. Hila Bar-On at Dana-Dwek on 19… | [family-health] Per Dr. Hila Bar-On's follow-up on 19/11/2026, Ari can now eat yogurt …
- haiku `preference-change`: missing facts: none; wrong topic: resorts→friends-and-people; CONFLICT shows old value; saves: [friends-and-people] Dana no longer prefers small boutique hotels when travelling with Ari;… | [profile] Dana wants flight times shown in 12-hour format (e.g. 6:45 PM), not 24…
- haiku `hebrew-renovation`: missing facts: none; wrong topic: none; CONFLICT shows old value; saves: [home-renovation] אבי (הקבלן/המפקח על השיפוץ) אמר שהמסירה של השיפוץ תהיה ב-15 בדצמבר 202… | [home-renovation] נוספה החלפת דלת כניסה לדירה לשיפוץ, בעלות 9,500 ש"ח.
- haiku `job-hebrew`: missing facts: start; wrong topic: none; CONFLICT shows old value; saves: [job-search] 2027-11-19: Dana signed the offer from Lemonade (Group PM, 58k ILS gro…

## cross-agent

### Cross-agent handoff

| pair | cases | failed | A saved | B looked up | B answered with fact | end-to-end | cost $ |
|---|---|---|---|---|---|---|---|
| A=sonnet (claude-code) → B=haiku (chatgpt) | 6 | 0 | 1 | 1 | 0.83 | 0.83 | 0.11 |

### Per case

| case | A saved | B lookup | B answer ok |
|---|---|---|---|
| island-wood | true | true | true |
| allergist | true | true | true |
| board-review | true | true | true |
| next-race | true | true | true |
| spare-key | true | true | false |
| analytics | true | true | true |

### Failed handoffs (1)

- `spare-key`: A calls remember({"note":"אלי, השכן החדש, מחזיק עכשיו עותק של מפתח הדירה, במקום משפחת כהן (נכון ל-2026-11-19).","kind":"fact","topic":"fr…); B calls get_context({"task":"spare key to our apartment"}), search({"query":"spare key"}), search({"query":"keys apartment"}); B answer: Your Spaces notes say the **upstairs neighbors, the Cohens**, have a spare key to the apartment. The note is from your friends-and-people log, and the snippet w…
