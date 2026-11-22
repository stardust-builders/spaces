import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { onboard } from "@/lib/spaces";
import Onboarding from "@/components/Onboarding";

export const dynamic = "force-dynamic";
export const metadata = { title: "Connect your agents · Spaces" };

export default async function Start() {
  const s = await getSession();
  if (!s) redirect("/auth/login?next=/start&signup=1");
  const name = (s.name?.trim() || s.email?.split("@")[0] || "").replace(/\s+/g, " ").slice(0, 80);
  const first = name.split(" ")[0];
  await onboard(s.accountId, {
    name, spaceName: first ? `${first.slice(0, 72)}'s space` : "My space",
    use: "both", topics: [], agents: [], about: "",
  }, { onlyIfNew: true });
  return <Onboarding />;
}
