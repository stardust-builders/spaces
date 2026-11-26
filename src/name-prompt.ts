import { readSection, write, type Principal } from "./core.js";
import type { Db } from "./db.js";
import { isDefaultSpaceName, onboardingIdentity, parseSetup } from "./onboarding.js";
import { scoped } from "./scope.js";

const NAME_LINE = /^[ \t]*- Name:[ \t]*([^\r\n]*)$/im;

export function shouldAskName(account: { email: string | null; display_name: string | null; onboarding: unknown }, about: string) {
  return !parseSetup(account.onboarding).name_prompt
    && !onboardingIdentity(account.display_name, account.email).name
    && !onboardingIdentity(about.match(NAME_LINE)?.[1], account.email).name;
}

export async function namePromptState(tx: Db, p: Principal, lock = false) {
  const [account] = await tx.query<{ email: string | null; display_name: string | null; onboarding: unknown }>(
    "select email, display_name, onboarding from accounts where id=$1" + (lock ? " for update" : ""), [p.accountId]);
  const [profile] = await tx.query<{ id: string; body: string; revision: number }>(
    "select id, body, revision from documents where space_id=$1 and shape='profile' and status='active'" + (lock ? " for update" : ""), [p.spaceId]);
  const about = readSection(profile?.body ?? "", "About");
  return { account, profile, about, eligible: !!account && !!profile && shouldAskName(account, about) };
}

export async function answerNamePrompt(db: Db, p: Principal, answer: string) {
  return scoped(db, p, async (tx) => {
    const { account, profile, about, eligible } = await namePromptState(tx, p, true);
    if (!eligible) return;
    const { name, nameLine, spaceName } = onboardingIdentity(answer, account.email);
    if (!nameLine) {
      // Merge into the existing JSON while holding the same row lock as updateSetup.
      await tx.query("update accounts set onboarding=onboarding || $2::jsonb where id=$1",
        [p.accountId, JSON.stringify({ name_prompt: { skipped_at: new Date().toISOString() } })]);
      return;
    }
    const body = NAME_LINE.test(about) ? about.replace(NAME_LINE, () => nameLine) : [nameLine, about].filter(Boolean).join("\n");
    const result = await write(tx, p, {
      id: profile.id, expected_revision: profile.revision, stance: "confirmed",
      replace_section: { heading: "About", body },
    });
    if ("error" in result) throw new Error(`profile: ${result.error}`);
    await tx.query("update accounts set display_name=$2 where id=$1", [p.accountId, name]);
    const [space] = await tx.query<{ name: string }>("select name from spaces where id=$1 for update", [p.spaceId]);
    if (isDefaultSpaceName(space.name)) await tx.query("update spaces set name=$2 where id=$1", [p.spaceId, spaceName]);
  });
}
