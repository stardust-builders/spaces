import { redirect } from "next/navigation";
import { Workspace } from "@/components/notes/Workspace";
import type { NoteQuery } from "@/components/notes/NoteList";

export const metadata = { title: "Notes · Spaces" };

export default async function TopicNotes({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<NoteQuery> }) {
  // Next leaves "%40you" encoded in the param, so decode before comparing or querying.
  const slug = decodeURIComponent((await params).slug);
  if (slug === "@you") redirect("/space/you");
  return <Workspace slug={slug} query={await searchParams} />;
}
