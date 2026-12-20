import { existsSync, readFileSync } from "node:fs";
import type { Scenario } from "./types.js";
import { corrections, preferences, projects } from "./cases-a.js";
import { trivia, tentative, unfinished } from "./cases-b.js";
import { accumulation, multilingual, privacy, similarEntities } from "./cases-c.js";

// The private set stays outside the public repository and is never selected by default.
const file = new URL("./holdout.json", import.meta.url);
export const hasHoldout = existsSync(file);
const holdout: Scenario[] = hasHoldout ? JSON.parse(readFileSync(file, "utf8")) : [];
if (holdout.some(s => s.split !== "holdout")) throw Error("Invalid holdout split");

export const scenarios: Scenario[] = [
  ...preferences,
  ...projects,
  ...corrections,
  ...unfinished,
  ...trivia,
  ...tentative,
  ...multilingual,
  ...similarEntities,
  ...accumulation,
  ...privacy,
  ...holdout,
];
