@AGENTS.md
@docs/kpis.md

## Claude Code specifics
- Deploying: use the `/deploy` skill. There's no `VERCEL_TOKEN`, so `scripts/deploy-web.sh` can't run here. Deploy
  through the Vercel MCP `create_deployment` with a GitHub `gitSource` instead.
- Before quoting a URL to Michael, check `list_project_domains` on the Vercel MCP rather than guessing.
- Product decisions and history live in Michael's Spaces memory (topic `spaces-mvp`). Check it when a request touches
  product direction, and `remember` new decisions there.
- For changes to deploys, databases or migrations, environment variables, domains, or admin tooling, update the matching skill and the `docs/ops/` runbook in the same commit. See `docs/ops/README.md` and run `npm run ops:check`.
- Use `/deploy`, `/run-e2e`, `/prod-inspect`, or `/listings-status` as applicable.
