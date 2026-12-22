import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import type { Db } from "../src/db.js";
import { createAccount } from "../src/core.js";
import { connectedApps } from "../src/connect-status.js";
import { updateSetup } from "../src/onboarding.js";
import { disconnectAgents } from "../src/app-access.js";
import { scoped } from "../src/scope.js";
import { recognizeAppAuthorizations, revokeAllSpacesGrants } from "../web/lib/workos-app-access.js";
import { freshDb } from "./helpers.js";

vi.mock("../web/node_modules/server-only/index.js", () => ({}));

const resource = "https://spaces.stardust.builders/mcp";
const callback = "https://chatgpt.com/connector_platform_oauth_redirect";
const grant = (client_id: string, uri = callback, oauth_resource = resource) => ({
  oauth_resource, application: { client_id, id: `app_${client_id}`, redirect_uris: [{ uri }] },
});
const page = (data: ReturnType<typeof grant>[], after: string | null = null) => Response.json({ data, list_metadata: { after } });
let db: Db;

beforeAll(async () => { db = await freshDb(); });
afterAll(async () => { await db?.close(); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("recognizes the account's ChatGPT grant before any MCP calls and allows onboarding to finish", async () => {
  vi.stubEnv("WORKOS_API_KEY", "test-key");
  const p = await createAccount(db, { email: "grant@example.test", externalId: "user_grant" });
  const other = await createAccount(db, { email: "other-grant@example.test", externalId: "user_other_grant" });
  const fetchWorkOS = vi.fn(async (url: URL) => {
    if (!url.pathname.endsWith("/user_grant/authorized_applications")) return page([]);
    if (url.searchParams.has("after")) return page([grant("client_chatgpt")]);
    return page([grant("client_wrong_resource", callback, "https://example.com/mcp"),
      grant("client_lookalike", "https://chatgpt.com.example.com/connector_platform_oauth_redirect")], "page-2");
  });
  vi.stubGlobal("fetch", fetchWorkOS);

  expect(await connectedApps(db, p.accountId)).toEqual([]);
  await updateSetup(db, p.accountId, { action: "select", apps: ["chatgpt"], other_text: "" });
  await recognizeAppAuthorizations(db, p.accountId);
  await recognizeAppAuthorizations(db, p.accountId);
  expect(await connectedApps(db, p.accountId)).toEqual(["chatgpt"]);
  expect(await db.query("select agent_id from agents where account_id=$1", [p.accountId])).toEqual([{ agent_id: "oauth:client_chatgpt" }]);
  expect(await db.query("select id from calls where account_id=$1", [p.accountId])).toEqual([]);
  expect(await updateSetup(db, p.accountId, { action: "done" })).toMatchObject({ done_at: expect.any(String) });
  await recognizeAppAuthorizations(db, other.accountId);
  expect(await connectedApps(db, other.accountId)).toEqual([]);
});

it("uses the linked WorkOS environment and ignores an authorization check that raced with disconnect", async () => {
  vi.stubEnv("WORKOS_API_KEY", "test-primary");
  vi.stubEnv("WORKOS_FALLBACK_API_KEY", "test-legacy");
  const p = await createAccount(db, { email: "legacy-grant@example.test", externalId: "user_legacy_grant" });
  const agent = "oauth:client_legacy_chatgpt";
  const chatGPT = grant("client_legacy_chatgpt", "https://chatgpt.com/connector/oauth/cb_123");
  let race = false;
  vi.stubGlobal("fetch", vi.fn(async (_url: URL, init: RequestInit) => {
    if (new Headers(init.headers).get("authorization") === "Bearer test-primary") return new Response(null, { status: 404 });
    if (race) await scoped(db, p, (tx) => disconnectAgents(tx, [agent]));
    return page([chatGPT]);
  }));
  await recognizeAppAuthorizations(db, p.accountId);
  expect(await connectedApps(db, p.accountId)).toEqual(["chatgpt"]);
  race = true;
  await recognizeAppAuthorizations(db, p.accountId);
  expect(await connectedApps(db, p.accountId)).toEqual([]);
  race = false;
  await recognizeAppAuthorizations(db, p.accountId);
  expect(await connectedApps(db, p.accountId)).toEqual(["chatgpt"]);
});

it("revokes every Spaces grant when an account is deleted, so a new signup doesn't inherit ChatGPT", async () => {
  vi.stubEnv("WORKOS_API_KEY", "test-key");
  const deleted: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string | URL, init?: RequestInit) => {
    if (init?.method === "DELETE") { deleted.push(String(url).split("/").pop()!); return new Response(null, { status: 204 }); }
    return page([grant("client_chatgpt"), grant("client_other_service", callback, "https://example.com/mcp")]);
  }));
  await revokeAllSpacesGrants(["user_deleted"]);
  expect(deleted).toEqual(["app_client_chatgpt"]);
});

it("recognizes Muse's sign-in before its first request", async () => {
  vi.stubEnv("WORKOS_API_KEY", "test-key");
  const p = await createAccount(db, { email: "muse-grant@example.test", externalId: "user_muse_grant" });
  const museClient = "https://platform.muse.ai/oauth/client-metadata.json";
  vi.stubGlobal("fetch", vi.fn(async () => page([
    { oauth_resource: resource, application: { client_id: museClient, id: "app_muse", redirect_uris: [{ uri: "https://platform.muse.ai/oauth/callback" }] } },
    { oauth_resource: resource, application: { client_id: "https://platform.muse.ai.evil.test/x.json", id: "app_fake", redirect_uris: [] } },
  ])));
  await recognizeAppAuthorizations(db, p.accountId);
  expect(await connectedApps(db, p.accountId)).toEqual(["muse"]);
});
