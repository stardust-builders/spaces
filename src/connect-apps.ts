export const APP_NAMES = {
  claude: "Claude",
  chatgpt: "ChatGPT",
  cursor: "Cursor",
  grok: "Grok",
  "claude-code": "Claude Code",
  instinct: "Instinct",
  other: "Something else",
} as const;

export type ConnectApp = keyof typeof APP_NAMES;

export function isConnectApp(value: unknown): value is ConnectApp {
  return typeof value === "string" && Object.hasOwn(APP_NAMES, value);
}

const APP_MATCHES: [Exclude<ConnectApp, "other">, RegExp][] = [
  ["claude-code", /claude[\s_-]*code/i],
  ["claude", /claude/i],
  ["chatgpt", /chatgpt|openai/i],
  ["cursor", /cursor/i],
  ["grok", /grok|\bxai\b/i],
  ["instinct", /instinct/i],
];

export function connectedApp(agentId: string, clientName: string | null): ConnectApp {
  for (const label of [clientName, agentId]) {
    if (!label) continue;
    const match = APP_MATCHES.find(([, pattern]) => pattern.test(label));
    if (match) return match[0];
  }
  return "other";
}
