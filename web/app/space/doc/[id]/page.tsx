import { notFound, redirect } from "next/navigation";
import { isUuid } from "../../../../../src/core";
import { requireCtx, inSpace } from "@/lib/space";
import { docFolder } from "@/lib/notes";
import { noteHref } from "@/lib/note-links";

export default async function LegacyDoc({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string; rev?: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const ctx = await requireCtx();
  const [doc] = await inSpace(ctx, (tx) => tx.query<{ shape: string; topic_slug: string | null }>(
    "select d.shape, t.slug topic_slug from documents d left join topics t on t.id=d.topic_id where d.id=$1", [id]));
  if (!doc) notFound();
  const q = await searchParams;
  const query = new URLSearchParams();
  if (q.edit === "1") query.set("edit", "1");
  if (/^\d+$/.test(q.rev ?? "")) query.set("rev", q.rev!);
  redirect(noteHref(docFolder(doc), id) + (query.size ? `?${query}` : ""));
}
