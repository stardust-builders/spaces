export const MCP_URL = "https://spaces-phi-nine.vercel.app/mcp";
export const SETUP_PROMPT = `Add the Spaces MCP server so you can read and write my shared context.
The server is available over HTTP at ${MCP_URL} (OAuth).
Configure it for the agent I'm using, then authenticate to it.
Once connected, call the get_context tool and follow its instructions.`;
export const WORKOS_CLIENT_ID = process.env.WORKOS_CLIENT_ID ?? "client_01M7QHP9BNDM7RCBW19E8TBTQ9";
// Optional older AuthKit client kept as a sign-in fallback (/auth/login?via=fallback) while moving environments.
export const WORKOS_FALLBACK_CLIENT_ID = process.env.WORKOS_FALLBACK_CLIENT_ID || null;
