import Link from "next/link";
import { SpacesMark } from "@/components/Brand";
import { SignOutButton } from "@/components/ui/client";

/** Join / activate frame: mockup D1/M1. Logo top-left, the form centered (bottom on phones), terms underneath. */
export function InviteShell({ account, signOutTo = "/activate", children }: { account?: string | null; signOutTo?: string; children: React.ReactNode }) {
  return (
    <div className="invite-shell">
      <header className="invite-header">
        <Link className="invite-logo" href="/"><SpacesMark size={22} /><span>Spaces</span></Link>
        {account !== undefined && <div className="invite-identity">
          {account && <span className="invite-account mut sm" title={account}>{account}</span>}
          <SignOutButton className="btn btn-ghost" next={signOutTo} />
        </div>}
      </header>
      <main id="main" className="invite-card">{children}</main>
      <p className="invite-terms">By continuing you agree to the <Link href="/terms">Terms</Link> and <Link href="/privacy">Privacy</Link>.</p>
    </div>
  );
}
