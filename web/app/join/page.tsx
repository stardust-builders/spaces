import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { checkInviteForIp, takeParam } from "@/lib/invites";
import { InviteShell } from "@/components/invites/InviteShell";
import { InviteForm } from "@/components/invites/InviteForm";
import { formatCode, normalizeCode } from "../../../src/invites";
import { checkInvite, submitInvite } from "./actions";

export const metadata = { title: "You're invited to Spaces", robots: { index: false }, referrer: "same-origin" };

export default async function Join({ searchParams }: { searchParams: Promise<{ from?: string | string[]; code?: string | string[] }> }) {
  if (await getSession()) redirect("/start");
  const { from, code } = await searchParams;
  const raw = takeParam(code)?.slice(0, 64) ?? "";
  const normalized = normalizeCode(raw);
  const input = normalized ? formatCode(normalized) : raw;
  const feedback = raw ? await checkInviteForIp(raw) : null;
  const name = (takeParam(from) ?? "").slice(0, 100).replace(/[^\p{L} -]/gu, "").replace(/ +/g, " ").trim()
    .replace(/(^|[ -])\p{L}/gu, (letter) => letter.toUpperCase()).slice(0, 30).trimEnd();

  return (
    <InviteShell>
      {!raw && /\p{L}/u.test(name) && <p className="invite-chip">{name} invited you</p>}
      <InviteForm mode="join" initial={{ input, feedback }} check={checkInvite} action={submitInvite} />
      <p className="invite-note mut sm">Continue with Google, or with an email and password.</p>
      <ol className="invite-steps sm mut">
        <li>Create your account</li>
        <li>Connect your first AI app</li>
        <li>Watch it save its first note</li>
      </ol>
      <p className="invite-note sm">Already have an account? <a className="invite-link" href="/auth/login">Sign in</a></p>
    </InviteShell>
  );
}
