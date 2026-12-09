-- 003: tenant isolation (row-level security), agent names, token expiry, quotas, rate limits, error detail.
--
-- Isolation model: the app connects as the DB owner (needed for auth lookups and migrations), but every
-- tenant-scoped transaction runs `SET LOCAL ROLE spaces_app` after setting app.account_id / app.space_id
-- (see scoped() in src/db.ts). spaces_app has no BYPASSRLS, so the policies below are enforced even if a
-- query forgets its `where space_id=...`. The owner role bypasses RLS, so this migration is invisible to
-- code that does not opt in (safe to apply before deploying new code).

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'spaces_app') then create role spaces_app nologin; end if;
end $$;
grant spaces_app to current_user;
grant usage on schema public to spaces_app;

create or replace function app_account() returns uuid language sql stable as
  $$ select nullif(current_setting('app.account_id', true), '')::uuid $$;
create or replace function app_space() returns uuid language sql stable as
  $$ select nullif(current_setting('app.space_id', true), '')::uuid $$;

-- Agent identities with friendly, user-editable names.
create table agents (
  account_id uuid not null references accounts(id) on delete cascade,
  agent_id text not null,
  client_name text,
  client_version text,
  display_name text,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (account_id, agent_id)
);
insert into agents (account_id, agent_id, client_name, client_version, first_seen, last_seen)
  select account_id, agent_id,
         (array_agg(client_name order by ts desc) filter (where client_name is not null))[1],
         (array_agg(client_version order by ts desc) filter (where client_version is not null))[1],
         min(ts), max(ts)
    from calls where account_id is not null and agent_id is not null group by 1, 2
  on conflict do nothing;

-- Static tokens: expiry + last use.
alter table api_tokens add column expires_at timestamptz;
alter table api_tokens add column last_used_at timestamptz;
update api_tokens set expires_at = now() + interval '90 days' where expires_at is null and revoked_at is null;

-- Error detail on the call log (message only, never payloads).
alter table calls add column detail text;
create index calls_ts_idx on calls (ts desc);

-- Storage accounting for quotas: bytes of all revision bodies in a space (revisions keep full bodies).
alter table spaces add column bytes_used bigint not null default 0;
update spaces s set bytes_used = coalesce((select sum(octet_length(r.body)) from revisions r where r.space_id = s.id), 0);
create or replace function revisions_bytes() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then update spaces set bytes_used = bytes_used + octet_length(new.body) where id = new.space_id;
  elsif tg_op = 'DELETE' then update spaces set bytes_used = greatest(bytes_used - octet_length(old.body), 0) where id = old.space_id;
  end if;
  return null;
end $$;
create trigger revisions_bytes after insert or delete on revisions for each row execute function revisions_bytes();
create index revisions_doc_idx on revisions (document_id, revision desc);

-- Fixed-window rate-limit counters (owner-only; not tenant data).
create table rate_limits (
  key text not null,
  window_start timestamptz not null,
  count int not null default 0,
  primary key (key, window_start)
);

-- Grants + policies.
grant select, insert, update, delete on accounts, spaces, topics, documents, revisions, api_tokens, tool_calls, calls, agents to spaces_app;
grant usage, select on all sequences in schema public to spaces_app;

alter table accounts enable row level security;   alter table accounts force row level security;
alter table spaces enable row level security;     alter table spaces force row level security;
alter table topics enable row level security;     alter table topics force row level security;
alter table documents enable row level security;  alter table documents force row level security;
alter table revisions enable row level security;  alter table revisions force row level security;
alter table api_tokens enable row level security; alter table api_tokens force row level security;
alter table tool_calls enable row level security; alter table tool_calls force row level security;
alter table calls enable row level security;      alter table calls force row level security;
alter table agents enable row level security;     alter table agents force row level security;

create policy tenant on accounts   to spaces_app using (id = app_account()) with check (id = app_account());
create policy tenant on spaces     to spaces_app using (account_id = app_account() and id = app_space()) with check (account_id = app_account() and id = app_space());
create policy tenant on topics     to spaces_app using (account_id = app_account() and space_id = app_space()) with check (account_id = app_account() and space_id = app_space());
create policy tenant on documents  to spaces_app using (account_id = app_account() and space_id = app_space()) with check (account_id = app_account() and space_id = app_space());
create policy tenant on revisions  to spaces_app using (account_id = app_account() and space_id = app_space()) with check (account_id = app_account() and space_id = app_space());
create policy tenant on api_tokens to spaces_app using (account_id = app_account()) with check (account_id = app_account() and space_id = app_space());
create policy tenant on tool_calls to spaces_app using (account_id = app_account()) with check (account_id = app_account());
create policy tenant on calls      to spaces_app using (account_id = app_account()) with check (account_id = app_account());
create policy tenant on agents     to spaces_app using (account_id = app_account()) with check (account_id = app_account());
