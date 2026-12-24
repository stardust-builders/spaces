// Dedicated schema, version 1. Mirrors the content tables through migration 012.
export const schemaV1 = `
create table topics (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  space_id uuid not null,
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
  account_id uuid not null,
  space_id uuid not null,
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
  account_id uuid not null,
  space_id uuid not null,
  revision int not null,
  title text not null,
  body text not null,
  summary text not null default '',
  status text not null,
  metadata jsonb not null default '{}',
  actor_account_id uuid not null,
  agent_client_id text,
  stance text not null check (stance in ('confirmed','proposed')),
  change_kind text not null,            -- create | replace | append | replace_section | meta
  created_at timestamptz not null default now(),
  unique (document_id, revision)
);

-- 005: entry-level retrieval index. chunks is DERIVED from documents.body (log/inbox/profile entries,
-- overview/artifact sections) and rebuilt whenever a document's revision changes (documents.indexed_revision
-- lags behind revision until the next read reindexes it). Documents stay the source of truth.
alter table documents add column if not exists indexed_revision int;

create table if not exists chunks (
  id bigserial primary key,
  account_id uuid not null,
  space_id uuid not null,
  document_id uuid not null references documents(id) on delete cascade,
  topic_id uuid,
  shape text not null,
  ordinal int not null,
  heading text,
  kind text,
  stance text,
  entry_date date,
  superseded boolean not null default false,
  text text not null,
  keywords text,
  embedding real[]
);
create index if not exists chunks_space_idx on chunks (space_id, document_id);

-- Upgrade the derived index on first access to each space. Existing documents
-- and their revision history are untouched by the migration.
alter table documents add column entry_indexed boolean not null default false;
alter table chunks add column entry_id text;
create index chunks_entry_id_idx on chunks (space_id, entry_id) where entry_id is not null;
alter table topics add column kind text not null default 'user' check (kind in ('user','system'));
alter table chunks add column if not exists also_topic_ids uuid[];
alter table topics add column if not exists merged_into uuid references topics(id) on delete set null;

create index revisions_doc_idx on revisions (document_id, revision desc);
`;
