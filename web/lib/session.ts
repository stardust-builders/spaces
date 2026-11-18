import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export interface Session { sub: string; accountId: string; email: string | null; name: string | null; exp: number }
export const SESSION_COOKIE = "spaces_session";
const MAX_AGE = 60 * 60 * 24 * 14;

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET (>=32 chars) is not set");
  return s;
}
const b64 = (b: Buffer | string) => Buffer.from(b).toString("base64url");
const sign = (data: string) => b64(createHmac("sha256", secret()).update(data).digest());

export function encodeSession(s: Omit<Session, "exp">): string {
  const data = b64(JSON.stringify({ ...s, exp: Math.floor(Date.now() / 1000) + MAX_AGE }));
  return `${data}.${sign(data)}`;
}

export function decodeSession(token: string | undefined): Session | null {
  if (!token) return null;
  const [data, mac] = token.split(".");
  if (!data || !mac) return null;
  const a = Buffer.from(sign(data)), b = Buffer.from(mac);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const s = JSON.parse(Buffer.from(data, "base64url").toString()) as Session;
    return s.exp > Date.now() / 1000 ? s : null;
  } catch {
    return null;
  }
}

export async function getSession(): Promise<Session | null> {
  return decodeSession((await cookies()).get(SESSION_COOKIE)?.value);
}

export const sessionCookieOptions = { httpOnly: true, secure: true, sameSite: "lax" as const, path: "/", maxAge: MAX_AGE };
