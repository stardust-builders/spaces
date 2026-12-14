import { expect, it } from "vitest";
import { displayTopicTitle, titleFromSlug } from "../src/topic-title.js";

it("makes sentence-case topic titles that keep acronyms", () => {
  expect(titleFromSlug("ai-software-factory-exercise")).toBe("AI software factory exercise");
  expect(titleFromSlug("spaces-mvp")).toBe("Spaces MVP");
  expect(titleFromSlug("job-search")).toBe("Job search");
});

it("re-derives only titles the old code generated", () => {
  expect(displayTopicTitle("Company Ai Brain", "company-ai-brain")).toBe("Company AI brain");
  expect(displayTopicTitle("Thailand trip 2027", "thailand-trip")).toBe("Thailand trip 2027");
  expect(displayTopicTitle("Spaces", "spaces")).toBe("Spaces");
});
