import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import pg from "pg";
import type { Db } from "./db.js";
import type { Scope } from "./scope.js";
import { pooledDb } from "./pg-adapter.js";
import { schemaV1 } from "./storage-schema.js";

export type Provider = "Neon" | "Supabase" | "Postgres";
/** Where a connection attempt stopped. Derived only from driver error codes, never from messages or the URL. */
export type StorageStage = "url" | "address" | "timeout" | "reach" | "auth" | "tls" | "database" | "exists" | "permission" | "trgm" | "schema" | "missing";

export class StorageError extends Error {
  override readonly name = "StorageError";
  provider?: string;
  constructor(readonly stage: StorageStage = "reach") {
    super("Cannot access your Postgres database. Check its status, TLS, credentials and permissions in Storage & privacy.");
  }
}
/** Works across bundles, where instanceof can see two copies of the class. */
export const isStorageError = (e: unknown): e is StorageError => e instanceof StorageError || (e as Error)?.name === "StorageError";

/** User-facing result for connected apps when a space's own database can't be reached. Names no host or credential. */
export function spaceUnavailable(provider = "Postgres") {
  const where = provider === "Postgres" ? "their own Postgres database" : `their own ${provider} database`;
  return {
    error: "space_unavailable",
    message: `Space unavailable: this user's notes live only in ${where}, and it isn't answering right now, so their space is paused. ` +
      "Nothing was read or saved. Tell the user Spaces is unavailable and that nothing is lost. They can check it in Spaces under Settings, " +
      "Storage & privacy. Try again later instead of guessing or saving elsewhere.",
  };
}

// Only codes and fixed driver strings are inspected: messages can quote hosts or values.
export function classify(e: unknown, fallback: StorageStage = "reach"): StorageStage {
  if (isStorageError(e)) return e.stage;
  const err = e as { code?: unknown; message?: unknown } | null;
  const code = typeof err?.code === "string" ? err.code : "";
  const message = typeof err?.message === "string" ? err.message : "";
  if (code === "28P01" || code === "28000") return "auth";
  if (code === "3D000") return "database";
  if (/CERT|SSL|TLS|SELF_SIGNED|UNABLE_TO_VERIFY/.test(code) || message === "The server does not support SSL connections") return "tls";
  if (code === "ETIMEDOUT" || /^(timeout expired|Connection terminated due to connection timeout|Query read timeout)$/.test(message)) return "timeout";
  if (code === "57014") return "timeout";
  if (code === "42P06") return "exists";
  if (code === "42501") return "permission";
  if (code === "3F000" || code === "42P01") return "missing";
  return fallback;
}

const AWS: Record<string, string> = {
  "us-east-1": "N. Virginia", "us-east-2": "Ohio", "us-west-1": "N. California", "us-west-2": "Oregon", "ca-central-1": "Canada",
  "eu-central-1": "Frankfurt", "eu-central-2": "Zurich", "eu-west-1": "Ireland", "eu-west-2": "London", "eu-west-3": "Paris", "eu-north-1": "Stockholm",
  "ap-south-1": "Mumbai", "ap-southeast-1": "Singapore", "ap-southeast-2": "Sydney", "ap-northeast-1": "Tokyo", "ap-northeast-2": "Seoul", "sa-east-1": "São Paulo",
};
export const providerOf = (host: string): Provider =>
  host.endsWith(".neon.tech") ? "Neon" : /\.supabase\.(co|com)$/.test(host) ? "Supabase" : "Postgres";
/** Region, only when the provider's hostname states it. */
export function regionOf(host: string): string | null {
  const neon = host.match(/\.([a-z]+-[a-z]+-\d)\.aws\.neon\.tech$/) ?? host.match(/^aws-\d+-([a-z]+-[a-z]+-\d)\.pooler\.supabase\.com$/);
  if (neon) return `AWS ${AWS[neon[1]] ?? neon[1]}`;
  const azure = host.match(/\.([a-z0-9]+)\.azure\.neon\.tech$/);
  return azure ? `Azure ${azure[1]}` : null;
}
/** What the UI may show about a connection: never the user name or password. */
export function describe(raw: string) {
  try {
    const url = new URL(raw);
    const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    return { provider: providerOf(host), host, database: decodeURIComponent(url.pathname.slice(1)), region: regionOf(host) };
  } catch { throw new StorageError("url"); }
}

