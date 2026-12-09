export const APP_NAMES = {
  claude: "Claude",
  chatgpt: "ChatGPT",
  grok: "Grok",
  gemini: "Gemini",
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
  ["grok", /grok|\bxai\b/i],
  ["gemini", /\bgemini\b/i],
  ["instinct", /instinct/i],
];

/** Public connect options. Stored app IDs may also refer to legacy options. */
export const DAILY_APPS = ["claude", "chatgpt", "grok"] as const satisfies readonly ConnectApp[];

/** Optional previews appear in Agents, outside the hands-off signup checklist. */
export const AGENT_CONNECT_APPS = [...DAILY_APPS, "gemini"] as const satisfies readonly ConnectApp[];

export function isPublicDailyApp(app: ConnectApp): app is (typeof DAILY_APPS)[number] {
  return DAILY_APPS.some((option) => option === app);
}

export function connectOption(app: ConnectApp): Exclude<ConnectApp, "claude-code"> {
  return app === "claude-code" ? "claude" : app;
}

/** The registry app a typed name refers to ("ChatGPT", "OpenAI", "Claude Code"), or null for an app Spaces doesn't support. */
export function matchApp(name: string): Exclude<ConnectApp, "other" | "claude-code"> | null {
  const app = connectOption(connectedApp(name, null));
  return app === "other" ? null : app;
}

/** Grok's connectors (Grok Bot and the Grok app's custom connectors) run on Cursor's connector service: they sign in
 *  through cursor.com/agents and report clientInfo exactly "Cursor" (User-Agent "Cursor/1.0.0"). The Cursor editor reports
 *  its own client name, so that exact name means Grok (seen in production, 2026-11-26). */
export function isGrokConnector(clientName: string | null | undefined): boolean {
  return clientName?.trim() === "Cursor";
}

export function connectedApp(agentId: string, clientName: string | null): ConnectApp {
  if (isGrokConnector(clientName)) return "grok";
  for (const label of [clientName, agentId]) {
    if (!label) continue;
    const match = APP_MATCHES.find(([, pattern]) => pattern.test(label));
    if (match) return match[0];
  }
  return "other";
}
