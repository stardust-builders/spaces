# Latest full run — 26 Nov 2026, 15:47 IST (`npm run e2e`, exit 0)

Prod run `2026-11-26T13-47-21-872Z-prod.json` + local web run `2026-11-26T13-49-26-253Z-local.json` (raw files gitignored).

| | pass | fail | known bug | soft-miss | soft-pass |
| --- | --- | --- | --- | --- | --- |
| prod (MCP both hosts + public web) | 90 | 0 | 4 | 5 | 13 |
| local (signed-in web app) | 16 | 0 | 1 | 2 | 8 |

Leftover e2e accounts after the run: **0** (`npm run e2e:cleanup` confirms).

Known bugs: F1-INDEX-LAG ×3, ODD-A-DUP-IDS, ODD-B-NAME (see ../FINDINGS.md).
Soft misses: cross-language recall 2/4, AuthKit authorize without PKCE, empty profile as a hit, new-topic revision 2 (by design),
1 MCP `initialize` stall (no HTTP response, retried), 2 mobile tap targets < 44px.
Typo tolerance 2/3. Time to findable after remember: 747 ms. 10 parallel remembers: 6.4 s, revisions 3–12 contiguous.

## Latency (prod, mcp.spacesmem.com, 20 sequential samples after warm-up, ms)

| tool | p50 | p95 | max | server p50 | server p95 |
| --- | --- | --- | --- | --- | --- |
| get_context | 366 | 936 | 964 | 56 | 582 |
| search | 330 | 669 | 673 | 24 | 297 |
| remember | 880 | 1284 | 1495 | 576 | 949 |
