import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { onboard } from "@/lib/spaces";
import { Wizard } from "@/components/start/Wizard";
import { isConnectApp } from "../../../src/connect-apps";
import "./start.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Connect your AI app · Spaces" };

export default async function Start({ searchParams }: { searchParams: Promise<{ app?: string; since?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/join");
  const name = (s.name?.trim() || s.email?.split("@")[0] || "").replace(/\s+/g, " ").slice(0, 80);
  const first = name.split(" ")[0];
  await onboard(s.accountId, {
    name, spaceName: first ? `${first.slice(0, 72)}'s space` : "My space",
    use: "both", topics: [], agents: [], about: "",
  }, { onlyIfNew: true });
  const query = await searchParams;
  const app = isConnectApp(query.app) ? query.app : null;
  const supplied = Date.parse(query.since ?? "");
  const now = Date.now();
  const since = new Date(Number.isFinite(supplied) && supplied <= now ? supplied : now).toISOString();
  return <Wizard key={app ?? "pick"} app={app} since={since} />;
}
