import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createAccount } from "../src/core.js";
import { getContext, remember } from "../src/context.js";
import { scoped, type Db } from "../src/db.js";
import { resolveAccount } from "../src/identity.js";
import { DEFAULT_INVITE_DAYS, generateCodes, formatCode, listInvites, mayTryActivation, normalizeCode, peekCode, revokeCode } from "../src/invites.js";
import { deleteAccount } from "../src/manage.js";
import { freshDb } from "./helpers.js";

let db: Db;
let admin: string;
const user = (id: string) => ({ sub: "user_" + id, email: id + "@example.com", emailVerified: true });

beforeAll(async () => {
  vi.stubEnv("INVITE_ONLY", "1");
  vi.stubEnv("ADMIN_EMAILS", " owner@example.com, SECOND@example.com ");
  vi.stubEnv("INVITE_BYPASS_EMAILS", " review@example.com,  SECOND-REVIEW@example.com ");
  db = await freshDb();
  admin = (await createAccount(db, { email: "owner@example.com", externalId: "user_owner" })).accountId;
  await db.query("update accounts set display_name='Michael Example' where id=$1", [admin]);
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await db?.close();
});

describe("invite codes", () => {
  it("limits activation attempts independently per identity and per IP", async () => {
    await db.transaction(async (tx) => {
      for (let i = 0; i < 5; i++) expect(await mayTryActivation(tx, "rate-limit-user", "identity-ip")).toBe(true);
      expect(await mayTryActivation(tx, "rate-limit-user", "different-ip")).toBe(false);
      for (let i = 0; i < 20; i++) expect(await mayTryActivation(tx, "rate-limit-user-" + i, "shared-ip")).toBe(true);
      expect(await mayTryActivation(tx, "rate-limit-new-user", "shared-ip")).toBe(false);
    });
  });

  it("normalizes typed codes, generates distinct codes, and defaults to 30 days", async () => {
    expect(normalizeCode(" k7qm - 4t x d ")).toBe("K7QM4TXD");
    for (const code of ["K7QM4T0D", "K7QM4TLD", "K7QM4TID", "K7QM4T1D", "K7QM4TOD", "K7QM4T.D", "K7QM4TD"])
      expect(normalizeCode(code)).toBeNull();

    const codes = await generateCodes(db, { createdBy: admin, count: 5 });
    expect(new Set(codes).size).toBe(5);
    expect(codes.every((code) => normalizeCode(formatCode(code)) === code)).toBe(true);
    expect(await peekCode(db, formatCode(codes[0]).toLowerCase())).toEqual({ status: "ok", inviter: "Michael" });
    const [row] = await db.query("select extract(day from expires_at-created_at)::int as days, note from invite_codes where code=$1", [codes[0]]);
    expect(row).toEqual({ days: DEFAULT_INVITE_DAYS, note: "" });
    expect(row.days).toBe(30);
  });

  it("keeps notes private, supports no expiry, and rejects non-admin issuers", async () => {
    const account = await createAccount(db, { email: "friend@example.com" });
    await expect(generateCodes(db, { createdBy: account.accountId })).rejects.toThrow("Only a Spaces admin");
    const [code] = await generateCodes(db, { createdBy: admin, expiresInDays: null, note: " Book club " });
    expect(await peekCode(db, code)).toEqual({ status: "ok", inviter: "Michael" });
    expect((await listInvites(db)).find((row) => row.code === code)).toMatchObject({ expires_at: null, note: "Book club" });
    await expect(scoped(db, account, (tx) => tx.query("select note from invite_codes"))).rejects.toThrow(/permission denied/);
    await expect(scoped(db, account, (tx) => tx.query("select email from waitlist"))).rejects.toThrow(/permission denied/);
  });

  it("reports invalid, expired and revoked, and provisions nothing for rejected codes", async () => {
    const [expired, revoked] = await generateCodes(db, { createdBy: admin, count: 2 });
    await db.query("update invite_codes set expires_at=now() - interval '1 day' where code=$1", [expired]);
    expect(await revokeCode(db, revoked)).toBe(true);
    expect(await revokeCode(db, revoked)).toBe(false);
    expect(await peekCode(db, "K7QM4TXB")).toEqual({ status: "invalid" });
    expect(await peekCode(db, expired)).toMatchObject({ status: "expired", expiresAt: expect.any(String) });
    expect(await peekCode(db, revoked)).toEqual({ status: "revoked" });
    for (const [reason, invite] of [["expired", expired], ["revoked", revoked], ["invalid", "bad"]]) {
      expect(await resolveAccount(db, user("rejected"), { invite })).toMatchObject({ kind: "held", reason });
    }
    expect(await db.query("select id from accounts where external_id='user_rejected'")).toEqual([]);
  });

  it("lets only one concurrent account use a code and keeps it used after deletion", async () => {
    const [code] = await generateCodes(db, { createdBy: admin });
    const ids = [user("race-one"), user("race-two")];
    const results = await Promise.all(ids.map((id) => resolveAccount(db, id, { invite: code })));
    const winners = results.filter((result) => result.kind === "account");
    expect(winners).toHaveLength(1);
    expect(results).toContainEqual({ kind: "held", reason: "used", source: "web", clientName: null });
    const { accountId } = winners[0];
    const [space] = await db.query<{ id: string }>("select id from spaces where account_id=$1", [accountId]);
    const [used] = await db.query("select code, redeemed_by from invite_codes where code=$1", [code]);
    expect(used).toEqual({ code, redeemed_by: accountId });
    expect(await revokeCode(db, code)).toBe(false);
    await scoped(db, { accountId, spaceId: space.id }, (tx) => deleteAccount(tx, { accountId, spaceId: space.id, actorAccountId: accountId, agentClientId: "web" }));
    expect(await peekCode(db, code)).toEqual({ status: "used" });
  });

  it("does not block deletion of an account that issued codes", async () => {
    const creator = await createAccount(db, { email: "second@example.com" });
    const [code] = await generateCodes(db, { createdBy: creator.accountId });
    await scoped(db, creator, (tx) => deleteAccount(tx, { ...creator, actorAccountId: creator.accountId, agentClientId: "web" }));
    expect(await peekCode(db, code)).toEqual({ status: "ok", inviter: "Michael" });
  });

  it("rolls back provisioning when a code fails the redemption check after the initial peek", async () => {
    const [code] = await generateCodes(db, { createdBy: admin });
    const before = await db.query("select count(*) from spaces");
    // PGlite serializes transactions. Revoke during provisioning to exercise the lost-redemption path.
    await db.exec(`
      create function test_revoke_invite() returns trigger language plpgsql as $$
      begin
        if new.external_id='user_rollback' then
          update invite_codes set revoked_at=now() where code=TG_ARGV[0];
        end if;
        return new;
      end $$;
      create trigger test_revoke_invite after insert on accounts
        for each row execute function test_revoke_invite('${code}');
    `);
    try {
      expect(await resolveAccount(db, user("rollback"), { invite: code })).toMatchObject({ kind: "held", reason: "revoked" });
      expect(await db.query("select id from accounts where external_id='user_rollback'")).toEqual([]);
      expect(await db.query("select count(*) from spaces")).toEqual(before);
      expect(await db.query("select email from waitlist where sub='user_rollback'")).toEqual([{ email: "rollback@example.com" }]);
      expect(await peekCode(db, code)).toMatchObject({ status: "ok" });
    } finally {
      await db.exec("drop trigger test_revoke_invite on accounts; drop function test_revoke_invite()");
    }
  });
});

