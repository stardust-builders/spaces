import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { getState, isAccountOnboarded } from "@/lib/spaces";
import Onboarding from "@/components/Onboarding";

export const dynamic = "force-dynamic";
export const metadata = { title: "Connect your agents · Spaces" };

export default async function Start() {
  const s = await getSession();
  if (!s) redirect("/auth/login?next=/start&signup=1");
  const [state, onboarded] = await Promise.all([getState(s.accountId), isAccountOnboarded(s.accountId)]);
  return <Onboarding state={state} onboarded={onboarded} defaultName={s.name ?? ""} email={s.email} />;
}
