# Pre-beta product review

Started 2026-11-27. Three tracks: context quality (does Spaces make answers better), UX, and look.
Bars agreed with Michael on 2026-11-27: win rate vs no memory ≥ 70%, harm ≤ 3%, recall ≥ 0.80, reworded ≥ 0.70,
Hebrew↔English ≥ 0.60, outdated fact shown first ≤ 5%, summary claims backed by a note ≥ 98%.

## 1. Context quality

### What we built
- **Lift suite** (`scripts/evals/suites/lift.ts`, `datasets/lift.json`, `lib/judge.ts`). 32 realistic requests from
  the Dana persona: 29 where knowing her should change the answer, including stale-fact traps and Hebrew↔English, plus
  3 controls. Each request is answered three ways by the same model: **A** no memory, **B** with Spaces (real MCP
  endpoint, the agent decides whether to look), **C** perfect memory (the right notes handed over). A blind Opus judge
  compares B↔A, C↔A and B↔C, twice each with the order swapped. Every gold fact B didn't use is traced to *no lookup*,
  *not returned by Spaces* or *returned but not used*.
  `npm run eval -- --suite=lift --models=sonnet [--judge=opus] [--runs=3]`
- **Agent-style retrieval** (`datasets/retrieval-agent.json`, method `get_context(agent)` in the retrieval suite).
  The 90 retrieval queries as an agent actually sends them: its own task wording plus keywords, generated blind from
  the tool description.
- **Run config in every report** (embeddings, librarian model, judge, runs), so a published number can be traced.
- The agent runner works without `~/.secrets/claude_oauth_token`, using the machine's Claude Code login with user
  settings and CLAUDE.md excluded (`--setting-sources ""`, verified that no user instructions leak).

