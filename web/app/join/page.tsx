import { redirect } from "next/navigation";
import { getPending, getSession } from "@/lib/session";
import { isAccountOnboarded } from "@/lib/spaces";
import { checkInviteForIp, takeParam } from "@/lib/invites";
import { InviteShell } from "@/components/invites/InviteShell";
import { InviteForm } from "@/components/invites/InviteForm";
import { isConnectApp } from "../../../src/connect-apps";
import { formatCode, normalizeCode } from "../../../src/invites";
import { checkInvite, submitInvite } from "./actions";
import { activate } from "../activate/actions";
import { atSignupCap, inviteOnly } from "../../../src/identity";
import { db } from "@/lib/db";

export const metadata = { title: "You're invited to Spaces", robots: { index: false }, referrer: "same-origin" };

export default async function Join({ searchParams }: { searchParams: Promise<{ from?: string | string[]; app?: string | string[]; code?: string | string[]; auth_error?: string | string[] }> }) {
  const session = await getSession();
  // Already a member: an invite link has nothing left to do, so open their space (or finish setup).
  if (session) redirect(await isAccountOnboarded(session.accountId).catch(() => true) ? "/space" : "/start");
  const [{ from, code, app, auth_error }, pending] = await Promise.all([searchParams, getPending()]);
  const raw = takeParam(code)?.slice(0, 64) ?? "";
  // Early access: no code needed while there is room, so /join (also an old invite link or a held sign-in) goes straight
  // to sign-up or sign-in. Only a gated signup (invite-only, or past SIGNUP_CAP) shows the code form.
  if (!inviteOnly() && !(await atSignupCap(db()).catch(() => true))) redirect(pending ? "/auth/login" : "/auth/login?signup=1");
  const normalized = normalizeCode(raw);
  const input = normalized ? formatCode(normalized) : raw;
  const feedback = raw ? await checkInviteForIp(raw) : null;
  const name = (takeParam(from) ?? "").slice(0, 100).replace(/[^\p{L} -]/gu, "").replace(/ +/g, " ").trim()
    .replace(/(^|[ -])\p{L}/gu, (letter) => letter.toUpperCase()).slice(0, 30).trimEnd();

  return (
    <InviteShell account={pending ? pending.email : undefined} signOutTo={raw ? `/join?code=${encodeURIComponent(input)}` : "/join"}>
      {!raw && /\p{L}/u.test(name) && <p className="invite-chip">{name} invited you</p>}
      <InviteForm key={input} mode="join" signInFailed={Boolean(auth_error)} initial={{ input, feedback }} check={checkInvite} action={submitInvite}
        fromLink={Boolean(raw)} app={isConnectApp(takeParam(app)) ? takeParam(app) : undefined} redeem={pending ? activate : undefined}
        full={!inviteOnly()} />
    </InviteShell>
  );
}
