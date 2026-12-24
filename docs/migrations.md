# Database migrations

Migrations are SQL files in `migrations/`. The runner applies them in filename order and records them in `schema_migrations`.

1. Add a numbered migration such as `011_short_name.sql`. Keep it compatible with the previous release so the running code can continue to serve traffic while the migration runs.
2. For a tenant table, grant the needed privileges to `spaces_app`, enable and force row-level security, and add a tenant policy. Use [003_security.sql](../migrations/003_security.sql) as a reference and add an isolation test in [test/security.test.ts](../test/security.test.ts).
3. Run `npm test` and test the migration against a disposable copy of your deployment database. Apply it with the owner connection using `npm run migrate` before deploying the code that requires it.
4. Deploy the MCP server and web app against the updated schema. With additive changes, the previous code can still run against that schema if you roll back the application.

For a hosted deployment, [configure the restricted runtime connection](architecture.md#self-hosting) after the initial migrations.

## 013 · Bring your own Postgres

1. Test on disposable databases with the same roles and extensions as the deployment. Follow the owner migration procedure above for `013_storage.sql`. It adds forced tenant RLS on `space_storage`, an IDs-only function for the librarian, and hosted write guards. The restricted role still needs membership in `spaces_app`.
2. Generate one random 32-byte key (`openssl rand -hex 32`) in a secure environment. Store its 64 hexadecimal characters as the server-only `BYO_DB_ENCRYPTION_KEY` on the web app, MCP server, maintenance jobs and admin tools. Back it up securely. Replacing it without re-encrypting every configuration breaks access. Leave `BYO_DB_ALLOW_LOCAL` unset. Only non-production development and tests may set it to `1` to use literal 127.0.0.1 without TLS.
3. Allow outbound DNS and TLS Postgres traffic. Use a dedicated database and login with CREATE on the database. Install pg_trgm in public or extensions if the role cannot create it. Use a provider endpoint with a trusted certificate matching its DNS name. For private CAs, provision the trusted CA bundle with `NODE_EXTRA_CA_CERTS` on each runtime. Private IP endpoints are blocked. Use a direct connection or a session pooler. Only sslmode and channel_binding=require URL options are supported.
4. Keep AI Gateway ZDR enabled. Use `EMBEDDINGS=none`, local embeddings, or the default gateway with no custom `EMBEDDINGS_URL`. Disable request body, URL query string, SQL parameter and error payload logging in infrastructure. Verify backup, WAL, replica and log expiration before making retention commitments. A row deletion cannot purge historical snapshots.
5. Release all readers and workers together, then enable onboarding. Check a disposable account from Settings → Storage & privacy. Test Connection rolls back schema creation. Connect & Migrate requires a fresh spaces_data schema, commits the copy, reads it back, then deletes hosted content and activates routing in one control transaction. Verify hosted topics, documents, revisions and chunks are empty for that space after MCP writes, search and export. Check offline failure and recovery. Do not roll active accounts back to a server unaware of external storage.

### Recovery and maintenance

The private spaces_data schema belongs to one space. Versioned upgrades run in the external transaction. Keep src/storage-schema.ts in sync with future content migrations. The application still processes content in memory. Account, identity, call timing, agent and billing metadata stay hosted. Detailed tool telemetry is disabled for external storage.

If cutover fails, check the status before retrying. The databases do not share a distributed transaction. A committed external copy can remain after a hosted rollback. Preserve that copy and use a fresh destination for a retry. During an outage, resume the database and restore credentials or network access. The recovery page at /settings/storage loads independently. Disconnect forgets the encrypted URL and creates fresh hosted starter documents. It leaves the external database untouched. Export before disconnecting and retain a database backup for full history and embeddings.
