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
import type { Topic } from "@/lib/notes";

export interface ShellProps {
  account: string;
  spaceName: string;
  user: { name: string; initial: string };
  topics: Topic[];
  appCount: number;
  reviewCount: number;
  hasSkills: boolean;
  /** After onboarding: daily apps that still aren't connected ("blind spots"), each with a connect link. */
  coverage?: { label: string; apps: { app: string; name: string; href: string }[] };
  children: ReactNode;
}

/** Any page can open search (e.g. the Home header's search button) by dispatching this event. */
export const OPEN_SEARCH = "spaces-open-search";

const activeTopic = (path: string) => {
  if (path === "/space/you") return "@you";
  const slug = path.match(/^\/space\/t\/([^/]+)/)?.[1];
  return slug ? decodeURIComponent(slug) : null;
};

export function Shell({ account, spaceName, user, topics, appCount, reviewCount, hasSkills, coverage, children }: ShellProps) {
  const path = usePathname();
  const search = useRef<HTMLDialogElement>(null);
  const [drawer, setDrawer] = useState(false);
  const selected = activeTopic(path);
  const root = path === "/space";
  const reviewing = path.startsWith("/space/review");
  const agentsPage = path.startsWith("/space/agents");
  // Inbox and About you first, then the person's own topics. The Getting Started starter is no longer listed:
  // the Onboard pill replaced it, and its guide lives in Help.
  const pinned = topics.filter((t) => (t.slug === "inbox" && t.status === "active") || t.slug === "@you")
    .sort((a, b) => (a.slug === "inbox" ? -1 : b.slug === "inbox" ? 1 : 0));
  const active = topics.filter((t) => !["@you", "inbox"].includes(t.slug) && t.kind === "user" && t.status === "active");
  const finished = topics.filter((t) => !["@you", "inbox"].includes(t.slug) && t.kind === "user" && ["done", "paused"].includes(t.status));
  const openSearch = () => search.current?.dispatchEvent(new Event("spaces-search"));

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
        <Link href="/space/review" aria-current={reviewing ? "page" : undefined}>
          <span>Review</span>{reviewCount > 0 && <small className="nav-badge nav-badge-hot">{reviewCount}</small>}
        </Link>
        <Link href="/space/agents" aria-current={agentsPage ? "page" : undefined}>
          <span>Agents</span>{appCount > 0 && <small className="nav-badge">{appCount}</small>}
        </Link>
      </nav>
      <nav className="topic-navigation" aria-label="Topics">
        <h2>Topics</h2>
        {pinned.map(topicRow)}
        {active.map(topicRow)}
        <TopicForm triggerClass="topic-link topic-create" />
        {finished.length > 0 && <details>
          <summary>Show finished topics</summary>
          {finished.map(topicRow)}
        </details>}
      </nav>
      {coverage && <SidebarCoverage coverage={coverage} />}
      <footer className="sidebar-me">
        <Menu label="Account" align="left" up triggerClass="sidebar-me-trigger" trigger={<>
          <span className="avatar-dot" aria-hidden="true">{user.initial}</span><span className="grow">{user.name}</span>
        </>} items={[
          { label: "Recent activity", icon: "activity", href: "/space/activity" },
          ...(hasSkills ? [{ label: "Skills", icon: "skills", href: "/space/skills" }] : []),
          { label: "Help", icon: "info", href: "/docs" },
          { label: "Sign out", icon: "logout", onSelect: () => signOut() },
        ]} />
        <Link href="/space/settings" aria-current={path.startsWith("/space/settings") ? "page" : undefined}>Settings</Link>
      </footer>
    </aside>
    <main id="main" className="workspace-main" tabIndex={-1}>
      {coverage && <div className="coverage-banner" role="status">
        <span className="coverage-label"><span className="coverage-ring" aria-hidden="true" />{coverage.label}</span>
        {coverage.apps.map((a) => <Link key={a.app} href={a.href} aria-label={`Connect ${a.name}`}>Connect {a.name}</Link>)}
      </div>}
      {children}
    </main>
    <nav className="space-tabs" aria-label="Main">
      <Link href="/space" aria-current={root || selected ? "page" : undefined}>Home</Link>
      <Link href="/space/review" aria-current={reviewing ? "page" : undefined}>Review · {reviewCount}</Link>
      <Link href="/space/agents" aria-current={agentsPage ? "page" : undefined}>Agents</Link>
    </nav>
    <SearchDialog account={account} dialog={search} />
  </div>;
}

function SidebarCoverage({ coverage }: { coverage: NonNullable<ShellProps["coverage"]> }) {
  return <div className="sidebar-coverage" role="status">
    <p><span className="coverage-ring" aria-hidden="true" />{coverage.label}</p>
    <div>{coverage.apps.map((a) => <Link key={a.app} href={a.href}>Connect {a.name}</Link>)}</div>
  </div>;
}
