import type { Db } from "./db.js";
import { createAccount } from "./core.js";
import { adminEmails, emailList, normalizeCode, peekCode, redeemCode, type InviteFailure } from "./invites.js";

export interface Identity { sub: string; email: string | null; emailVerified?: boolean; issuer?: string | null }
interface ResolveOptions { invite?: string; source?: string }

type HeldReason = "none" | InviteFailure["status"];
type AccountResult =
  | { kind: "account"; accountId: string }
  | { kind: "held"; reason: HeldReason; source: string; clientName: string | null; expiresAt?: string };

class RedemptionFailed extends Error {
  constructor(readonly failure: InviteFailure) { super(failure.status); }
}

async function knownAccount(db: Db, sub: string): Promise<string | undefined> {
  const [row] = await db.query<{ id: string }>(
    "select id from accounts where external_id=$1 union all select account_id from account_identities where sub=$1 limit 1", [sub]);
  return row?.id;
}

async function linkEmail(db: Db, id: Identity, email: string): Promise<string | undefined> {
  const [claimed] = await db.query<{ id: string }>(
    "update accounts set external_id=$1 where id=(select id from accounts where lower(email)=$2 and external_id is null order by created_at limit 1) returning id",
    [id.sub, email]);
  if (claimed) return claimed.id;
  const [linked] = await db.query<{ account_id: string }>([
    "insert into account_identities (sub, account_id, issuer, email)",
    "select $1, id, $3, $2 from accounts where lower(email)=$2 order by created_at limit 1",
    "on conflict (sub) do update set sub=excluded.sub returning account_id",
  ].join(" "), [id.sub, email, id.issuer ?? null]);
  return linked?.account_id;
}

async function hold(db: Db, sub: string, email: string | null, source: string, failure?: InviteFailure): Promise<AccountResult> {
  const [updated] = await db.query<{ source: string; client_name: string | null }>([
    "insert into waitlist (sub, email, source) values ($1,$2,$3)",
    "on conflict (sub) do update set email=coalesce(excluded.email,waitlist.email),",
    "source=case when waitlist.source='web' then excluded.source else waitlist.source end,",
    "last_seen=case when waitlist.last_seen <= now() - interval '1 minute' then now() else waitlist.last_seen end",
    "where waitlist.last_seen <= now() - interval '1 minute'",
    "or (waitlist.source='web' and excluded.source<>'web')",
    "or (excluded.email is not null and excluded.email is distinct from waitlist.email)",
    "returning source, client_name",
  ].join(" "), [sub, email, source]);
  const row = updated ?? (await db.query<{ source: string; client_name: string | null }>(
    "select source, client_name from waitlist where sub=$1", [sub]))[0];
  return {
    kind: "held", reason: failure?.status ?? "none", source: row.source, clientName: row.client_name,
    ...(failure?.status === "expired" ? { expiresAt: failure.expiresAt } : {}),
  };
}

/** Invite-only signup: on by default in production. With it off, `SIGNUP_CAP` still bounds open signup. */
export const inviteOnly = () => (process.env.INVITE_ONLY ?? (process.env.NODE_ENV === "production" ? "1" : "0")) === "1";

/** Maximum number of accounts for open signup (`SIGNUP_CAP`, unset = no cap). Past it, new people join the waitlist,
 *  and an invite code still lets them in. Throwaway e2e accounts don't count, so a test run can't block a real signup. */
export function signupCap(): number | null {
  const n = Number(process.env.SIGNUP_CAP);
  return Number.isInteger(n) && n >= 0 && process.env.SIGNUP_CAP?.trim() ? n : null;
}

export async function countedAccounts(db: Db): Promise<number> {
  const [r] = await db.query<{ n: number }>(
    "select count(*)::int n from accounts where email is null or email !~ '^e2e\\+[a-z0-9-]+@spacesmem\\.test$'");
  return Number(r?.n ?? 0);
}

export async function atSignupCap(db: Db): Promise<boolean> {
  const cap = signupCap();
  return cap !== null && await countedAccounts(db) >= cap;
}

/** Serialize first logins so a web and app login cannot provision twice or leave a stale waitlist row. */
async function lockIdentity(tx: Db, sub: string, verifiedEmail: string | null) {
  await tx.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", ["identity:sub:" + sub]);
  if (verifiedEmail) await tx.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", ["identity:email:" + verifiedEmail]);
}

/** Known subjects and verified email claims or links take precedence over invite-only signup. */
export async function resolveAccount(db: Db, id: Identity, opts: ResolveOptions = {}): Promise<AccountResult> {
  const email = id.email?.toLowerCase() ?? null;
  const verifiedEmail = id.emailVerified !== false ? email : null;
  const source = opts.source ?? "web";
  const known = await knownAccount(db, id.sub);
  if (known) return { kind: "account", accountId: known };

  // Admins always get in, so an admin who deleted their account can sign back in and still reach /admin.
  const bypass = verifiedEmail && [...adminEmails(), ...emailList(process.env.INVITE_BYPASS_EMAILS)].includes(verifiedEmail);
  const gated = !bypass && (inviteOnly() || await atSignupCap(db));
  try {
    return await db.transaction(async (tx) => {
      await lockIdentity(tx, id.sub, verifiedEmail);
      const existing = await knownAccount(tx, id.sub) ?? (verifiedEmail ? await linkEmail(tx, id, verifiedEmail) : undefined);
      if (existing) {
        await tx.query("delete from waitlist where sub=$1", [id.sub]);
        return { kind: "account", accountId: existing };
      }
      if (gated) {
        if (!opts.invite) return hold(tx, id.sub, email, source);
        const check = await peekCode(tx, opts.invite);
        if (check.status !== "ok") return hold(tx, id.sub, email, source, check);
      }

      const { accountId } = await createAccount(tx, { email: email ?? undefined, externalId: id.sub, gettingStarted: true });
      if (gated && opts.invite) {
        const failure = await redeemCode(tx, opts.invite, accountId);
        if (failure) throw new RedemptionFailed(failure);
        await tx.query("update accounts set invited_with=$1 where id=$2", [normalizeCode(opts.invite), accountId]);
      }
      await tx.query("delete from waitlist where sub=$1", [id.sub]);
      return { kind: "account", accountId };
    });
  } catch (error) {
    if (!(error instanceof RedemptionFailed)) throw error;
    // The redemption lost a race with another account or a revocation. Provisioning has rolled back.
    return db.transaction(async (tx) => {
      await lockIdentity(tx, id.sub, verifiedEmail);
      const existing = await knownAccount(tx, id.sub);
      return existing ? { kind: "account", accountId: existing } : hold(tx, id.sub, email, source, error.failure);
    });
  }
}
