"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import type { Result } from "@/lib/result";

const MODEL_RE = /^([a-z0-9][a-z0-9-]*\/[a-zA-Z0-9][a-zA-Z0-9._:-]*|claude-[a-z0-9-]+)$/;

/** A dollar amount between 0 and 1000, or null when the field is blank (= use the env default). */
function usd(v: FormDataEntryValue | null): number | null | undefined {
  const s = String(v ?? "").trim().replace(/^\$/, "");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 && n <= 1000 ? Math.round(n * 100) / 100 : undefined;
}

export async function saveLibrarianSettings(data: FormData): Promise<Result> {
  const session = await requireAdmin("/admin/librarian");
  const enabled = String(data.get("enabled") ?? "");
  const model = String(data.get("model") ?? "").trim();
  const minRaw = String(data.get("min_notes") ?? "").trim();
  const minNotes = minRaw ? Number(minRaw) : null;
  const [monthly, spaceDaily, spaceMonthly] = ["monthly_usd", "space_daily_usd", "space_monthly_usd"].map((k) => usd(data.get(k)));
  if (!["on", "off", "env"].includes(enabled)) return { ok: false, message: "Choose on, off or the default." };
  // Gateway ids only: the gateway enforces zero data retention, which the privacy policy promises for user notes.
  if (model && (!MODEL_RE.test(model) || !model.includes("/"))) return { ok: false, message: "Use an AI Gateway model id like zai/glm-5.3-flash (creator/model). Direct Claude ids skip the gateway's zero-retention check." };
  if ([monthly, spaceDaily, spaceMonthly].includes(undefined)) return { ok: false, message: "Caps must be dollar amounts between 0 and 1000." };
  if (minNotes !== null && !(Number.isInteger(minNotes) && minNotes >= 1 && minNotes <= 500)) return { ok: false, message: "New notes before a run must be a whole number from 1 to 500." };
  await db().query(
    `insert into librarian_settings (id, enabled, model, monthly_usd, space_daily_usd, space_monthly_usd, min_notes, updated_at, updated_by)
     values (1, $1, $2, $3, $4, $5, $6, now(), $7)
     on conflict (id) do update set enabled=excluded.enabled, model=excluded.model, monthly_usd=excluded.monthly_usd,
       space_daily_usd=excluded.space_daily_usd, space_monthly_usd=excluded.space_monthly_usd, min_notes=excluded.min_notes,
       updated_at=now(), updated_by=excluded.updated_by`,
    [enabled === "env" ? null : enabled === "on", model || null, monthly, spaceDaily, spaceMonthly, minNotes, session.accountId]);
  revalidatePath("/admin/librarian");
  revalidatePath("/admin");
  return { ok: true, message: "Librarian settings saved. They apply to the next run." };
}
