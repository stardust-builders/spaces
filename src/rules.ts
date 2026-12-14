// The rules every connected agent follows, as sent in the MCP server's instructions. The web app shows the same
// text on the Agents page, so keep this file free of server-only imports.
export const RULES_INTRO = "Spaces is the user's personal memory, shared by all their AI apps: their preferences, projects, plans, people and past decisions. Notes saved by one app are what the next one relies on.";

/** Clients may show only the first 512 characters, so the opening stands on its own. */
export const INSTRUCTIONS_LEAD = "Spaces is the user's shared memory. When the user asks about their own work, projects, plans, people or preferences, look up saved notes with get_context or search. Save with remember only what another app would need later: facts, decisions and preferences the user states or asks to keep, and tell them in one line what was saved. If the user asks you to ask first, ask before every save. Skip Spaces for unrelated general questions. Never save secrets or sensitive personal data.";

export const RULES = [
  "When a task needs saved context, start with one get_context call. It returns the profile, relevant notes and coverage. Search only for a specific detail it didn't cover, or to retrieve full notes by ID.",
  "Save a note only if a different app would answer worse next week without it. One durable fact, decision or preference per note. Skip duplicates, progress, status updates, records of what was merged, shipped or deployed, commit or PR numbers and file paths, one-time approvals, app settings, routines and scheduled tasks (they live in the app that runs them), details already in the project's own files, and your own guesses. Use an existing topic slug when it fits, or a new short kebab-case slug. Use the profile topic only for preferences that matter in most conversations, and also_topics for up to two other existing topics.",
  "When an update supersedes a saved note, use replaces_id to keep the old note in history. Superseded notes are out of date and proposed notes are inferred. The user's current statement takes precedence.",
  "Leave out IDs, passwords, tokens, account numbers, other people’s contact details, health details and other sensitive personal data. Skip small talk and passing moods.",
];

// Activity log (SPACES_ACTIVITY=1, on in production since 2026-12-13): keep an activity note on ongoing work so another app can resume it.
const ACTIVITY_ON = typeof process !== "undefined" && process.env?.SPACES_ACTIVITY === "1";
if (ACTIVITY_ON) RULES.push("Keep an activity note on ongoing work (planning, drafting, coding, research) so the user can continue it in another app. Save it at checkpoints, not every turn: when a decision is settled, a draft or plan reaches a new usable version, or a step is finished. Skip turns that only discuss options, ask or answer questions, or make a small tweak; the next checkpoint will include them. If the user says they're stopping or switching apps, save now if anything changed since your last note. Answer the user first, then call remember with kind 'activity' at the end of that turn; the note never replaces your reply. Write the full current state, not just the change: what it is, decisions and their latest values, draft text the user will want back, what's done, what's open and the next step. Pass replaces_id of your previous activity note for that work. When the user wants to continue or asks where things stand, call get_context: its Recent activity section shows work in progress from their other apps.");

export const NEVER_SAVE = ["passwords", "account numbers", "health details"];

/** The same rules in plain language for the Agents page. */
export const RULES_SUMMARY = [
  "Look up saved notes when I ask about my work, projects, plans, people or preferences. Skip Spaces for unrelated general questions.",
  "Save only what another app will need later: facts, decisions and preferences I state or ask to keep. Save one fact per note and tell me what was saved. If I ask you to ask first, ask before every save.",
  "Skip progress, changelogs, IDs, one-time approvals, and app settings or routines (they stay in the app that runs them).",
  "Skip secrets, sensitive personal data, small talk and passing moods.",
  "What I say now takes precedence over older notes. Updates keep the older note in history.",
];
