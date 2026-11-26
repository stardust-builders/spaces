/**
 * Target selection and secret handling for the E2E suite.
 *
 *   E2E_TARGET=prod   (default) MCP at https://mcp.spacesmem.com + legacy host, web at https://spacesmem.com,
 *                     DB = production Neon (owner role, via the HTTP/WebSocket driver; plain TCP hangs here).
 *   E2E_TARGET=local  MCP at http://localhost:3300 (tsx src/server.ts), web at http://localhost:3100 (next dev),
 *                     DB = the in-memory PGlite harness on 127.0.0.1:5433 (scripts/dev-web.mts).
 *
 * Secrets come from E2E_ENV_FILE (default ./.env.prod.readonly, mode 0600, gitignored) and are never printed:
 * use redact() on anything that may contain them before logging.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const TARGET = (process.env.E2E_TARGET ?? "prod") as "prod" | "local";
export const IS_PROD = TARGET === "prod";

function loadEnvFile(): Record<string, string> {
  const file = process.env.E2E_ENV_FILE ?? join(ROOT, ".env.prod.readonly");
  if (!existsSync(file)) return {};
  return Object.fromEntries(readFileSync(file, "utf8").split("\n")
    .filter((l) => l.includes("=") && !l.trimStart().startsWith("#"))
    .map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^"|"$/g, "")]; }));
}

const fileEnv = IS_PROD ? loadEnvFile() : {};
/** Value from the env file (prod) or process env; never log the result. */
export const secret = (k: string): string | undefined => process.env[`E2E_${k}`] ?? fileEnv[k];

export const LOCAL_DB_URL = process.env.E2E_LOCAL_DB_URL ?? "postgres://postgres@127.0.0.1:5433/postgres";
export const LOCAL_MCP_PORT = Number(process.env.E2E_LOCAL_MCP_PORT ?? 3300);
export const LOCAL_WEB = process.env.E2E_LOCAL_WEB ?? "http://localhost:3100";
export const FAKE_WORKOS = process.env.E2E_FAKE_WORKOS ?? "http://localhost:3199";

/** MCP hosts to exercise. Prod: the primary host and the legacy host the app directories point at. */
export const MCP_HOSTS: string[] = IS_PROD
  ? (process.env.E2E_MCP_HOSTS?.split(",") ?? ["https://mcp.spacesmem.com", "https://spaces.stardust.builders"])
  : [`http://localhost:${LOCAL_MCP_PORT}`];
export const MCP_BASE = MCP_HOSTS[0];
export const WEB_BASE = IS_PROD ? (process.env.E2E_WEB ?? "https://spacesmem.com") : LOCAL_WEB;

export const DATABASE_URL = IS_PROD ? secret("DATABASE_URL") : LOCAL_DB_URL;

/** Run id shared by every worker (set in e2e/vitest.config.ts). Lowercase alnum only: it goes into emails. */
export const RUN_ID = process.env.E2E_RUN_ID ?? `r${Date.now().toString(36)}`;

/** Test accounts are ONLY ever e2e+<run>-<tag>@spacesmem.test. Cleanup matches this pattern and nothing else. */
export const E2E_EMAIL_RE = /^e2e\+[a-z0-9-]+@spacesmem\.test$/;
export const E2E_EMAIL_SQL_RE = "^e2e\\+[a-z0-9-]+@spacesmem\\.test$";
export const e2eEmail = (tag: string) => {
  const e = `e2e+${RUN_ID}-${tag.toLowerCase().replace(/[^a-z0-9]+/g, "-")}@spacesmem.test`;
  if (!E2E_EMAIL_RE.test(e)) throw new Error(`bad e2e email ${e}`);
  return e;
};

/** Accounts the suite must never write to (belt and braces on top of the email pattern). */
export const PROTECTED_EMAILS = ["michaelimas98@gmail.com", "idozit@gmail.com"];
export const isProtectedEmail = (e: string | null | undefined) => !!e && (PROTECTED_EMAILS.includes(e.toLowerCase()) || /^michaelimas98\+/i.test(e) || !E2E_EMAIL_RE.test(e));

const SECRET_PATTERNS: RegExp[] = [
  /spc_[A-Za-z0-9_-]{8,}/g,                              // static API tokens
  /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/g, // JWTs
  /postgres(?:ql)?:\/\/[^\s"']+/g,                         // connection strings
  /Bearer\s+[A-Za-z0-9._~+/-]{8,}=*/gi,
];
/** Strip tokens, JWTs, connection strings and any env-file secret value from text before it is logged or saved. */
export function redact(s: unknown): string {
  let out = typeof s === "string" ? s : JSON.stringify(s);
  for (const re of SECRET_PATTERNS) out = out.replace(re, (m) => (m.startsWith("Bearer") ? "Bearer <redacted>" : "<redacted>"));
  for (const [k, v] of Object.entries(fileEnv)) if (v && v.length >= 12 && /KEY|SECRET|TOKEN|PASSWORD|URL/.test(k)) out = out.split(v).join(`<${k}>`);
  return out;
}
