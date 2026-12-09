import { expect, it } from "vitest";
import { isBlankPage } from "../web/lib/content.js";

it("treats a topic's freshly created About page as blank until it has content", () => {
  expect(isBlankPage("# Bridge\n")).toBe(true);
  expect(isBlankPage("")).toBe(true);
  expect(isBlankPage("## Current state\n\n## Open questions\n")).toBe(true);
  // The starter page onboarding creates for each topic the person names.
  expect(isBlankPage("# Bridge\n\n_Started 2026-11-26 during onboarding. Agents: keep this page current; log decisions and facts with remember._\n\n## Current state\n\n- (nothing yet)\n\n## Goals\n\n## Open questions\n\n## Next steps\n")).toBe(true);
  expect(isBlankPage("# Bridge\n\n## Current state\n- Pipelines ship in Q1 (n_0123456789)\n")).toBe(false);
});
