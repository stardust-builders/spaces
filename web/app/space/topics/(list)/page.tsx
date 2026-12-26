import Link from "next/link";
import { requireCtx, inSpace } from "@/lib/space";
import { agentDirectory, topicCards } from "@/lib/data";
import { ButtonLink, Chevron, EmptyState, PageHeader, ShowMore } from "@/components/ui";
import { TopicRow } from "@/components/space/views";

export const metadata = { title: "Topics · Spaces" };
/** Topics listed before "Show more". */
const SHOWN = 12;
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
      <PageHeader title="Topics" />
      <nav className="seg topic-filter" aria-label="Filter topics">
        {FILTERS.map(([k, l]) => <Link key={k} href={k === "open" ? "/space/topics" : `/space/topics?status=${k}`} aria-current={status === k ? "page" : undefined}>{l}</Link>)}
      </nav>
      {topics.length ? (
        <div className="list-card">
          {topics.slice(0, SHOWN).map((t) => <TopicRow key={t.id} t={t} />)}
          {topics.length > SHOWN && <ShowMore>{topics.slice(SHOWN).map((t) => <TopicRow key={t.id} t={t} />)}</ShowMore>}
        </div>
      ) : status === "open" ? (
        <EmptyState title="No topics yet" action={<ButtonLink href="/connect" variant="primary">Connect an app</ButtonLink>}>
          Your apps start topics as you work on things together.
        </EmptyState>
      ) : (
        <EmptyState small title={`No ${FILTERS.find(([k]) => k === status)![1].toLowerCase()} topics`} />
      )}
      {!!inbox?.entries && <div className="list-card topic-unsorted"><Link href="/space/topics/inbox" className="topic-item">
        <span className="grow"><span className="topic-item-h"><b>Unsorted</b></span><span className="topic-item-sum">Spaces files these notes into topics for you.</span></span><Chevron />
      </Link></div>}
    </>
  );
}
