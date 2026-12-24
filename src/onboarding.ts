import type { Db } from "./db.js";
import { connectedApp, connectOption, isConnectApp, isPublicDailyApp, type ConnectApp } from "./connect-apps.js";
import { connectedApps } from "./connect-status.js";
import { noteId } from "./entry-history.js";
import { track } from "./events.js";
import { parseLog } from "./manage.js";
import { entryWording } from "./retrieval.js";
import { dailySelection, isDailyApp, isSetupStep, parseOtherApps, parseSetup, setupProgress, type SetupProgress, type SetupStep } from "./setup-progress.js";

export * from "./setup-progress.js";

type SetupUpdate =
  | { action: "visit"; step: SetupStep; app?: ConnectApp }
  | { action: "connected"; app: ConnectApp }
  | { action: "select"; apps: ConnectApp[]; other_text: string }
  | { action: "skip" | "done" | "intro" }
  /** One app in the connect checklist: marked set up, skipped for now, or opened again. */
  | { action: "app"; app: ConnectApp; state: "done" | "skipped" | "open" };

export function parseSetupUpdate(input: unknown): SetupUpdate | null {
  if (!input || typeof input !== "object") return null;
  const { action, step, app, apps, other_text } = input as Record<string, unknown>;
  if (action === "skip" || action === "done" || action === "intro") return { action };
  const { state } = input as Record<string, unknown>;
  if (action === "app") return isConnectApp(app) && (state === "done" || state === "skipped" || state === "open")
    ? { action, app: connectOption(app), state } : null;
  if (action === "connected") return isConnectApp(app) ? { action, app: connectOption(app) } : null;
  if (action === "select") {
    if (!Array.isArray(apps) || apps.length > 20 || (other_text !== undefined && typeof other_text !== "string")) return null;
    const text = (other_text ?? "") as string;
    // At least one app, chosen or typed.
    const picked = apps.filter(isDailyApp).filter((id) => isPublicDailyApp(connectOption(id)));
    if (!picked.length && !parseOtherApps(text).length) return null;
    return { action, apps: picked, other_text: text.slice(0, 400) };
  }
  // Step 5 (the checklist) and step 1 don't need an app; steps 2–4 are about one app.
  if (action === "visit" && isSetupStep(step) && (step === 1 || step === 5 || isConnectApp(app))) {
    return { action, step, app: step !== 1 && isConnectApp(app) ? connectOption(app) : undefined };
  }
  return null;
}

export function nextSetup(state: SetupProgress, update: SetupUpdate, now: string, live: readonly ConnectApp[] = []): SetupProgress {
  if (update.action === "select") {
    return { ...state, daily: dailySelection(update.apps, update.other_text, now), step: 5, app: undefined,
      step_started_at: now, skipped_at: undefined, skipped_apps: undefined, done_at: undefined };
  }
  if (update.action === "skip") {
    // Connecting is the point of setup: once apps are picked, at least one must connect before leaving.
    if (state.daily && !state.connected.length && !live.length) return state;
    const remaining = setupProgress(state, live).remaining;
    return { ...state, skipped_at: now, completed_at: state.completed_at ?? now, ...(state.daily && { skipped_apps: remaining }) };
  }
  // With a daily selection, finishing needs every selected app connected; otherwise the person must skip explicitly.
  if (update.action === "done") {
    return state.daily && !setupProgress(state, live).complete ? state : { ...state, done_at: now, completed_at: state.completed_at ?? now };
  }
  if (update.action === "intro") return { ...state, intro_seen_at: state.intro_seen_at ?? now };
  if (update.action === "app") {
    const without = (list?: ConnectApp[]) => (list ?? []).filter((a) => a !== update.app);
    const done = update.state === "done" ? [...without(state.apps_done), update.app] : without(state.apps_done);
    const skipped = update.state === "skipped" ? [...without(state.apps_skipped), update.app] : without(state.apps_skipped);
    return { ...state, apps_done: done, apps_skipped: skipped };
  }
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
  // Skipping and finishing count apps that connected outside the wizard too.
  const live = update.action === "skip" || update.action === "done" ? await connectedApps(db, accountId) : [];
  const result = await db.transaction(async (tx) => {
    const [account] = await tx.query<{ onboarding: unknown }>("select onboarding from accounts where id=$1 for update", [accountId]);
    if (!account) return null;
    const before = parseSetup(account.onboarding);
    const progress = nextSetup(before, update, new Date().toISOString(), live);
    await tx.query("update accounts set onboarding=$1 where id=$2", [JSON.stringify(progress), accountId]);
    return { before, progress };
  });
  if (result) trackSetup(accountId, update, result.before, result.progress);
  return result?.progress ?? null;
}

