// src/db.ts (shared with the MCP server) lazily imports PGlite for local dev; the web app never uses it.
declare module "@electric-sql/pglite";
declare module "@electric-sql/pglite/contrib/pg_trgm";
