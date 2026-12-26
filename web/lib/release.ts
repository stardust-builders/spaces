/** The live release, linked from /security. Bump both fields with every production deploy and publish the matching
 *  GitHub release (tag `v<version>`) on stardust-builders/spaces. See the /deploy skill. */
export const RELEASE = { version: "1.0.31", date: "2026-12-23" };
export const REPO_URL = "https://github.com/stardust-builders/spaces";
export const releaseUrl = () => `${REPO_URL}/releases/tag/v${RELEASE.version}`;
