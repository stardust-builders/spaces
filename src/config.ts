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