### Findings
1. **Bug, fixed in working tree: long agent tasks returned nothing.** `get_context("Suggest a birthday gift for Maya
   and find when it needs to be shipped by", keywords: [Maya, birthday, …])` answered "no saved notes match",
   although the space holds "Maya's birthday is December 3…". Same for the partner-dinner request and "Yoav has
   celiac disease". Cause: a chunk must cover 30% of the query's terms (`minCoverage`), and words that appear nowhere
   in the space (an agent's "suggest", "shipping", a translation the space doesn't use) counted at full weight. The more
   keywords an agent passed, as our tool description asks, the less it found. Fix: those words now count at 0.2
   (`RETRIEVAL_ABSENT_W`).

   | 90 queries | recall before | recall after | noise on unrelated queries |
   |---|---|---|---|
   | get_context, agent-style calls | 0.69 | **0.86** | – (agents don't call on these) |
   | get_context, plain question | 0.64 | 0.71 | 0.33 → 0.67 items |
   | search | 0.49 | 0.49 | 0 → 0.25 items |

   Weight 0 reaches 0.93 agent-style recall, but search noise grows to 0.67 items per unrelated query; 0.2 is the
   chosen trade-off.
2. **Our retrieval eval didn't test the way agents call.** All 90 queries are short and keyword-free, which is why
   finding 1 survived every earlier run. The agent-style method now runs alongside them.
3. **Embeddings don't save it and can make it worse.** With local embeddings, the same Maya call surfaced unrelated
   Hebrew notes: the Hebrew keywords pulled the query vector toward Hebrew text. Production uses
   `openai/text-embedding-3-small`. Worth testing whether to embed the task alone.
4. **Spaces surfaced an outdated fact that the agent then used.** In the Hebrew renovation request, B quoted the old
   handover date (15/07) instead of the slipped one (30/08). Recorded by the lift suite as "outdated used".
5. **The persona space has no name in its profile**, unlike real accounts. Third-person notes ("Dana is vegetarian")
   confused both the agent and the judge until the lift suite added the identity line real accounts have.

### Lift results (sonnet answering, Opus judging; after the retrieval fix)
**Run 1 (`lift-v1`, 32 requests):** with Spaces beat no memory on 86% of requests, but was worse on 10% and on all 3
controls, and never matched perfect memory. Reading every loss showed that most of it came from how the test was
set up, not from the product:
- **Import offer on every answer.** Each request used a brand-new account, so Spaces told the app to offer "Want me to
  bring what I already know about you into Spaces?", and the agent appended it to every answer, including a haiku.
  The judge called it an off-topic upsell. In production the offer is capped (account < 30 days, the app has saved
  nothing, < 3 get_context calls), so it shows in an app's first few conversations, not in everyday use. *Product
  note:* during those first conversations it is still tacked onto unrelated requests. b86890c since changed the MCP
  text around imports, so re-check this before acting.
- **Judge calling true details "invented".** It saw only the facts relevant to the request, so the agent's use of other
  true notes (coach Itai, 35 km/week, designer Noa) looked made up. The judge now also gets every current fact as
  background.
- **Turn cap.** On the Japan packing list, the agent made 6 Spaces calls, hit the test's 8-turn limit and stopped at
  "I'm writing the packing list now". The cap is now 16. The get_context output had everything it needed, so the
  extra searches are themselves worth a look.

**Run 2 (`lift-v2`, settled account, judge with background facts):** the subscription's 5-hour limit hit after 11
requests (l01–l11), so the rest failed and need a rerun. On those 11:

| | result |
|---|---|
| With Spaces better than no memory | **11 / 11** (no ties, no harm) |
| Perfect memory better than no memory | 11 / 11 |
| With Spaces as good as or better than perfect memory | 7 / 11 |
| Relevant facts used: no memory / Spaces / perfect | 0 / 0.84 / 1.00 |
| Agent looked Spaces up | 11 / 11 |

Where Spaces still lost facts: "Yoav has celiac disease" for the partner-dinner request, and the squad names and beta
metric for the thank-you email (**not returned**); the Stripe reversal for the Split update (**returned, not used**).

Small samples: 11 requests, one run each. Next: rerun all 32, three runs each, outside working hours.

## 2. UX and look

Method: screenshots of 65 page states at 390px and 1440px (`scripts/shots.mjs`), an automated lint (overflow, tap
targets, labels, console errors), and a blind critique by Opus at max effort against design best practices. Each
finding below was checked against the screenshots or the code; false positives are listed at the end.

### In-app (signed in)
Verified, worst first:

1. **Counts contradict what's shown.** *(About you fixed in this pass: "4 notes" for 4 rows.)* "About you · 13 facts" lists 5 rows. The count covers every profile line
   (`web/lib/notes.ts:60`) while the list shows saved notes only. Topic counts include docs; the Topics cards count
   differently. A memory product can't show numbers people can't reconcile. *Fix: one count definition everywhere,
   and never count what isn't listed.*
2. **Agent guesses look like facts and talk about the user in the third person.** "Dana might want open shelving…" and
   "Dana seems more excited about Lumen Labs…" lead Home's Recent list, styled like real decisions. *Fix: mark
   `proposed` notes visibly, keep them out of the top of Home, and add a one-tap "Not right" (forget, not a review queue).*
3. **Agent instructions shown to people.** The Skill page renders `get_context` / `remember` chips and "remember … in
   the inbox (stance confirmed once Dana approves)". That's approval-queue language the product deliberately doesn't
   have. Rules on Agents are a mono prompt, and the overview editor shows "Agents: keep this page current…".
   *Fix: plain-language rendering for people, raw instructions behind "What your AI apps see".*
4. **Secondary text fails WCAG AA.** *(Fixed in this pass.)* `--mut` `#8a8275` is 3.43:1 on paper, 3.74:1 on cards and 3.23:1 on the
   sidebar, against the 4.5:1 required. It's used in 119 places, including every "who saved this and when" line.
   *Fix: `#6e685d` (5.0 / 5.4 / 4.7:1), same hue.*
5. **Activity and Skills can't be reached from the sidebar.** Activity is the main trust surface. *Fix: sidebar Home ·
   Activity · Topics · Skills · Agents; "See all activity" under Recent.*
6. **No visible way to see or cut what a connected app can do.** Agents offers Rename only, and on mobile nothing.
   *Fix: per-app row with last read/save and Disconnect.*
7. **"Connect your agent" stays the main CTA with 4 apps connected.** *Fix: show connection status and make connecting
   secondary.*
8. **Desktop topic view is half empty.** The list is ~380px; ~800px reads "Pick a note to read it". *Fix: open the
   topic's overview in the reading pane.*
9. **Unsorted reads as an inbox** (sidebar item, tray icon, count, "Add note"), against the hands-off decision.
10. **Mobile tap targets under 44px**, from the lint: Terms/Privacy links on join and activate (16px tall), "Not you?",
    and 46 targets on Activity.

Also noted: four primary button styles; "agent" / "app" / "AI" used interchangeably; four byline patterns and five
date formats; Settings sub-pages all titled "Settings"; Activity is one ~7,000px page with every day expanded.

### Public, signup and onboarding
Verified, worst first:

1. **Visitors without a code have no way in, and returning users are told to "Join".** Landing's only CTA is "Join
   with invite code". Signed-out /start is the join form with no "Already have an account? Sign in". The waitlist
   only appears after sign-in. *Fix: "Sign in or join", "Invite code (new accounts only)", "No code? Join the
   waitlist" under the buttons, and a waitlist link on landing.*
2. **"You're in" sends people away from the loop.** The copy says "Go back to Claude and ask your question again",
   but the buttons are "Go to my space" (primary) and "Show me around". *Fix: primary "Back to Claude" (or "You can
   close this tab"), with the space as a text link.*
3. **Invalid-code state is hard to read as an error.** A faint pink border and a beige box as wide as the input. The
   format hint says "ABCD-2345" for a code that already matches it. There's no next step. *Fix: red text with an icon
   under the field, the real cause, auto-uppercase and auto-dash, and a way out (ask for a new code or join the waitlist).*
4. **Privacy page has no plain summary.** It's dense with vendor jargon (WorkOS AuthKit, `GET /export`, AI Gateway).
   "Delete" is described three ways across docs, policy and the 404 page. *Fix: a 5-bullet short version first, details
   below, one definition of archive vs delete.*
5. **Supported apps differ by page.** Landing shows **Gemini** (not supported) with unlabeled logos. Privacy names
   **Cursor** (dropped 2026-11-26). Docs and connect lists differ again. *Fix: one list, labeled logos.* Gemini was added
   on purpose in 7f433af, so **Michael to decide** whether it stays.
6. **No footer on landing.** No Help/Privacy/Terms, no "free during beta" and no privacy promise near the CTA.
7. **Mobile sign-in screens pin content to the bottom**, leaving the top half blank, while the next step is centered
   and docs start at the top.
8. **Five different headers, four button heights (40–54px), two input styles** within one sign-up flow.
9. **"Agents" vs "apps" vs "AI"** in the hero, join, onboarding, sidebar and docs. *Fix: "AI apps" everywhere.*

Fixed in this pass: secondary text contrast (finding 4 above, which covers "Sign in", "Skip", the consent line and the
404 text) and 44px tap areas on the Terms/Privacy links.

Not verified: the onboarding captures (`start-claude`, `start-done`) all show the name step. The fixture accounts have
no name, so the name prompt intercepts them. This is a screenshot-harness gap: the connect step and done state still
need capturing, with named fixtures, before beta.

### False positives dropped
- "Next.js dev badge on every screen": an artifact of screenshotting the local dev server. Production builds don't show it.
- "Landing demo is stuck on frame 1 / broken for reduced motion": the screenshot caught the 10s loop at its start.
  With reduced motion the animation is off and every bubble shows (`landing.css`, `prefers-reduced-motion: no-preference`).

## 3. Next
- Rerun the lift suite on all 32 requests, 3 runs each, outside working hours (it shares the Claude subscription).
  Then calibrate the judge on ~120 human labels.
- Recapture onboarding with named fixtures (connect step, done state, new-space empty states).
- Summary faithfulness check for librarian overviews.
- Lived-in personas built from simulated conversations, not hand-written notes.
- Fix the verified design findings above, then reshoot.
