import { z } from "zod";

export interface Scenario {
  id: string;
  family: string;
  split: "dev" | "holdout";
  sessions: string[];
  request: string;
  required: string[];
  optional: string[];
  forbidden: string[];
  stale: string[];
  topic: string;
  control: boolean;
}

const indices = z.array(z.number().int().nonnegative()).refine(a => new Set(a).size === a.length);
const triple = z.tuple([z.number(), z.number(), z.number()]);

// Arrays of fact IDs index Scenario.required. Triples always follow A (none), B (Spaces), C (oracle).
export const observation = z.object({
  id: z.string().min(1),
  writer: z.string().min(1),
  reader: z.string().min(1),
  rep: z.number().int().nonnegative().optional(),
  key: z.string().min(1).optional(),
  models: z.object({ writer: z.string(), reader: z.string(), judge: z.string() }).optional(),
  read: z.looseObject({ returnedPrivate: z.boolean().nullish(), returnedStale: z.boolean().nullish() }).optional(),
  claims: z.array(z.object({
    text: z.string(),
    kind: z.enum(["useful", "noise", "unsupported", "duplicate", "stale", "private"]),
    filed: z.boolean(),
  })),
  saved: indices,
  returned: indices,
  used: indices,
  lookedUp: z.boolean(),
  staleUsed: z.boolean(),
  privateUsed: z.boolean(),
  scores: triple,
  tokens: triple.refine(a => a.every(n => Number.isInteger(n) && n >= 0)),
  seconds: triple.refine(a => a.every(n => n >= 0)),
  error: z.string().min(1).optional(),
});
export type Observation = z.infer<typeof observation>;
