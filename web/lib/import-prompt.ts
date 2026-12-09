// Copy for the user to paste into a connected app.
export const IMPORT_KEEP = "name, role, city and languages; current projects and goals, and where each stands; the people in their work and life (name and role only); the tools they use; how they like to work and be answered; decisions they've made";
export const IMPORT_SKIP = "one-off questions and lookups, anything finished or out of date, guesses, other people's details beyond name and role, and anything sensitive (health, money, passwords, ID or account numbers, intimate or legal matters)";
export const IMPORT_ASK = "Bring what you already know about me into Spaces.";

export const IMPORT_REQUEST = `Look in your memory and custom instructions, past chats you can search, and, if you can read files, my CLAUDE.md files, your memory files and my recent projects. Keep only durable facts another AI app would use to help me: ${IMPORT_KEEP.replace(/their/g, "my").replace(/they've/g, "I've").replace(/they/g, "I")}. Skip ${IMPORT_SKIP}, and skip anything already saved in Spaces (check with get_context). Show me at most 20 items grouped by topic, numbered, each saying where you found it. Save only the items I approve with remember, one fact per call, each with a topic and stance confirmed. "All" approves everything.`;

export const IMPORT_PROMPT = `${IMPORT_ASK} ${IMPORT_REQUEST}`;

/** Small, explicitly requested transfer from a chat the user chooses. */
export const FIRST_IMPORT = "Save up to three things I’ve told you about my work in Spaces. Use facts from our conversations. Skip guesses, sensitive details, setup instructions and anything already saved. Show me what you saved. If you don’t have past context, suggest using this prompt in an existing work chat.";
export const FIRST_RECALL = "Using what I've saved in Spaces, suggest one useful next step for my work and tell me which saved detail you used.";
