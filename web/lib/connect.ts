import { MCP_URL } from "./config";
import { DEFAULT_WEB_URL } from "../../src/public-urls";

// Set these when the directory listings are published. Until then, open the app's setup page.
export const LISTING: { claude: string | null; chatgpt: string | null } = { claude: null, chatgpt: null };

export const CLAUDE_LINK = `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Spaces&connectorUrl=${encodeURIComponent(MCP_URL)}`;
export const CHATGPT_LINK = "https://chatgpt.com/plugins";
export const GROK_LINK = "https://grok.com/connectors";
export const CURSOR_LINK = `cursor://anysphere.cursor-deeplink/mcp/install?name=spaces&config=${encodeURIComponent(btoa(JSON.stringify({ url: MCP_URL })))}`;
export const INSTINCT_LINK = "https://app.instinct.com";
export const CLAUDE_CODE_COMMAND = `claude mcp add --transport http --scope user spaces ${MCP_URL}`;
/** Adds Spaces, then starts Claude Code with the setup prompt, so the session loads Spaces from the start: the sign-in
 *  link comes back in the chat and the tools turn on without a restart. `;` so it still launches if Spaces was added before; the space before it
 *  stops zsh's paste handling (url-quote-magic) from escaping it into the URL. */
export const CLAUDE_CODE_SETUP_COMMAND = `${CLAUDE_CODE_COMMAND} ; claude "$(curl -fsSL ${DEFAULT_WEB_URL}/setup.txt)"`;
export const VSCODE_LINK = `https://vscode.dev/redirect/mcp/install?name=spaces&config=${encodeURIComponent(JSON.stringify({ type: "http", url: MCP_URL }))}`;

export const CHAT_LINKS = {
  claude: "https://claude.ai/new",
  chatgpt: "https://chatgpt.com/",
  grok: "https://grok.com/",
  instinct: INSTINCT_LINK,
};
