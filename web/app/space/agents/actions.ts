"use server";

import { revalidatePath } from "next/cache";
import { isConnectApp } from "../../../../src/connect-apps";
import { disconnectAgents } from "../../../../src/app-access";
import { listApps } from "@/lib/apps";
import { db } from "@/lib/db";
import type { Result } from "@/lib/result";
import { requireCtx, inSpace } from "@/lib/space";
import { revokeOAuthAccess, workosUsers } from "@/lib/workos-app-access";

export async function disconnectApp(form: FormData): Promise<Result> {
  const c = await requireCtx("/space/agents");
  const app = form.get("app");
  const agent = form.get("agent");
  try {
    const users = await workosUsers(db(), c.p.accountId);
    const message = await inSpace(c, async (tx) => {
      // Serialize resets for the account so a second click only sees remaining connections.
      await (tx.control ?? tx).query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [c.p.accountId]);
      const group = (await listApps(tx)).find((entry) => entry.key === app);
      if (!group) return "App not found.";
      const targets = group.connected.filter(({ id }) => agent === null || agent === id);
      if (targets.some(({ id }) => id === "oauth")) return "Remove Spaces in the app’s settings to disconnect this older connection.";
      const ids = targets.map(({ id }) => id);
      const clients = ids.filter((id) => id.startsWith("oauth:")).map((id) => id.slice("oauth:".length));
      await revokeOAuthAccess(users, clients);
      await disconnectAgents(tx, ids);
      if (targets.length === group.connected.length && isConnectApp(group.key)) {
        const appIds = group.key === "claude" ? ["claude", "claude-code"] : [group.key];
        await (tx.control ?? tx).query(
          `update accounts set onboarding=jsonb_set(onboarding, '{connected}', (onboarding->'connected') - $1::text[], false)
            where id=$2 and jsonb_typeof(onboarding->'connected')='array'`, [appIds, c.p.accountId]);
      }
      return null;
    });
    if (message) return { ok: false, message };
  } catch {
    return { ok: false, message: "Couldn’t finish disconnecting. Try again." };
  }
  revalidatePath("/space", "layout");
  return { ok: true, message: agent === null ? "App disconnected." : "Connection disconnected." };
}
