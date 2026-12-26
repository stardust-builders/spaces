import { requireCtx, inSpace } from "@/lib/space";
import { accessLog, agentDirectory, listAgents, readsByDay, recentChanges, type Change, type Who } from "@/lib/data";
import { dayKey, dayLabel, plural } from "@/lib/format";
import { AgentIcon, ButtonLink, EmptyState, Icon, PageHeader } from "@/components/ui";
import { ChangeLine } from "@/components/space/views";
import { ActivityFilters } from "@/components/space/ActivityFilters";

export const metadata = { title: "Activity · Spaces" };

export default async function Activity({ searchParams }: { searchParams: Promise<{ agent?: string; topic?: string; more?: string }> }) {
  const q = await searchParams;
  const limit = q.more ? 300 : 30;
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
      <PageHeader title="Activity" />
      {d.access && <AccessLog {...d.access} />}
      <ActivityFilters agents={d.agents.map((a) => ({ id: a.id, name: a.name })).concat([{ id: "web", name: "You (web)" }])}
        topics={[{ slug: "profile", title: "Profile" }, ...d.topics.map((t: any) => ({ slug: t.slug, title: t.slug === "inbox" ? "Unsorted" : t.title }))]} agent={q.agent ?? ""} topic={q.topic ?? ""} />
      {!keys.length ? (
        filtered ? <EmptyState small title="No activity matches" />
          : <EmptyState title="No activity yet" action={<ButtonLink href="/connect" variant="primary">Connect an app</ButtonLink>}>Notes your apps save show up here.</EmptyState>
      ) : keys.map((k) => {
        const reads = d.reads.get(k) ?? [];
        const total = reads.reduce((s: number, r: any) => s + r.n, 0);
        return (
          <section key={k} className="day" aria-labelledby={`d-${k}`}>
            <h2 id={`d-${k}`}>{dayLabel(k)}</h2>
            <div className="list-card">
              {days.get(k)!.length > 0 && <ul className="feed">{days.get(k)!.map((ch) => <ChangeLine key={ch.key} c={ch} />)}</ul>}
              {total > 0 && <p className="feed-reads">{reads.map((r: any) => r.who.name).slice(0, 3).join(", ")}{reads.length > 3 ? " and others" : ""} looked things up {plural(total, "time")}.</p>}
            </div>
          </section>
        );
      })}
      {d.changes.length >= limit && !q.more && (
        <div className="activity-more"><ButtonLink variant="secondary" block href={`/space/activity?${new URLSearchParams({ ...(q.agent ? { agent: q.agent } : {}), ...(q.topic ? { topic: q.topic } : {}), more: "1" })}`}>Show more</ButtonLink></div>
      )}
    </>
  );
}

/** Who read this space in the last 30 days. Staff access comes from src/staff.ts. */
function AccessLog({ apps, staff }: { apps: { who: Who; n: number }[]; staff: number }) {
  return (
    <section className="access" aria-labelledby="access-h">
      <h2 id="access-h">Who read your notes in the last 30 days</h2>
      {apps.length > 0 && <ul>{apps.map((a) => (
        <li key={a.who.name}><AgentIcon kind={a.who.kind} size="sm" /><span className="access-nm">{a.who.name}</span><span className="access-n">{plural(a.n, "time")}</span></li>
      ))}</ul>}
      {staff
        ? <p className="access-staff"><Icon name="alert" size={16} strokeWidth={2.2} />Spaces staff opened your notes {plural(staff, "time")}.</p>
        : <p>Spaces staff: never</p>}
    </section>
  );
}
