import { requireCtx, inSpace } from "@/lib/space";
import { accessLog, agentDirectory, listAgents, readsByDay, recentChanges, type Change, type Who } from "@/lib/data";
import { dayKey, dayLabel, plural } from "@/lib/format";
import { AgentIcon, ButtonLink, EmptyState, Icon, PageHeader } from "@/components/ui";
import { ChangeLine } from "@/components/space/views";
import { ActivityFilters } from "@/components/space/ActivityFilters";

export const metadata = { title: "Activity · Spaces" };

export default async function Activity({ searchParams }: { searchParams: Promise<{ agent?: string; topic?: string; more?: string }> }) {
  const q = await searchParams;
  const limit = q.more ? 300 : 100;
  const c = await requireCtx();
  const d = await inSpace(c, async (tx) => {
    const who = await agentDirectory(tx);
    const topics = await tx.query("select slug, title from topics order by title");
    return {
      changes: await recentChanges(tx, who, { limit, agent: q.agent || undefined, topic: q.topic || undefined, days: 90 }),
      reads: q.topic ? new Map() : await readsByDay(tx, who, 30, q.agent || undefined),
      agents: await listAgents(tx), topics,
      access: q.agent || q.topic ? null : await accessLog(tx, who, 30),
    };
  });
  const days = new Map<string, Change[]>();
  for (const ch of d.changes) { const k = dayKey(new Date(ch.at)); days.set(k, [...(days.get(k) ?? []), ch]); }
  for (const k of d.reads.keys()) if (!days.has(k) && d.changes.length && k >= dayKey(new Date(d.changes[d.changes.length - 1].at))) days.set(k, []);
  const keys = [...days.keys()].sort().reverse();
  const filtered = !!(q.agent || q.topic);
  return (
    <>
      <PageHeader title="Activity" description="Everything your agents saved and changed, newest first. Lookups are summarised per day." />
      {d.access && <AccessLog {...d.access} />}
      <ActivityFilters agents={d.agents.map((a) => ({ id: a.id, name: a.name })).concat([{ id: "web", name: "You (web)" }])}
        topics={[{ slug: "profile", title: "Profile" }, ...d.topics.map((t: any) => ({ slug: t.slug, title: t.slug === "inbox" ? "Unsorted" : t.title }))]} agent={q.agent ?? ""} topic={q.topic ?? ""} />
      {!keys.length ? (
        filtered ? <EmptyState small icon="activity" title="Nothing matches">Try another agent or topic.</EmptyState>
          : <EmptyState icon="activity" title="No activity yet" action={<ButtonLink href="/start" variant="primary" iconRight="arrowRight">Connect an agent</ButtonLink>}>
              Once an agent is connected, every note it saves shows up here in plain words, with who saved it and when.</EmptyState>
      ) : keys.map((k) => {
        const reads = d.reads.get(k) ?? [];
        const total = reads.reduce((s: number, r: any) => s + r.n, 0);
        return (
          <section key={k} className="day" aria-labelledby={`d-${k}`}>
            <h2 id={`d-${k}`}>{dayLabel(k)}</h2>
            <div className="card card-b">
              {days.get(k)!.length > 0 && <ul className="feed">{days.get(k)!.map((ch) => <ChangeLine key={ch.key} c={ch} />)}</ul>}
              {total > 0 && <p className="feed-reads">{reads.map((r: any) => r.who.name).slice(0, 3).join(", ")}{reads.length > 3 ? " and others" : ""} looked things up in your space {plural(total, "time")}.</p>}
            </div>
          </section>
        );
      })}
      {d.changes.length >= limit && !q.more && (
        <div style={{ marginTop: 24, textAlign: "center" }}><ButtonLink variant="secondary" href={`/space/activity?${new URLSearchParams({ ...(q.agent ? { agent: q.agent } : {}), ...(q.topic ? { topic: q.topic } : {}), more: "1" })}`}>Show older activity</ButtonLink></div>
      )}
    </>
  );
}

/** Who read this space in the last 30 days (mockup "Top of Activity", 14 Dec 2026). Staff access comes from src/staff.ts. */
function AccessLog({ apps, staff }: { apps: { who: Who; n: number }[]; staff: number }) {
  const title = staff ? "Your apps and Spaces staff." : apps.length ? "Only your apps." : "No one yet.";
  return (
    <section className="access" aria-labelledby="access-h">
      <div className="access-k"><span>Access log</span><span>Last 30 days</span></div>
      <h2 id="access-h">{title}</h2>
      {apps.length > 0 && <ul>{apps.map((a) => (
        <li key={a.who.name}><AgentIcon kind={a.who.kind} size="sm" /><span className="access-nm">{a.who.name}</span><span className="access-n">{plural(a.n, "lookup")}</span></li>
      ))}</ul>}
      {staff
        ? <p className="access-staff warn"><Icon name="alert" size={16} strokeWidth={2.2} />Spaces staff opened your notes {plural(staff, "time")}.</p>
        : <p className="access-staff"><Icon name="check" size={16} strokeWidth={2.4} />No access by Spaces staff</p>}
    </section>
  );
}