/** Analytics for the agents step, emitted after the change is committed. */
function trackSetup(accountId: string, update: SetupUpdate, before: SetupProgress, after: SetupProgress) {
  if (update.action === "visit" && (update.step === 1 || (update.step === 5 && after.daily)) && before.step !== update.step) {
    track("onboarding_step_viewed", accountId, { step: update.step === 1 ? "select_agents" : "connect_agents" });
  }
  if (update.action === "select" && after.daily) {
    track("onboarding_agents_selected", accountId, { apps: after.daily.apps, other: after.daily.other, count: after.daily.apps.length + after.daily.other.length });
    // Choosing apps lands on the checklist, so this is its first view.
    track("onboarding_step_viewed", accountId, { step: "connect_agents" });
    if (after.daily.other_text) track("onboarding_other_submitted", accountId, { text: after.daily.other_text, unsupported: after.daily.other });
  }
  if (update.action === "connected" && !before.connected.includes(update.app) && after.connected.includes(update.app)) {
    track("agent_connected", accountId, { app: update.app, daily: Boolean(after.daily?.apps.includes(update.app)), ...(after.daily && { progress: setupProgress(after).label }) });
  }
  if (update.action === "skip" && after.skipped_at !== before.skipped_at) {
    track("onboarding_skipped", accountId, { step: before.step ?? null, remaining: after.skipped_apps?.length ?? 0, apps: after.skipped_apps ?? [] });
  }
}

