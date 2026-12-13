/** Organization model as config, not code: shapes, path templates, guards. Swap for variants/evals. */
export type Shape = "guide" | "profile" | "skill" | "inbox" | "overview" | "log" | "artifact";

export const TOPIC_SHAPES = ["overview", "log", "artifact"] as const;
export const CREATABLE_SHAPES: Shape[] = ["skill", "inbox", "overview", "log", "artifact", "profile"];
export const SINGLETON_SHAPES: Shape[] = ["guide", "profile"]; // one per space (seeded)
export const APPEND_ONLY_SHAPES: Shape[] = ["log", "inbox"];   // no full replace / section replace
export const SIMILAR_TITLE_CHECK: Shape[] = ["artifact", "skill"]; // + topic creation
export const SIMILARITY_THRESHOLD = 0.45;

export const LIMITS = {
  bodyBytes: 200_000,
  titleChars: 200,
  searchMax: 50,
  searchDefault: 10,
  bootstrapSkills: 50,
  bootstrapTopics: 200,
};

/** Per-space quotas (early access, 2026-12-13: about 7× the heaviest real space, so 100 accounts fit Neon's free tier).
 *  Revisions keep full bodies, so bytes count history. */
const envInt = (k: string, d: number) => { const v = Number(process.env[k]); return Number.isFinite(v) && v > 0 ? v : d; };
export const QUOTAS = {
  get spaceBytes() { return envInt("SPACES_QUOTA_BYTES", 10_000_000); },
  get documents() { return envInt("SPACES_QUOTA_DOCS", 2_000); },
  get topics() { return envInt("SPACES_QUOTA_TOPICS", 300); },
};

/** Rate limits per fixed window. The daily cap is about 5× the busiest real account-day (207 calls); it stops a
 *  runaway agent loop, not normal use. */
export const RATE = {
  get ipPerMinute() { return envInt("SPACES_RATE_IP_MIN", 300); },
  get authFailPerMinute() { return envInt("SPACES_RATE_AUTHFAIL_MIN", 30); },
  get accountPerMinute() { return envInt("SPACES_RATE_ACCOUNT_MIN", 120); },
  get accountPerDay() { return envInt("SPACES_RATE_ACCOUNT_DAY", 1_000); },
  maxRequestBytes: 512_000,
};

export const SLUG_RE = /^[\p{Ll}\p{Lo}\p{Nd}]+(?:-[\p{Ll}\p{Lo}\p{Nd}]+)*$/u;
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function buildPath(shape: Shape, slug: string, topicSlug?: string): string {
  switch (shape) {
    case "guide": return "/guide";
    case "profile": return "/profile";
    case "skill": return `/skills/${slug}/SKILL.md`;
    case "inbox": return `/inbox/${slug}`;
    case "overview": return `/topics/${topicSlug}/overview`;
    case "log": return `/topics/${topicSlug}/log`;
    case "artifact": return `/topics/${topicSlug}/artifacts/${slug}`;
  }
}
