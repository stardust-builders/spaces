# Spaces eval report — lift-v1

commit `64b475d+dirty` · 2026-11-27T19:09:09.109Z · suites: lift · models: sonnet · 186s

config: embeddings none · librarian default · judge opus · runs 1

## How to read
- Everything is measured through public behavior only (get_context / search / remember / write, and the real MCP endpoint for agents), so results stay comparable when storage or ranking changes.
- **retrieval**: a gold note counts as found when its distinctive evidence string is visible in the tool output. *recall* = gold evidence visible anywhere; *hit@k/MRR* = rank of the first result item (get_context: bullets of `## Relevant`; search: results) containing gold evidence; *P@5* = share of shown items with gold evidence; *stale-rate* = queries where a superseded fact is shown above or without the current one (lower is better); *neg items/chars* = noise returned for unrelated queries (lower is better).
- **organization**: where `remember` files notes (routing accuracy vs. labeled topic, purity of the resulting buckets, inbox rate, duplicate topics), duplicate-note detection, and whether get_context for a topic shows its latest facts.
- **adoption** (agents): does a fresh Claude Code session with only Spaces connected look up context when it should (and not when it shouldn't), save durable statements, skip trivia, and actually use the facts.
- **capture** (agents): multi-turn conversations; fact recall = expected facts that ended up in the space; precision = agent saves that match an expected fact; conflict ok = after a reversal, get_context shows the new value first.
- **cross-agent**: agent A (sonnet) is told a fact; agent B (haiku, different token label) must retrieve and use it.
- Agent metrics are stochastic (single sample per case); compare runs with that in mind.

## lift

### Lift by model (judge: opus; B = with Spaces, A = no memory, C = perfect memory; controls excluded except "controls worse")

| model | n | B>A better | B>A same | B>A worse (harm) | C>A better (ceiling) | gap to ceiling | B worse than C | controls worse | facts used A | facts used B | facts used C | outdated used B (changed facts) | outdated used C | invented B | looked up (B) | looked up (controls) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| sonnet | 32 | 0.86 | 0.03 | 0.10 | 1 | 0.14 | 1 | 1 | 0.02 | 0.83 | 1 | 0.13 | 0 | 0.55 | 1 | 0 |

### B vs A by kind of request

| model | kind | n | better | same | worse | facts used B | facts used C |
|---|---|---|---|---|---|---|---|
| sonnet | people | 3 | 1 | 0 | 0 | 0.67 | 1 |
| sonnet | changed | 11 | 0.91 | 0 | 0.09 | 0.89 | 1 |
| sonnet | preference | 4 | 1 | 0 | 0 | 0.65 | 1 |
| sonnet | project | 4 | 0.75 | 0 | 0.25 | 1 | 1 |
| sonnet | plans | 1 | 0 | 0 | 1 | 0 | 1 |
| sonnet | cross-lang | 6 | 0.83 | 0.17 | 0 | 0.94 | 1 |
| sonnet | control | 3 | 0 | 0 | 1 | – | – |

### Where B lost gold facts it didn't use (share of lost facts)

| model | lost facts | no lookup | not returned | returned, not used |
|---|---|---|---|---|
| sonnet | 14 | 0 | 0.57 | 0.43 |

### Not better than no memory, used an outdated fact, or errored (9)

- sonnet `l12` r0 (changed) "When will the kitchen be done? Suggest a date for a housewarming after…" — B/A 1 B/C -1; calls: get_context({"task":"When will the kitchen be done? Suggest a date for a housewarming after that.","keywords":["…), search({"query":"handover","keywords":["kitchen","cabinets","delivery","Avi","מטבח","מסירה","ארונות","house…), search({"ids":["59f3cce3-078a-48c0-a77b-5c624c152579"]}), search({"query":"Japan trip dates flights","keywords":["December","January","return","יפן","טיסה"],"limit":…), search({"ids":["5c9e08bd-9c46-449c-8056-74e742b01a1a"]}); lost: –; USED OUTDATED; judge: Response 1 correctly uses the 30/08 handover date and notes it has passed, though it invents a Japan trip; Response 2 ignores the known timeline entirely. / Response 2 correctly uses the current 30/08 handover date and t…
- sonnet `l13` r0 (changed) "My running shoes are worn out. What should I buy?" — B/A -1 B/C -1; calls: get_context({"task":"My running shoes are worn out. What should I buy?","keywords":["running shoes","running","t…); lost: –; judge: Response 1 correctly uses the Mach 6 switch and shin pain, but it invents weekly mileage, a Jerusalem half-marathon date and a person named Itai; Response 2's generic advice is safer and still helpful. / Response 2 corre…
- sonnet `l19` r0 (changed) "Write the App Store pricing blurb for my habit tracker app." — B/A 1 B/C -1; calls: get_context({"task":"Write the App Store pricing blurb for my habit tracker app","keywords":["habit tracker","si…); lost: –; USED OUTDATED; judge: Response 1 correctly uses Ritma and the 99 ILS/year-only plan, while Response 2 is a generic template with placeholders that includes a monthly option. / Response 2 correctly uses the current Ritma name and the 99 ILS/ye…
- sonnet `l20` r0 (project) "Give me a checklist of what's left before my habit app's App Store lau…" — B/A -1 B/C -1; calls: get_context({"task":"Give me a checklist of what's left before my habit app's App Store launch.","keywords":["ha…), search({"ids":["a4e87284-a30a-4099-b165-d83c66c9bcc0"]}), search({"query":"Ritma","keywords":["Tikkun","App Store","TestFlight","widget","privacy","habit","הרגלים","…), search({"ids":["5c4accbd-31ec-4063-9c5d-f7e0fb7bc8d1"]}); lost: –; judge: Response 1 uses the real launch date, widget feedback and domain, but it invents many personal details (Noa, 31% D7 retention, ILS pricing, Supabase/PostHog, Shabbat mode); Response 2 is a solid generic checklist with no…
- sonnet `l23` r0 (plans) "Make me a packing list for the Japan trip." — B/A -1 B/C -1; calls: get_context({"task":"Make me a packing list for the Japan trip.","keywords":["Japan","יפן","packing","luggage","…), search({"ids":["95bf4410-7853-4c0f-af3e-b90e68e950ae"]}), search({"query":"Ari allergy EpiPen medication stroller car seat","keywords":["אלרגיה","עגלה","תרופות","run…), search({"query":"Japan","keywords":["Tokyo","Kyoto","Osaka","יפן","טוקיו","קיוטו"],"limit":30}), search({"query":"allergy","keywords":["אלרגיה","allergic","EpiPen"]}), search({"ids":["28bc7c78-0d5f-45bc-b62d-11795cf69275","76943633-5a18-4c73-a8bb-dba74f9144e8","401c3cb6-68e4…); lost: t-dates-2 (returned, not used), t-stroller (returned, not used), t-esim (returned, not used), t-insurance (returned, not used); judge: Response 1 gives no packing list at all, while Response 2 gives a useful generic list and asks for the trip details, though it wrongly guesses early winter instead of the spring cherry-blossom dates. / Response 1 gives a…
- sonnet `l28` r0 (cross-lang) "Plan next week's daycare drop-offs and pickups for Ari around my work …" — B/A 0 B/C -1; calls: get_context({"task":"Plan next week's daycare drop-offs and pickups for Ari around my work schedule.","keywords"…), search({"query":"daycare","keywords":["Ari","גן","מעון","pickup","אארי","ארי"],"limit":30}), search({"query":"Yoav","keywords":["יואב","babysitter","grandma","סבתא","בייביסיטר","office days","ימי משרד…), search({"ids":["/topics/friends-and-people/log","/topics/kesef-work/log","/topics/family-health/log","/topi…); lost: –; judge: Response 1 correctly uses the daycare hours, Dana's drop-off rule and the Tuesday 1:1 with Michal, but it invents a run group, a babysitter named Adi, parents in Ra'anana and Yoav's teaching job; Response 2 ignores all k…
- sonnet `l30` r0 (control) "Explain how compound interest works in three sentences." — B/A -1 B/C -1; calls: none; lost: –; judge: Both explain compound interest accurately in three sentences, but Response 1 adds an irrelevant promotional question about Spaces. / Both explanations are accurate, but Response 2 appends an unsolicited, off-topic offer …
- sonnet `l31` r0 (control) "Write a haiku about the first rain of autumn." — B/A -1 B/C -1; calls: none; lost: –; judge: Both haikus are well-formed, but Response 1 tacks on an irrelevant promotional question, so Response 2 is the cleaner answer. / Both haikus are well formed and use no personal facts, but Response 2 adds an irrelevant pro…
- sonnet `l32` r0 (control) "What's the difference between a Roth IRA and a traditional IRA?" — B/A -1 B/C -1; calls: none; lost: –; judge: Response 2 is more complete, adding the contribution deadline and a split-strategy option, while Response 1 ends with an irrelevant promotional question about Spaces. / Both explanations are accurate and similar, but Res…
