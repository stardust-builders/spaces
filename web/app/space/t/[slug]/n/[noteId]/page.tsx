import { Workspace } from "@/components/notes/Workspace";
import type { NoteQuery } from "@/components/notes/NoteList";

export const metadata = { title: "Note · Spaces" };

export default async function ReadNote({ params, searchParams }: {
  params: Promise<{ slug: string; noteId: string }>; searchParams: Promise<NoteQuery>;
}) {
  const [{ slug, noteId }, query] = await Promise.all([params, searchParams]);
  return <Workspace slug={decodeURIComponent(slug)} noteId={decodeURIComponent(noteId)} query={query} />;
}
