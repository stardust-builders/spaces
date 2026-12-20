import { MCP_URL, MUSE_INSTRUCTION } from "./config";
import { CHATGPT_LINK, CLAUDE_CODE_COMMAND, CLAUDE_CODE_SETUP_COMMAND, CLAUDE_LINK, GEMINI_CONNECTORS_LINK, GEMINI_HELP, GROK_LINK, LISTING, MUSE_CONNECTORS_LINK, MUSE_TEST_PROMPT } from "./connect";

/** Per-app connect details, served at /connect.txt. The setup prompt carries the steps; this is what it points to
 *  for the app-specific part, so it can change without anyone re-copying the prompt. Written for the agent. */
export const CONNECT_GUIDE = `# Connecting Spaces to an AI app

Spaces is an MCP server: ${MCP_URL} (Streamable HTTP, OAuth sign-in, no API key). Once it's added, the user signs in
once in the browser. Find the user's app below, do what you can yourself, and give the user the exact clicks for the rest.

## Claude (including Claude Code)
- Open the official listing, add the connector, and sign in to Spaces: ${LISTING.claude}
- Manual fallback: add Spaces as a custom connector on claude.ai: ${CLAUDE_LINK}
- Or: Settings > Connectors > Add custom connector, name Spaces, URL ${MCP_URL}, then Connect and sign in.
- Claude Code loads the same connector when signed in with that Claude account. In /mcp, look for Spaces tagged claude.ai.
- Only for Claude Code sessions using an API key, which don't load claude.ai connectors: ${CLAUDE_CODE_COMMAND}
- After adding via the terminal, restart with \`claude --continue\` and say "continue", or start setup with:
  ${CLAUDE_CODE_SETUP_COMMAND}
- Sign-in: call the Spaces authenticate tool if available and give the user the link. Otherwise, use /mcp > spaces > Authenticate.

## ChatGPT
- Open the Spaces listing, choose Install plugin, and sign in to Spaces: ${LISTING.chatgpt}
- Manual fallback, only if the listing doesn't work: ${CHATGPT_LINK} > + > Add custom MCP server (older workspaces: Settings > Apps > Create),
  name Spaces, URL ${MCP_URL}, authentication OAuth, then sign in. Some plans or workspaces need developer mode turned on, or don't allow custom apps.
- After Spaces updates, use Refresh on the app so ChatGPT sees the current tools.

## Grok
- ${GROK_LINK} > add a connector > Custom, URL ${MCP_URL}, then sign in.
- Grok Build (CLI): grok mcp add --transport http spaces ${MCP_URL}. Grok Build also reads ~/.claude.json, so
  don't add Spaces twice.

## Gemini
- Open Gemini Connectors in a browser at ${GEMINI_CONNECTORS_LINK}. Choose Create custom app (or Add a custom app).
- Paste ${MCP_URL}, choose Next, review Google's connection prompts, and sign in with the user's Spaces email. Name the app Spaces and choose Connect.
- Type @ and choose Spaces in a chat to use it. Gemini asks for confirmation before saving by default.
- Custom apps need a personal Google Account with Gemini History on, and Google is still rolling them out. See ${GEMINI_HELP}.

## Muse
- Open ${MUSE_CONNECTORS_LINK}. In Muse, go to Settings > Connectors and choose the option to add a custom MCP server.
- Name it Spaces and enter ${MCP_URL}. If asked, choose Streamable HTTP and OAuth. Save, then sign in with the user's Spaces email and approve access.
- Start a new chat and ask “${MUSE_TEST_PROMPT}” Allow Muse to use Spaces if asked.
- Optional instruction to send in a Muse chat: ${MUSE_INSTRUCTION}

## Any other app
- Look in the app's settings for MCP servers, connectors, apps or integrations. Add one named Spaces with URL
  ${MCP_URL} and sign in when asked.

## After connecting
- Use get_context to see your saved profile, topics and notes.
`;
