import { requireCtx, inSpace } from "@/lib/space";
import { agentDirectory, entriesWithAuthors } from "@/lib/data";
import { parseProfile } from "@/lib/content";
import { ago } from "@/lib/format";
import { ButtonLink, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { EntryItem } from "@/components/space/EntryItem";
import { ConfirmAllButton } from "@/components/space/ConfirmAll";
import { toEntryView } from "@/components/space/views";

export const metadata = { title: "Profile · Spaces" };

export default async function Profile() {
  const c = await requireCtx();
  const data = await inSpace(c, async (tx) => {
    const [d] = await tx.query("select id, revision, body, updated_at from documents where shape='profile' and status='active' limit 1");
    if (!d) return null;
    const who = await agentDirectory(tx);
    return { d, entries: await entriesWithAuthors(tx, who, d) };
  });
  if (!data) return <EmptyState title="No profile">Your profile is created with your space.</EmptyState>;
  const { d, entries } = data;
  const p = parseProfile(d.body);
  const proposed = entries.filter((e) => e.stance === "proposed");
  const learned = entries.filter((e) => e.stance === "confirmed").reverse();
  const sections = p.sections.map((s) => ({ ...s, facts: s.facts.filter((f) => !f.stance) })).filter((s) => s.facts.length);
  const edit = `/space/doc/${d.id}?edit=1`;
  return (
    <>
      <PageHeader title="Profile" description="What every connected agent knows about you: who you are, how you like to work, and your constraints. Agents read this before every task."
        actions={<ButtonLink href={edit} variant="secondary" icon="edit">Edit profile</ButtonLink>} />

      {proposed.length > 0 && (
        <Card className="review-card rgroup" aria-labelledby="pp-h">
          <CardHeader title={<span id="pp-h">Agents think this is true about you <span className="count">{proposed.length}</span></span>}>
            {proposed.length > 1 && <ConfirmAllButton ids={[d.id]} n={proposed.length} label="Profile" />}
          </CardHeader>
          <div className="card-b"><ul className="items">{proposed.reverse().map((e) => <EntryItem key={e.line} e={toEntryView(e)} showPlace={false} />)}</ul></div>
        </Card>
      )}

      {sections.length || learned.length ? (
        <div className="topic-grid" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(300px,1fr))" }}>
          {sections.map((s) => (
            <Card key={s.heading} aria-label={s.heading}>
              <CardHeader level={3} title={s.heading} />
              <div className="card-b"><ul className="facts">{s.facts.map((f, i) => <li key={i}>{f.text}</li>)}</ul></div>
            </Card>
          ))}
          {learned.length > 0 && (
            <Card aria-label="Learned from your agents">
              <CardHeader level={3} title="Learned along the way" />
              <div className="card-b"><ul className="facts">{learned.map((e) => <li key={e.line}>{e.text}<span className="mut sm"> · {e.who?.name ?? "agent"}, {ago(e.at ?? `${e.date}T12:00:00Z`)}</span></li>)}</ul></div>
            </Card>
          )}
        </div>
      ) : (
        <EmptyState icon="profile" title="Your profile is empty" action={<ButtonLink href={edit} variant="primary" icon="edit">Write a few lines</ButtonLink>}>
          Tell any connected agent about yourself (“I prefer short answers”, “I&apos;m vegetarian”) and it lands here, or write it yourself.
        </EmptyState>
      )}
      <p className="mut sm" style={{ marginTop: 24 }}>Last updated {ago(d.updated_at)}.</p>
    </>
  );
}
