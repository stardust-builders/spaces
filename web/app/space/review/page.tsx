import Link from "next/link";
import { requireCtx, inSpace } from "@/lib/space";
import { agentDirectory, reviewQueue, listAgents } from "@/lib/data";
import { plural } from "@/lib/format";
import { ButtonLink, Card, EmptyState, Icon, PageHeader } from "@/components/ui";
import { EntryItem, DocItem } from "@/components/space/EntryItem";
import { ConfirmAllButton } from "@/components/space/ConfirmAll";
import { toDocView, toEntryView } from "@/components/space/views";

export const metadata = { title: "Review · Spaces" };

export default async function Review() {
  const c = await requireCtx();
  const { q, agents } = await inSpace(c, async (tx) => {
    const who = await agentDirectory(tx);
    return { q: await reviewQueue(tx, who), agents: (await listAgents(tx)).length };
  });
  return (
    <>
      <PageHeader title="Review" description="Notes your agents saved on their own. Confirm what's right; other agents then treat it as fact. Fix or discard the rest." />
      {!q.count ? (
        agents ? (
          <EmptyState icon="check" title="All caught up">When an agent saves something it isn&apos;t sure about, it waits here for your OK.</EmptyState>
        ) : (
          <EmptyState icon="review" title="Nothing to review yet" action={<ButtonLink href="/start" variant="primary" iconRight="arrowRight">Connect an agent</ButtonLink>}>
            Once an agent is connected, anything it infers about you (instead of hearing it from you) shows up here first.
          </EmptyState>
        )
      ) : (
        <>
          <p className="mut sm" style={{ marginBottom: 16 }}>{plural(q.count, "item")} across {plural(q.groups.length, "place")}</p>
          {q.groups.map((g) => (
            <Card key={g.key} className="rgroup" aria-labelledby={`g-${g.key}`}>
              <div className="card-h">
                <Icon name={g.place === "profile" ? "profile" : g.place === "unsorted" ? "inbox" : "topics"} />
                <h2 id={`g-${g.key}`}><Link href={g.href}>{g.label}</Link></h2>
                {g.entries.length > 1 && <ConfirmAllButton ids={[...new Set(g.entries.map((e) => e.docId))]} n={g.entries.length} label={g.label} />}
              </div>
              <div className="card-b">
                <ul className="items">
                  {g.docs.map((d) => <DocItem key={d.id} d={toDocView(d)} />)}
                  {g.entries.map((e) => <EntryItem key={`${e.docId}:${e.line}`} e={toEntryView(e)} showPlace={false} />)}
                </ul>
              </div>
            </Card>
          ))}
        </>
      )}
    </>
  );
}
