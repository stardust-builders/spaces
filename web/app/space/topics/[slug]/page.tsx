import { redirect } from "next/navigation";
import { topicHref } from "@/lib/note-links";

export default async function LegacyTopic({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  redirect(topicHref(slug));
}
