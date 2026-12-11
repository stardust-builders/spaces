import { MCP_URL, WEB_URL } from "./config";

// Set these when the directory listings are published. Until then, open the app's setup page.
export const LISTING: { claude: string | null; chatgpt: string | null } = { claude: null, chatgpt: null };

export const CLAUDE_LINK = `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Spaces&connectorUrl=${encodeURIComponent(MCP_URL)}`;
export const CHATGPT_LINK = "https://chatgpt.com/plugins";
export const GEMINI_LINK = "https://gemini.google.com/";
export const GEMINI_CONNECTORS_LINK = "https://gemini.google.com/customize/connectors";
export const GEMINI_HELP = "https://support.google.com/gemini/answer/17209137";
export const GROK_LINK = "https://grok.com/connectors";
export const CLAUDE_CODE_COMMAND = `claude mcp add --transport http --scope user spaces ${MCP_URL}`;
/** Adds Spaces, then starts Claude Code with the setup prompt, so the session loads Spaces from the start: the sign-in
 *  link comes back in the chat and the tools turn on without a restart. `;` so it still launches if Spaces was added before; the space before it
 *  stops zsh's paste handling (url-quote-magic) from escaping it into the URL. */
export const CLAUDE_CODE_SETUP_COMMAND = `${CLAUDE_CODE_COMMAND} ; claude "$(curl -fsSL ${WEB_URL}/setup.txt)"`;
export const VSCODE_LINK = `https://vscode.dev/redirect/mcp/install?name=spaces&config=${encodeURIComponent(JSON.stringify({ type: "http", url: MCP_URL }))}`;

export const CHAT_LINKS = {
  claude: "https://claude.ai/new",
  chatgpt: "https://chatgpt.com/",
  grok: "https://grok.com/",
  gemini: GEMINI_LINK,
};

export const GROK_BUILD_LINK = "cursor://anysphere.cursor-deeplink/mcp/install?name=spaces&config=eyJ1cmwiOiJodHRwczovL21jcC5zcGFjZXNtZW0uY29tL21jcCJ9";

export const CLAUDE_ACCOUNT_NOTE = "Also works in Claude Code when signed in with the same Claude account.";
