"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "../ui/Icon";
import { SpacesMark } from "../Brand";
import { Menu, signOut } from "../ui/client";
import { SearchDialog } from "../notes/SearchDialog";
import { TopicForm } from "../notes/TopicControls";
import { topicHref } from "@/lib/note-links";
import { ReconnectedToast, SidebarStorage } from "../storage/StorageStatus";
import type { Topic } from "@/lib/notes";

export interface ShellProps {
  account: string;
  spaceName: string;
  user: { name: string; initial: string };
  topics: Topic[];
  appCount: number;
  hasSkills: boolean;
  /** After onboarding: daily apps that still aren't connected ("blind spots"), each with a connect link. */
  coverage?: { label: string; apps: { app: string; name: string; href: string }[] };
  /** Own Postgres provider when Zero Data Retention is on. Hosted members see nothing extra. */
  storage?: string | null;
  children: ReactNode;
}

/** Any page can open search (e.g. the Home header's search button) by dispatching this event. */
export const OPEN_SEARCH = "spaces-open-search";

const activeTopic = (path: string) => {
  if (path === "/space/you") return "@you";
  const slug = path.match(/^\/space\/t\/([^/]+)/)?.[1];
  return slug ? decodeURIComponent(slug) : null;
};

export function Shell({ account, spaceName, user, topics, appCount, hasSkills, coverage, storage, children }: ShellProps) {
  const path = usePathname();
  const search = useRef<HTMLDialogElement>(null);
  const [drawer, setDrawer] = useState(false);
  const selected = activeTopic(path);
  const root = path === "/space";
  const agentsPage = path.startsWith("/space/agents");
  // About you first, then the person's own topics; Unsorted (only listed while it holds notes) goes last, since
  // Spaces files those notes itself. The Getting Started starter is no longer listed: the Onboard pill replaced it,
  // and its guide lives in Help.
  const pinned = topics.filter((t) => t.slug === "@you");
  const unsorted = topics.filter((t) => t.slug === "inbox" && t.status === "active");
  const active = topics.filter((t) => !["@you", "inbox"].includes(t.slug) && t.kind === "user" && t.status === "active");
  const finished = topics.filter((t) => !["@you", "inbox"].includes(t.slug) && t.kind === "user" && ["done", "paused"].includes(t.status));
  const openSearch = () => search.current?.dispatchEvent(new Event("spaces-search"));
  // Phone: Home, Apps and You are tab roots (the tab bar gets you back), Settings sits under You, the rest under Home.
  const back = root || selected || agentsPage && path === "/space/agents" || path === "/space/you" ? null
    : path.startsWith("/space/settings") ? { href: "/space/you", label: "You" }
    : path.startsWith("/space/agents/") ? { href: "/space/agents", label: "Apps" } : { href: "/space", label: "Home" };

  useEffect(() => {
    const topic = topics.find((t) => t.slug === selected);
    if (topic?.status && topic.status !== "archived") localStorage.setItem(`spaces.last-topic.${account}`, topic.slug);
  }, [account, selected, topics]);
  useEffect(() => {
    window.addEventListener(OPEN_SEARCH, openSearch);
    return () => window.removeEventListener(OPEN_SEARCH, openSearch);
  }, []);
  useEffect(() => { setDrawer(false); }, [path]);
  useEffect(() => {
    if (!drawer) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setDrawer(false); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [drawer]);

  const topicRow = (t: Topic) => <Link key={t.slug} className="topic-link" href={topicHref(t.slug)}
    aria-current={t.slug === selected ? "page" : undefined} onClick={() => setDrawer(false)}>
    <span>{t.title}</span><small>{t.count}</small>
  </Link>;

  return <div className={`notes-shell${root ? " notes-root" : ""}${drawer ? " topics-drawer-open" : ""}`}>
    {!root && <button type="button" className="notes-drawer-toggle btn btn-secondary btn-icon" aria-expanded={drawer} aria-controls="topic-sidebar"
      aria-label={drawer ? "Close navigation" : "Open navigation"} onClick={() => setDrawer(!drawer)}><Icon name={drawer ? "x" : "menu"} /></button>}
    {drawer && <button className="notes-drawer-backdrop" type="button" aria-label="Close navigation" onClick={() => setDrawer(false)} />}
    <aside className="topic-sidebar" id="topic-sidebar" aria-label="Space navigation">
      <header className="topic-sidebar-head">
        <Link className="space-title" href="/space"><SpacesMark size={20} /><span>{spaceName}</span></Link>
      </header>
      <button className="topic-search" type="button" onClick={openSearch}><span>Search</span><kbd>⌘K</kbd></button>
      <nav className="main-nav" aria-label="Main">
        <Link href="/space" aria-current={root ? "page" : undefined}><span>Home</span></Link>
        <Link href="/space/agents" aria-current={agentsPage ? "page" : undefined}>
          <span>Apps</span>{appCount > 0 && <small className="nav-badge">{appCount}</small>}
        </Link>
        {/* The main action in Spaces: always one tap away, not only behind Agents or a blind-spot warning. */}
        <Link className="nav-connect" href="/connect"><Icon name="plus" size={15} /><span>Connect an app</span></Link>
      </nav>
      <nav className="topic-navigation" aria-label="Topics">
        <h2>Topics</h2>
        {pinned.map(topicRow)}
        {active.map(topicRow)}
        {unsorted.map(topicRow)}
        <TopicForm triggerClass="topic-link topic-create" />
        {finished.length > 0 && <details>
          <summary>Show finished topics</summary>
          {finished.map(topicRow)}
        </details>}
      </nav>
      {coverage && <SidebarCoverage coverage={coverage} />}
      {storage && <SidebarStorage provider={storage} />}
      <footer className="sidebar-me">
        <Menu label="Account" align="left" up triggerClass="sidebar-me-trigger" trigger={<>
          <span className="avatar-dot" aria-hidden="true">{user.initial}</span><span className="grow">{user.name}</span>
        </>} items={[
          { label: "Recent activity", icon: "activity", href: "/space/activity" },
          ...(hasSkills ? [{ label: "Skills", icon: "skills", href: "/space/skills" }] : []),
          { label: "Storage & privacy", icon: "lock", href: "/settings/storage" },
          { label: "Help", icon: "info", href: "/docs" },
          { label: "Sign out", icon: "logout", onSelect: () => signOut() },
        ]} />
        <Link href="/space/settings" aria-current={path.startsWith("/space/settings") ? "page" : undefined}>Settings</Link>
      </footer>
    </aside>
    <main id="main" className="workspace-main" tabIndex={-1}>
      {back && <Link className="m-back" href={back.href}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg>{back.label}</Link>}
      {coverage && <div className="coverage-banner" role="status">
        <span className="coverage-label"><span className="coverage-ring" aria-hidden="true" />{coverage.label}</span>
        {coverage.apps.map((a) => <Link key={a.app} href={a.href} aria-label={`Connect ${a.name}`}>Connect {a.name}</Link>)}
      </div>}
      {children}
    </main>
    <TabBar path={path} />
    {storage && <ReconnectedToast />}
    <SearchDialog account={account} dialog={search} />
  </div>;
}

function SidebarCoverage({ coverage }: { coverage: NonNullable<ShellProps["coverage"]> }) {
  return <div className="sidebar-coverage" role="status">
    <p><span className="coverage-ring" aria-hidden="true" />{coverage.label}</p>
    <div>{coverage.apps.map((a) => <Link key={a.app} href={a.href}>Connect {a.name}</Link>)}</div>
  </div>;
}

/** Phone navigation (hidden from 768px up, where the sidebar takes over). You covers About you and Settings. */
function TabBar({ path }: { path: string }) {
  // Settings is a screen pushed from You: it has a back link instead of the tab bar.
  if (path.startsWith("/space/settings")) return null;
  const tab = path === "/space" ? "home" : path.startsWith("/space/agents") ? "apps"
    : path === "/space/you" || path.startsWith("/space/t/%40you") || path.startsWith("/space/t/@you") || path.startsWith("/space/settings") ? "you" : null;
  const item = (id: string, href: string, label: string, icon: ReactNode) =>
    <Link href={href} aria-current={tab === id ? "page" : undefined}>{icon}<span>{label}</span></Link>;
  const svg = (children: ReactNode) => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
  return <nav className="tabbar" aria-label="Main">
    {item("home", "/space", "Home", svg(<><path d="M4 10.5 12 4l8 6.5V20H4z" /><path d="M10 20v-6h4v6" /></>))}
    {item("apps", "/space/agents", "Apps", svg(<><rect x="4" y="4" width="7" height="7" rx="2" /><rect x="13" y="4" width="7" height="7" rx="2" /><rect x="4" y="13" width="7" height="7" rx="2" /><path d="M16.5 13.5v6M13.5 16.5h6" /></>))}
    {item("you", "/space/you", "You", svg(<><circle cx="12" cy="8.5" r="4" /><path d="M4.5 20c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5" /></>))}
  </nav>;
}
