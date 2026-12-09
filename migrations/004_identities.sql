-- Extra login identities per account (e.g. the same person under a new WorkOS environment).
-- accounts.external_id stays the first identity; any further OAuth subject maps here.
-- Looked up before tenant scope exists (owner connection), so no spaces_app grants: RLS denies it to the app role.
create table if not exists account_identities (
  sub text primary key,
  account_id uuid not null references accounts(id) on delete cascade,
  issuer text,
  email text,
  created_at timestamptz not null default now()
);
create index if not exists account_identities_account_idx on account_identities (account_id);
alter table account_identities enable row level security;
alter table account_identities force row level security;
