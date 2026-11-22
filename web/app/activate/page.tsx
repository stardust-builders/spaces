import Link from "next/link";
import { redirect } from "next/navigation";
import { getPending, getSession } from "@/lib/session";
import { takeParam } from "@/lib/invites";
import type { InviteFeedback } from "@/lib/invite-state";
import { InviteShell } from "@/components/invites/InviteShell";
import { InviteForm } from "@/components/invites/InviteForm";
import { activate } from "./actions";

export const metadata = { title: "Activate your space · Spaces", robots: { index: false } };

export default async function Activate({ searchParams }: { searchParams: Promise<{ reason?: string | string[]; joined?: string | string[] }> }) {
  const params = await searchParams;
  const session = await getSession();
  if (session) {
    if (takeParam(params.joined) !== "1" || !session.activationApp) redirect("/space");
    return (
      <InviteShell account={session.email}>
        <h1>You're in!</h1>
        <p className="invite-intro">Your space is ready. Go back to {session.activationApp} and ask your question again. There's nothing to reconnect.</p>
        <div className="invite-next">
          <Link className="btn btn-primary" href="/space">Show me around</Link>
          <Link className="btn btn-secondary" href="/start">Connect another app</Link>
        </div>
      </InviteShell>
    );
  }

  const pending = await getPending();
  if (!pending) return (
    <InviteShell>
      <h1>Sign in to continue</h1>
      <p className="invite-intro">Use the same account you connected in your AI app, or sign in to enter your invite code.</p>
      <a className="btn btn-primary btn-lg invite-full" href="/auth/login?next=/activate">Sign in to continue</a>
    </InviteShell>
  );

  const reason = takeParam(params.reason);
  let feedback: InviteFeedback | null = null;
  if (reason === "used" || reason === "invalid" || reason === "rate_limited") feedback = { status: reason };
  if (reason === "expired") feedback = { status: "expired", expiresAt: pending.expiresAt ?? "" };

  return (
    <InviteShell account={pending.email}>
      <InviteForm mode="activate" initial={{ input: "", feedback }} action={activate} />
      <div className="invite-footer sm">
        <p><strong>No code?</strong> Spaces is a small beta for friends right now. {pending.email
          ? "We've saved your email, and Michael will get in touch if a spot opens up."
          : "Ask Michael for an invite code."}</p>
        <p className="mut">Signed in with the wrong account? <a className="invite-link" href="/auth/logout?next=/activate">Sign out</a> and try another.</p>
      </div>
    </InviteShell>
  );
}
