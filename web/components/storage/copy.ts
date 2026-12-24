// Shared, client-safe wording for Bring your own Postgres. Types only from src: no server code is bundled.
import type { ProbeResult, StorageStage } from "../../../src/storage";

export type CheckState = "ok" | "bad" | "todo";
export interface Check { label: string; detail: string; state: CheckState; hint?: string }

/** A provider's own console, for the "resume it there" step. Any other Postgres has none. */
export const CONSOLE: Record<string, { label: string; href: string } | undefined> = {
  Neon: { label: "Open the Neon console", href: "https://console.neon.tech/" },
  Supabase: { label: "Open the Supabase dashboard", href: "https://supabase.com/dashboard" },
};

const FIX: Partial<Record<StorageStage, string>> = {
  url: "Use the full postgresql:// URL with a user, password and database.",
  address: "That host isn’t a public address. Check the URL.",
  timeout: "No answer in time. If it’s paused, resume it and test again.",
  reach: "Couldn’t connect. Check the database is running and the URL is current.",
  auth: "Password rejected. Copy a fresh URL.",
  database: "That database doesn’t exist. Check the name in the URL.",
  tls: "TLS couldn’t be verified. Use your provider’s own endpoint.",
  exists: "This database already has Spaces data. Use an empty one.",
  permission: "This role can’t create a schema. Use the owner role.",
  trgm: "Turn on the pg_trgm extension, then test again.",
  schema: "Couldn’t create tables. Use a dedicated database and its owner role.",
  missing: "This isn’t your space’s database. Use the URL it moved to.",
};
export const fixFor = (stage: StorageStage | null) => (stage && FIX[stage]) || FIX.reach!;

const GROUPS: StorageStage[][] = [["url", "address", "timeout", "reach", "auth", "database"], ["tls"], ["trgm"], ["exists", "permission", "schema"]];

/** The four readable pre-flight checks, in the order they run. Later ones read "not checked" after a failure. */
export function probeChecks(r: ProbeResult): Check[] {
  const failedAt = r.failed ? GROUPS.findIndex((stages) => stages.includes(r.failed!)) : -1;
  const state = (i: number): CheckState => failedAt === -1 || i < failedAt ? "ok" : i === failedAt ? "bad" : "todo";
  const name = r.provider === "Postgres" ? "your database" : r.provider;
  const where = [r.region, r.ms !== null ? `${r.ms} ms` : null].filter(Boolean).join(" · ");
  const hint = r.failed ? fixFor(r.failed) : undefined;
  const row = (i: number, label: string, ok: string, bad: string): Check =>
    ({ label, state: state(i), detail: state(i) === "ok" ? ok : state(i) === "bad" ? bad : "Not checked", hint: state(i) === "bad" ? hint : undefined });
  return [
    row(0, state(0) === "ok" ? `Connected to ${name}` : `Connect to ${name}`, where || "Reachable", r.failed === "timeout" ? "Timed out" : r.failed === "auth" ? "Password rejected" : "Not reached"),
    row(1, "Encrypted connection (TLS)", r.tls ? "Verified" : "Off for local development", "Not verified"),
    row(2, "Search extension pg_trgm", "Available", "Not available"),
    row(3, "Dedicated database, ready for Spaces", r.database, "Not ready"),
  ];
}

export const providerLabel = (provider: string) => provider === "Postgres" ? "Postgres" : provider;
/** "your Neon", "your Postgres". */
export const yourDb = (provider: string) => `your ${providerLabel(provider)}`;

/** What usually causes an outage, per failure and provider. Short: it follows "Usually this means". */
export function likelyCause(provider: string, stage: StorageStage | null): string {
  if (stage === "auth") return "the password changed. Update the URL in Storage & privacy.";
  if (stage === "missing" || stage === "database") return "the URL points at another database. Update it in Storage & privacy.";
  if (stage === "tls") return "the certificate changed or can’t be verified. Check the endpoint, or update the URL.";
  if (stage === "address") return "the host name no longer resolves. Check it, or update the URL.";
  if (provider === "Neon") return "the Neon project is suspended or its password changed. Resume it in Neon, or update the URL.";
  if (provider === "Supabase") return "the Supabase project is paused or its password changed. Restore it, or update the URL.";
  return "the server is down or its password changed. Start it, or update the URL.";
}

/** Short status for a failed check. */
export function noAnswer(stage: StorageStage | null) {
  if (stage === "timeout") return "Timed out";
  if (stage === "auth") return "Password rejected";
  if (stage === "tls") return "Certificate not verified";
  if (stage === "missing" || stage === "database") return "Space data not found";
  return "No response";
}
