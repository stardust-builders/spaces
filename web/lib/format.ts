// Human time formatting for the UI (server-rendered; UTC day boundaries).
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const dayKey = (d: Date) => d.toISOString().slice(0, 10);

export function ago(input: string | Date | null | undefined): string {
  if (!input) return "never";
  const d = new Date(input);
  const s = (Date.now() - d.getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) { const h = Math.floor(s / 3600); return h === 1 ? "1 hour ago" : `${h} hours ago`; }
  const days = Math.floor(s / 86400);
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return shortDate(d);
}

/** Compact age for dense meta lines (mockup: "2h", "yesterday", "3d"). */
export function agoShort(input: string | Date | null | undefined): string {
  if (!input) return "never";
  const s = (Date.now() - new Date(input).getTime()) / 1000;
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  const days = Math.floor(s / 86400);
  return days === 1 ? "yesterday" : days < 30 ? `${days}d` : shortDate(new Date(input));
}

export function shortDate(input: string | Date): string {
  const d = new Date(input);
  const y = d.getUTCFullYear() !== new Date().getUTCFullYear() ? `, ${d.getUTCFullYear()}` : "";
  return `${MON[d.getUTCMonth()]} ${d.getUTCDate()}${y}`;
}

/** "Today" / "Yesterday" / "Mon, Nov 17". Accepts an ISO day (YYYY-MM-DD) or a timestamp. */
export function dayLabel(input: string | Date): string {
  const d = typeof input === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input) ? new Date(`${input}T12:00:00Z`) : new Date(input);
  const today = dayKey(new Date());
  const yest = dayKey(new Date(Date.now() - 86400e3));
  const k = dayKey(d);
  if (k === today) return "Today";
  if (k === yest) return "Yesterday";
  return `${DOW[d.getUTCDay()]}, ${shortDate(d)}`;
}
export { dayKey };

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function bytes(n: number): string {
  // Decimal units, so the 20,000,000-byte beta quota reads "20 MB".
  if (n < 1000) return `${n} B`;
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)} KB`;
  const mb = n / 1_000_000;
  return `${Number.isInteger(mb) ? mb : mb.toFixed(1)} MB`;
}
