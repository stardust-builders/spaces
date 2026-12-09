export const topicHref = (slug: string) => slug === "@you" ? "/space/you" : `/space/t/${encodeURIComponent(slug)}`;

export const noteHref = (slug: string, id: string) =>
  `${slug === "@you" ? "/space/t/%40you" : topicHref(slug)}/n/${encodeURIComponent(id)}`;

export function entryTitle(body: string) {
  const clause = body.trim().split(/;|\.| — |:/)[0].trim() || body.trim();
  const capped = clause.length <= 60 ? clause : clause.slice(0, 61).replace(/\s+\S*$/, "").slice(0, 60).trimEnd();
  return capped.charAt(0).toUpperCase() + capped.slice(1) || "Untitled note";
}
