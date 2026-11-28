-- 009: server-side web sessions, so signing out or deleting the account revokes a copied session cookie.
-- The cookie carries a random session id; the web app checks it here on every request.
-- Looked up before tenant scope exists (owner connection), like account_identities: RLS on, no spaces_app grant.
-- Additive only: the code that writes these rows ships after this migration.
create table if not exists web_sessions (
  id text primary key,
  account_id uuid not null references accounts(id) on delete cascade,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index if not exists web_sessions_account_idx on web_sessions (account_id);
alter table web_sessions enable row level security;
alter table web_sessions force row level security;
