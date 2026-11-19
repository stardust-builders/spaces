-- 005: entry-level retrieval index. `chunks` is DERIVED from documents.body (log/inbox/profile entries,
-- overview/artifact sections) and rebuilt whenever a document's revision changes (documents.indexed_revision
-- lags behind revision until the next read reindexes it). Documents stay the source of truth.
alter table documents add column if not exists indexed_revision int;

create table if not exists chunks (
  id bigserial primary key,
  account_id uuid not null references accounts(id) on delete cascade,
  space_id uuid not null references spaces(id) on delete cascade,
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

grant select, insert, update, delete on chunks to spaces_app;
grant usage, select on all sequences in schema public to spaces_app;
alter table chunks enable row level security; alter table chunks force row level security;
create policy tenant on chunks to spaces_app using (account_id = app_account() and space_id = app_space()) with check (account_id = app_account() and space_id = app_space());
