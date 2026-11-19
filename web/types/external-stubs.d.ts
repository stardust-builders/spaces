// src/db.ts (shared with the MCP server) lazily imports PGlite for local dev; the web app never uses it.
declare module "@electric-sql/pglite";
declare module "@electric-sql/pglite/contrib/pg_trgm";
// The web app only needs useFormStatus from react-dom (no @types/react-dom installed).
declare module "react-dom" {
  export function useFormStatus(): { pending: boolean; data: FormData | null; method: string | null; action: unknown };
}
