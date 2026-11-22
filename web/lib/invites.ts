import "server-only";
import { headers } from "next/headers";
import { clientIp, hit } from "../../src/ratelimit";
import { mayTryActivation as tryActivation, normalizeCode, peekCode } from "../../src/invites";
import { canonicalWebUrl } from "../../src/public-urls";
import { db } from "./db";
import type { InviteFeedback } from "./invite-state";

export async function checkInviteForIp(value: string): Promise<InviteFeedback> {
  const code = normalizeCode(value);
  if (!code) return { status: "invalid" };
  const ip = clientIp({ headers: await headers() });
  if (await hit(db(), "invite:check:" + ip, 60) > 20) return { status: "rate_limited" };
  return peekCode(db(), code);
}

export const mayTryActivation = (sub: string, ip: string) => tryActivation(db(), sub, ip);

export const inviteBaseUrl = () => canonicalWebUrl(process.env.NEXT_PUBLIC_WEB_URL || process.env.PUBLIC_BASE_URL || process.env.PUBLIC_WEB_URL);

export const takeParam = (param?: string | string[]) => Array.isArray(param) ? param[0] : param;
