---
name: prod-inspect
description: Read production account metadata, onboarding progress, connected apps, and tool-call counts.
---
1. Read `docs/ops/README.md` and the env-file order in `scripts/ops/inspect.mjs`. Use a gitignored env file and keep secrets out of logs and chat.
2. Run `npm run ops:inspect -- funnel` for recent accounts and onboarding, `npm run ops:inspect -- user <email-or-id>` for one account, `npm run ops:inspect -- usage` for aggregate activity and spend, or `npm run ops:inspect -- kpis` for the product KPIs and guardrails in docs/kpis.md.
3. Use the built-in SELECT reports only. Never print secrets, token hashes, connection strings, or note, document, or revision bodies. Do not run migrate, reindex, tidy, export, invite, or token commands.
4. Share relevant counts and funnel state with Michael. Keep other users' raw content out of the report.
