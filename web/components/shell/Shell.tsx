"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "../ui/Icon";
import { Dialog, Menu } from "../ui/client";

type Counts = { review: number; topics: number; skills: number; agents: number };
type Nav = { href: string; label: string; icon: string; count?: number; badge?: boolean };

const isOn = (path: string, href: string) =>
  href === "/space" ? path === "/space" : path === href || path.startsWith(`${href}/`) || (href === "/space/topics" && path.startsWith("/space/doc"));

function NavItem({ item, path, compact }: { item: Nav; path: string; compact?: boolean }) {
  const on = isOn(path, item.href);
  return (
    <Link href={item.href} className={compact ? "tabbar-item" : "side-item"} aria-current={on ? "page" : undefined}>
      <span className="ic"><Icon name={item.icon} size={compact ? 22 : 18} />{compact && item.badge && item.count ? <span className="count tb">{item.count > 99 ? "99+" : item.count}</span> : null}</span>
      <span className="lbl">{item.label}</span>
      {!compact && item.count ? <span className={item.badge ? "count" : "side-n"}>{item.count}</span> : null}
    </Link>
  );
}

export function Shell({ spaceName, email, name, counts, children }: { spaceName: string; email: string | null; name: string | null; counts: Counts; children: ReactNode }) {
  const path = usePathname();
  const [more, setMore] = useState(false);
  useEffect(() => setMore(false), [path]);
  const main: Nav[] = [
    { href: "/space", label: "Home", icon: "home" },
    { href: "/space/review", label: "Review", icon: "review", count: counts.review, badge: true },
    { href: "/space/topics", label: "Topics", icon: "topics", count: counts.topics },
    { href: "/space/profile", label: "Profile", icon: "profile" },
    { href: "/space/skills", label: "Skills", icon: "skills", count: counts.skills },
    { href: "/space/activity", label: "Activity", icon: "activity" },
    { href: "/space/agents", label: "Agents", icon: "agents", count: counts.agents },
  ];
  const tabs = [main[0], main[1], main[2], main[5]];
  const rest: Nav[] = [main[3], main[4], main[6], { href: "/space/settings", label: "Settings", icon: "settings" }];
  const moreOn = rest.some((r) => isOn(path, r.href));
  const who = name || email || "Account";
  return (
    <div className="shell">
      <aside className="side" aria-label="Sidebar">
        <Link className="logo" href="/space" aria-label="Spaces home"><i />Spaces</Link>
        <div className="side-space" title={spaceName}><span className="eyebrow">Your space</span><b>{spaceName}</b></div>
        <nav className="side-nav" aria-label="Main">
          {main.map((it) => <NavItem key={it.href} item={it} path={path} />)}
        </nav>
        <div className="side-foot">
          <Link href="/start" className="side-item connect"><span className="ic"><Icon name="link" size={18} /></span><span className="lbl">Connect another agent</span></Link>
          <NavItem item={{ href: "/space/settings", label: "Settings", icon: "settings" }} path={path} />
          <Menu up align="left" label="Account menu" triggerClass="side-user" trigger={<>
            <span className="avatar">{who[0]?.toUpperCase()}</span>
            <span className="grow"><b>{name || "Your account"}</b><small>{email}</small></span>
            <Icon name="more" size={16} />
          </>} items={[
            { heading: email ?? "Signed in" },
            { label: "Settings", icon: "settings", href: "/space/settings" },
            { label: "Access keys", icon: "key", href: "/space/settings/keys" },
            { label: "Export", icon: "download", href: "/space/settings/export" },
            { sep: true },
            { label: "Sign out", icon: "logout", href: "/auth/logout" },
          ]} />
        </div>
      </aside>

      <header className="topbar">
        <Link className="topbar-space" href="/space"><i className="logo-dot" aria-hidden="true" /><span>{spaceName}</span></Link>
        <Link href="/start" className="btn btn-secondary btn-sm" title="Connect another agent"><Icon name="link" size={16} />Connect agent</Link>
      </header>

      <main id="main" className="main" tabIndex={-1}>
        <div className="page">{children}</div>
      </main>

      <nav className="tabbar" aria-label="Main">
        {tabs.map((it) => <NavItem key={it.href} item={it} path={path} compact />)}
        <button type="button" className="tabbar-item" aria-haspopup="dialog" aria-expanded={more} aria-current={moreOn ? "page" : undefined} onClick={() => setMore(true)}>
          <span className="ic"><Icon name="grid" size={22} /></span><span className="lbl">More</span>
        </button>
      </nav>

      <Dialog open={more} onClose={() => setMore(false)} sheet labelledBy="more-title">
        <h2 id="more-title" className="sr">More</h2>
        <nav className="sheet-nav" aria-label="More">
          {rest.map((it) => (
            <Link key={it.href} href={it.href} className="sheet-item" aria-current={isOn(path, it.href) ? "page" : undefined}>
              <Icon name={it.icon} size={20} /><span className="grow">{it.label}</span>{it.count ? <span className="side-n">{it.count}</span> : null}<Icon name="chevronRight" size={16} />
            </Link>
          ))}
          <Link href="/start" className="sheet-item"><Icon name="link" size={20} /><span className="grow">Connect another agent</span><Icon name="chevronRight" size={16} /></Link>
          <div className="sheet-sep" />
          <div className="sheet-who"><span className="avatar">{who[0]?.toUpperCase()}</span><span className="grow"><b>{name || "Your account"}</b><small>{email}</small></span></div>
          <a href="/auth/logout" className="sheet-item"><Icon name="logout" size={20} /><span className="grow">Sign out</span></a>
        </nav>
      </Dialog>
    </div>
  );
}
