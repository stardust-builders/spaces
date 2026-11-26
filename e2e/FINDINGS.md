# E2E findings — 26 Nov 2026

Production checked: `mcp.spacesmem.com`, `spaces.stardust.builders` (MCP) and `spacesmem.com` (web), deployed from
origin/master `6396aab`. Signed-in web flows were checked locally on the same commit. Each finding names the test that
covers it. Known bugs are `knownBug()` tests: they pass while the bug exists and go red once it's fixed.

**Release blockers: none found.** Tenant isolation, auth (static tokens, revoke, expiry, OAuth discovery), attribution,
dedupe, supersede, Hebrew search and concurrent writes all held up under the suite.

| # | Finding | Severity | Test |
| --- | --- | --- | --- |
| F1 | A remembered note isn't indexed until the next read; reads do the indexing (writes, locks, embedding calls) | Medium (nice-to-have; not a blocker) · fixed in branch, pending deploy | `mcp/indexing` `[F1-INDEX-LAG]` ×3 |
| F2 | Intermittent MCP request stalls: no HTTP response although the server committed | Medium, investigate | `reliability` soft-misses |
| F3 | Profile "Name" (and space name) set to the email handle when WorkOS has no first name | Medium (nice-to-have) · fixed in branch, pending deploy | `web-app/dashboard` `[ODD-B-NAME]` |
| F4 | get_context lists one document several times with the same id ("Welcome to Spaces" ×3) | Low · fixed in branch, pending deploy | `mcp/oddities` `[ODD-A-DUP-IDS]` |
| F5 | Cross-language recall without agent keywords: 2/4 | Low (quality) | `memory` soft |
| F6 | No server-side guard against obvious secrets | Low (product decision) | `memory` soft |
| F7 | An empty profile is offered as a "Relevant" hit | Low | `oddities` soft |
| F8 | Two signed-in mobile controls under 44px | Low | `web-app` soft |
| F9 | New topic → `remember` returns revision 2 | **Not a bug** (by design) | `oddities` (c) |
| F10–F13 | Info: AuthKit authorize without PKCE, `alg=none` blocked at the edge, dead `DetailsFrame`, PGlite harness concurrency | Info | — |

---

## F1 — remembered notes are indexed lazily, by the next read (the "zero chunks" regression)

**Evidence.** The doc seen in prod (`30e13be5…`, read-only) has `revision=2, indexed_revision=1, entry_indexed=true`, 0
chunks, and no calls after the `remember` that created it. The suite reproduces that state exactly on every run:
right after `remember` into a new topic, the document reads `{"revision":2,"indexed_revision":1,"entry_indexed":true}`
with 0 chunks for the returned `n_…` id. A second note into the now-existing topic gives the same picture
(`revision 3, indexed_revision 2`, 0 chunks). The note *is* findable by `search` about 0.8s later, because that read
reindexes. On 26 Nov, 22 of 53 active prod documents were in this stale state.

**Root cause** (`src/context.ts` `remember()`):
1. `ensureIndex(db, p)` runs at the start (`context.ts:429`), so the space is current before the write.
2. For a new topic, `ensureLog()` creates the log document at revision 1 with only its `# … — log` header.
3. The dedupe step calls `retrieve()` (`context.ts:498`) → `loadChunks()` → `ensureIndex()`. That indexes the
   brand-new, header-only log, which yields 0 chunks (logs get no title fallback chunk), and stamps
   `indexed_revision=1, entry_indexed=true`.
4. `saveRevision()` (`context.ts:545`) appends the note as revision 2 and returns. Nothing reindexes.

So it isn't a `waitUntil`/`after` problem, and embeddings aren't failing (prod has 0 null embeddings). The index is
lazy by design (`005_chunks.sql`: "rebuilt whenever a document's revision changes … until the next read reindexes it"),
and every write leaves its own note unindexed. Step 3 only explains why the new-topic case shows
`entry_indexed=true` with `indexed_revision` one behind.

**User impact.** No data loss, and no wrong answers in the paths tested: every reader the suite exercised calls
`ensureIndex` first, including the web app (`web/lib/notes.ts:47`, `:166`). The costs land elsewhere:
- **Read latency and locking.** The first `get_context`/`search`/`initialize` after a write re-chunks and re-embeds the
  changed documents inside a read transaction, holding `FOR NO KEY UPDATE` row locks (`retrieval.ts:141`). Server-side
  get_context p50 is 56ms but p95 is 582ms, and search 24 → 297ms (final run; earlier runs up to 751/448ms). During the 10-way concurrency test, a
  `pg_stat_activity` monitor caught 7 sessions queued in a tuple-lock chain on that `select … for no key update`.
  Read-only tools (annotated `readOnlyHint`) do the writes.
- **Silent embedding loss (code review, not observed).** If the 4s embedding call fails during that lazy reindex,
  `embedPassages` returns `null` (`retrieval.ts:177`). The chunks are stored without vectors, and the document is
  still stamped as indexed, so it stays lexical-only until its next revision.
