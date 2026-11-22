import { MCP_URL } from "./config";

// These links carry only the public server URL.
export const CLAUDE_LINK = `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Spaces&connectorUrl=${encodeURIComponent(MCP_URL)}`;
export const CHATGPT_LINK = "https://chatgpt.com/plugins";
export const GROK_LINK = "https://grok.com/connectors";
export const CURSOR_LINK = `cursor://anysphere.cursor-deeplink/mcp/install?name=spaces&config=${encodeURIComponent(btoa(JSON.stringify({ url: MCP_URL })))}`;
export const CLAUDE_CODE_COMMAND = `claude mcp add --transport http --scope user spaces ${MCP_URL}`;
export const CHATGPT_PLAN_NOTE = "Full custom MCP access, including saving notes, requires Business, Enterprise, or Edu with the necessary workspace permissions. If your account offers developer mode, enable it to add custom MCP apps.";