function key() {
  const value = process.env.BYO_DB_ENCRYPTION_KEY ?? "";
  if (!/^[a-f0-9]{64}$/i.test(value)) throw new StorageError();
  return Buffer.from(value, "hex");
}
const binding = (s: Scope) => Buffer.from(`spaces:v1:${s.accountId}:${s.spaceId}`);
export function seal(url: string, s: Scope) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(binding(s));
  const data = Buffer.concat([cipher.update(url), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64url");
}
export function unseal(value: string, s: Scope) {
  try {
    const bytes = Buffer.from(value, "base64url");
    if (bytes.toString("base64url") !== value || bytes.length <= 28) throw new StorageError();
    const cipher = createDecipheriv("aes-256-gcm", key(), bytes.subarray(0,12));
    cipher.setAAD(binding(s));
    cipher.setAuthTag(bytes.subarray(12,28));
    return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString();
  } catch { throw new StorageError(); }
}

const blocked = new BlockList();
for (const cidr of ["0/8","10/8","100.64/10","127/8","169.254/16","172.16/12","192.0.0/24","192.0.2/24","192.88.99/24","192.168/16","198.18/15","198.51.100/24","203.0.113/24","224/3","168.63.129.16/32"]) {
  const [ip, mask] = cidr.split("/");
  blocked.addSubnet(ip.split(".").concat(["0","0","0"]).slice(0,4).join("."), Number(mask));
}
const global6 = new BlockList();
global6.addSubnet("2000::", 3, "ipv6");
blocked.addSubnet("2001::", 23, "ipv6");
blocked.addSubnet("2001:db8::", 32, "ipv6");
blocked.addSubnet("2002::", 16, "ipv6");

async function timedLookup(host: string, resolve: (host: string) => Promise<string[]>) {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([resolve(host), new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new StorageError("address")), 5000);
    })]);
  } finally { clearTimeout(timer); }
}

