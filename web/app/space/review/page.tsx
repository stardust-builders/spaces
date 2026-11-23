import { requireCtx, inSpace } from "@/lib/space";
import { agoShort } from "@/lib/format";
import { agentDirectory, reviewQueue, listAgents } from "@/lib/data";
import { ButtonLink, EmptyState } from "@/components/ui";
import { ConfirmAllLink, ReviewDocCard, ReviewEntryCard } from "@/components/space/ReviewCards";
import { toDocView, toEntryView } from "@/components/space/views";

export const metadata = { title: "Review · Spaces" };

// Mockup D5 / M7: title, one line of why, then every guess as a card (newest first).
export default async function Review() {
  const c = await requireCtx();
  const { q, agents } = await inSpace(c, async (tx) => {
    const who = await agentDirectory(tx);
    return { q: await reviewQueue(tx, who), agents: (await listAgents(tx)).length };
  });
  const ids = [...new Set(q.entries.map((e) => e.docId))];
  return (
    <div className="rv-page">
      <header className="rv-head">
        <div>
          <h1>Review</h1>
          <p>Your agents guessed these. Once you confirm, every agent treats them as fact.</p>
        </div>
        {q.entries.length > 1 && <ConfirmAllLink ids={ids} n={q.entries.length} />}
      </header>
      {!q.count ? (
        agents ? (
          <EmptyState icon="check" title="All caught up">When an agent saves something it isn&apos;t sure about, it waits here for your OK.</EmptyState>
        ) : (
          <EmptyState icon="review" title="Nothing to review yet" action={<ButtonLink href="/start" variant="primary" iconRight="arrowRight">Connect an agent</ButtonLink>}>
            Once an agent is connected, anything it infers about you (instead of hearing it from you) shows up here first.
          </EmptyState>
        )
      ) : (
        <ul className="rv-list">
          {q.entries.map((e) => <ReviewEntryCard key={`${e.docId}:${e.line}`} e={{ ...toEntryView(e), when: agoShort(e.at ?? `${e.date}T12:00:00Z`) }} />)}
          {q.docs.map((d) => <ReviewDocCard key={d.id} d={{ ...toDocView(d), when: agoShort(d.at) }} />)}
        </ul>
      )}
    </div>
  );
}
