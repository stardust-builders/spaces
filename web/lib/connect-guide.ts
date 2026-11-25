import { MCP_URL } from "./config";
import { CHATGPT_LINK, CLAUDE_CODE_COMMAND, CLAUDE_CODE_SETUP_COMMAND, CLAUDE_LINK, CURSOR_LINK, GROK_LINK } from "./connect";

/** Per-app connect details, served at /connect.txt. The setup prompt carries the steps; this is what it points to
 *  for the app-specific part, so it can change without anyone re-copying the prompt. Written for the agent. */
export const CONNECT_GUIDE = `# Connecting Spaces to an AI app

Spaces is an MCP server: ${MCP_URL} (Streamable HTTP, OAuth sign-in, no API key). Once it's added, the user signs in
once in the browser. Find the user's app below, do what you can yourself, and give the user the exact clicks for the rest.

## Claude Code
- Add it for every project: ${CLAUDE_CODE_COMMAND}
- Claude Code loads MCP servers only when a session starts. If you just added Spaces in this session, you can't sign in
  or call it until a restart: tell the user to quit and run \`claude --continue\`, then say "continue".
- To skip that restart next time, the user can start setup from a terminal instead:
  ${CLAUDE_CODE_SETUP_COMMAND}
- Sign-in: if you have an authenticate tool for Spaces, call it and give the user the link. Otherwise: type /mcp,
  choose spaces, then Authenticate.

## Claude (claude.ai, desktop and mobile apps)
- The user adds it as a custom connector (on a computer, not the phone): ${CLAUDE_LINK}
- Or: Settings > Connectors > Add custom connector, name Spaces, URL ${MCP_URL}, then Connect and sign in.
- New chats pick it up; the current chat may need to be reopened.

## ChatGPT
- Settings > Apps (or Plugins) > + > add an app named Spaces with URL ${MCP_URL}, then sign in. ${CHATGPT_LINK}
- Some plans or workspaces need developer mode turned on, or don't allow custom apps.
- After Spaces updates, use Refresh on the app so ChatGPT sees the current tools.

## Cursor
- One-click install: ${CURSOR_LINK}
- Or add to ~/.cursor/mcp.json: {"mcpServers": {"spaces": {"url": "${MCP_URL}"}}}, then sign in when asked.

## Grok
- ${GROK_LINK} > add a connector > Custom, URL ${MCP_URL}, then sign in.
- Grok Build (CLI): grok mcp add --transport http spaces ${MCP_URL}. Grok Build also reads ~/.claude.json, so
  don't add Spaces twice.

## Any other app
- Look in the app's settings for MCP servers, connectors, apps or integrations. Add one named Spaces with URL
  ${MCP_URL} and sign in when asked.

## After connecting
- Call get_context first, then follow the rules it returns.
`;