export async function connectionOptions(raw: string, resolve = async (host: string) =>
  (await lookup(host, { all: true })).map(r => r.address)): Promise<pg.PoolConfig> {
  try {
    if (raw.length > 4096 || /[\s\\#]/.test(raw)) throw new StorageError("url");
    const url = new URL(raw);
    const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    const local = process.env.NODE_ENV !== "production" && process.env.BYO_DB_ALLOW_LOCAL === "1" && host === "127.0.0.1";
    const [user,password,database] = [url.username,url.password,url.pathname.slice(1)].map(decodeURIComponent);
    if (!["postgres:","postgresql:"].includes(url.protocol) || !host || !user || !password || !database ||
        /[\x00-\x1f]/.test(user+password+database) || database.includes("/") || url.port === "0" ||
        (!isIP(host) && !/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(host))) throw new StorageError("url");
    for (const [k,v] of url.searchParams) {
      if (k === "sslmode" && (["require","verify-full","verify-ca"].includes(v) || (local && v === "disable"))) continue;
      if (k === "channel_binding" && v === "require") continue;
      throw new StorageError("url");
    }
    // Pin a validated address, keeping the original name for SNI and certificate verification.
    const addresses = isIP(host) ? [host] : await timedLookup(host, resolve).catch(() => { throw new StorageError("address"); });
    if (!addresses.length || (!local && addresses.some(ip => isIP(ip) === 6
      ? !global6.check(ip,"ipv6") || blocked.check(ip,"ipv6")
      : isIP(ip) !== 4 || blocked.check(ip)))) throw new StorageError("address");
    return { host: addresses.find(ip => isIP(ip) === 4) ?? addresses[0], port: Number(url.port || 5432),
      user, password, database, max: 1, connectionTimeoutMillis: 8000, query_timeout: 30000,
      ssl: local ? false : { rejectUnauthorized: true, ...(isIP(host) ? {} : { servername: host }) },
      enableChannelBinding: true };
  } catch (e) { throw new StorageError(isStorageError(e) ? e.stage : "url"); }
}

export async function external<T>(url: string, s: Scope, mode: "connect" | "use", fn: (tx: Db) => Promise<T>) {
  try {
    const pool = new pg.Pool(await connectionOptions(url));
    pool.on("error", () => {});
    const db = pooledDb(pool);
    try {
      return await db.transaction(async tx => {
        await tx.exec("set local statement_timeout='25s'; set local lock_timeout='5s'; set local timezone='UTC'");
        if (mode !== "use") {
          await tx.exec("create schema spaces_data; revoke all on schema spaces_data from public; create extension if not exists pg_trgm with schema spaces_data");
        }
        // Supabase commonly installs pg_trgm in extensions.
        await tx.exec("set local search_path = spaces_data, extensions, public");
        if (mode !== "use") {
          await tx.exec(schemaV1);
          await tx.exec("create table storage_version(space_id uuid primary key, version int not null)");
          await tx.query("insert into storage_version values ($1,1)", [s.spaceId]);
        }
        const [row] = await tx.query("select version from spaces_data.storage_version where space_id=$1", [s.spaceId]);
        if (row?.version === 1) {
          // Concurrent clients may encounter an older schema on first use.
          await tx.exec("create index if not exists revisions_agent_idx on revisions(agent_client_id); update storage_version set version=2 where version=1");
        } else if (row?.version !== 2) throw new StorageError("missing");
        return fn(tx);
      });
    } finally { await db.close(); }
  } catch (e) { throw new StorageError(classify(e)); }
}

export interface ProbeResult {
  ok: boolean;
  provider: Provider;
  region: string | null;
  database: string;
  /** Round trip of one query after connecting. */
  ms: number | null;
  /** False only for local development without TLS. */
  tls: boolean;
  failed: StorageStage | null;
}

/**
 * Readable pre-flight checks for a new connection URL: reach, TLS, pg_trgm and room for a dedicated schema.
 * Everything runs in a transaction that is rolled back, so the database is left untouched.
 */
export async function probe(raw: string): Promise<ProbeResult> {
  let info: ReturnType<typeof describe>;
  try { info = describe(raw); } catch {
    return { ok: false, provider: "Postgres", region: null, database: "", ms: null, tls: true, failed: "url" };
  }
  const out: ProbeResult = { provider: info.provider, region: info.region, database: info.database, ok: false, ms: null, tls: true, failed: null };
  let stage: StorageStage = "url";
  try {
    const options = await connectionOptions(raw);
    out.tls = options.ssl !== false;
    stage = "reach";
    const pool = new pg.Pool(options);
    pool.on("error", () => {});
    try {
      const client = await pool.connect();
      try {
        const t0 = performance.now();
        await client.query("select 1");
        out.ms = Math.max(1, Math.round(performance.now() - t0));
        await client.query("begin");
        await client.query("set local statement_timeout='25s'");
        await client.query("set local lock_timeout='5s'");
        stage = "permission";
        await client.query("create schema spaces_data");
        stage = "trgm";
        await client.query("create extension if not exists pg_trgm with schema spaces_data");
        await client.query("set local search_path = spaces_data, extensions, public");
        await client.query("select similarity('a','a')");
        stage = "schema";
        await client.query(schemaV1);
      } finally {
        await client.query("rollback").catch(() => {});
        client.release();
      }
    } finally { await pool.end().catch(() => {}); }
    out.ok = true;
  } catch (e) {
    const found = classify(e, stage);
    // A missing extension or a denied CREATE EXTENSION both mean search won't work here.
    out.failed = stage === "trgm" && found === "permission" ? "trgm" : found;
  }
  return out;
}

export interface Health { ok: boolean; ms: number | null; failed: StorageStage | null; notes?: number; topics?: number }

/** Live check of a connected space: reachable, still holding this space's data, and how much. Never throws. */
export async function health(sealed: string, s: Scope, counts = false): Promise<Health> {
  try {
    return await external(unseal(sealed, s), s, "use", async tx => {
      const t0 = performance.now();
      await tx.query("select 1");
      const ms = Math.max(1, Math.round(performance.now() - t0));
      if (!counts) return { ok: true, ms, failed: null };
      const [row] = await tx.query<{ notes: number; topics: number }>(`select
        (select count(*) from chunks c join documents d on d.id=c.document_id
          where c.space_id=$1 and c.entry_id is not null and not c.superseded and d.status='active')::int notes,
        (select count(*) from topics where space_id=$1 and kind='user' and status<>'archived' and merged_into is null)::int topics`, [s.spaceId]);
      return { ok: true, ms, failed: null, notes: row?.notes ?? 0, topics: row?.topics ?? 0 };
    });
  } catch (e) {
    return { ok: false, ms: null, failed: classify(e) };
  }
}
