import { Workspace } from "@/components/notes/Workspace";
import type { NoteQuery } from "@/components/notes/NoteList";

export const metadata = { title: "About you · Spaces" };

export default async function AboutYou({ searchParams }: { searchParams: Promise<NoteQuery> }) {
  return <Workspace slug="@you" query={await searchParams} />;
}
