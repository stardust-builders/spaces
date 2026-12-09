# Database migrations

Migrations are SQL files in `migrations/`. The runner applies them in filename order and records them in `schema_migrations`.

1. Add a numbered migration such as `011_short_name.sql`. Keep it compatible with the previous release so the running code can continue to serve traffic while the migration runs.
2. For a tenant table, grant the needed privileges to `spaces_app`, enable and force row-level security, and add a tenant policy. Use [003_security.sql](../migrations/003_security.sql) as a reference and add an isolation test in [test/security.test.ts](../test/security.test.ts).
3. Run `npm test` and test the migration against a disposable copy of your deployment database. Apply it with the owner connection using `npm run migrate` before deploying the code that requires it.
4. Deploy the MCP server and web app against the updated schema. With additive changes, the previous code can still run against that schema if you roll back the application.

For a hosted deployment, [configure the restricted runtime connection](architecture.md#self-hosting) after the initial migrations.
