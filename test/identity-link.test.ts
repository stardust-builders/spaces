import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Db } from "../src/db.js";
import { createAccount } from "../src/core.js";
import { resolveAccount } from "../src/identity.js";
import { freshDb } from "./helpers.js";

let db: Db;
beforeAll(async () => {
  db = await freshDb();
  vi.stubEnv("INVITE_ONLY", "0");
  vi.stubEnv("SIGNUP_CAP", "");
  vi.stubEnv("ADMIN_EMAILS", "");
  vi.stubEnv("INVITE_BYPASS_EMAILS", "");
});
afterAll(() => { vi.unstubAllEnvs(); });

const identities = (accountId: string) => db.query("select sub from account_identities where account_id=$1", [accountId]);
const externalId = async (accountId: string) => (await db.query("select external_id from accounts where id=$1", [accountId]))[0].external_id;

describe("linking sign-ins to existing accounts by email", () => {
  it("an unverified email never claims an unclaimed account", async () => {
    const victim = await createAccount(db, { email: "Victim@Example.com" }); // e.g. pre-provisioned, external_id null
    const r = await resolveAccount(db, { sub: "attacker_1", email: "victim@example.com", emailVerified: false, issuer: "x" });
    expect(r).toMatchObject({ kind: "account" });
    expect((r as { accountId: string }).accountId).not.toBe(victim.accountId);
    expect(await externalId(victim.accountId)).toBeNull();
    expect(await identities(victim.accountId)).toEqual([]);
  });

  it("an unverified email never links to an account someone already signed in to", async () => {
    const owner = await resolveAccount(db, { sub: "owner_1", email: "owner@example.com", emailVerified: true });
    expect(owner).toMatchObject({ kind: "account" });
    const ownerId = (owner as { accountId: string }).accountId;
    const r = await resolveAccount(db, { sub: "attacker_2", email: "OWNER@example.com", emailVerified: false, issuer: "x" });
    expect((r as { accountId: string }).accountId).not.toBe(ownerId);
    expect(await identities(ownerId)).toEqual([]);
    // Signing in again with the same unverified identity keeps it on its own account.
    expect(await resolveAccount(db, { sub: "attacker_2", email: "owner@example.com", emailVerified: false })).toEqual(r);
    // The same email, verified, does link.
    expect(await resolveAccount(db, { sub: "owner_2", email: "owner@example.com", emailVerified: true })).toEqual({ kind: "account", accountId: ownerId });
    expect(await identities(ownerId)).toEqual([{ sub: "owner_2" }]);
  });
});
