import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { getState } from "@/lib/spaces";
import Onboarding from "@/components/Onboarding";

export const dynamic = "force-dynamic";

export default async function Start() {
  const s = await getSession();
  if (!s) redirect("/auth/login?next=/start");
  const state = await getState(s.accountId);
  const first = s.name?.split(" ")[0];
  return <Onboarding state={state} defaultName={state.onboarded ? state.spaceName : first ? `${first}'s space` : "My space"} email={s.email} />;
}
