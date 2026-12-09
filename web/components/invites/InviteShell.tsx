import Link from "next/link";
import { SpacesMark } from "@/components/Brand";
import { SignOutButton } from "@/components/ui/client";

/** Join / activate frame: mockup D1/M1. Logo top-left, the form centered (bottom on phones), terms underneath.
 *  Someone signed in but waiting for a code sees who they are under the form, so the header stays as designed. */
export function InviteShell({ account, signOutTo = "/activate", children }: { account?: string | null; signOutTo?: string; children: React.ReactNode }) {
  return (
    <div className="invite-shell">
      <header className="invite-header">
        <Link className="invite-logo" href="/"><SpacesMark size={22} /><span>Spaces</span></Link>
      </header>
      <main id="main" className="invite-card">
        {children}
        {account !== undefined && <div className="invite-account">
          {account ? <>Signed in as <strong>{account}</strong>. </> : null}
          <SignOutButton className="invite-signout" next={signOutTo}>{account ? "Not you?" : "Sign out"}</SignOutButton>
        </div>}
      </main>
      <p className="invite-terms">By continuing you agree to the <Link href="/terms">Terms</Link> and <Link href="/privacy">Privacy</Link>.</p>
    </div>
  );
}
