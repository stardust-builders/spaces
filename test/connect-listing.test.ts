import { expect, it } from "vitest";
import { CHATGPT_LINK, LISTING } from "../web/lib/connect.js";
import { CONNECT_GUIDE } from "../web/lib/connect-guide.js";
import { MCP_URL } from "../web/lib/config.js";

// The public listings (checked 2026-12-14: the ChatGPT one renders "Spaces – Shared AI Context" without a login).
const CHATGPT_LISTING = "https://chatgpt.com/plugins/plugin_asdk_app_6b03313866e88191a0f56dab0ca35207";
const CLAUDE_LISTING = "https://claude.ai/directory/connectors/spaces-shared-ai-context";

it("Claude and ChatGPT both connect through their official listings", () => {
  expect(LISTING.chatgpt).toBe(CHATGPT_LISTING);
  expect(LISTING.claude).toBe(CLAUDE_LISTING);
});

it("/connect.txt points Claude users to the plugin first and the custom connector second", () => {
  const claude = CONNECT_GUIDE.slice(CONNECT_GUIDE.indexOf("## Claude"), CONNECT_GUIDE.indexOf("## ChatGPT"));
  const listing = claude.indexOf(CLAUDE_LISTING);
  expect(listing).toBeGreaterThan(-1);
  expect(claude.indexOf("Manual fallback")).toBeGreaterThan(listing);
});

it("/connect.txt points ChatGPT users to the listing first and the manual steps second", () => {
  const chatgpt = CONNECT_GUIDE.slice(CONNECT_GUIDE.indexOf("## ChatGPT"), CONNECT_GUIDE.indexOf("## Grok"));
  const listing = chatgpt.indexOf(CHATGPT_LISTING);
  const manual = chatgpt.indexOf("Manual fallback");
  expect(listing).toBeGreaterThan(-1);
  expect(manual).toBeGreaterThan(listing);
  const fallback = chatgpt.slice(manual);
  expect(fallback).toContain(CHATGPT_LINK);
  expect(fallback).toContain(MCP_URL);
  expect(chatgpt.slice(0, manual)).not.toContain(MCP_URL);
  expect(chatgpt).toContain("developer mode");
});
