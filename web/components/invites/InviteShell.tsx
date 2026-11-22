import Link from "next/link";
import { SignOutButton } from "@/components/ui/client";

export function InviteShell({ account, children }: { account?: string | null; children: React.ReactNode }) {
  return (
    <div className="invite-shell">
      <header className="invite-header">
        <Link className="logo" href="/"><i aria-hidden="true" />Spaces</Link>
        {account !== undefined ? (
          <div className="invite-identity">
            {account && <span className="mut sm">{account}</span>}
            <SignOutButton className="btn btn-ghost" next="/activate" />
          </div>
        ) : <a className="btn btn-ghost" href="/auth/login">Sign in</a>}
      </header>
      <main id="main" className="invite-card">{children}</main>
    </div>
  );
}
