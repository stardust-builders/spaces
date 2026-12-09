/** Shared helpers: evidence matching, stats, small async pool, table formatting. */

/** Evidence is a case-insensitive substring, or a regex written as "/.../flags". */
export function matcher(ev: string): RegExp {
  const m = ev.match(/^\/(.+)\/([a-z]*)$/s);
  return m ? new RegExp(m[1], m[2].includes("i") ? m[2] : m[2] + "i") : new RegExp(ev.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
}
export const has = (text: string, ev: string) => matcher(ev).test(text);
/** Position of the first match, or -1. */
export const pos = (text: string, ev: string) => text.search(matcher(ev));

export const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
export const pct = (xs: number[], p: number) => { if (!xs.length) return NaN; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]; };
export const rate = (xs: boolean[]) => mean(xs.map((x) => (x ? 1 : 0)));

export function fmt(v: unknown): string {
  if (typeof v === "number") return Number.isNaN(v) ? "–" : Number.isInteger(v) ? String(v) : v.toFixed(Math.abs(v) >= 100 ? 0 : 2);
  return v === undefined || v === null ? "–" : String(v);
}

/** Markdown table from rows of objects (columns = keys of the first row unless given). */
export function table(rows: Record<string, unknown>[], cols?: string[]): string {
  if (!rows.length) return "_(no rows)_\n";
  const c = cols ?? Object.keys(rows[0]);
  const esc = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");
  return [`| ${c.join(" | ")} |`, `|${c.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${c.map((k) => esc(fmt(r[k]))).join(" | ")} |`)].join("\n") + "\n";
}

export async function pool<T, R>(items: T[], n: number, fn: (t: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  }));
  return out;
}

export const clip = (s: string, n = 160) => (s.length > n ? s.slice(0, n) + "…" : s);
