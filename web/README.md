# Spaces web

The Next.js web app shares a Postgres database with the MCP server. For local development with synthetic accounts and notes, use the [seeded web harness](../docs/dev-web.md).

## Deploy your own instance

Install dependencies at the repository root and with `npm ci --prefix web`. Build and run with `npm run build --prefix web` and `npm run start --prefix web`. For a Vercel deployment, set the project root to `web` and enable access to files outside that root so the app can import `../src`.

Set the variables in [`.env.example`](.env.example) for your deployment. Use the MCP server's database and restricted runtime login. Generate a unique `SESSION_SECRET` of at least 32 characters, for example with `openssl rand -hex 32`. Set `WORKOS_CLIENT_ID` to your own AuthKit client and allow `<web-origin>/auth/callback` as a redirect URI. The sign-in flow uses PKCE. Set the public web and MCP URLs before building.
