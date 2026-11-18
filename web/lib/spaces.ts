import { createAccount, write, type Principal } from "../../src/core";
import { db } from "./db";
import { scoped } from "../../src/scope";
import { agentLabel } from "../../src/agents";

/**
 * Same mapping rules as the MCP server (src/oauth.ts): accounts.external_id = WorkOS user id;
 * on first login an unclaimed account with the same email is claimed, otherwise a new account + space is created.
 */
export async function resolveAccount(sub: string, email: string | null): Promise<string> {
  const d = db();
  const [byId] = await d.query("select id from accounts where external_id=$1", [sub]);
  if (byId) return byId.id;
  if (email) {
    const [claimed] = await d.query(
      "update accounts set external_id=$1 where id=(select id from accounts where lower(email)=$2 and external_id is null order by created_at limit 1) returning id",
      [sub, email.toLowerCase()]);
    if (claimed) return claimed.id;
  }
  try {
    return (await createAccount(d, { email: email?.toLowerCase() ?? undefined, externalId: sub })).accountId;
  } catch (e: any) {
    if (e?.code !== "23505") throw e;
    const [row] = await d.query("select id from accounts where external_id=$1", [sub]);
    return row.id;
  }
}

async function principal(accountId: string): Promise<Principal> {
  const [sp] = await db().query("select id from spaces where account_id=$1 order by created_at limit 1", [accountId]);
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
  const topics = await d.query("select title from topics where space_id=$1 and status<>'archived' order by created_at", [p.spaceId]);
  const [prof] = await d.query("select metadata from documents where space_id=$1 and shape='profile' and status='active'", [p.spaceId]);
  const agents = await scoped(d, p, (tx) =>
    tx.query("select agent_id, client_name, display_name from agents where agent_id not like 'web%' order by last_seen desc limit 20"));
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

export async function onboard(accountId: string, input: OnboardInput) {
  const d = db();
  const p = await principal(accountId);
  await d.query("update spaces set name=$1 where id=$2 and account_id=$3", [input.spaceName, p.spaceId, accountId]);

  const [prof] = await d.query("select id, revision, body, metadata from documents where space_id=$1 and shape='profile' and status='active'", [p.spaceId]);
  const useLine = { work: "Work", personal: "Personal life", both: "Work and personal life" }[input.use];
  const section = [
    input.name ? `- Name: ${input.name}` : null,
    input.about ? `- About: ${input.about}` : null,
    `- Uses this space for: ${useLine}`,
    input.agents.length ? `- Agents: ${input.agents.join(", ")}` : null,
    input.topics.length ? `- Ongoing topics: ${input.topics.join(", ")}` : null,
  ].filter(Boolean).join("\n");
  if (prof) {
    const r = await write(d, p, {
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
    const r: any = await write(d, p, {
      stance: "confirmed", shape: "overview", confirm_create: true,
      create_topic: { title, slug, confirm: true },
      fields: { title, body: starterOverview(title) },
    });
    if (!r.error) created.push(title);
    else if (r.error !== "path_collision") throw new Error(`topic ${title}: ${r.error}`);
  }
  return { ok: true, created };
}

/** Starter overview for a topic named during onboarding: gives agents a shape to fill in. */
export function starterOverview(title: string): string {
  const day = new Date().toISOString().slice(0, 10);
  return [`# ${title}`, "", `_Started ${day} during onboarding. Agents: keep this page current; log decisions and facts with remember._`, "",
    "## Current state", "", "- (nothing yet)", "", "## Goals", "", "## Open questions", "", "## Next steps", ""].join("\n");
}
