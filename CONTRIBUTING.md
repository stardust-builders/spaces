# Contributing to Spaces

You'll need Node.js 22.12+ (use a supported LTS release) and npm.

```sh
npm ci
npm ci --prefix web
npm test
npm run typecheck
npm run build --prefix web
(cd web && npx tsc --noEmit)
```

The test suite uses in-memory PGlite. For manual testing, [run a local MCP server](docs/architecture.md#run-locally) or [start the web app with demo data](docs/dev-web.md).

Use a GitHub issue for bugs and proposals. Include the commit or version, your client and platform, and steps to reproduce. For pull requests, explain the user-visible change and how you verified it. Use synthetic memory in issues, patches, and fixtures. Send security reports privately using the [security policy](SECURITY.md).

Tenant data changes need to preserve database isolation. Follow the [migration guide](docs/migrations.md) for schema changes and add a cross-tenant test when introducing a tenant table.
