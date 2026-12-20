// Pure setup-progress logic shared by the server and the browser (the wizard). Keep this free of server-only
// imports: the client bundle includes it.
import { DAILY_APPS, connectOption, isConnectApp, isPublicDailyApp, matchApp, type ConnectApp } from "./connect-apps.js";

/** Step 1 picks the apps used daily; step 5 is the connect checklist; 2–4 connect one app and try a first note. */
export type SetupStep = 1 | 2 | 3 | 4 | 5;
/** The apps a person said they use daily. `other` holds typed names Spaces doesn't support yet; they are never blind spots. */
export interface DailyApps { apps: ConnectApp[]; other: string[]; other_text: string; selected_at: string }
export interface SetupProgress {
  name_prompt?: { skipped_at: string };
  step?: SetupStep;
  app?: ConnectApp;
  connected: ConnectApp[];
  daily?: DailyApps;
  /** Daily apps still unconnected when the person chose to skip them (kept for later nudges). */
  skipped_apps?: ConnectApp[];
  step_started_at?: string;
  note_started_at?: string;
  skipped_at?: string;
  done_at?: string;
  /** First time onboarding was finished or skipped. Never cleared, unlike skipped_at (a revisit resumes setup). */
  completed_at?: string;
  /** When the person started setup past the intro animation. */
  intro_seen_at?: string;
  /** Apps the person marked set up (connected, filled, custom instruction added), and apps they skipped for now. */
  apps_done?: ConnectApp[];
  apps_skipped?: ConnectApp[];
}

export const isSetupStep = (n: unknown): n is SetupStep => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 5;
export const isDailyApp = (a: unknown): a is ConnectApp => isConnectApp(a) && a !== "other";
const MAX_OTHER = 10;

/** "Other" free text → distinct names. Split on commas, semicolons and new lines; trimmed; case-insensitive dedupe. */
export function parseOtherApps(text: unknown): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const raw of String(typeof text === "string" ? text : "").split(/[,;\n]/)) {
    const name = raw.replace(/\s+/g, " ").trim().slice(0, 40);
    if (name && !seen.has(name.toLowerCase()) && names.length < MAX_OTHER) { seen.add(name.toLowerCase()); names.push(name); }
  }
  return names;
}

/** Fold typed names of newly supported apps into the picker selection. */
function includeSupportedApps(picked: Set<ConnectApp>, names: string[]): string[] {
  return names.filter((name) => {
    const app = matchApp(name);
    if (!app || !isPublicDailyApp(app)) return true;
    picked.add(app);
    return false;
  });
}

/** Chip picks plus "Other" text → the saved selection. Typed names of supported apps join the chip picks. */
export function dailySelection(apps: readonly unknown[], otherText: string, now: string): DailyApps {
  const picked = new Set(apps.filter(isDailyApp).map(connectOption));
  const other = includeSupportedApps(picked, parseOtherApps(otherText));
  // Registry order keeps the checklist stable however the chips were tapped.
  return { apps: DAILY_APPS.filter((app) => picked.has(app)), other, other_text: otherText.trim().slice(0, 400), selected_at: now };
}

export function parseSetup(input: unknown): SetupProgress {
  const value = (input && typeof input === "object" ? input : {}) as Partial<SetupProgress>;
  const timestamp = (s: unknown) => typeof s === "string" && Number.isFinite(Date.parse(s)) ? s : undefined;
  const d = value.daily && typeof value.daily === "object" ? value.daily as Partial<DailyApps> : undefined;
  const selectedAt = timestamp(d?.selected_at);
  let daily: DailyApps | undefined;
  if (d && selectedAt) {
    const picked = new Set(Array.isArray(d.apps) ? d.apps.filter(isDailyApp).map(connectOption) : []);
    const names = Array.isArray(d.other) ? d.other.filter((s): s is string => typeof s === "string").slice(0, MAX_OTHER) : [];
    const other = includeSupportedApps(picked, names);
    daily = { apps: [...picked], other, other_text: typeof d.other_text === "string" ? d.other_text : "", selected_at: selectedAt };
  }
  const nameSkipped = timestamp(value.name_prompt?.skipped_at);
  return {
    ...(nameSkipped && { name_prompt: { skipped_at: nameSkipped } }),
    step: isSetupStep(value.step) ? value.step : undefined, app: isConnectApp(value.app) ? connectOption(value.app) : undefined,
    connected: Array.isArray(value.connected) ? [...new Set(value.connected.filter(isConnectApp).map(connectOption))] : [],
    ...(daily && { daily }),
    ...(Array.isArray(value.skipped_apps) && { skipped_apps: [...new Set(value.skipped_apps.filter(isDailyApp).map(connectOption))] }),
    step_started_at: timestamp(value.step_started_at), note_started_at: timestamp(value.note_started_at),
    skipped_at: timestamp(value.skipped_at), done_at: timestamp(value.done_at),
    ...(timestamp(value.completed_at) && { completed_at: timestamp(value.completed_at) }),
    ...(timestamp(value.intro_seen_at) && { intro_seen_at: timestamp(value.intro_seen_at) }),
    ...(Array.isArray(value.apps_done) && { apps_done: [...new Set(value.apps_done.filter(isDailyApp).map(connectOption))] }),
    ...(Array.isArray(value.apps_skipped) && { apps_skipped: [...new Set(value.apps_skipped.filter(isDailyApp).map(connectOption))] }),
  };
}

/** Checklist progress: only supported daily apps count. `live` adds apps the agents table has seen outside the wizard. */
export function setupProgress(state: SetupProgress, live: readonly ConnectApp[] = []) {
  const apps = state.daily?.apps.filter(isPublicDailyApp) ?? [];
  const isOn = (a: ConnectApp) => state.connected.includes(a) || live.includes(a);
  const connected = apps.filter(isOn);
  const remaining = apps.filter((a) => !isOn(a));
  return { total: apps.length, connected: connected.length, remaining, complete: remaining.length === 0,
    label: `${connected.length} of ${apps.length} ${apps.length === 1 ? "agent" : "agents"} connected` };
}

/** The in-app coverage indicator: shown after onboarding while any daily app is unconnected. */
export function setupCoverage(state: SetupProgress, live: readonly ConnectApp[] = []) {
  const p = setupProgress(state, live);
  const finished = Boolean(state.completed_at || state.done_at || state.skipped_at);
  const blind = p.remaining.length;
  return {
    visible: finished && blind > 0, blindSpots: p.remaining, unsupported: state.daily?.other ?? [],
    label: `${p.connected}/${p.total} agents connected · ${blind} blind ${blind === 1 ? "spot" : "spots"}`,
  };
}
