import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { onboard } from "@/lib/spaces";
import { Wizard } from "@/components/start/Wizard";
import { ConnectPrompt } from "@/components/start/ConnectPrompt";
import { isConnectApp } from "../../../src/connect-apps";
import { isSetupStep } from "../../../src/onboarding";
import { getSetup } from "@/lib/setup";
import { db } from "@/lib/db";
import { connectedApps } from "../../../src/connect-status";
import "./start.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Connect your agents · Spaces" };

export default async function Start({ searchParams }: { searchParams: Promise<{ step?: string; app?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/join");
  const name = (session.name?.trim() || session.email?.split("@")[0] || "").replace(/\s+/g, " ").slice(0, 80);
  const first = name.split(" ")[0];
  await onboard(session.accountId, {
    name, spaceName: first ? `${first.slice(0, 72)}'s space` : "My space",
    use: "both", topics: [], agents: [], about: "",
  }, { onlyIfNew: true });

  const [query, setup, live] = await Promise.all([searchParams, getSetup(session.accountId), connectedApps(db(), session.accountId)]);
  const requestedStep = Number(query.step);
  // Setup is one copy-paste prompt. The per-app screens stay only for "set up one app by hand" links (?app=…).
  if (!isConnectApp(query.app) || ![2, 3, 4].includes(requestedStep)) return <ConnectPrompt connected={live} />;
  const requestedApp = isConnectApp(query.app) ? query.app : undefined;
  const app = requestedStep === 1 ? undefined : requestedApp ?? setup.app;
  const candidate = isSetupStep(requestedStep) ? requestedStep : requestedApp ? 2 : setup.step ?? 1;
  // The checklist (step 5) needs a daily selection but no single app.
  const step = app ? candidate > 2 && !setup.connected.includes(app) ? 2 : candidate : candidate === 5 && setup.daily ? 5 : 1;
  return <Wizard key={`${step}:${app ?? ""}`} progress={setup} live={live} app={step === 1 ? undefined : app} step={step} />;
}
