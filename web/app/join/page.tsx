import { redirect } from "next/navigation";
import { getPending, getSession } from "@/lib/session";
import { checkInviteForIp, takeParam } from "@/lib/invites";
import { InviteShell } from "@/components/invites/InviteShell";
import { InviteForm } from "@/components/invites/InviteForm";
import { isConnectApp } from "../../../src/connect-apps";
import { formatCode, normalizeCode } from "../../../src/invites";
import { checkInvite, submitInvite } from "./actions";
import { activate } from "../activate/actions";

export const metadata = { title: "You're invited to Spaces", robots: { index: false }, referrer: "same-origin" };

export default async function Join({ searchParams }: { searchParams: Promise<{ from?: string | string[]; app?: string | string[]; code?: string | string[]; auth_error?: string | string[] }> }) {
  if (await getSession()) redirect("/start");
  const [{ from, code, app, auth_error }, pending] = await Promise.all([searchParams, getPending()]);
  const raw = takeParam(code)?.slice(0, 64) ?? "";
  const normalized = normalizeCode(raw);
  const input = normalized ? formatCode(normalized) : raw;
  const feedback = raw ? await checkInviteForIp(raw) : null;
  const name = (takeParam(from) ?? "").slice(0, 100).replace(/[^\p{L} -]/gu, "").replace(/ +/g, " ").trim()
    .replace(/(^|[ -])\p{L}/gu, (letter) => letter.toUpperCase()).slice(0, 30).trimEnd();

  return (
    <InviteShell account={pending ? pending.email : undefined}>
      {!raw && /\p{L}/u.test(name) && <p className="invite-chip">{name} invited you</p>}
      <InviteForm key={input} mode="join" signInFailed={Boolean(auth_error)} initial={{ input, feedback }} check={checkInvite} action={submitInvite}
        fromLink={Boolean(raw)} app={isConnectApp(takeParam(app)) ? takeParam(app) : undefined} redeem={pending ? activate : undefined} />
    </InviteShell>
  );
}
