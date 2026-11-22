import { randomInt } from "node:crypto";
import type { Db } from "./db.js";
import { APP_NAMES, connectedApp } from "./connect-apps.js";
import { hit } from "./ratelimit.js";

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE = /^[a-z0-9]{8}$/i;

export const DEFAULT_INVITE_DAYS = 30;
export const DEFAULT_WEB_URL = "https://spaces-web-nine.vercel.app";
export const publicWebUrl = () => process.env.PUBLIC_WEB_URL?.replace(/\/+$/, "") || DEFAULT_WEB_URL;

export function adminEmails() {
  return emailList(process.env.ADMIN_EMAILS ?? "michaelimas98@gmail.com");
}

export function emailList(value?: string) {
  return (value ?? "").split(",").map((part) => part.trim().toLowerCase()).filter(Boolean);
}

export async function mayTryActivation(db: Db, sub: string, ip: string) {
  const [byIdentity, byIp] = await Promise.all([
    hit(db, "invite:activate:sub:" + sub, 60),
    hit(db, "invite:activate:ip:" + ip, 60),
  ]);
  return byIdentity <= 5 && byIp <= 20;
}

export function normalizeCode(value: string): string | null {
  const compact = value.replace(/[\s-]/g, "");
  if (!CODE.test(compact)) return null;
  const code = compact.toUpperCase();
  return [...code].every((char) => ALPHABET.includes(char)) ? code : null;
}

export const formatCode = (code: string) => code.slice(0, 4) + "-" + code.slice(4);
export const inviteLink = (base: string, code: string) => new URL("/join?code=" + formatCode(code), base).href;

export type CodeStatus = "ok" | "invalid" | "used" | "expired" | "revoked";
export type InviteCheck =
  | { status: "ok"; inviter: string }
  | { status: "expired"; expiresAt: string }
  | { status: "invalid" | "used" | "revoked" };

export type InviteFailure = Exclude<InviteCheck, { status: "ok" }>;

const statusSql = "case when redeemed_at is not null then 'used' when revoked_at is not null then 'revoked' when expires_at <= now() then 'expired' else 'ok' end";

export async function peekCode(db: Db, rawCode: string): Promise<InviteCheck> {
  const code = normalizeCode(rawCode);
  if (!code) return { status: "invalid" };
  const [row] = await db.query<{ status: Exclude<CodeStatus, "invalid">; expires_at: Date | null; display_name: string | null }>(
    "select " + statusSql + " status, i.expires_at, a.display_name from invite_codes i left join accounts a on a.id=i.created_by where i.code=$1", [code]);
  if (!row) return { status: "invalid" };
  if (row.status === "ok") return { status: "ok", inviter: row.display_name?.trim().split(/\s+/)[0] || "Michael" };
  if (row.status === "expired") return { status: "expired", expiresAt: new Date(row.expires_at!).toISOString() };
  return { status: row.status };
}

export async function generateCodes(db: Db, { createdBy, note = "", expiresInDays = DEFAULT_INVITE_DAYS, count = 1 }: {
  createdBy: string; note?: string; expiresInDays?: number | null; count?: number;
}) {
  if (!Number.isInteger(count) || count < 1 || count > 10) throw new Error("Choose between 1 and 10 invite codes.");
  if (expiresInDays !== null && (!Number.isInteger(expiresInDays) || expiresInDays < 1 || expiresInDays > 36500))
    throw new Error("Choose a positive expiry of up to 36,500 days, or never.");

  return db.transaction(async (tx) => {
    const [creator] = await tx.query<{ email: string | null }>("select email from accounts where id=$1", [createdBy]);
    if (!creator?.email || !adminEmails().includes(creator.email.toLowerCase())) throw new Error("Only a Spaces admin can create invite codes.");
    const codes: string[] = [];
    for (let attempt = 0; codes.length < count && attempt < count + 10; attempt++) {
      const code = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
      const [row] = await tx.query<{ code: string }>(
        "insert into invite_codes (code, created_by, note, expires_at) values ($1,$2,$3,now() + make_interval(days => $4)) on conflict (code) do nothing returning code",
        [code, createdBy, note.trim().slice(0, 200), expiresInDays]);
      if (row) codes.push(row.code);
    }
    if (codes.length !== count) throw new Error("Could not generate invite codes. Try again.");
    return codes;
  });
}

export async function redeemCode(tx: Db, code: string, accountId: string): Promise<InviteFailure | null> {
  const [redeemed] = await tx.query<{ code: string }>(
    "update invite_codes set redeemed_by=$2, redeemed_at=now() where code=$1 and redeemed_at is null and revoked_at is null and (expires_at is null or expires_at>now()) returning code",
    [normalizeCode(code), accountId]);
  if (redeemed) return null;
  const check = await peekCode(tx, code);
  return check.status === "ok" ? { status: "invalid" } : check;
}

export async function revokeCode(db: Db, code: string): Promise<boolean> {
  const rows = await db.query(
    "update invite_codes set revoked_at=now() where code=$1 and redeemed_at is null and revoked_at is null and (expires_at is null or expires_at>now()) returning code",
    [normalizeCode(code)]);
  return rows.length > 0;
}

export interface AdminInvite {
  code: string;
  note: string;
  status: Exclude<CodeStatus, "invalid">;
  created_at: Date;
  expires_at: Date | null;
  redeemed_at: Date | null;
  redeemed_email: string | null;
}

export const listInvites = (db: Db) => db.query<AdminInvite>(
  "select i.code, i.note, " + statusSql + " status, i.created_at, i.expires_at, i.redeemed_at, a.email redeemed_email from invite_codes i left join accounts a on a.id=i.redeemed_by order by i.created_at desc, i.code");

export function waitlistClient(source: string, clientName?: string | null) {
  if (!source.startsWith("mcp:")) return null;
  const app = connectedApp(source.slice(4), clientName ?? null);
  return app === "other" ? null : APP_NAMES[app];
}
