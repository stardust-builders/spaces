import Link from "next/link";
import { redirect } from "next/navigation";
import { APP_NAMES } from "../../../../src/connect-apps";
import { connectedApps } from "../../../../src/connect-status";
import { SpacesMark } from "@/components/Brand";
import { AppMark, OpenLink } from "@/components/start/steps";
import { Icon } from "@/components/ui/Icon";
import { chatWithText } from "@/lib/connect";
import { agentDirectory, recentChanges } from "@/lib/data";
import { db } from "@/lib/db";
import { appName } from "@/lib/home";
import { getSetup } from "@/lib/setup";
import { inSpace, requireCtx } from "@/lib/space";
import "../start.css";

export const metadata = { title: "You’re all set · Spaces" };

export default async function SetupComplete() {
  const ctx = await requireCtx("/start/complete");
  const accountId = ctx.session.accountId;
  const [setup, connected] = await Promise.all([getSetup(accountId), connectedApps(db(), accountId)]);
  const apps = connected.filter((app) => app !== "other");
  if ((!setup.completed_at && !setup.done_at && !setup.skipped_at) || !connected.length) redirect("/space");

  const memory = await inSpace(ctx, async (tx) => {
    const changes = await recentChanges(tx, await agentDirectory(tx), { agentsOnly: true, limit: 12 });
    return changes.find((change) => change.snippet && change.who.kind !== "spaces" && change.entryKind !== "activity");
  });
  const trial = apps.includes("chatgpt") && memory
    ? chatWithText("chatgpt", "What do you know about me from Spaces?")
    : null;
  const connectedLabel = apps.length && apps.length <= 2 && apps.length === connected.length
    ? `${apps.map((app) => APP_NAMES[app]).join(" and ")} connected`
    : `${connected.length} ${connected.length === 1 ? "app" : "apps"} connected`;

  return <div className="invite-shell wizard">
    <header className="invite-header">
      <Link className="invite-logo" href="/"><SpacesMark size={22} /><span>Spaces</span></Link>
    </header>
    <main className="invite-card wizard-card setup-complete" id="main">
      {apps.length > 0 && <div className="setup-complete-art" aria-hidden="true">
        <span className="setup-app-tile"><AppMark app={apps[0]!} size={29} /></span>
        <i />
        <span className="setup-space-tile"><SpacesMark size={24} /></span>
        {apps[1] && <><i /><span className="setup-app-tile"><AppMark app={apps[1]} size={29} /></span></>}
      </div>}
      <p className="setup-complete-status"><Icon name="check" size={16} />{connectedLabel}</p>
      <h1>{memory ? "You’re all set" : "Your space is ready"}</h1>
      <p className="invite-intro">{memory
        ? "Keep chatting as usual. Connected apps can use what’s saved in Spaces."
        : "Keep chatting as usual. When an app saves a memory, it’ll appear in your space."}</p>
      {memory && <blockquote className="setup-saved-memory">
        <small>Saved by {appName(memory.who.kind, memory.who.name)}</small>
        <p>{memory.snippet?.replace(/\s*\(keywords?:[^)]*\)\s*$/i, "").trim()}</p>
      </blockquote>}
      <div className="wizard-actions setup-complete-actions">
        {trial && <OpenLink href={trial} primary>Ask ChatGPT what it remembers</OpenLink>}
        <Link className={`btn ${trial ? "btn-ghost" : "btn-primary"}`} href="/space">Open my space</Link>
      </div>
    </main>
  </div>;
}
