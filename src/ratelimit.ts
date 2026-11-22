import type { Db } from "./db.js";

/**
 * Fixed-window counters in Postgres (no extra service; fits Vercel/Neon free tiers).
 * `hit` increments and returns the new count; `peek` reads without incrementing.
 * Fail-open: a counter error never blocks a request.
 */
const windowStart = "to_timestamp(floor(extract(epoch from now()) / $2) * $2)";

export async function hit(db: Db, key: string, windowSec: number): Promise<number> {
  try {
    const [r] = await db.query<{ count: number }>(
      `insert into rate_limits (key, window_start, count) values ($1, ${windowStart}, 1)
       on conflict (key, window_start) do update set count = rate_limits.count + 1 returning count`, [key, windowSec]);
    if (Math.random() < 0.01) await db.query("delete from rate_limits where window_start < now() - interval '2 days'");
    return Number(r?.count ?? 0);
  } catch (e) {
    console.error("ratelimit hit failed", e);
    return 0;
  }
}

export async function peek(db: Db, key: string, windowSec: number): Promise<number> {
  try {
    const [r] = await db.query<{ count: number }>(`select count from rate_limits where key=$1 and window_start=${windowStart}`, [key, windowSec]);
    return Number(r?.count ?? 0);
  } catch {
    return 0;
  }
}

/** Client IP as seen by Vercel (first X-Forwarded-For hop), else a constant for local runs. */
export function clientIp(req: { headers: Pick<Headers, "get"> }): string {
  const xff = req.headers.get("x-forwarded-for");
  return (xff?.split(",")[0] || req.headers.get("x-real-ip") || "local").trim().slice(0, 64);
}
