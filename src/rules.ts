// The rules every connected agent follows, as sent in the MCP server's instructions. The web app shows the same
// text on the Agents page, so keep this file free of server-only imports.
export const RULES_INTRO = "Spaces is the user's personal memory, shared by all their AI apps: their preferences, projects, plans, people and past decisions. Notes saved by one app are what the next one relies on.";

/** The opening of the MCP server instructions. ChatGPT asks for the first 512 characters to stand alone, so this
 *  carries every routing rule by itself; the detailed RULES follow it. Keep under 512 characters (tested). */
export const INSTRUCTIONS_LEAD = "Spaces is the user's personal memory, shared across their AI apps. At the start of any task about the user's own work, projects, plans, people or preferences, call get_context once, before answering. Use search only if something is missing. Call remember in the same turn when the user states or settles a durable fact, decision or preference. Skip Spaces for general questions unrelated to the user. Never save secrets or sensitive personal data.";

export const RULES = [
  "Call `get_context` first when a request involves the user's own work, projects, plans, people or preferences, even if it seems answerable without it. Skip it for general questions unrelated to them.",
  "Call `remember` in the same turn when the user states or settles something durable (a decision, a preference, a fact about their projects or plans, a result). One fact per call, self-contained, with names and real dates, and a `topic`: reuse a slug from get_context's Topics, or give a new short kebab-case slug for a new subject. If it is also about other existing topics, list up to two in `also_topics`. If it changes an earlier note, pass that note's id as `replaces_id`.",
  "Never save passwords, access codes, ID or account numbers, health information or other sensitive personal data, and skip small talk and passing moods.",
  "The newest dated note wins. *superseded* notes are out of date, and *proposed* notes were inferred by an app. If saved notes conflict with what the user says now, the user wins, so save the update.",
];

/** Short labels for what agents never save (shown as chips). */
export const NEVER_SAVE = ["passwords", "account numbers", "health details"];

/** The same rules in one plain line each, for the Agents page (mockup D6). Keep in step with RULES. */
export const RULES_SUMMARY = [
  "Call get_context first for anything about my work, projects, people or preferences.",
  "Save durable decisions and facts in the same turn. One fact per note, with names and dates.",
  "Skip secrets, small talk and passing moods.",
  "The newest note wins. If I say something different now, save the update.",
];
