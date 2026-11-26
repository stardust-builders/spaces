import { DEFAULT_MCP_URL, DEFAULT_WEB_URL } from "../../src/public-urls";
import { IMPORT_KEEP, IMPORT_SKIP } from "../../src/rules";

export const MCP_URL = process.env.NEXT_PUBLIC_MCP_URL || DEFAULT_MCP_URL;
export const SPACE_INSTRUCTION = "Before answering anything about me, check Spaces (get_context). Save durable facts with remember.";

export const INSTRUCTION_SETTINGS = {
  chatgpt: "Open Settings → Personalization → Custom instructions. Add Spaces from the + menu in your chat.",
  claude: "Open Settings → Your Claude (or Account in the older layout) and edit the custom instructions. In a new chat, enable Spaces from the + menu if needed.",
  grok: "Open Settings → Customize → Custom Instructions.",
};

/** "Connect your agent" copies this one prompt; it works in any app (see the Onboarding and Rules plan, Change 5). */
export const BOOTSTRAP_BLOCK = `Spaces is my shared memory across AI apps.
- At the start of any task about my work, projects, plans, people or preferences, call Spaces get_context once, before answering. When unsure, call it. Skip it for general questions.
- Use Spaces search only if get_context is missing something.
- When I state or settle a durable fact, decision or preference, save it with Spaces remember in the same turn: one fact per call, with names and real dates. If it updates an older note, pass that note's id as replaces_id.
- Never save passwords, account numbers, health details or other sensitive data; skip small talk and passing moods.
- Follow the rules get_context returns; they override these if newer.
- Your own memory can stay on, but Spaces is the layer my other apps share, so save there too.`;
export const SETUP_PROMPT = `Set up Spaces, my shared memory across AI apps, in this app. Do these steps in order:

If you can't connect to remote MCP servers, say so in one sentence and stop. Don't offer workarounds.

1. Connect the Spaces MCP server: ${MCP_URL} (Streamable HTTP, sign-in with OAuth, no API key). If it needs sign-in and you can start that yourself (for example with an authenticate tool for Spaces), do it and give me the sign-in link right here, then wait for me to sign in. If you're Claude Code and Spaces isn't loaded, first ask me to add the connector at claude.ai in Settings → Connectors and sign in to Claude Code with the same Claude account. Look for Spaces in /mcp. If I use Claude Code with an API key, use \`claude mcp add --transport http --scope user spaces ${MCP_URL}\` instead, then tell me to restart with \`claude --continue\` and say "continue". Only if none of that works, tell me the exact clicks to make in this app; per-app details are at ${DEFAULT_WEB_URL}/connect.txt (read it if you can).
2. Call get_context. Follow the rules it returns, and confirm my name with me. If Spaces shows more tools than get_context, search and remember, refresh or reconnect it to get the current version.
3. Add the block below to your custom instructions (or memory) so you use Spaces every time. If you can't, give it to me to paste, shortened to fit this app's limit. Tell me where to paste it in this app.
   - ChatGPT. ${INSTRUCTION_SETTINGS.chatgpt}
   - Claude. ${INSTRUCTION_SETTINGS.claude}
   - Grok. ${INSTRUCTION_SETTINGS.grok}
4. Import what you already know about me. Look everywhere you can: your memory and custom instructions, past chats you can search, and, if you can read files, my CLAUDE.md files, your memory files and my recent projects. Keep only durable facts another AI app would use to help me: ${IMPORT_KEEP.replace(/their/g, "my").replace(/they've/g, "I've").replace(/they/g, "I")}. Skip ${IMPORT_SKIP}, and skip what get_context already has. Show me at most 20 items grouped by topic, numbered, each saying where you found it. Save the ones I approve with remember, one fact per call, each with a topic, stance confirmed; "all" approves everything.
5. Finish with one line: how many notes you saved, in which topics. Then suggest I open another AI app and ask "what am I working on?" to see it already know.

Block for your instructions:
${BOOTSTRAP_BLOCK}`;
export const WORKOS_CLIENT_ID = process.env.WORKOS_CLIENT_ID ?? "client_01M7QHP9BNDM7RCBW19E8TBTQ9";
// Optional older AuthKit client kept as a sign-in fallback (/auth/login?via=fallback) while moving environments.
export const WORKOS_FALLBACK_CLIENT_ID = process.env.WORKOS_FALLBACK_CLIENT_ID || null;
// Overridable so the local harness can stand in for WorkOS (scripts/fake-workos.mjs).
export const WORKOS_API_URL = (process.env.WORKOS_API_URL || "https://api.workos.com").replace(/\/+$/, "");
