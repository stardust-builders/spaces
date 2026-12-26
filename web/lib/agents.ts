import { chatgptOAuthKind, isGrokConnector } from "../../src/connect-apps";
// Agent kind (for icons) from the stable agent id + the client name the app reports. Display names don't matter here.
export type AgentKind = "chatgpt" | "codex" | "claude" | "claude-code" | "cursor" | "grok" | "gemini" | "muse" | "you" | "spaces" | "generic";

export function agentKind(agentId: string | null | undefined, clientName?: string | null): AgentKind {
  const s = `${agentId ?? ""} ${clientName ?? ""}`;
  if (!agentId) return "generic";
  if (agentId === "web" || agentId.startsWith("web")) return "you";
  if (agentId === "spaces" || agentId === "librarian" || agentId === "system" || agentId.startsWith("system:")) return "spaces";
  const kind = chatgptOAuthKind(agentId);
  if (kind) return kind;
  if (isGrokConnector(clientName)) return "grok";
  if (/claude.?code/i.test(s)) return "claude-code";
  if (/claude/i.test(s)) return "claude";
  if (/openai|chatgpt/i.test(s)) return "chatgpt";
  if (/cursor/i.test(s)) return "cursor";
  if (/codex/i.test(s)) return "codex";
  if (/grok|xai/i.test(s)) return "grok";
  if (/\bgemini\b/i.test(s)) return "gemini";
  if (/\bmuse\b/i.test(s)) return "muse";
  return "generic";
}

export const KIND_MARK: Record<AgentKind, string> = {
  chatgpt: "openai", codex: "claudecode", claude: "claude", "claude-code": "claudecode", cursor: "cube", grok: "grok", gemini: "plug", muse: "plug", you: "", spaces: "", generic: "plug",
};
