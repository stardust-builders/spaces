import Link from "next/link";

export function InviteShell({ account, children }: { account?: string | null; children: React.ReactNode }) {
  return (
    <div className="invite-shell">
      <header className="invite-header">
        <Link className="logo" href="/"><i aria-hidden="true" />Spaces</Link>
        {account !== undefined ? (
          <div className="invite-identity">
            {account && <span className="mut sm">{account}</span>}
            <a className="btn btn-ghost" href="/auth/logout?next=/activate">Sign out</a>
          </div>
        ) : <a className="btn btn-ghost" href="/auth/login">Sign in</a>}
      </header>
      <main id="main" className="invite-card">{children}</main>
    </div>
  );
}
