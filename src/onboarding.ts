import type { Db } from "./db.js";
import { connectedApp, isConnectApp, type ConnectApp } from "./connect-apps.js";
import { noteId } from "./entry-history.js";
import { parseLog } from "./manage.js";
import { entryWording } from "./retrieval.js";

export type SetupStep = 1 | 2 | 3 | 4 | 5;
export interface SetupProgress {
  step?: SetupStep;
  app?: ConnectApp;
  connected: ConnectApp[];
  step_started_at?: string;
  note_started_at?: string;
  skipped_at?: string;
  done_at?: string;
}

export const isSetupStep = (n: unknown): n is SetupStep => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 5;

export function parseSetup(input: unknown): SetupProgress {
  const value = (input && typeof input === "object" ? input : {}) as Partial<SetupProgress>;
  const timestamp = (s: unknown) => typeof s === "string" && Number.isFinite(Date.parse(s)) ? s : undefined;
  return {
    step: isSetupStep(value.step) ? value.step : undefined, app: isConnectApp(value.app) ? value.app : undefined,
    connected: Array.isArray(value.connected) ? [...new Set(value.connected.filter(isConnectApp))] : [],
    step_started_at: timestamp(value.step_started_at), note_started_at: timestamp(value.note_started_at),
    skipped_at: timestamp(value.skipped_at), done_at: timestamp(value.done_at),
  };
}

type SetupUpdate =
  | { action: "visit"; step: SetupStep; app?: ConnectApp }
  | { action: "connected"; app: ConnectApp }
  | { action: "skip" | "done" };

export function parseSetupUpdate(input: unknown): SetupUpdate | null {
  if (!input || typeof input !== "object") return null;
  const { action, step, app } = input as Record<string, unknown>;
  if (action === "skip" || action === "done") return { action };
  if (action === "connected") return isConnectApp(app) ? { action, app } : null;
  if (action === "visit" && isSetupStep(step) && (step === 1 || isConnectApp(app))) {
    return { action, step, app: step !== 1 && isConnectApp(app) ? app : undefined };
  }
  return null;
}

export function nextSetup(state: SetupProgress, update: SetupUpdate, now: string): SetupProgress {
  if (update.action === "skip") return { ...state, skipped_at: now };
  if (update.action === "done") return { ...state, done_at: now };
  if (update.action === "connected") {
    // An earlier poll may resolve after switching apps. Preserve the current choice.
    if (state.app && state.app !== update.app) return state;
    return { ...state, step: 5, app: update.app, connected: [...new Set([...state.connected, update.app])],
      step_started_at: now, skipped_at: undefined };
  }
  if (update.action !== "visit") return state;
  const { step, app } = update;
  const same = state.step === step && state.app === app;
  return {
    ...state, step, app, skipped_at: undefined,
    step_started_at: same ? state.step_started_at ?? now : now,
    note_started_at: step === 3 ? (same ? state.note_started_at ?? now : now) : state.app === app ? state.note_started_at : undefined,
  };
}

export async function updateSetup(db: Db, accountId: string, update: SetupUpdate) {
  return db.transaction(async (tx) => {
    const [account] = await tx.query<{ onboarding: unknown }>("select onboarding from accounts where id=$1 for update", [accountId]);
    if (!account) return null;
    const progress = nextSetup(parseSetup(account.onboarding), update, new Date().toISOString());
    await tx.query("update accounts set onboarding=$1 where id=$2", [JSON.stringify(progress), accountId]);
    return progress;
  });
}

export async function newestSetupNote(db: Db, since: string, app?: ConnectApp) {
  const revisions = await db.query<{
    id: string; shape: string; title: string; slug: string | null; topic: string | null; body: string; previous: string | null;
    current: string; agent_client_id: string; client_name: string | null; created_at: string | Date;
  }>(
    `select d.id, d.shape, d.title, t.slug, t.title topic, r.body, prev.body previous, d.body current, r.agent_client_id, a.client_name, r.created_at
       from revisions r join documents d on d.id=r.document_id left join topics t on t.id=d.topic_id
       left join agents a on a.account_id=r.account_id and a.agent_id=r.agent_client_id
       left join revisions prev on prev.document_id=r.document_id and prev.revision=r.revision-1
      where r.created_at >= $1 and r.agent_client_id !~ '^(web|system|spaces$)' and d.status='active'
        and t.kind is distinct from 'system' and t.status is distinct from 'archived'
        and (prev.body is null or prev.body <> r.body)
      order by r.created_at desc, r.revision desc limit 100`, [since]);
  for (const r of revisions) {
    if (app && connectedApp(r.agent_client_id, r.client_name) !== app) continue;
    const at = new Date(r.created_at).toISOString();
    const old = new Set((r.previous ?? "").split("\n"));
    const current = new Set(parseLog(r.current).map((line) => noteId(r.id, line)));
    const entry = parseLog(r.body).reverse().find((line) => !old.has(line.line) && current.has(noteId(r.id, line)) && !entryWording(line.text).superseded);
    const slug = r.slug ?? (r.shape === "profile" ? "@you" : r.shape === "inbox" ? "inbox" : null);
    if (entry && slug) return { id: noteId(r.id, entry), at, title: "", text: entryWording(entry.text).text, slug, topic: r.topic ?? (slug === "@you" ? "About you" : "Inbox") };
    if (r.shape === "artifact" && slug && r.current.trim()) return { id: r.id, at, title: r.title, text: r.current.trim().slice(0, 600), slug, topic: r.topic ?? "Your space" };
  }
  return null;
}
