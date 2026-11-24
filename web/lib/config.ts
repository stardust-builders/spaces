import { DEFAULT_MCP_URL } from "../../src/public-urls";

export const MCP_URL = process.env.NEXT_PUBLIC_MCP_URL || DEFAULT_MCP_URL;
export const SETUP_PROMPT = `Connect to my Spaces memory: an MCP server at ${MCP_URL}
(transport: Streamable HTTP, authentication: OAuth). Add it to the app you're running in and sign in when asked.

Once connected:
- At the start of every task, call get_context with a few words about the task, and use what it returns.
- When I tell you something durable (a preference, a decision, a fact about me or my projects), save it with remember: one short, self-contained note per call.
- To look something up, use search and read. Use write only for deliberate edits to a page.`;
export const WORKOS_CLIENT_ID = process.env.WORKOS_CLIENT_ID ?? "client_01M7QHP9BNDM7RCBW19E8TBTQ9";
// Optional older AuthKit client kept as a sign-in fallback (/auth/login?via=fallback) while moving environments.
export const WORKOS_FALLBACK_CLIENT_ID = process.env.WORKOS_FALLBACK_CLIENT_ID || null;
// Overridable so the local harness can stand in for WorkOS (scripts/fake-workos.mjs).
export const WORKOS_API_URL = (process.env.WORKOS_API_URL || "https://api.workos.com").replace(/\/+$/, "");
