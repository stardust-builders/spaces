"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Icon } from "../ui/Icon";
import { Menu } from "../ui/client";

export function Shell({ spaceName, email, name, children }: { spaceName: string; email: string | null; name: string | null; children: ReactNode }) {
  const path = usePathname();
  const settings = "/space/settings";
  const inSettings = path === settings || path.startsWith(`${settings}/`);
  const signOut = { label: "Sign out", icon: "logout", href: "/auth/logout" };
  return (
    <div className="shell">
      <aside className="side" aria-label="Sidebar">
        <Link className="logo" href="/space" aria-label="Spaces home"><i />Spaces</Link>
        <nav className="side-nav" aria-label="Main">
          <Link className="side-item" href="/space" aria-current={path === "/space" ? "page" : undefined}><Icon name="home" size={18} />Home</Link>
          <Link className="side-item" href={settings} aria-current={inSettings ? "page" : undefined}><Icon name="settings" size={18} />Settings</Link>
          <Link className="side-item connect" href="/start"><Icon name="link" size={18} />Connect an agent</Link>
        </nav>
        <div className="side-foot">
          <Menu up align="left" label="Account menu" triggerClass="side-user" trigger={<>
            <span className="grow"><b>{name || "Your account"}</b><small>{email}</small></span>
            <Icon name="more" size={16} />
          </>} items={[signOut]} />
        </div>
      </aside>

      <header className="topbar">
        <Link className="topbar-space" href="/space"><i className="logo-dot" aria-hidden="true" /><span>{spaceName}</span></Link>
        <Link href="/start" className="btn btn-ghost" aria-label="Connect an agent">Connect</Link>
        <Menu label="Settings and account" icon="settings" items={[
          { label: "Settings", icon: "settings", href: settings },
          signOut,
        ]} />
      </header>

      <main id="main" className="main" tabIndex={-1}>
        <div className="page">{children}</div>
      </main>
    </div>
  );
}
