"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "../ui/Icon";
import { Menu, signOut } from "../ui/client";
import { SearchDialog } from "../notes/SearchDialog";
import { HideStarter, TopicForm } from "../notes/TopicControls";
import { topicHref } from "@/lib/note-links";
import { dismissSetup } from "@/app/start/actions";
import type { Topic } from "@/lib/notes";

export interface ShellProps {
  account: string;
  spaceName: string;
  topics: Topic[];
  appCount: number;
  hasSkills: boolean;
  continueHref?: string;
  continueStep?: number;
  /** After onboarding: daily apps that still aren't connected ("blind spots"), each with a connect link. */
  coverage?: { label: string; apps: { app: string; name: string; href: string }[] };
  children: ReactNode;
}

const activeTopic = (path: string) => {
  if (path === "/space/you") return "@you";
  const slug = path.match(/^\/space\/t\/([^/]+)/)?.[1];
  return slug ? decodeURIComponent(slug) : null;
};

export function Shell({ account, spaceName, topics, appCount, hasSkills, continueHref, continueStep, coverage, children }: ShellProps) {
  const path = usePathname();
  const router = useRouter();
  const search = useRef<HTMLDialogElement>(null);
  const [drawer, setDrawer] = useState(false);
  const [showBanner, setShowBanner] = useState(true);
  const selected = activeTopic(path);
  const root = path === "/space";
  const topic = topics.find((t) => t.slug === selected);
  const active = topics.filter((t) => !["@you", "inbox"].includes(t.slug) && t.kind === "user" && t.status === "active");
  const finished = topics.filter((t) => !["@you", "inbox"].includes(t.slug) && t.kind === "user" && ["done", "paused"].includes(t.status));
  const starter = topics.find((t) => t.kind === "system" && t.status !== "archived");
  const openSearch = () => search.current?.dispatchEvent(new Event("spaces-search"));

  useEffect(() => {
    const key = `spaces.last-topic.${account}`;
    function desktopLanding() {
      if (root && matchMedia("(min-width: 768px)").matches) {
        const last = localStorage.getItem(key);
        const valid = topics.some((t) => t.slug === last && t.status !== "archived");
        // The inbox may be archived or never created: fall back to the first active topic, then About you.
        const fallback = topics.find((t) => t.slug === "inbox" && t.status === "active")?.slug ?? active[0]?.slug ?? "@you";
        router.replace(topicHref(valid ? last! : fallback));
      }
    }
    if (topic?.status && topic.status !== "archived") localStorage.setItem(key, topic.slug);
    desktopLanding();
    const desktop = matchMedia("(min-width: 768px)");
    desktop.addEventListener("change", desktopLanding);
    return () => desktop.removeEventListener("change", desktopLanding);
  }, [account, root, router, topic, topics]);

  useEffect(() => { setDrawer(false); }, [path]);
  useEffect(() => {
    if (!drawer) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setDrawer(false); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [drawer]);

  const topicRow = (t: Topic, icon?: string) => <Link key={t.slug} className="topic-link" href={topicHref(t.slug)}
    aria-current={t.slug === selected ? "page" : undefined} onClick={() => setDrawer(false)}>
    {icon && <Icon name={icon} size={16} />}
    <span>{t.title}</span><small>{t.count}</small><Icon className="topic-arrow" name="chevronRight" size={16} />
  </Link>;

  return <div className={`notes-shell${root ? " notes-root" : ""}${drawer ? " topics-drawer-open" : ""}`}>
    {!root && <button type="button" className="notes-drawer-toggle btn btn-secondary btn-icon" aria-expanded={drawer} aria-controls="topic-sidebar"
      aria-label={drawer ? "Close topics" : "Open topics"} onClick={() => setDrawer(!drawer)}><Icon name={drawer ? "x" : "menu"} /></button>}
    {drawer && <button className="notes-drawer-backdrop" type="button" aria-label="Close topics" onClick={() => setDrawer(false)} />}
    <aside className="topic-sidebar" id="topic-sidebar" aria-label="Space navigation">
      <header className="topic-sidebar-head">
        <Link className="space-title" href="/space"><i className="logo-dot" aria-hidden="true" /><span>{spaceName}</span></Link>
        <Menu label="Space options" items={[
          { label: "Recent activity", icon: "activity", href: "/space/activity" },
          { label: "Review suggestions", icon: "review", href: "/space/review" },
          ...(hasSkills ? [{ label: "Skills", icon: "skills", href: "/space/skills" }] : []),
          { label: "Help", icon: "info", href: "/docs" },
          { label: "Sign out", icon: "logout", onSelect: () => signOut() },
        ]} />
      </header>
      <button className="topic-search" type="button" onClick={openSearch}><Icon name="search" size={18} /><span>Search</span><kbd>⌘ K</kbd></button>
      <nav className="topic-navigation" aria-label="Topics">
        {topics.filter((t) => t.slug === "@you" || t.slug === "inbox").map((t) => topicRow(t, t.slug === "inbox" ? "inbox" : "profile"))}
        <h2>Topics</h2>
        {active.map((t) => topicRow(t, "topics"))}
        <TopicForm triggerClass="topic-link topic-create" />
        {finished.length > 0 && <details>
          <summary>Show finished topics</summary>
          {finished.map((t) => topicRow(t, "topics"))}
        </details>}
        {starter && <><h2>Help</h2><div className="starter-row">
          {topicRow(starter, "file")}
          <Menu label="Getting Started menu" items={[{ label: "Hide Getting Started", icon: "archive",
            onSelect: () => document.getElementById("hide-starter")?.querySelector("button")?.click() }]} />
          <div id="hide-starter" hidden><HideStarter topic={starter} /></div>
        </div></>}
      </nav>
      <nav className="space-links" aria-label="Manage your space">
        {hasSkills && <Link className="topic-link" href="/space/skills"><Icon name="skills" size={18} /><span>Skills</span></Link>}
        <Link className="topic-link" href="/space/agents"><Icon name="agents" size={18} /><span>Connected apps</span><small>{appCount}</small></Link>
        <Link className="topic-link" href="/space/settings"><Icon name="settings" size={18} /><span>Settings</span></Link>
      </nav>
    </aside>
    <main id="main" className="workspace-main" tabIndex={-1}>
      {continueHref && showBanner && <div className="setup-banner" role="status">
        <span>Finish setting up · Step {continueStep} of 2</span>
        <Link href={continueHref}>Continue</Link>
        <button type="button" className="btn btn-ghost btn-icon" aria-label="Dismiss setup" onClick={() => {
          setShowBanner(false);
          void dismissSetup().catch(() => setShowBanner(true));
        }}><Icon name="x" size={16} /></button>
      </div>}
      {coverage && <div className="setup-banner coverage-banner" role="status">
        <span className="coverage-label"><Icon name="agents" size={16} />{coverage.label}</span>
        {coverage.apps.map((a) => <Link key={a.app} href={a.href} aria-label={`Connect ${a.name}`}>Connect {a.name}</Link>)}
      </div>}
      {children}
    </main>
    <nav className="space-tabs" aria-label="Main">
      <Link href="/space" aria-current={root || selected ? "page" : undefined}><Icon name="topics" />Notes</Link>
      <button type="button" onClick={openSearch}><Icon name="search" />Search</button>
      <Link href="/space/agents" aria-current={path === "/space/agents" ? "page" : undefined}><Icon name="agents" />Apps</Link>
      <Link href="/space/settings" aria-current={path.startsWith("/space/settings") ? "page" : undefined}><Icon name="settings" />Settings</Link>
    </nav>
    <SearchDialog account={account} dialog={search} />
  </div>;
}
