-- 011: keep the librarian's monthly spend when run rows go away.
-- librarian_runs rows cascade when an account (or space) is deleted, which used to lower the month-to-date total the
-- overall cap is checked against. A trigger now adds each deleted run's cost to a per-month ledger, and the cap check
-- counts runs + ledger. Additive only (one table, one trigger); the app works with or without it.
-- Not tenant data: cost totals only. The owner and spaces_runtime read it; spaces_app (scoped) has no grant.
create table if not exists librarian_spend_ledger (
  month date primary key,
  cost_usd numeric(14,6) not null default 0,
  runs int not null default 0
);
alter table librarian_spend_ledger enable row level security;
grant select, insert, update on librarian_spend_ledger to spaces_runtime;
create policy runtime on librarian_spend_ledger to spaces_runtime using (true) with check (true);

-- security definer: deletes happen as spaces_app (account deletion inside scoped()) or through FK cascades.
create or replace function librarian_runs_keep_spend() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if old.cost_usd > 0 then
    insert into librarian_spend_ledger (month, cost_usd, runs)
    values (date_trunc('month', old.started_at)::date, old.cost_usd, 1)
    on conflict (month) do update set cost_usd = librarian_spend_ledger.cost_usd + excluded.cost_usd,
                                      runs = librarian_spend_ledger.runs + 1;
  end if;
  return old;
end $$;
drop trigger if exists librarian_runs_keep_spend on librarian_runs;
create trigger librarian_runs_keep_spend after delete on librarian_runs
  for each row execute function librarian_runs_keep_spend();
