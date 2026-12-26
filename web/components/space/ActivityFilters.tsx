"use client";
import { usePathname, useRouter } from "next/navigation";

export function ActivityFilters({ agents, topics, agent, topic }: { agents: { id: string; name: string }[]; topics: { slug: string; title: string }[]; agent: string; topic: string }) {
  const router = useRouter();
  const path = usePathname();
  const go = (a: string, t: string) => {
    const q = new URLSearchParams({ ...(a ? { agent: a } : {}), ...(t ? { topic: t } : {}) }).toString();
    router.push(`${path}${q ? `?${q}` : ""}`, { scroll: false });
  };
  return (
    <form className="filters" role="search" aria-label="Filter activity" onSubmit={(e) => e.preventDefault()}>
      <div className="field">
        <label className="sr" htmlFor="f-agent">App</label>
        <select id="f-agent" className="select" value={agent} onChange={(e) => go(e.target.value, topic)}>
          <option value="">All apps</option>
          {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </div>
      <div className="field">
        <label className="sr" htmlFor="f-topic">Topic</label>
        <select id="f-topic" className="select" value={topic} onChange={(e) => go(agent, e.target.value)}>
          <option value="">All topics</option>
          {topics.map((t) => <option key={t.slug} value={t.slug}>{t.title}</option>)}
        </select>
      </div>
      {(agent || topic) && <button type="button" className="btn btn-ghost" onClick={() => go("", "")}>Clear filters</button>}
    </form>
  );
}
