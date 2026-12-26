import { chatgptOAuthKind, isGrokConnector } from "./connect-apps.js";

/** Friendly agent names. Agent ids are credential labels (`claude-code`) or `oauth:<client_id>`;
 *  client names come from MCP clientInfo on initialize. Users can override with a display name. */
const KNOWN: [RegExp, string][] = [
  [/claude.?code/i, "Claude Code"],
  [/claude/i, "Claude"],
  [/openai|chatgpt/i, "ChatGPT"],
  [/cursor/i, "Cursor"],
  [/codex/i, "Codex"],
  [/grok/i, "Grok Bot"],
  [/windsurf|codeium/i, "Windsurf"],
  [/vscode|visual studio code|copilot/i, "VS Code"],
  [/gemini/i, "Gemini"],
  [/\bmuse\b/i, "Muse"],
  [/remote-smoke/i, "Smoke test"],
];

export function agentLabel(agentId: string | null | undefined, clientName?: string | null, displayName?: string | null): string {
  if (displayName?.trim()) return displayName.trim();
  if (!agentId) return "Unknown agent";
  if (agentId === "web" || agentId.startsWith("web:you")) return "You (web)";
  if (agentId === "web:onboarding") return "Onboarding";
  if (agentId === "spaces" || agentId === "librarian" || agentId === "system" || agentId.startsWith("system:")) return "Spaces";
  const kind = chatgptOAuthKind(agentId);
  if (kind) return kind === "codex" ? "Codex" : "ChatGPT";
  if (isGrokConnector(clientName)) return "Grok Bot";
  for (const s of [clientName, agentId]) {
    if (!s) continue;
    for (const [re, name] of KNOWN) if (re.test(s)) return name;
  }
  if (clientName?.trim()) return clientName.trim().slice(0, 40);
  const m = agentId.match(/^oauth:(.+)$/);
  return m ? `Agent ${m[1].slice(-4)}` : agentId;
}
