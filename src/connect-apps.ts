export const APP_NAMES = {
  claude: "Claude",
  chatgpt: "ChatGPT",
  grok: "Grok Bot",
  gemini: "Gemini",
  muse: "Muse",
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
  ["muse", /\bmuse\b/i],
  ["instinct", /instinct/i],
];

/** Public connect options, offered at signup and on Agents, best supported first (ChatGPT, then Claude; Michael, 2026-12-22).
 *  Stored app IDs may also refer to legacy options.
 *  Gemini joined signup on 2026-12-14 (Michael); it asks before saving by default, which the picker says. */
export const DAILY_APPS = ["chatgpt", "claude", "grok", "gemini", "muse"] as const satisfies readonly ConnectApp[];

export const AGENT_CONNECT_APPS = DAILY_APPS;

/** Fully supported apps, marked Official in the picker; the other daily apps are marked Beta (Michael, 2026-12-22). */
export const OFFICIAL_APPS = ["chatgpt", "claude"] as const satisfies readonly ConnectApp[];
export const isOfficialApp = (app: ConnectApp) => OFFICIAL_APPS.some((option) => option === app);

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

export function chatgptOAuthKind(agentId: string): "codex" | "chatgpt" | null {
  // ChatGPT apps sign in with a chatgpt.com client and, since Dec 2026, report clientInfo "openai-mcp (Codex)".
  // Codex itself signs in with the chatgpt.com/oauth/codex/ client, so the sign-in client decides.
  if (/^oauth:https:\/\/chatgpt\.com\/oauth\/codex\//.test(agentId)) return "codex";
  if (/^oauth:https:\/\/chatgpt\.com\//.test(agentId)) return "chatgpt";
  return null;
}

export function connectedApp(agentId: string, clientName: string | null): ConnectApp {
  if (isGrokConnector(clientName)) return "grok";
  const kind = chatgptOAuthKind(agentId);
  if (kind) return kind === "codex" ? "other" : kind;
  if (/\bcodex\b/i.test(clientName ?? "")) return "other";
  for (const label of [clientName, agentId]) {
    if (!label) continue;
    const match = APP_MATCHES.find(([, pattern]) => pattern.test(label));
    if (match) return match[0];
  }
  return "other";
}
