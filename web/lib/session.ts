import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

/** wsid: the WorkOS (AuthKit) session id, so signing out of Spaces can end it too. */
export interface Session { sub: string; accountId: string; email: string | null; name: string | null; firstName?: string | null; emailVerified?: boolean; activationApp?: string; wsid?: string; exp: number }
export interface PendingSession {
  sub: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  firstName?: string | null;
  source: string;
  clientName: string | null;
  expiresAt?: string;
  wsid?: string;
  exp: number;
}
export const SESSION_COOKIE = "spaces_session";
export const PENDING_COOKIE = "spaces_pending";
const MAX_AGE = 60 * 60 * 24 * 14;
const PENDING_AGE = 60 * 60;

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET (>=32 chars) is not set");
  return s;
}
const b64 = (b: Buffer | string) => Buffer.from(b).toString("base64url");
const sign = (data: string) => b64(createHmac("sha256", secret()).update(data).digest());

function encode(s: Omit<Session, "exp"> | Omit<PendingSession, "exp">, maxAge: number, prefix: string) {
  const data = b64(JSON.stringify({ ...s, exp: Math.floor(Date.now() / 1000) + maxAge }));
  return `${data}.${sign(prefix + data)}`;
}

function decode<T extends { exp: number }>(token: string | undefined, prefix: string): T | null {
  if (!token) return null;
  const [data, mac, extra] = token.split(".");
  if (!data || !mac || extra !== undefined) return null;
  const a = Buffer.from(sign(prefix + data)), b = Buffer.from(mac);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const s = JSON.parse(Buffer.from(data, "base64url").toString()) as T;
    return s.exp > Date.now() / 1000 ? s : null;
  } catch {
    return null;
  }
}

export const encodeSession = (s: Omit<Session, "exp">) => encode(s, MAX_AGE, "");
export const decodeSession = (token: string | undefined) => decode<Session>(token, "");
export const encodePending = (s: Omit<PendingSession, "exp">) => encode(s, PENDING_AGE, "pending:");
export const decodePending = (token: string | undefined) => decode<PendingSession>(token, "pending:");

export async function getSession(): Promise<Session | null> {
  return decodeSession((await cookies()).get(SESSION_COOKIE)?.value);
}

export async function getPending(): Promise<PendingSession | null> {
  return decodePending((await cookies()).get(PENDING_COOKIE)?.value);
}

export const sessionCookieOptions = { httpOnly: true, secure: true, sameSite: "lax" as const, path: "/", maxAge: MAX_AGE };
export const pendingCookieOptions = { ...sessionCookieOptions, maxAge: PENDING_AGE };
