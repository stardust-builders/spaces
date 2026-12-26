import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { inSpace, requireCtx } from "@/lib/space";
import { NamePrompt } from "@/components/start/NamePrompt";
import { SpacesMark } from "@/components/Brand";
import { namePromptState } from "../../../src/name-prompt";
import { onboard } from "@/lib/spaces";
import { Wizard } from "@/components/start/Wizard";
import { ConnectChecklist } from "@/components/start/ConnectChecklist";
import { AGENT_CONNECT_APPS, DAILY_APPS, connectOption, isConnectApp } from "../../../src/connect-apps";
import { isSetupStep, suggestedName } from "../../../src/onboarding";
import { getSetup } from "@/lib/setup";
import { db } from "@/lib/db";
import { connectedApps } from "../../../src/connect-status";
import { cookies } from "next/headers";
import { STORAGE_INTENT } from "@/lib/storage-intent";
import { SignedInAccount } from "@/components/invites/SignedInAccount";
import { StorageStep } from "@/components/start/StorageStep";
import "./start.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Connect your apps · Spaces" };

export default async function Start({ searchParams }: { searchParams: Promise<{ step?: string; app?: string; from?: string; storage?: string }> }) {
  const query = await searchParams;
  // "Use your own database" (here or from /security): plain /start keeps the choice across sign-up via a cookie.
  const plain = !query.step && !query.app && !query.from;
  const wantsOwn = plain && (query.storage === "byo" || (await cookies()).get(STORAGE_INTENT)?.value === "byo");
  const fromAgents = query.from === "agents";
  const focus = isConnectApp(query.app) ? connectOption(query.app) : undefined;
  const session = await getSession();
  if (!session) {
    if (fromAgents) {
      const destination = focus ? `/connect?app=${focus}` : "/connect";
      redirect(`/auth/login?${new URLSearchParams({ next: destination })}`);
    }
    redirect("/join");
  }
  const ctx = await requireCtx("/start");
  if (wantsOwn && !ctx.storage) {
    // Members already have a space with notes in it: switching is a verified move in Settings.
    const progress = await getSetup(session.accountId);
    if (progress.completed_at || progress.done_at || progress.skipped_at) redirect("/settings/storage?connect=1");
  }
  const nextParams = new URLSearchParams();
  if (wantsOwn) nextParams.set("storage", "byo");
  if (query.step) nextParams.set("step", query.step);
  if (query.app) nextParams.set("app", query.app);
  if (query.from) nextParams.set("from", query.from);
  const next = "/start" + (nextParams.size ? `?${nextParams}` : "");
  // Eligible people still in signup (or mid-setup) see the name question here; people already in the space
  // who open Manual setup from Agents are asked on the dashboard instead.
  const ask = !fromAgents && await inSpace(ctx, async (tx) => (await namePromptState(tx, ctx.p)).eligible);
  if (ask) return <div className="invite-shell wizard">
    <header className="invite-header">
      <Link className="invite-logo" href="/"><SpacesMark size={22} /><span>Spaces</span></Link>
    </header>
    <SignedInAccount email={session.email} />
    <main className="invite-card wizard-card" id="main">
      <NamePrompt signup suggested={suggestedName(session)} next={next} />
    </main>
  </div>;

  await onboard(session.accountId, {
    spaceName: "My space",
    use: "both", topics: [], agents: [], about: "",
  }, { onlyIfNew: true });

  // Before any app writes a note: choosing your own database now means there's nothing to move later.
  if (wantsOwn && !ctx.storage) return <StorageStep email={session.email} fromCookie={query.storage !== "byo"} />;

  const [setup, live] = await Promise.all([getSetup(session.accountId), connectedApps(db(), session.accountId)]);
  const requestedStep = Number(query.step);
  // 1. Pick the apps you use daily. 5. Add Spaces to each from its own row; rows tick as they connect.
  // The per-app screens (2–4) stay for old links.
  if (!isConnectApp(query.app) || query.app === "instinct" || ![2, 3, 4].includes(requestedStep)) {
    // From inside the space (Agents, Settings, blind-spot links): one screen listing every supported app, no picker.
    // Signup (no `from`) keeps the picker, then the checklist of the apps picked.
    const saved = { appsDone: setup.apps_done, appsSkipped: setup.apps_skipped };
    if (fromAgents && requestedStep !== 1) return <ConnectChecklist key={focus ?? "apps"} storage={ctx.storage} apps={AGENT_CONNECT_APPS} other={setup.daily?.other ?? []} connected={live} fromAgents focus={focus} email={session.email} {...saved} />;
    if (requestedStep === 1 || !setup.daily) return <Wizard key="pick" progress={setup} live={live} email={session.email} step={1} storage={ctx.storage} />;
    return <ConnectChecklist storage={ctx.storage} apps={DAILY_APPS.filter((app) => setup.daily!.apps.includes(app))} other={setup.daily.other} connected={live} fromAgents={fromAgents} focus={focus} email={session.email}
      introSeen={Boolean(setup.intro_seen_at)} {...saved} />;
  }
  const requestedApp = isConnectApp(query.app) ? connectOption(query.app) : undefined;
  const app = requestedStep === 1 ? undefined : requestedApp ?? setup.app;
  const candidate = isSetupStep(requestedStep) ? requestedStep : requestedApp ? 2 : setup.step ?? 1;
  // The checklist (step 5) needs a daily selection but no single app.
  const step = app ? candidate > 2 && !setup.connected.includes(app) ? 2 : candidate : candidate === 5 && setup.daily ? 5 : 1;
  return <Wizard key={`${step}:${app ?? ""}`} progress={setup} live={live} email={session.email} app={step === 1 ? undefined : app} step={step} storage={ctx.storage} />;
}
