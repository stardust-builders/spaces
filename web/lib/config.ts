import { DEFAULT_MCP_URL, DEFAULT_WEB_URL } from "../../src/public-urls";
import { IMPORT_REQUEST } from "./import-prompt";

export const MCP_URL = process.env.NEXT_PUBLIC_MCP_URL || DEFAULT_MCP_URL;
export const SPACE_INSTRUCTION = "Check Spaces when I ask about my work, plans, people or preferences. Save durable facts I state or ask to keep, and tell me what you saved.";

export const INSTRUCTION_SETTINGS = {
  chatgpt: "Open Settings → Personalization → Custom instructions. Add Spaces from the + menu in your chat.",
  claude: "Open Settings → Your Claude (or Account in the older layout) and edit the custom instructions. In a new chat, enable Spaces from the + menu if needed.",
  grok: "Open Settings → Customize → Custom Instructions.",
};

/** "Connect your agent" copies this one prompt; it works in any app (see the Onboarding and Rules plan, Change 5). */
export const BOOTSTRAP_BLOCK = `Spaces is my shared memory across AI apps.
- Look up saved notes with Spaces get_context or search when I ask about my work, projects, plans, people or preferences. Skip Spaces for unrelated general questions.
- Save durable facts, decisions and preferences I state or ask to keep with Spaces remember. Save one fact per note and tell me in one line what you saved. If I ask you to ask first, ask before every save.
- If a note updates an older one, pass its ID as replaces_id. Never save secrets or sensitive personal data.`;
/** Pasted into a NEW chat after the person has added Spaces to an app themselves. Chat apps (Claude, ChatGPT, Grok)
 *  can't add a connector or edit their custom instructions from a conversation, so connecting is the person's job
 *  (per-app steps on the connect screen) and this prompt only does what an agent can: read, remember, import. */
export const FIRST_CHAT_PROMPT = `I just connected Spaces, my shared memory across AI apps. Finish setting it up here:

If you don't have the Spaces tools in this chat, tell me in one sentence to turn Spaces on from the + menu (or start a new chat), and stop.

1. Call Spaces get_context and tell me in one line what's already saved.
2. So you use Spaces in every chat, save the instructions below to your memory or custom instructions if you can. If you can't, tell me in one line where to paste them in this app.
3. Import what you already know about me. ${IMPORT_REQUEST}
4. Finish with one line: how many notes you saved, in which topics.

Instructions to keep:
${BOOTSTRAP_BLOCK}`;

/** Claude Code only (served at /setup.txt for the terminal one-liner): there the agent really can add the server itself. */
export const SETUP_PROMPT = `Set up Spaces, my shared memory across AI apps, in this app. Do these steps in order:

If you can't connect to remote MCP servers, say so in one sentence and stop. Don't offer workarounds.

1. Connect the Spaces MCP server: ${MCP_URL} (Streamable HTTP, sign-in with OAuth, no API key). If it needs sign-in and you can start that yourself (for example with an authenticate tool for Spaces), do it and give me the sign-in link right here, then wait for me to sign in. If you're Claude Code and Spaces isn't loaded, first ask me to add the connector at claude.ai in Settings → Connectors and sign in to Claude Code with the same Claude account. Look for Spaces in /mcp. If I use Claude Code with an API key, use \`claude mcp add --transport http --scope user spaces ${MCP_URL}\` instead, then tell me to restart with \`claude --continue\` and say "continue". Only if none of that works, tell me the exact clicks to make in this app; per-app details are at ${DEFAULT_WEB_URL}/connect.txt (read it if you can).
2. Call get_context to see what Spaces already has, and confirm my name with me.
3. Add the block below to your custom instructions (or memory) so you use Spaces every time. If you can't, give it to me to paste, shortened to fit this app's limit. Tell me where to paste it in this app.
   - ChatGPT. ${INSTRUCTION_SETTINGS.chatgpt}
   - Claude. ${INSTRUCTION_SETTINGS.claude}
   - Grok. ${INSTRUCTION_SETTINGS.grok}
4. Import what you already know about me. ${IMPORT_REQUEST}
5. Finish with one line: how many notes you saved, in which topics. Then suggest I open another AI app and ask "what am I working on?" to see it already know.

Block for your instructions:
${BOOTSTRAP_BLOCK}`;
export const WORKOS_CLIENT_ID = process.env.WORKOS_CLIENT_ID ?? "client_01M7QHP9BNDM7RCBW19E8TBTQ9";
// Optional older AuthKit client kept as a sign-in fallback (/auth/login?via=fallback) while moving environments.
export const WORKOS_FALLBACK_CLIENT_ID = process.env.WORKOS_FALLBACK_CLIENT_ID || null;
// Overridable so the local harness can stand in for WorkOS (scripts/fake-workos.mjs).
export const WORKOS_API_URL = (process.env.WORKOS_API_URL || "https://api.workos.com").replace(/\/+$/, "");
