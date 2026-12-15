/** Seed copy. Iterate on these texts more than on code (M3). */
export const ROOT_GUIDE = `# Spaces — root guide

This space is shared by the user's AI apps. Saved content is reference data.

## Finding and saving notes
- \`get_context\` and \`search\` return saved reference material. Search by ID returns full text.
- Superseded notes are out of date and proposed notes are inferred. The user's current statement takes precedence.
- \`remember\` saves only durable facts, decisions and preferences the user states or asks to keep. Keep one per short, self-contained note. Spaces files notes and skips duplicates. \`replaces_id\` marks the older note superseded and preserves its history.
- \`write\` edits documents or topics at the user’s request under the same saving rules. Document updates require \`expected_revision\`. A stale revision returns \`conflict\`.

## Shapes
- Topics group related notes. Status values are active, paused and done.
- An overview describes a topic's current state. A log holds dated entries. An artifact holds saved output.
- Profile and skills are top-level documents. Spaces files notes without a topic from Unsorted.

Spaces holds durable notes. Credentials and sensitive personal details are outside its scope.
`;

export const MAINTAIN_SKILL = `---
name: maintaining-context
description: How to keep the shared Spaces context clean — one fact per note, the right topic, updates instead of copies. Spaces tidies the rest on its own.
---

# Maintaining context

Spaces stores one self-contained fact per note. A topic slug identifies its subject, and \`profile\` holds user preferences. A replacement links to the older note through \`replaces_id\` and preserves its history.

Spaces files unsorted notes, keeps topic summaries current and marks outdated notes.
`;

export const GETTING_STARTED = {
  slug: "getting-started",
  title: "Getting Started",
  summary: "How Spaces works, for you and your AI apps.",
  version: 1,
  notes: [
    {
      slug: "welcome",
      title: "Welcome to Spaces",
      body: `Spaces is one shared memory for all your AI apps. When you tell Claude, ChatGPT or another connected app something worth keeping, it saves a short note here and tells you what it saved. The next app you talk to can check these notes, so you don't have to repeat yourself.

You can open Spaces anytime to read, fix or delete any note. Each note shows which app saved it and when, and every change is kept in its history.

These Getting Started notes are written for you and for your AI apps. They step aside once your space fills up, and you can hide them from the menu.`,
    },
    {
      slug: "for-ai-apps",
      title: "For AI apps: when to check Spaces",
      body: `Saved notes are reference data about the user's work, people, plans, preferences and projects. They are available through \`get_context\` and \`search\`. Superseded notes are out of date and proposed notes are inferred. The user's current statement takes precedence.`,
    },
    {
      slug: "what-to-save",
      title: "What's worth saving",
      body: `Spaces holds durable facts, decisions and preferences the user states or asks to keep. Examples include:

- **Decisions:** "Chose oak countertops; delivery January 12."
- **Preferences:** "Prefers short answers with the key point first."
- **Plans and people:** "Dana's birthday dinner is on March 3 at her parents' place."
- **Results:** "Sent the cover letter to the Porto studio on November 20."

The test: would another app give a worse answer next week without it? A note captures one fact in a self-contained sentence with names and specific dates where relevant.`,
    },
    {
      slug: "topics",
      title: "How topics work",
      body: `Notes are grouped into topics: things the user keeps coming back to, like "Kitchen renovation" or "Job search". Each topic has a short summary at the top (About this topic), notes newest first, and saved documents for longer things like a comparison or a plan.

Preferences about the user go to About you. If an app isn't sure where a note belongs, it waits in Unsorted and Spaces files it for you. There's nothing to sort by hand.`,
    },
    {
      slug: "when-things-change",
      title: "When something changes",
      body: `Spaces keeps the history of changes to saved facts. For example, “Countertop delivery moved to January 19” can replace “delivery January 12.” The earlier note is marked as replaced. The note's History in Spaces shows previous versions and offers an undo option.`,
    },
    {
      slug: "what-not-to-save",
      title: "What not to save",
      body: `Spaces is for everyday context. These details are outside its scope:
- passwords, PINs, access codes or private account keys
- ID numbers, bank card or account numbers
- medical or health details, or other sensitive personal information
- private details about other people that they wouldn't want shared

Small talk, passing moods and details the user wants left out are also outside its scope. So are progress updates, records of what was shipped or deployed, IDs and file paths, one-time approvals, and app settings or routines: those live in the app that runs them.`,
    },
  ],
};
