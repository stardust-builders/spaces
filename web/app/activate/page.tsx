import Link from "next/link";
import { redirect } from "next/navigation";
import { getPending, getSession } from "@/lib/session";
import { takeParam } from "@/lib/invites";
import type { InviteFeedback } from "@/lib/invite-state";
import { InviteShell } from "@/components/invites/InviteShell";
import { InviteForm } from "@/components/invites/InviteForm";
import { activate } from "./actions";
import { atSignupCap, inviteOnly } from "../../../src/identity";
import { db } from "@/lib/db";
import { connectedApp } from "../../../src/connect-apps";
import { GoogleSignIn } from "@/components/invites/GoogleSignIn";

export const metadata = { title: "Activate your space · Spaces", robots: { index: false } };

export default async function Activate({ searchParams }: { searchParams: Promise<{ reason?: string | string[]; joined?: string | string[] }> }) {
  const params = await searchParams;
  const session = await getSession();
  if (session) {
    if (takeParam(params.joined) !== "1" || !session.activationApp) redirect("/space");
    const app = connectedApp("", session.activationApp);
    return (
      <InviteShell account={session.email} signOutTo="/">
        <h1>You’re in</h1>
        <p className="invite-intro">Your space is ready. Go back to {session.activationApp} and ask your question again.</p>
        <div className="invite-choices invite-next">
          <Link className="invite-btn invite-btn-primary" href="/space">Go to my space</Link>
          <Link className="invite-btn" href={`/start?app=${app}`}>Show me around</Link>
        </div>
      </InviteShell>
    );
  }

  const pending = await getPending();
  // Open signup with room left: a held sign-in from the invite-only days just signs in again and gets a space.
  if (pending && !inviteOnly() && !(await atSignupCap(db()).catch(() => true))) redirect("/auth/login");
  if (!pending) return (
    <InviteShell>
      <h1>Sign in to continue</h1>
      <p className="invite-intro">If you started in your AI app, use the same email here.</p>
      <GoogleSignIn next="/activate" />
    </InviteShell>
  );

  // Past this point with open signup means the signup cap is reached: the person is on the waitlist.
  const full = !inviteOnly();
  const reason = takeParam(params.reason);
  let feedback: InviteFeedback | null = null;
  if (reason === "used" || reason === "invalid" || reason === "rate_limited") feedback = { status: reason };
  if (reason === "expired") feedback = { status: "expired", expiresAt: pending.expiresAt ?? "" };

  return (
    <InviteShell account={pending.email}>
      <InviteForm mode="activate" initial={{ input: "", feedback }} action={activate} full={full} />
      <p className="invite-footer"><strong>No code yet?</strong> {pending.email
        ? "You’re on the waitlist. We’ll email you when a spot opens up."
        : full ? "You’re on the waitlist. Sign in again later to check for a spot."
        : "Ask someone who uses Spaces to invite you."}</p>
    </InviteShell>
  );
}
