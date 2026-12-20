/** The live release, shown on /security. Bump both fields with every production deploy and publish the matching
 *  GitHub release (tag `v<version>`) on stardust-builders/spaces. See the /deploy skill. */
export const RELEASE = { version: "1.0.12", date: "2026-12-20" };
export const REPO_URL = "https://github.com/stardust-builders/spaces";
export const releaseUrl = () => `${REPO_URL}/releases/tag/v${RELEASE.version}`;
export const releaseDate = () => new Date(`${RELEASE.date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
