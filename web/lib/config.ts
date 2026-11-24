import { DEFAULT_MCP_URL } from "../../src/public-urls";

export const MCP_URL = process.env.NEXT_PUBLIC_MCP_URL || DEFAULT_MCP_URL;
/** "Connect your agent" copies this one prompt; it works in any app (see the Onboarding and Rules plan, Change 5). */
export const BOOTSTRAP_BLOCK = `Spaces is my shared memory across AI apps.
- At the start of any task about my work, projects, people or preferences, call Spaces get_context first, before answering. When unsure, call it.
- Follow the rules get_context returns; they override these if newer.
- Save durable decisions, preferences and project facts with Spaces remember in the same turn: one fact per note, with names and dates. Skip secrets, small talk and temporary progress.
- Spaces is the source of truth for project context; don't save it only to app-local memory.
- Ask before overwriting or archiving anything.`;
export const SETUP_PROMPT = `Set up Spaces, my shared memory across AI apps, in this app. Do these steps in order:

1. Connect the Spaces MCP server: ${MCP_URL} (Streamable HTTP, sign-in with OAuth, no API key). If you can't add it yourself, tell me the exact clicks to make in this app, then wait for me.
2. Call get_context. Follow the rules it returns, and confirm my name with me.
3. Add the block below to your custom instructions (or memory) so you use Spaces every time. If you can't, give it to me to paste, shortened to fit this app's limit.
4. Offer to import what you already know about me. Show me the items first and save only the ones I approve, with remember.
5. Finish with a one-line summary of what you set up.

Block for your instructions:
${BOOTSTRAP_BLOCK}`;
export const WORKOS_CLIENT_ID = process.env.WORKOS_CLIENT_ID ?? "client_01M7QHP9BNDM7RCBW19E8TBTQ9";
// Optional older AuthKit client kept as a sign-in fallback (/auth/login?via=fallback) while moving environments.
export const WORKOS_FALLBACK_CLIENT_ID = process.env.WORKOS_FALLBACK_CLIENT_ID || null;
// Overridable so the local harness can stand in for WorkOS (scripts/fake-workos.mjs).
export const WORKOS_API_URL = (process.env.WORKOS_API_URL || "https://api.workos.com").replace(/\/+$/, "");
