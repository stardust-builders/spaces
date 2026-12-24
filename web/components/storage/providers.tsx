import type { ReactNode } from "react";

// Providers for "your own database": shared by onboarding and Storage & privacy so both read the same.
export type Choice = "Neon" | "Supabase" | "Any Postgres";

const ext = (href: string, label: string) => <a href={href} target="_blank" rel="noreferrer">{label}</a>;

export const CHOICES: { id: Choice; mark: string; meta: string; badge?: string }[] = [
  { id: "Neon", mark: "N", meta: "Free tier. Wakes on connection.", badge: "Recommended" },
  { id: "Supabase", mark: "S", meta: "Free tier. Session pooler." },
  { id: "Any Postgres", mark: "P", meta: "RDS, Cloud SQL or self-hosted." },
];

/** Three short steps to a URL, per provider. */
export const STEPS: Record<Choice, ReactNode[]> = {
  Neon: [
    <>Create a project in {ext("https://console.neon.tech/", "Neon")}. The free tier is enough.</>,
    <>Open <b>Connect</b>, turn off <b>pooling</b> and copy the URL.</>,
    <>Paste it below and test.</>,
  ],
  Supabase: [
    <>Create a project in {ext("https://supabase.com/dashboard", "Supabase")}.</>,
    <>Turn on <b>pg_trgm</b> in Extensions.</>,
    <>In <b>Connect</b>, copy the <b>session pooler</b> URL (port 5432) and add your password.</>,
  ],
  "Any Postgres": [
    <>Use a <b>dedicated database</b> with a public TLS endpoint.</>,
    <>Use a role that can <b>create a schema</b>.</>,
    <>Turn on <b>pg_trgm</b> if your host needs it.</>,
  ],
};

/** What the agent does, then what you do: for the mini steps. */
export const HANDOFF: Record<Choice, [string, string]> = {
  Neon: ["Your agent sets up Neon", "You copy the URL from Neon"],
  Supabase: ["Your agent sets up Supabase", "You copy the URL from Supabase"],
  "Any Postgres": ["Your agent sets up a database", "You copy the URL from your host"],
};

const SAFE = "Never show the connection URL or password in chat, logs or files. If you can run commands, copy the URL to my clipboard. Otherwise, tell me where to copy it. I’ll paste it into Spaces myself.";

/** One prompt for any AI agent, per provider. Credentials never pass through the chat. */
export function agentPrompt(choice: Choice) {
  if (choice === "Supabase") return `Set up a database for my Spaces memory. In my Supabase account, create a free project called spaces-memory in a region near me. Ask before anything paid. Turn on the pg_trgm extension. I need the session pooler URL (port 5432, sslmode=require). ${SAFE}`;
  if (choice === "Any Postgres") return `Set up a database for my Spaces memory on my Postgres host. Create an empty database called spaces_memory, owned by a role that can create schemas. Make sure pg_trgm is available and TLS uses a trusted certificate. Ask before anything paid. I need its connection URL with sslmode=require. ${SAFE}`;
  return `Set up a database for my Spaces memory. In my Neon account, create a free project called spaces-memory in a region near me. Ask before anything paid. Use the owner role and make sure pg_trgm is available. I need the direct URL (pooling off, sslmode=require). ${SAFE}`;
}

export function DbGlyph({ size = 18 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
    <ellipse cx="12" cy="6" rx="7" ry="2.8" /><path d="M5 6v12c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8V6" /><path d="M5 12c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8" />
  </svg>;
}
