import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { onboard } from "@/lib/spaces";
import { Wizard } from "@/components/start/Wizard";
import { isConnectApp } from "../../../src/connect-apps";
import { isSetupStep } from "../../../src/onboarding";
import { getSetup } from "@/lib/setup";
import "./start.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Connect your AI app · Spaces" };

export default async function Start({ searchParams }: { searchParams: Promise<{ step?: string; app?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/join");
  const name = (session.name?.trim() || session.email?.split("@")[0] || "").replace(/\s+/g, " ").slice(0, 80);
  const first = name.split(" ")[0];
  await onboard(session.accountId, {
    name, spaceName: first ? `${first.slice(0, 72)}'s space` : "My space",
    use: "both", topics: [], agents: [], about: "",
  }, { onlyIfNew: true });

  const [query, setup] = await Promise.all([searchParams, getSetup(session.accountId)]);
  const requestedStep = Number(query.step);
  const requestedApp = isConnectApp(query.app) ? query.app : undefined;
  const app = requestedStep === 1 ? undefined : requestedApp ?? setup.app;
  const candidate = isSetupStep(requestedStep) ? requestedStep : requestedApp ? 2 : setup.step ?? 1;
  const step = app ? candidate > 2 && !setup.connected.includes(app) ? 2 : candidate : 1;
  return <Wizard key={`${step}:${app ?? ""}`} progress={setup} app={step === 1 ? undefined : app} step={step} />;
}
