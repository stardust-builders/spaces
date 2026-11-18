import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { requireCtx, inSpace } from "@/lib/space";
import { Flash, NavLink } from "@/components/SpaceUi";

export const dynamic = "force-dynamic";

export default async function SpaceLayout({ children }: { children: ReactNode }) {
  const c = await requireCtx();
  const [counts] = await inSpace(c, (tx) => tx.query(
    `select (select count(*) from topics where status<>'archived' and slug<>'inbox')::int topics,
            (select count(*) from documents where shape='skill' and status='active')::int skills,
            (select count(*) from agents where agent_id not like 'web%' and agent_id <> 'system')::int agents,
            (select coalesce(sum((select count(*) from regexp_matches(body, '^- \\d{4}-\\d{2}-\\d{2} · proposed · ', 'gm'))), 0) from documents where status='active' and shape in ('log','profile','inbox'))::int review`));
  return (
    <div className="app">
      <aside>
        <Link className="ologo serif" href="/"><i />Spaces</Link>
        <div className="spn serif">{c.spaceName}</div>
        <nav className="side">
          <NavLink href="/space">Overview</NavLink>
          <NavLink href="/space/review" count={counts.review}>Needs review</NavLink>
          <NavLink href="/space/profile">Profile</NavLink>
          <NavLink href="/space/topics" count={counts.topics}>Topics</NavLink>
          <NavLink href="/space/skills" count={counts.skills}>Skills</NavLink>
          <NavLink href="/space/agents" count={counts.agents}>Agents</NavLink>
          <NavLink href="/space/keys">Access keys</NavLink>
          <NavLink href="/space/settings">Settings &amp; export</NavLink>
        </nav>
        <div className="who">
          <span title={c.session.email ?? undefined}>{c.session.email}</span>
          <Link href="/start">Connect an agent</Link>
          <a href="/auth/logout">Sign out</a>
        </div>
      </aside>
      <main className="content">
        <Suspense><Flash /></Suspense>
        {children}
      </main>
    </div>
  );
}
