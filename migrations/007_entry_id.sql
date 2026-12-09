-- Upgrade the derived index on first access to each space. Existing documents
-- and their revision history are untouched by the migration.
alter table documents add column entry_indexed boolean not null default false;
alter table chunks add column entry_id text;
create index chunks_entry_id_idx on chunks (space_id, entry_id) where entry_id is not null;
