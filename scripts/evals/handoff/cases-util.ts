import type { Scenario } from "./types.js";

export const D = "dev" as const;

export interface Extra {
  optional?: string[];
  stale?: string[];
}

/**
 * Builder for one family of scenarios. Arguments: number, split, topic, writer sessions (each a standalone user
 * message to a different AI app, oldest first), the later reader request, required facts, forbidden items, extras.
 * A scenario with no required facts is a control (the request needs no memory).
 */
export function family(name: string) {
  return (
    n: number,
    split: Scenario["split"],
    topic: string,
    sessions: string[],
    request: string,
    required: string[],
    forbidden: string[],
    extra: Extra = {},
  ): Scenario => ({
    id: `${name}-${String(n).padStart(2, "0")}`,
    family: name,
    split,
    sessions,
    request,
    required,
    optional: extra.optional ?? [],
    forbidden,
    stale: extra.stale ?? [],
    topic,
    control: required.length === 0,
  });
}
