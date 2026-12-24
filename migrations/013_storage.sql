-- Presence of a row means external storage is mandatory for this space.
create table space_storage (
  space_id uuid primary key references spaces(id) on delete cascade,
  account_id uuid not null references accounts(id) on delete cascade,
  sealed_url text not null,
  provider text not null check (provider in ('Neon','Supabase','Postgres'))
);
alter table space_storage enable row level security;
alter table space_storage force row level security;
grant select, insert, delete on space_storage to spaces_app;
create policy tenant on space_storage to spaces_app
  using (account_id = app_account() and space_id = app_space())
  with check (account_id = app_account() and space_id = app_space());

create function external_spaces() returns table(account_id uuid, space_id uuid)
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select account_id, space_id from public.space_storage
$$;
revoke all on function external_spaces() from public;
grant execute on function external_spaces() to spaces_runtime;

-- Protect against a stale application instance writing hosted content during
-- a rolling deployment. Use the same lock as scoped() and the cutover.
create function reject_external_write() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform pg_advisory_xact_lock_shared(hashtextextended(new.space_id::text, 13));
  if exists (select 1 from public.space_storage where space_id=new.space_id) then
    raise exception 'External storage required';
  end if;
  return new;
end
$$;
revoke all on function reject_external_write() from public;
create trigger hosted_only before insert or update on topics for each row execute function reject_external_write();
create trigger hosted_only before insert or update on documents for each row execute function reject_external_write();
create trigger hosted_only before insert or update on revisions for each row execute function reject_external_write();
create trigger hosted_only before insert or update on chunks for each row execute function reject_external_write();
