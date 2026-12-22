import { BearerTokenAuthenticator, issueToken } from "../src/auth.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connectedApp, isConnectApp } from "../src/connect-apps.js";
import { connectedApps, hasConnectedApp } from "../src/connect-status.js";
import { logLite } from "../src/mcp.js";
import { waitlistClient } from "../src/invites.js";
import type { Db } from "../src/db.js";
import { freshDb, newPrincipal } from "./helpers.js";

describe("app connection detection", () => {
  let db: Db;
  beforeAll(async () => { db = await freshDb(); });
  afterAll(async () => { await db?.close(); });

  it("recognizes reported apps separately and keeps unknown apps separate", () => {
    expect(connectedApp("oauth:some-id", "Claude Code")).toBe("claude-code");
    expect(connectedApp("oauth:some-id", "claude-ai")).toBe("claude");
    expect(connectedApp("oauth:some-id", "openai-mcp")).toBe("chatgpt");
    expect(connectedApp("oauth:some-id", "openai-mcp (Codex)")).toBe("other");
    expect(connectedApp("cursor-laptop", null)).toBe("other");
    expect(connectedApp("oauth:client_01M8BTC9", "Cursor")).toBe("grok"); // Grok's connectors report exactly "Cursor"
    expect(connectedApp("oauth:client_X", "cursor-vscode")).toBe("other"); // Cursor is no longer a supported app
    expect(connectedApp("oauth:some-id", "Instinct")).toBe("instinct");
    expect(connectedApp("oauth:some-id", "Another client")).toBe("other");
    expect(isConnectApp("constructor")).toBe(false);
  });

  it("shows friendly labels for waitlist sources", () => {
    expect(waitlistClient("mcp:some-id", "Claude-ai")).toBe("Claude");
    expect(waitlistClient("mcp:some-id", "MCP Server Test")).toBeNull();
    expect(waitlistClient("web", "Claude-ai")).toBeNull();
  });

  it("counts a Claude Code handshake toward the unified Claude option", async () => {
    const principal = await newPrincipal(db, "oauth:claude-test");
    const other = await newPrincipal(db, "other-account");
    const since = new Date(Date.now() - 1000).toISOString();
    expect(await hasConnectedApp(db, principal.accountId, "claude", since)).toBe(false);
    await logLite(db, { principal, clientInfo: { name: "Claude Code" } }, "initialize", true, null, 0);
    expect(await hasConnectedApp(db, principal.accountId, "claude", since)).toBe(true);
    expect(await hasConnectedApp(db, principal.accountId, "claude-code", since)).toBe(true);
    expect(await connectedApps(db, principal.accountId)).toEqual(["claude"]);
    expect(await hasConnectedApp(db, principal.accountId, "other", since)).toBe(false);
    expect(await hasConnectedApp(db, other.accountId, "claude", since)).toBe(false);
  });

  it("counts only current, successful activity from a real app", async () => {
    const principal = await newPrincipal(db, "grok-test");
    const token = await issueToken(db, principal.accountId, "grok-test");
    const authenticator = new BearerTokenAuthenticator(db);
    expect(await authenticator.authenticate(new Request("https://example.test/mcp", {
      headers: { authorization: `Bearer ${token}` },
    }))).toMatchObject({ accountId: principal.accountId });
    const since = new Date(Date.now() - 1000).toISOString();
    await db.query(
      "insert into calls (account_id, agent_id, tool, ok, ts) values ($1, $2, 'initialize', true, now() - interval '1 day')",
      [principal.accountId, principal.agentClientId]);
    await logLite(db, { principal }, "get_context", false, "test_error", 0);
    await logLite(db, { principal: { ...principal, agentClientId: "web:grok" } }, "remember", true, null, 0);
    expect(await hasConnectedApp(db, principal.accountId, "grok", since)).toBe(false);
    await logLite(db, { principal }, "get_context", true, null, 0);
    expect(await hasConnectedApp(db, principal.accountId, "grok", since)).toBe(true);
  });
});

it("keeps ChatGPT apps as ChatGPT when they report the Codex client name, and real Codex as other", () => {
  expect(connectedApp("oauth:https://chatgpt.com/oauth/z4MytlUxxkp3/client.json", "openai-mcp (Codex)")).toBe("chatgpt");
  expect(connectedApp("oauth:https://chatgpt.com/oauth/codex/client.json", "codex-mcp-client")).toBe("other");
  expect(connectedApp("oauth:client_01ABC", "openai-mcp (Codex)")).toBe("other");
});

it("keeps Gemini's name when it later reports the generic \"mcp\"", async () => {
  const db = await freshDb();
  const principal = await newPrincipal(db, "oauth:client_gemini");
  await logLite(db, { principal, clientInfo: { name: "mcp" } }, "initialize", true, null, 0);
  expect(await connectedApps(db, principal.accountId)).toEqual(["other"]);
  await logLite(db, { principal, clientInfo: { name: "Gemini" } }, "initialize", true, null, 0);
  await logLite(db, { principal, clientInfo: { name: "mcp" } }, "initialize", true, null, 0);
  expect(await connectedApps(db, principal.accountId)).toEqual(["gemini"]);
  await db.close();
});

it("recognizes Muse by its platform.muse.ai sign-in client, whatever name it reports", () => {
  expect(connectedApp("oauth:https://platform.muse.ai/oauth/client-metadata.json", "Meta Platform MCP Snapshot")).toBe("muse");
  expect(connectedApp("oauth:https://platform.muse.ai/oauth/client-metadata.json", "Muse")).toBe("muse");
});
