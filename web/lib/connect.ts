import { MCP_URL, WEB_URL } from "./config";

// Official directory listings (live 2026-12-14). Connect opens these; the custom-connector links stay as manual fallbacks.
export const LISTING: { claude: string | null; chatgpt: string | null } = {
  // Public directory URL: the Claude app claims it as a universal link (unlike /plugins/id/...), so a direct tap on mobile can open the app. In a browser it shows the same listing.
  claude: "https://claude.ai/directory/connectors/spaces-shared-ai-context",
  chatgpt: "https://chatgpt.com/plugins/plugin_asdk_app_6b03313866e88191a0f56dab0ca35207", // the public listing; opens without a login
};
/** Where each app keeps both custom instructions and its own memory switch (one settings page each). */
export const SETTINGS_LINK = { claude: "https://claude.ai/settings", chatgpt: "https://chatgpt.com/#settings/Personalization" } as const;

export const CLAUDE_LINK = `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Spaces&connectorUrl=${encodeURIComponent(MCP_URL)}`;
export const CHATGPT_LINK = "https://chatgpt.com/plugins";
export const CHATGPT_CONNECTION_PROMPT = "Use Spaces to check what’s saved in my space. Call get_context and tell me if it worked.";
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
