import Link from "next/link";
import { InviteShell } from "@/components/invites/InviteShell";
import { SignOutButton } from "@/components/ui/client";
import { logoutTarget } from "@/lib/logout";
import { takeParam } from "@/lib/invites";

export const metadata = { title: "Sign out · Spaces", robots: { index: false } };

/** Where an old GET /auth/logout link lands: signing out takes a click (a POST), never just a page load. */
export default async function SignOut({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const next = logoutTarget(takeParam((await searchParams).next));
  return (
    <InviteShell>
      <h1>Sign out of Spaces?</h1>
      <div className="invite-choices invite-next">
        <SignOutButton className="invite-btn invite-btn-primary" next={next === "/" ? undefined : next}>Sign out</SignOutButton>
        <Link className="invite-btn" href="/space">Cancel</Link>
      </div>
    </InviteShell>
  );
}
