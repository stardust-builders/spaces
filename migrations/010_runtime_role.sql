-- 010: a least-privilege role for the running app (approved 2026-11-28).
-- Today the app connects as the database owner, which bypasses row-level security outside scoped().
-- spaces_runtime can't bypass RLS and can't run DDL (it owns nothing and has no CREATE on the schema).
--   * System tables (auth, invites, logs, settings) are reachable before tenant scope, via the `runtime` policies below.
--   * Note content (topics, documents, revisions, chunks) has NO runtime policy: it's reachable only inside scoped(),
--     as spaces_app with app.account_id/app.space_id set. A query that forgets its tenant filter sees nothing.
-- The role is created NOLOGIN here. An operator gives it a password out of band and points RUNTIME_DATABASE_URL at it
-- (docs/ops/README.md, "Database roles"). Additive: the app keeps working as the owner until that variable is set.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'spaces_runtime') then
    create role spaces_runtime nologin nobypassrls;
  end if;
end $$;
grant spaces_app to spaces_runtime;
grant usage on schema public to spaces_runtime;
grant select, insert, update, delete on all tables in schema public to spaces_runtime;
grant usage, select on all sequences in schema public to spaces_runtime;
revoke insert, update, delete on schema_migrations from spaces_runtime;
alter default privileges in schema public grant select, insert, update, delete on tables to spaces_runtime;
alter default privileges in schema public grant usage, select on sequences to spaces_runtime;

create policy runtime on accounts           to spaces_runtime using (true) with check (true);
create policy runtime on spaces             to spaces_runtime using (true) with check (true);
create policy runtime on api_tokens         to spaces_runtime using (true) with check (true);
create policy runtime on account_identities to spaces_runtime using (true) with check (true);
create policy runtime on invite_codes       to spaces_runtime using (true) with check (true);
create policy runtime on waitlist           to spaces_runtime using (true) with check (true);
create policy runtime on calls              to spaces_runtime using (true) with check (true);
create policy runtime on tool_calls         to spaces_runtime using (true) with check (true);
create policy runtime on agents             to spaces_runtime using (true) with check (true);
create policy runtime on librarian_settings to spaces_runtime using (true) with check (true);
create policy runtime on librarian_runs     to spaces_runtime using (true) with check (true);
create policy runtime on web_sessions       to spaces_runtime using (true) with check (true);

-- The only two places that need facts about note tables across tenants get them through narrow, owner-run functions
-- that return ids and counts, never content.
create or replace function librarian_spaces_with_new_notes(agent text, max_spaces int)
returns table (account_id uuid, space_id uuid) language sql stable security definer set search_path = public, pg_temp as $$
  select s.account_id, s.id from spaces s
   where exists (select 1 from revisions r where r.space_id = s.id and r.change_kind = 'append' and r.agent_client_id is distinct from agent
                   and r.created_at > coalesce((select max(started_at) from librarian_runs lr where lr.space_id = s.id and lr.status <> 'running'), '-infinity'))
   order by s.id limit max_spaces
$$;
create or replace function admin_content_counts()
returns table (docs bigint, topics bigint, revisions bigint) language sql stable security definer set search_path = public, pg_temp as $$
  select (select count(*) from documents where status <> 'deleted'), (select count(*) from topics), (select count(*) from revisions)
$$;
create or replace function admin_largest_spaces(n int)
returns table (email text, bytes_used bigint, docs bigint) language sql stable security definer set search_path = public, pg_temp as $$
  select a.email, s.bytes_used, (select count(*) from documents x where x.space_id = s.id)
    from spaces s join accounts a on a.id = s.account_id order by s.bytes_used desc nulls last limit n
$$;
revoke all on function librarian_spaces_with_new_notes(text, int), admin_content_counts(), admin_largest_spaces(int) from public;
grant execute on function librarian_spaces_with_new_notes(text, int), admin_content_counts(), admin_largest_spaces(int) to spaces_runtime;
