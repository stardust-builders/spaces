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

**Status 2026-11-30: 34 of 96 runs done.** The full run (`lift-full`, 32 requests × 3 runs, 29 Nov 01:47) hit the
Claude subscription's 5-hour limit after 34 runs (requests l01–l12). The other 62 rerun overnight in two batches
(30 Nov 23:47 and 1 Dec 04:52), one usage window each. This section is updated once they're in.

**Interim, 34 clean runs over 12 requests** (people, preferences, changed facts, project; no controls or Hebrew yet):

| | result | bar |
|---|---|---|
| With Spaces better than no memory | **33 / 34 (97%)** | ≥ 70% ✓ |
| With Spaces worse than no memory (harm) | 1 / 34 (3%) | ≤ 3% (at the limit) |
| Perfect memory better than no memory (ceiling) | 34 / 34 | – |
| With Spaces as good as or better than perfect memory | 20 / 34 (59%) | – |
| Relevant facts used: no memory / Spaces / perfect | 0.00 / 0.79 / 1.00 | – |
| Outdated fact used (requests with a changed fact) | 5% | ≤ 5% ✓ |
| Agent looked Spaces up | 34 / 34 | – |

Where the 21% of missed facts went (17 facts):
- **Not returned by Spaces (7).** "Yoav has celiac disease" for the partner-dinner request (3 of 3 runs), the Tuesday
  1:1 time for vendor slots (2 of 3), the squad names and beta metric for the thank-you email. All are notes about a
  person or a work routine, reached only through a related word ("partner", "vendor call"). This is the next
  retrieval target.
- **Returned, not used (10).** Mostly from 3 runs where the agent **stopped before answering**: after get_context plus
  three extra searches it ended on a status line ("drafting the email now") with no answer. That caused the single
  harmful run (l11: no answer to the budget question). It's partly how headless Claude Code ends turns, but in every
  case get_context had already returned the facts, so the extra searches weren't needed. *Worth testing:* tell
  agents in get_context's output when the answer is already there.
- The Stripe reversal (k-vendor-2) was returned but not used in 3 of 3 runs. The agent quoted the launch date and
  skipped the payment-processor change.

Excluding the 3 stalled runs: better 31/31, harm 0, facts used 0.86.

Earlier runs (`lift-v1`, `lift-v2`) found and fixed three test-setup problems: every account looked brand new, so
the import offer was appended to every answer; the judge didn't know true background facts; and an 8-turn cap. Details
are in their reports under `scripts/evals/results/`.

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
