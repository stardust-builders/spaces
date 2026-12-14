/** Topic titles made from a slug: sentence case with common acronyms kept ("ai-software-factory" → "AI software factory"). */
const ACRONYMS = new Set(["ai", "mvp", "ui", "ux", "api", "crm", "ios", "llm", "mcp", "hr", "cv", "pr", "seo", "b2b", "b2c", "saas", "usa", "uk", "eu", "nyc", "ml", "qa", "okr", "okrs", "kpi", "kpis", "ceo", "cto", "vc", "diy", "tv", "pc", "id", "faq", "sql", "aws", "gpt", "mba", "phd"]);

export function titleFromSlug(slug: string): string {
  return slug.split("-").filter(Boolean).map((w, i) => ACRONYMS.has(w) ? w.toUpperCase() : i === 0 ? w[0]!.toUpperCase() + w.slice(1) : w).join(" ");
}

/** The title older code generated for a slug ("Ai Software Factory Exercise"). Those read better re-derived; titles people or agents chose stay as they are. */
export function displayTopicTitle(title: string, slug: string): string {
  const old = slug.split("-").filter(Boolean).map((w) => w[0]!.toUpperCase() + w.slice(1)).join(" ");
  return title === old ? titleFromSlug(slug) : title;
}