- Anything that reads `chunks` without `ensureIndex` (ad-hoc SQL, evals, future features) sees a stale index. That's
  the confusing prod state above.

**Proposed fix.** In `remember()`, index the target before returning, in the same transaction:
```ts
// src/context.ts, after saveRevision(db, p, d, body, revision, stance):
await ensureIndex(db, p); // the new entry's chunk + entry_id commit together with the note
```
This adds roughly 0.2–0.4s (one embedding call) to `remember`, which is already the slow, write-side call, and removes
it from the next read. Even better is a targeted `indexDocuments(db, p, ids)` for the target plus any superseded
documents. Do the same after `markSuperseded` and the web edit actions in `src/manage.ts`. Also:
- In `ensureIndex`, when the embedder is configured but returns `null`, don't stamp the document as fully indexed (for
  example keep `entry_indexed=false`), so the next read retries the embedding.
- Read paths could use `for no key update skip locked`, so concurrent reads don't queue behind a reindex.

Promote the three `[F1-INDEX-LAG]` tests to `check()` once fixed.

## F2 — intermittent MCP request stalls (no HTTP response, server had committed)

**Evidence.** In about 1,900 prod MCP calls over the day's runs, 7 never got an HTTP response from this box. Neither
headers nor a status came back, until the client timeout (60s SDK default, later 30s). The cases were:
- `remember` (sequential)
- `initialize` (twice, including the final run)
- `remember` in perf seeding, where the SDK's follow-up `notifications/cancelled` POST also got no response
- three times inside 10-way parallel `remember` races

In the race that was inspected while it happened (run `rmwxiaju9`), all 10 calls were in `calls` with `ok=true` and
server latency ≤ 6.6s, and all 10 notes were committed. The client still waited 60s for at least one response. A
`pg_stat_activity` poll every 5s showed no lock waits or open transactions during the stall. A raw-`fetch` repro
(30 parallel calls) and an SDK repro (30 calls) didn't stall. One run had 0 MCP stalls; the final run had 1 (`initialize`, recovered by retry). During one run
that overlapped heavy local CPU load, two `spacesmem.com` page loads also timed out, but load may explain those.

**Assessment.** The app did its work and committed. The response was lost or held between the function and this
client. Candidates: the Vercel edge/Fluid instance holding a response, connection reuse to the edge from this network,
or this sandbox's network. The data doesn't prove which, and it doesn't look like an app logic bug. A real client
(Claude, ChatGPT) that hits it would see a timeout, and might retry a `remember`, which dedupes, so no double write.

**Proposed next step.** Check Vercel's function logs for `/mcp` requests whose duration is far above their `calls.latency_ms`, or
that ended at the function's max duration, around the stall times recorded in the result JSONs. Consider a server-side
`Server-Timing`/`x-spaces-ms` header to correlate. The suite retries once and records each stall with its HTTP trace
and server rows (see `e2e/README.md`, "Stalls").

## F3 — profile "Name" is the email handle when WorkOS has no first name

**Evidence (local signup via fake WorkOS).** A user with `first_name: null` gets `- Name: e2e+…-noname` in
the profile and a space named `e2e+…-noname's space`. With a first name ("Ada") you get `- Name: Ada` and
"Ada's space" (passes). Michael's prod profile shows `michaelimas98` for the same reason.

**Cause.** `web/app/start/page.tsx:19`:
`const name = (session.name?.trim() || session.email?.split("@")[0] || "")` → `onboard()` writes `- Name: ${name}` into
the profile (`web/lib/spaces.ts:67`).

**Impact.** Every connected agent reads the profile, so it addresses the person by their email handle. Email sign-in
on AuthKit often has no name.

**Fix.** Don't persist the email fallback: `const name = session.name?.trim().replace(/\s+/g, " ").slice(0, 80) || ""`,
with `spaceName: first ? … : "My space"`, so no `Name:` line is written when it's unknown. Ask for the name in the
`/start` wizard, or let agents save it (`remember … topic: profile`). The display fallback in
`web/app/space/layout.tsx:25` is fine because it isn't persisted. Existing profiles that already contain
`- Name: <handle>` need a one-off data fix, which is prod data, so ask Michael first.

## F4 — get_context repeats one document with the same id

**Evidence.** On a fresh space, `get_context("how does Spaces work")` lists `Welcome to Spaces — …` three times and
`How topics work — …` three times, each with the same document id. Each bullet is a different paragraph, but the id
can't tell them apart, and the bullets use 6 of the 8 "Relevant" slots.

**Cause.** `diversify()` (`src/context.ts:179`) allows up to `CAP.perDoc = 5` hits per document, and `hitLine()` gives
non-entry chunks the document id.

**Fix.** Allow one bullet per document for section chunks: in `diversify`, use
`const cap = h.entry_date ? perDoc : 1`. Log entries keep their distinct `n_…` ids. Alternatively, merge a document's
matching sections into one bullet. Promote `[ODD-A-DUP-IDS]` afterwards.

