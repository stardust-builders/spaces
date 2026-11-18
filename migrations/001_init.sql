-- Spaces core schema. Every tenant-owned row carries account_id + space_id.
create extension if not exists pg_trgm;

create table accounts (
  id uuid primary key default gen_random_uuid(),
  external_id text unique,            -- OAuth provider user id (e.g. WorkOS user id)
  email text,
  created_at timestamptz not null default now()
);

create table spaces (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id),
  name text not null,
  created_at timestamptz not null default now()
);

-- Stub credential store (bearer tokens). OAuth replaces issuance, keeps the principal shape.
create table api_tokens (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id),
  space_id uuid not null references spaces(id),
  token_hash text not null unique,
  client_label text not null,         -- which agent/client this credential was issued to
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

create table topics (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id),
  space_id uuid not null references spaces(id),
  title text not null,
  slug text not null,
  status text not null default 'active' check (status in ('active','paused','done','archived')),
  visibility text not null default 'private' check (visibility in ('private','published')),
  parent_id uuid references topics(id),
  summary text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (space_id, slug)
);

create table documents (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id),
  space_id uuid not null references spaces(id),
  topic_id uuid references topics(id),
  shape text not null check (shape in ('guide','profile','skill','inbox','overview','log','artifact')),
  title text not null,
  slug text not null,
  path text not null,
  status text not null default 'active' check (status in ('active','archived')),
  summary text not null default '',
  body text not null default '',
  metadata jsonb not null default '{}',
  origin jsonb,                        -- reserved for future source connectors
  revision int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search tsvector generated always as (
    setweight(to_tsvector('simple', coalesce(title,'')), 'A') ||
    setweight(to_tsvector('simple', coalesce(summary,'')), 'B') ||
    setweight(to_tsvector('simple', coalesce(body,'')), 'C')
  ) stored,
  unique (space_id, path)
);
create index documents_search_idx on documents using gin (search);
create index documents_title_trgm_idx on documents using gin (title gin_trgm_ops);
create index documents_body_trgm_idx on documents using gin (body gin_trgm_ops);
create index documents_space_idx on documents (space_id, status, shape, topic_id);

create table revisions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references documents(id),
  account_id uuid not null references accounts(id),
  space_id uuid not null references spaces(id),
  revision int not null,
  title text not null,
  body text not null,
  summary text not null default '',
  status text not null,
  metadata jsonb not null default '{}',
  actor_account_id uuid not null references accounts(id),
  agent_client_id text,
  stance text not null check (stance in ('confirmed','proposed')),
  change_kind text not null,            -- create | replace | append | replace_section | meta
  created_at timestamptz not null default now(),
  unique (document_id, revision)
);

create table tool_calls (
  id bigserial primary key,
  at timestamptz not null default now(),
  account_id uuid,
  space_id uuid,
  actor_account_id uuid,
  agent_client_id text,
  reported_client text,                 -- user-agent / clientInfo: metadata, not identity
  tool text not null,
  request jsonb not null default '{}',  -- no document bodies; hashes + lengths only
  response jsonb not null default '{}',
  error_code text,
  latency_ms int
);
create index tool_calls_account_idx on tool_calls (account_id, at);
