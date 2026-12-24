import { readSection, write, type Principal } from "../../src/core";
import { resolveAccount as resolveIdentity, type Identity } from "../../src/identity";
import { redirect } from "next/navigation";
import { db } from "./db";
import { scoped } from "../../src/scope";
import { isDefaultSpaceName, onboardingIdentity } from "../../src/onboarding";
import { agentLabel } from "../../src/agents";

/** Use the same account mapping as the MCP server. */
export function resolveAccount(identity: Identity, invite?: string, source = "web") {
  return resolveIdentity(db(), { ...identity, issuer: "web" }, { invite, source });
}

async function principal(accountId: string): Promise<Principal> {
  const [sp] = await db().query("select id from spaces where account_id=$1 order by created_at limit 1", [accountId]);
  // Stale session for a deleted account: sign out instead of a 500 (same as requireCtx).
  if (!sp) redirect("/auth/logout");
  return { accountId, spaceId: sp.id, actorAccountId: accountId, agentClientId: "web:onboarding" };
}

export interface SpaceState {
  spaceName: string;
  topics: string[];
  onboarded: boolean;
  agents: { id: string; name: string }[]; // agents that have called the MCP server (friendly names)
  about: { use?: string; agents?: string[]; aboutLine?: string };
}

export async function getState(accountId: string): Promise<SpaceState> {
  const d = db();
  const p = await principal(accountId);
  const [sp] = await d.query("select name from spaces where id=$1", [p.spaceId]);
  const { topics, prof, agents } = await scoped(d, p, async tx => {
    const topics = await tx.query("select title from topics where space_id=$1 and status<>'archived' order by created_at", [p.spaceId]);
    const [prof] = await tx.query("select metadata from documents where space_id=$1 and shape='profile' and status='active'", [p.spaceId]);
    const agents = await (tx.control ?? tx).query("select agent_id, client_name, display_name from agents where agent_id not like 'web%' order by last_seen desc limit 20");
    return { topics, prof, agents };
  });
  const ob = prof?.metadata?.onboarding ?? null;
  return {
    spaceName: sp?.name ?? "Personal",
    topics: topics.map((t: any) => t.title),
    onboarded: !!ob,
    agents: agents.map((a: any) => ({ id: a.agent_id, name: agentLabel(a.agent_id, a.client_name, a.display_name) })),
    about: ob ? { use: ob.use, agents: ob.agents, aboutLine: ob.about } : {},
  };
}

export const slugify = (s: string) =>
  s.normalize("NFKC").toLowerCase().replace(/[^\p{Ll}\p{Lo}\p{Nd}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 80);

export interface OnboardInput { spaceName: string; use: "work" | "personal" | "both"; topics: string[]; agents: string[]; about?: string; name?: string | null }

export async function onboard(accountId: string, input: OnboardInput, { onlyIfNew = false } = {}) {
  const d = db();
  const p = await principal(accountId);
  const { isOnboarded } = await import("./data");
  return scoped(d, p, async (tx) => {
    const [prof] = await tx.query("select id, revision, metadata, body from documents where space_id=$1 and shape='profile' and status='active' for update", [p.spaceId]);
    if (onlyIfNew && await isOnboarded(tx)) return { ok: true, created: [] };
    const [account] = await (tx.control ?? tx).query<{ email: string | null; display_name: string | null }>("select email, display_name from accounts where id=$1", [accountId]);
    const [space] = await (tx.control ?? tx).query<{ name: string }>("select name from spaces where id=$1 for update", [p.spaceId]);
    if (!onlyIfNew || isDefaultSpaceName(space.name, account.email)) {
      const identity = onboardingIdentity(account.display_name, account.email);
      const name = onlyIfNew && identity.name ? identity.spaceName : input.spaceName;
      if (name !== space.name) {
        await (tx.control ?? tx).query("update spaces set name=$1 where id=$2 and account_id=$3", [name, p.spaceId, accountId]);
      }
    }
    const useLine = { work: "Work", personal: "Personal life", both: "Work and personal life" }[input.use];
    const section = [
      onlyIfNew ? readSection(prof?.body ?? "", "About") : onboardingIdentity(input.name, account.email).nameLine,
      input.about ? `- About: ${input.about}` : null,
      `- Uses this space for: ${useLine}`,
      input.agents.length ? `- Agents: ${input.agents.join(", ")}` : null,
      input.topics.length ? `- Ongoing topics: ${input.topics.join(", ")}` : null,
    ].filter(Boolean).join("\n");
    if (prof) {
      const r = await write(tx, p, {
        id: prof.id, expected_revision: prof.revision, stance: "confirmed",
        replace_section: { heading: "About", body: section },
        fields: { metadata: { ...(prof.metadata ?? {}), onboarding: { use: input.use, agents: input.agents, about: input.about ?? "", at: new Date().toISOString() } } },
      });
      if ("error" in r) throw new Error(`profile: ${r.error}`);
    }

    const created: string[] = [];
    for (const title of input.topics) {
      const slug = slugify(title);
      if (!slug) continue;
      const r: any = await write(tx, p, {
        stance: "confirmed", shape: "overview", confirm_create: true,
        create_topic: { title, slug, confirm: true },
        fields: { title, body: starterOverview(title) },
      });
      if (!r.error) created.push(title);
      else if (r.error !== "path_collision") throw new Error("Topic creation failed");
    }
    return { ok: true, created };
  });
}

/** Starter overview for a topic named during onboarding: gives agents a shape to fill in. */
export function starterOverview(title: string): string {
  const day = new Date().toISOString().slice(0, 10);
  return [`# ${title}`, "", `_Started ${day} during onboarding. Agents: keep this page current; log decisions and facts with remember._`, "",
    "## Current state", "", "- (nothing yet)", "", "## Goals", "", "## Open questions", "", "## Next steps", ""].join("\n");
}

/** Has this account set up its space? (See isOnboarded in lib/data.ts for the signal.) */
export async function isAccountOnboarded(accountId: string): Promise<boolean> {
  const { isOnboarded } = await import("./data");
  const p = await principal(accountId);
  return scoped(db(), p, (tx) => isOnboarded(tx));
}