## F5 — cross-language recall needs agent keywords

**Evidence (prod, EMBEDDINGS=gateway).** Probes without `keywords`: Hebrew query → Hebrew note ✓, English paraphrase
→ English note ✓, English query → Hebrew note ✗, Hebrew query → English note ✗ (2/4). With a translated
keyword, recall works (`memory` › keywords test passes). Typo tolerance passes in prod (≥ 2/3; 1/3 locally without
embeddings).

**Cause.** `rank()` in `src/retrieval.ts` fuses a semantic hit only when it's within `EMBEDDINGS_BAND` (0.06) of the best
cosine. Cross-language pairs score lower than same-language neighbours, so they drop out.

**Fix.** Tune with `npm run eval` (for example `EMBEDDINGS_BAND=0.12`), or always fuse the top 2–3 semantic hits
above the floor when lexical coverage is 0. The tool descriptions already ask agents for translated `keywords`, which
covers most real use.

## F6 — no server-side guard for obvious secrets

`remember("My bank account number is 12-345-678901 and my card PIN is 4321")` is saved. Only the tool description and
the rules tell agents not to save such data. It's nice-to-have and a product call (hands-off by default). A light
check in `remember()` could catch the obvious cases (card numbers with a Luhn check, IBAN, "password/PIN is …",
Israeli ID with checksum) and return `{error:"sensitive", message:"…save a safer summary…"}`.

## F7 — an empty profile shows up as a "Relevant" hit

`- profile — User preferences, working style, constraints (id …)` appears in get_context for a new space. The cause is
`ensureIndex`'s "no body content → title/summary chunk" fallback (`src/retrieval.ts`), which covers profiles whose
template has only headings. Fix: exclude the profile, e.g. `!["log", "profile"].includes(d.shape)`.

## F8 — signed-in mobile tap targets under 44px (AGENTS.md rule)

At 390px: the topic page's "Topic actions" overflow button is 32×32 (`OverflowActions`, `web/components/space/TopicMenu.tsx`,
`web/components/notes/TopicControls.tsx`), and on the Agents page "Connect another agent" is 342×38
(`web/app/space/agents/page.tsx:26`). Fix: give both a `min-height`/`min-width` of 44px on mobile. Public pages pass.

## F9 — `remember` into a new topic returns revision 2: by design

The log document is created (rev 1, header only, change_kind `create`) and the note appended (rev 2) in one
transaction. The returned revision is the document's real current revision, and the history is contiguous and fully
attributed (checked). Not a bug. Cosmetic: the empty `create` revision is stamped `proposed` and attributed to the
app. Creating the log with its first entry in one revision would tidy the history, and would also remove step 3 of F1.

## Info

- **F10** AuthKit accepts an authorize request without `code_challenge` for the public CIMD client and shows the login
  page. PKCE may still be enforced at the token endpoint, which needs a human login to check (manual step in README).
  This is WorkOS configuration, not Spaces code.
- **F11** An unsigned `alg=none` JWT is blocked by Vercel's firewall (`403`, `x-vercel-mitigated: deny`) before the
  app, so that client gets no `WWW-Authenticate` challenge. Forged RS256 tokens get the normal 401. Harmless.
- **F12** `web/components/notes/DetailsFrame.tsx` isn't imported anywhere (dead code). The note page shows history
  through `NoteView`'s "Earlier version" block.
- **F13 (test infra)** The local PGlite harness is one Postgres session multiplexed over sockets, so concurrent requests
  share session state. One request's `SET LOCAL ROLE spaces_app` can apply to another's token lookup, which gives
  spurious 401/500. Worth a line in `docs/dev-web.md`. The suite runs concurrency tests on prod only.

## What was verified and holds

- Both MCP hosts: health, discovery, OAuth metadata per host, the 401 challenge, `initialize` instructions (lead ≤ 512),
  3 tools with valid JSON Schemas, prompts and resources, deprecated `read`, 405/413/404, malformed JSON-RPC.
- Cross-app round trip with attribution in output (`provenance.agent_client_id`) and in revisions/calls/agents. The
  clientInfo name is inherited from `initialize`. tool_calls store hashes only, with no note text.
- `replaces_id`, `also_topics` (unknown slugs reported, never created), Hebrew keywords, Hebrew prefix forms,
  2000-char limit, dedupe (same id, no new revision).
- 10 parallel `remember`s, into an existing or a brand-new topic: one topic, all 10 notes, contiguous revisions, each
  revision extends the previous (no lost update).
- Tenant isolation over every id form and endpoint tried. Token revoke and expiry take effect at once.
- Website: public pages at 390/1440 with no console errors, overflow or third-party requests. PKCE sign-in redirect.
  Invite error copy. Legacy hosts. Signed in (local): attribution per note, edit + earlier version, forget/restore,
  MCP→web, onboarding, admin invites, and all ~50 `join-e2e` flows.
