import { MCP_URL, WEB_URL } from "./config";

// Official directory listings (live 2026-12-14). Connect opens these; the custom-connector links stay as manual fallbacks.
export const LISTING: { claude: string | null; chatgpt: string | null } = {
  claude: "https://claude.ai/directory/connectors/spaces-shared-ai-context",
  chatgpt: "https://chatgpt.com/plugins/plugin_asdk_app_6b03313866e88191a0f56dab0ca35207", // the public listing; opens without a login
};
/** Where each app keeps custom instructions. On a phone these must be universal links, or they open the website instead
 *  of the app (checked against each app's apple-app-site-association, 2026-12-20): ChatGPT routes
 *  /settings/personalization to the app; Claude routes only /new#settings*, which opens the app's Settings. */
export const SETTINGS_LINK = { claude: "https://claude.ai/settings", chatgpt: "https://chatgpt.com/#settings/Personalization" } as const;
export const PHONE_SETTINGS_LINK = { claude: "https://claude.ai/new#settings", chatgpt: "https://chatgpt.com/settings/personalization" } as const;

export const CLAUDE_LINK = `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Spaces&connectorUrl=${encodeURIComponent(MCP_URL)}`;
export const CHATGPT_LINK = "https://chatgpt.com/plugins";
export const GEMINI_LINK = "https://gemini.google.com/";
export const GEMINI_CONNECTORS_LINK = "https://gemini.google.com/customize/connectors";
export const GEMINI_HELP = "https://support.google.com/gemini/answer/17209137";
export const MUSE_LINK = "https://muse.ai/";
export const MUSE_CONNECTORS_LINK = `${MUSE_LINK}?settings_tab=connectors`;
/** Opens a Muse chat (muse.ai/chat is a universal link, so phones open the app). Muse documents no way to prefill the
 *  message, so the button also copies it; ?q= is passed in case Muse picks it up and is harmless if it doesn't. */
export const museChat = (text: string) => `${MUSE_LINK}chat?q=${encodeURIComponent(text.replace(/\s*\n+\s*/g, " "))}`;
export const MUSE_TEST_PROMPT = "What’s saved in my Spaces memory?";
export const GROK_LINK = "https://grok.com/connectors";
/** Opens the person's primary Grok Bot with the text in the message box, unsent (docs.grok.com/grok-bot/deep-links; text
 *  up to 1,000 characters). The web form opens the app from any browser, where the grokbot:// scheme often does nothing,
 *  and its page explains what to do without the app. The page rejects line breaks and text over about 1,000 encoded
 *  characters (checked 2026-12-22). Pair it with a copy button. */
export const grokBotPrompt = (text: string) =>
  `https://cursor.com/grok-bot/link/v1/prompt?text=${encodeURIComponent(text.replace(/\s*\n+\s*/g, " "))}`;
export const CLAUDE_CODE_COMMAND = `claude mcp add --transport http --scope user spaces ${MCP_URL}`;
/** Adds Spaces, then starts Claude Code with the setup prompt, so the session loads Spaces from the start: the sign-in
 *  link comes back in the chat and the tools turn on without a restart. `;` so it still launches if Spaces was added before; the space before it
 *  stops zsh's paste handling (url-quote-magic) from escaping it into the URL. */
export const CLAUDE_CODE_SETUP_COMMAND = `${CLAUDE_CODE_COMMAND} ; claude "$(curl -fsSL ${WEB_URL}/setup.txt)"`;
export const VSCODE_LINK = `https://vscode.dev/redirect/mcp/install?name=spaces&config=${encodeURIComponent(JSON.stringify({ type: "http", url: MCP_URL }))}`;

export const CHAT_LINKS = {
  claude: "https://claude.ai/new",
  chatgpt: "https://chatgpt.com/#native", // "#native" is a universal link (opens the app on phones); the bare root isn't
  grok: "https://grok.com/",
  gemini: GEMINI_LINK,
  muse: `${MUSE_LINK}chat`,
};

export const GROK_BUILD_LINK = "cursor://anysphere.cursor-deeplink/mcp/install?name=spaces&config=eyJ1cmwiOiJodHRwczovL21jcC5zcGFjZXNtZW0uY29tL21jcCJ9";

export const CLAUDE_ACCOUNT_NOTE = "Also works in Claude Code when signed in with the same Claude account.";

/** Opens a new chat with the text typed in, where the app supports it (Claude's and ChatGPT's ?q=, both universal links
 *  that open the phone app, and Grok Bot's deep link). Gemini needs Spaces picked with @ first, and Muse has no such
 *  link, so those copy the text instead. */
export function chatWithText(app: string, text: string): string | null {
  if (app === "claude") return `https://claude.ai/new?q=${encodeURIComponent(text)}`;
  if (app === "chatgpt") return `https://chatgpt.com/?q=${encodeURIComponent(text)}`;
  if (app === "grok") return grokBotPrompt(text);
  if (app === "muse") return museChat(text);
  return null;
}
