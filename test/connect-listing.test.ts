import { expect, it } from "vitest";
import { CHATGPT_LINK, LISTING } from "../web/lib/connect.js";
import { CONNECT_GUIDE } from "../web/lib/connect-guide.js";
import { MCP_URL } from "../web/lib/config.js";

const CHATGPT_LISTING = "https://chatgpt.com/plugins/plugin_asdk_app_6b03313866e88191a0f56dab0ca35207";

it("ChatGPT has a public listing, and Claude stays on its setup page until Anthropic approves it", () => {
  expect(LISTING.chatgpt).toBe(CHATGPT_LISTING);
  expect(LISTING.claude).toBeNull();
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
