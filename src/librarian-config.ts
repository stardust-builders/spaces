/**
 * Librarian settings: env defaults plus the operator row edited on /admin/librarian. No SDK imports, so the web
 * app's admin page can use it without bundling model clients. The librarian itself lives in librarian.ts.
 */
import type { Db } from "./db.js";

const num = (k: string, d: number) => { const v = Number(process.env[k]); return Number.isFinite(v) && v >= 0 && process.env[k] !== "" ? v : d; };
export type Effort = "low" | "medium" | "high" | "xhigh" | "max";
export const DEFAULT_MODEL = "zai/glm-5.3-flash";

/** Env defaults and fixed limits. The admin page's `librarian_settings` row overrides the defaults (see librarianConfig). */
export const LIBRARIAN = {
  get enabled() { return /^(1|on|true|yes)$/i.test(process.env.LIBRARIAN ?? ""); },
  get model() { return process.env.LIBRARIAN_MODEL || DEFAULT_MODEL; },
  get effort() { return (process.env.LIBRARIAN_EFFORT || "low") as Effort; },
  /** New notes since the last run that trigger an activity run. */
  get minNotes() { return num("LIBRARIAN_MIN_NOTES", 10); },
  get monthlyUsd() { return num("LIBRARIAN_MONTHLY_USD", 25); },
  get spaceDailyUsd() { return num("LIBRARIAN_SPACE_DAILY_USD", 0.1); },
  get spaceMonthlyUsd() { return num("LIBRARIAN_SPACE_MONTHLY_USD", 0.5); },
  get maxTopics() { return num("LIBRARIAN_MAX_TOPICS", 6); },
  maxUnsorted: 40,
  maxNotesPerTopic: 60,
  summaryChars: 10_000,
  gatewayOutputTokens: 16_000,
  gatewayTimeoutMs: 90_000,
  newTopicMin: 3,
};

export interface LibrarianConfig {
  enabled: boolean; model: string; minNotes: number;
  monthlyUsd: number; spaceDailyUsd: number; spaceMonthlyUsd: number;
  /** Where each value came from, for the admin page. */
  source: Record<"enabled" | "model" | "minNotes" | "monthlyUsd" | "spaceDailyUsd" | "spaceMonthlyUsd", "admin" | "env">;
}

/** Effective settings: the admin page's row wins over env defaults; LIBRARIAN=off always wins (emergency stop). */
export async function librarianConfig(db: Db): Promise<LibrarianConfig> {
  // Before migration 008 is applied the table doesn't exist: fall back to env (off unless LIBRARIAN=on).
  const [row] = await db.query<any>("select * from librarian_settings where id=1").catch(() => [] as any[]);
  const pick = <T>(v: T | null | undefined, d: T): [T, "admin" | "env"] => (v === null || v === undefined ? [d, "env"] : [v, "admin"]);
  const money = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  const [enabled, se] = pick<boolean>(row?.enabled, LIBRARIAN.enabled);
  const [model, sm] = pick<string>(row?.model || null, LIBRARIAN.model);
  const [minNotes, sn] = pick<number>(row?.min_notes, LIBRARIAN.minNotes);
  const [monthlyUsd, s1] = pick<number>(money(row?.monthly_usd), LIBRARIAN.monthlyUsd);
  const [spaceDailyUsd, s2] = pick<number>(money(row?.space_daily_usd), LIBRARIAN.spaceDailyUsd);
  const [spaceMonthlyUsd, s3] = pick<number>(money(row?.space_monthly_usd), LIBRARIAN.spaceMonthlyUsd);
  const off = process.env.LIBRARIAN === "off";
  return {
    enabled: off ? false : enabled, model, minNotes, monthlyUsd, spaceDailyUsd, spaceMonthlyUsd,
    source: { enabled: off ? "env" : se, model: sm, minNotes: sn, monthlyUsd: s1, spaceDailyUsd: s2, spaceMonthlyUsd: s3 },
  };
}
