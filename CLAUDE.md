@AGENTS.md

## Claude Code specifics
- Deploying: use the `/deploy` skill. There's no `VERCEL_TOKEN`, so `scripts/deploy-web.sh` can't run here. Deploy
  through the Vercel MCP `create_deployment` with a GitHub `gitSource` instead.
- Implementing a mockup: use the `/match-design` skill.
- Before quoting a URL to Michael, check `list_project_domains` on the Vercel MCP rather than guessing.
- Product decisions and history live in Michael's Spaces memory (topic `spaces-mvp`). Check it when a request touches
  product direction, and `remember` new decisions there.
