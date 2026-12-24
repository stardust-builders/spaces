import { readSection, write, type Principal } from "./core.js";
import type { Db } from "./db.js";
import { isDefaultSpaceName, isLegacyProfileHandle, onboardingIdentity, parseSetup } from "./onboarding.js";
import { scoped } from "./scope.js";

const NAME_LINE = /^[ \t]*- Name:[ \t]*([^\r\n]*)$/im;

/** Ask once if the account has no display name, or the profile Name is still the email handle. */
export function shouldAskName(account: { email: string | null; display_name: string | null; onboarding: unknown }, about: string) {
  if (parseSetup(account.onboarding).name_prompt) return false;
  const display = onboardingIdentity(account.display_name, account.email).name;
  const stored = about.match(NAME_LINE)?.[1] ?? "";
  return !display || isLegacyProfileHandle(stored, account.email);
}

export async function namePromptState(tx: Db, p: Principal, lock = false) {
  // Lock the profile first, matching other document writes, so we never wait on the account row
  // while holding the profile (revision inserts take an FK lock on accounts).
  const [profile] = await tx.query<{ id: string; body: string; revision: number }>(
    "select id, body, revision from documents where space_id=$1 and shape='profile' and status='active'" + (lock ? " for update" : ""), [p.spaceId]);
  const [account] = await (tx.control ?? tx).query<{ email: string | null; display_name: string | null; onboarding: unknown }>(
    "select email, display_name, onboarding from accounts where id=$1", [p.accountId]);
  const about = readSection(profile?.body ?? "", "About");
  return { account, profile, about, eligible: !!account && !!profile && shouldAskName(account, about) };
}

export async function answerNamePrompt(db: Db, p: Principal, answer: string) {
  return scoped(db, p, async (tx) => {
    const { account, profile, about, eligible } = await namePromptState(tx, p, true);
    if (!eligible) return;
    const { name, nameLine } = onboardingIdentity(answer, account.email);
    if (!nameLine) {
      await (tx.control ?? tx).query("update accounts set onboarding = coalesce(onboarding, '{}'::jsonb) || $2::jsonb where id=$1",
        [p.accountId, JSON.stringify({ name_prompt: { skipped_at: new Date().toISOString() } })]);
      return;
    }
    const body = NAME_LINE.test(about) ? about.replace(NAME_LINE, () => nameLine) : [nameLine, about].filter(Boolean).join("\n");
    const result = await write(tx, p, {
      id: profile.id, expected_revision: profile.revision, stance: "confirmed",
      replace_section: { heading: "About", body },
    });
    if ("error" in result) throw new Error(`profile: ${result.error}`);
    await (tx.control ?? tx).query("update accounts set display_name=$2 where id=$1", [p.accountId, name]);
    await reconcileSpaceName(tx, p, { email: account.email, display_name: name });
  });
}

/** Display title: use "<Name>'s space" when the stored title is still a default, without writing. */
export function resolvedSpaceName(current: string, account: { email: string | null; display_name: string | null }) {
  const identity = onboardingIdentity(account.display_name, account.email);
  if (identity.name && current !== identity.spaceName && isDefaultSpaceName(current, account.email)) return identity.spaceName;
  return !current || current === "Personal" ? "My space" : current;
}

export async function reconcileSpaceName(tx: Db, p: Principal, account: { email: string | null; display_name: string | null }) {
  const readName = async () => {
    const [space] = await (tx.control ?? tx).query<{ name: string }>("select name from spaces where id=$1", [p.spaceId]);
    return space?.name ?? "";
  };
  const current = await readName();
  const next = resolvedSpaceName(current, account);
  if (next !== current) {
    // Match the title we read so a concurrent custom rename wins.
    const [updated] = await (tx.control ?? tx).query<{ name: string }>(
      "update spaces set name=$2 where id=$1 and name=$3 returning name", [p.spaceId, next, current]);
    return updated?.name ?? (await readName());
  }
  return next;
}

/** Only an in-app /start URL, so the name form cannot bounce elsewhere. */
export function safeStartPath(raw: unknown): string {
  if (typeof raw !== "string" || !raw.startsWith("/start")) return "/start?step=1";
  try {
    const url = new URL(raw, "https://spacesmem.com");
    if (url.pathname !== "/start") return "/start?step=1";
    return "/start" + url.search;
  } catch {
    return "/start?step=1";
  }
}
