-- Invite codes and waitlist are owner-only, like account_identities.
create table invite_codes (
  code text primary key check (code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$'),
  created_by uuid references accounts(id) on delete set null,
  note text not null default '',
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  redeemed_by uuid references accounts(id) on delete set null,
  redeemed_at timestamptz,
  revoked_at timestamptz
);
create unique index invite_codes_redeemed_by on invite_codes (redeemed_by) where redeemed_by is not null;

create table waitlist (
  sub text primary key,
  email text,
  source text not null,
  client_name text,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  dismissed_at timestamptz
);

alter table invite_codes enable row level security;
alter table invite_codes force row level security;
alter table waitlist enable row level security;
alter table waitlist force row level security;

alter table accounts add column invited_with text references invite_codes(code);
alter table accounts add column display_name text;
alter table accounts add column onboarding jsonb not null default '{}';
alter table topics add column kind text not null default 'user' check (kind in ('user','system'));