describe("invite-only account resolution", () => {
  it("waitlists with no account or space, keeps the connector source, and limits last_seen updates", async () => {
    const id = user("waiting");
    const before = await db.query("select count(*) from spaces");
    expect(await resolveAccount(db, id)).toMatchObject({ kind: "held", reason: "none", source: "web" });
    const [first] = await db.query("select * from waitlist where sub=$1", [id.sub]);
    expect(await resolveAccount(db, id, { source: "mcp:client_claude" })).toMatchObject({ kind: "held", source: "mcp:client_claude" });
    const [second] = await db.query("select * from waitlist where sub=$1", [id.sub]);
    expect(second).toMatchObject({ email: id.email, first_seen: first.first_seen, last_seen: first.last_seen });
    await db.query("update waitlist set last_seen=now() - interval '2 minutes', dismissed_at=now() where sub=$1", [id.sub]);
    expect(await resolveAccount(db, id)).toMatchObject({ kind: "held", source: "mcp:client_claude" });
    const [later] = await db.query("select * from waitlist where sub=$1", [id.sub]);
    expect(new Date(later.last_seen).getTime()).toBeGreaterThanOrEqual(new Date(first.last_seen).getTime());
    expect(later.dismissed_at).not.toBeNull();
    expect(await db.query("select id from accounts where external_id=$1", [id.sub])).toEqual([]);
    expect(await db.query("select count(*) from spaces")).toEqual(before);
  });

  it("redeems, links the account, removes the waitlist row and seeds six starter notes", async () => {
    const id = user("activate");
    await resolveAccount(db, id);
    const [code] = await generateCodes(db, { createdBy: admin });
    const result = await resolveAccount(db, id, { invite: formatCode(code).toLowerCase() });
    expect(result.kind).toBe("account");
    if (result.kind !== "account") throw new Error("Activation failed");
    const { accountId } = result;
    expect(await db.query("select invited_with from accounts where id=$1", [accountId])).toEqual([{ invited_with: code }]);
    expect(await db.query("select sub from waitlist where sub=$1", [id.sub])).toEqual([]);
    expect(await peekCode(db, code)).toEqual({ status: "used" });

    const [space] = await db.query<{ id: string }>("select id from spaces where account_id=$1", [accountId]);
    const p = { accountId, spaceId: space.id, actorAccountId: accountId, agentClientId: "claude" };
    const seeded = await db.query(
      "select t.kind, d.shape, d.metadata, r.stance, r.agent_client_id from topics t join documents d on d.topic_id=t.id join revisions r on r.document_id=d.id where t.space_id=$1 and t.slug='getting-started'", [p.spaceId]);
    expect(seeded).toEqual(Array.from({ length: 6 }, () => ({ kind: "system", shape: "artifact", metadata: { seed_version: 1 }, stance: "confirmed", agent_client_id: "spaces" })));
    await scoped(db, p, async (tx) => {
      expect(await getContext(tx, p, "delivery of my oak countertops")).not.toContain("delivery January 12");
      const note = await remember(tx, p, { note: "Reading Piranesi on the train.", topic: "getting-started" });
      expect(note).toMatchObject({ where: "/topics/inbox/log" });
    });
  });

  it("claims and links verified email accounts, and bypasses only verified allowlisted emails", async () => {
    const existing = await createAccount(db, { email: "Existing@example.com" });
    const result = { kind: "account", accountId: existing.accountId };
    expect(await resolveAccount(db, user("existing"))).toEqual(result);
    expect(await resolveAccount(db, { sub: "user_existing", email: null })).toEqual(result);
    expect(await resolveAccount(db, { ...user("existing"), sub: "user_link" })).toEqual(result);
    expect(await resolveAccount(db, { ...user("existing"), sub: "user_unverified", emailVerified: false })).toMatchObject({ kind: "held" });
    expect(await resolveAccount(db, { ...user("review"), emailVerified: false })).toMatchObject({ kind: "held" });
    expect(await resolveAccount(db, { sub: "user_review_verified", email: "REVIEW@Example.com" })).toMatchObject({ kind: "account" });
    expect(await resolveAccount(db, user("second-review"))).toMatchObject({ kind: "account" });
    expect(await resolveAccount(db, { sub: "user_other", email: "other@example.com" })).toMatchObject({ kind: "held" });
    expect(await resolveAccount(db, { sub: "user_second_admin", email: "Second@Example.com" })).toMatchObject({ kind: "account" });
    expect(await resolveAccount(db, { sub: "user_second_admin_unverified", email: "second@example.com", emailVerified: false })).toMatchObject({ kind: "held" });
  });
});
