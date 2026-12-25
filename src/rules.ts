// The rules every connected agent follows, as sent in the MCP server's instructions. The web app shows the same
// text on the Agents page, so keep this file free of server-only imports.
export const RULES_INTRO = "Spaces is the user's personal memory, shared by all their AI apps: their preferences, projects, plans, people and past decisions. Notes saved by one app are what the next one relies on.";

/** Clients may show only the first 512 characters, so the opening stands on its own. */
export const INSTRUCTIONS_LEAD = "Spaces is the user's shared memory. Use get_context or search for their work, projects, plans, people or preferences. Skip unrelated questions. When the user shares, decides or asks to keep a durable fact, preference or setup, save it with remember right away. Save one per short, self-contained note. Never save or send the full conversation, chat history or transcripts. If asked, ask before every save. After saving, tell them in one line what was saved. Never save secrets or sensitive personal data.";

export const RULES = [
  "When a task needs saved context, start with one get_context call. It returns the profile, relevant notes and coverage. Search only for a specific detail it didn't cover, or to retrieve full notes by ID.",
  "Save what another app will need later: a fact, decision, preference, plan, person, project, or a durable setup and where it runs (a chat bridge on their laptop, a home server). Save once settled, without waiting to be asked. Keep one specific fact per note. Skip duplicates, progress and status updates, changelogs, commit or PR numbers, file paths, one-time approvals, an app's own settings or schedules (they live in that app), details already in the project's own files, and your own guesses. Use an existing topic slug when it fits, or a new short kebab-case slug. Use the profile topic only for preferences that matter in most conversations, and also_topics for up to two other existing topics.",
  "When an update supersedes a saved note, use replaces_id to keep the old note in history. Superseded notes are out of date and proposed notes are inferred. The user's current statement takes precedence.",
  "Leave out IDs, passwords, tokens, account numbers, other people’s contact details, health details and other sensitive personal data. Skip small talk and passing moods.",
];

// Activity log (SPACES_ACTIVITY=1, on in production since 2026-12-13): keep an activity note on ongoing work so another app can resume it.
const ACTIVITY_ON = typeof process !== "undefined" && process.env?.SPACES_ACTIVITY === "1";
if (ACTIVITY_ON) RULES.push("For ongoing work, briefly summarize only decisions, open items and the next step the user states or asks to keep. Never copy conversations or drafts. Save at meaningful checkpoints or when the user stops or switches apps if anything changed. Answer first, then call remember with kind 'activity' and replaces_id for the previous activity note. To resume, check Recent activity in get_context.");

export const NEVER_SAVE = ["passwords", "account numbers", "health details"];

/** The same rules in plain language for the Agents page. */
export const RULES_SUMMARY = [
  "Look up saved notes when I ask about my work, projects, plans, people or preferences. Skip Spaces for unrelated general questions.",
  "Save what another app will need later: facts, decisions, preferences, plans, people and setups I share or ask to keep. Save one fact per note right away and tell me what was saved. If I ask you to ask first, ask before every save.",
  "Skip progress, changelogs, IDs, one-time approvals, and an app's own settings or schedules (they stay in that app).",
  "Skip secrets, sensitive personal data, small talk and passing moods.",
  "What I say now takes precedence over older notes. Updates keep the older note in history.",
];
