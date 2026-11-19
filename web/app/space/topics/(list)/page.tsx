import Link from "next/link";
import { requireCtx, inSpace } from "@/lib/space";
import { agentDirectory, topicCards } from "@/lib/data";
import { ButtonLink, EmptyState, PageHeader } from "@/components/ui";
import { TopicCardView, UnsortedCard } from "@/components/space/views";

export const metadata = { title: "Topics · Spaces" };
const FILTERS = [["open", "Active"], ["done", "Done"], ["paused", "Paused"], ["archived", "Archived"]] as const;

export default async function Topics({ searchParams }: { searchParams: Promise<{ status?: string; all?: string }> }) {
  const q = await searchParams;
  const status = (FILTERS.find(([k]) => k === q.status)?.[0] ?? (q.all === "1" ? "archived" : "open")) as "open" | "done" | "paused" | "archived";
  const c = await requireCtx();
  const all = await inSpace(c, async (tx) => topicCards(tx, await agentDirectory(tx), { status }));
  const topics = all.filter((t) => !t.isInbox && (status !== "open" || t.status === "active"));
  const inbox = status === "open" ? all.find((t) => t.isInbox) : undefined;
  return (
    <>
      <PageHeader title="Topics" description="Projects, areas and people. Each has a living overview your agents keep current and a log of decisions and facts." />
      <nav className="seg" aria-label="Filter topics" style={{ marginBottom: 24 }}>
        {FILTERS.map(([k, l]) => <Link key={k} href={k === "open" ? "/space/topics" : `/space/topics?status=${k}`} aria-current={status === k ? "page" : undefined}>{l}</Link>)}
      </nav>
      {topics.length ? (
        <div className="topic-grid">{topics.map((t) => <TopicCardView key={t.id} t={t} />)}</div>
      ) : status === "open" ? (
        <EmptyState icon="topics" title="No topics yet" action={<ButtonLink href="/start" variant="primary" iconRight="arrowRight">Connect an agent</ButtonLink>}>
          Topics appear when you work on something with an agent, like “help me plan the kitchen renovation”. You can also ask it to start one.
        </EmptyState>
      ) : (
        <EmptyState small icon="archive" title={`No ${FILTERS.find(([k]) => k === status)![1].toLowerCase()} topics`}>Change a topic&apos;s status from its “…” menu.</EmptyState>
      )}
      {inbox && <UnsortedCard t={inbox} />}
    </>
  );
}