export async function newestSetupNote(db: Db, since: string, app?: ConnectApp) {
  const clients = new Map((await (db.control ?? db).query("select agent_id, client_name from agents")).map(a => [a.agent_id, a.client_name]));
  const revisions = await db.query<{
    id: string; shape: string; title: string; slug: string | null; topic: string | null; body: string; previous: string | null;
    current: string; agent_client_id: string; client_name: string | null; created_at: string | Date;
  }>(
    `select d.id, d.shape, d.title, t.slug, t.title topic, r.body, prev.body previous, d.body current, r.agent_client_id, r.created_at
       from revisions r join documents d on d.id=r.document_id left join topics t on t.id=d.topic_id
       left join revisions prev on prev.document_id=r.document_id and prev.revision=r.revision-1
      where r.created_at >= $1 and r.agent_client_id !~ '^(web|system|spaces$)' and d.status='active'
        and t.kind is distinct from 'system' and t.status is distinct from 'archived'
        and (prev.body is null or prev.body <> r.body)
      order by r.created_at desc, r.revision desc limit 100`, [since]);
  for (const r of revisions) {
    r.client_name = clients.get(r.agent_client_id) ?? null;
    if (app && connectOption(connectedApp(r.agent_client_id, r.client_name)) !== connectOption(app)) continue;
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

export interface HaulNote { id: string; text: string; slug: string; topic: string; app: ConnectApp; at: string }
export interface SetupHaul { total: number; topics: number; byApp: Partial<Record<ConnectApp, number>>; recent: HaulNote[] }

/**
 * What the connected apps have added since `since` (signup): current notes only, counted once each, by app, plus
 * the newest few. Drives the connect checklist's "your space so far", so a person sees their space fill up as each
 * app brings over what it already knows.
 */
export async function setupHaul(db: Db, since: string, recentLimit = 5): Promise<SetupHaul> {
  const clients = new Map((await (db.control ?? db).query("select agent_id, client_name from agents")).map(a => [a.agent_id, a.client_name]));
  const revisions = await db.query<{
    id: string; shape: string; slug: string | null; topic: string | null; body: string; previous: string | null;
    current: string; agent_client_id: string; client_name: string | null; created_at: string | Date;
  }>(
    `select d.id, d.shape, t.slug, t.title topic, r.body, prev.body previous, d.body current, r.agent_client_id, r.created_at
       from revisions r join documents d on d.id=r.document_id left join topics t on t.id=d.topic_id
       left join revisions prev on prev.document_id=r.document_id and prev.revision=r.revision-1
      where r.created_at >= $1 and r.agent_client_id !~ '^(web|system|spaces$)' and d.status='active'
        and d.shape in ('log','profile','inbox')
        and t.kind is distinct from 'system' and t.status is distinct from 'archived'
        and (prev.body is null or prev.body <> r.body)
      order by r.created_at desc, r.revision desc limit 500`, [since]);
  const seen = new Set<string>();
  const notes: HaulNote[] = [];
  const currentIds = new Map<string, Set<string>>();
  for (const r of revisions) {
    r.client_name = clients.get(r.agent_client_id) ?? null;
    const slug = r.slug ?? (r.shape === "profile" ? "@you" : r.shape === "inbox" ? "inbox" : null);
    if (!slug) continue;
    if (!currentIds.has(r.id)) currentIds.set(r.id, new Set(parseLog(r.current).filter((l) => !entryWording(l.text).superseded).map((l) => noteId(r.id, l))));
    const current = currentIds.get(r.id)!;
    const old = new Set((r.previous ?? "").split("\n"));
    for (const line of parseLog(r.body).reverse()) {
      if (old.has(line.line)) continue;
      const id = noteId(r.id, line);
      if (seen.has(id) || !current.has(id)) continue;
      seen.add(id);
      notes.push({ id, text: entryWording(line.text).text, slug, topic: r.topic ?? (slug === "@you" ? "About you" : "Unsorted"),
        app: connectOption(connectedApp(r.agent_client_id, r.client_name)), at: new Date(r.created_at).toISOString() });
    }
  }
  const byApp: Partial<Record<ConnectApp, number>> = {};
  for (const n of notes) byApp[n.app] = (byApp[n.app] ?? 0) + 1;
  return { total: notes.length, topics: new Set(notes.map((n) => n.slug)).size, byApp, recent: notes.slice(0, recentLimit) };
}

/** Apps that read or saved through Spaces since `since`: the fill step's signal, since an app may only read
 *  (Gemini often checks the space first and saves later). */
export async function appsUsedSince(db: Db, since: string): Promise<ConnectApp[]> {
  const rows = await (db.control ?? db).query<{ agent_id: string; client_name: string | null }>(
    `select distinct c.agent_id, coalesce(a.client_name, c.client_name) client_name from calls c
       left join agents a on a.account_id=c.account_id and a.agent_id=c.agent_id
      where c.ts >= $1 and c.ok and c.tool = any($2) and c.agent_id is not null and c.agent_id !~ '^(web|system|spaces$)'`,
    [since, ["get_context", "search", "read", "remember", "write"]]);
  return [...new Set(rows.map((r) => connectOption(connectedApp(r.agent_id, r.client_name))))];
}

/** Derive signup defaults from the authenticated user's name. */
export function onboardingIdentity(sessionName?: string | null, email?: string | null) {
  const normalized = (sessionName ?? "").trim().replace(/\s+/g, " ");
  const limited = Array.from(normalized).slice(0, 80).join("").trimEnd();
  const name = isEmailHandle(normalized, email) || isEmailHandle(limited, email) ? "" : limited;
  const first = name.split(" ")[0].slice(0, 72);
  return {
    name,
    nameLine: name ? `- Name: ${name}` : null,
    spaceName: first ? `${first}'s space` : "My space",
  };
}

export function isEmailHandle(name: string, email?: string | null): boolean {
  const value = name.trim().toLowerCase();
  const address = email?.trim().toLowerCase();
  if (!value || !address) return false;
  if (value === address) return true;
  const local = address.split("@")[0];
  // A mailbox like "ada" is often a real first name; only treat technical local parts as handles.
  return value === local && /[0-9+.]/.test(local);
}

/** The pre-F3 bug wrote the mailbox, even a plain given name, into the profile Name line. */
export function isLegacyProfileHandle(name: string, email?: string | null): boolean {
  const value = name.trim().toLowerCase();
  const address = email?.trim().toLowerCase();
  return !!value && !!address && (value === address || value === address.split("@")[0]);
}

/** Older session cookies only carry the full name. */
export function suggestedName(session: { name: string | null; firstName?: string | null; email: string | null }) {
  const first = session.firstName === undefined ? session.name?.trim().split(/\s+/)[0] : session.firstName;
  return onboardingIdentity(first, session.email).name;
}

export function isDefaultSpaceName(name: string, email?: string | null): boolean {
  const title = name.trim().toLowerCase();
  if (["", "personal", "my space", "your space"].includes(title)) return true;
  const mailbox = email?.trim().toLowerCase().split("@")[0];
  return !!mailbox && [mailbox, `${mailbox}'s space`, `${mailbox}’s space`].includes(title);
}
