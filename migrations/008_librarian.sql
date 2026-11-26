-- 008: the librarian (background tidying), its settings and its cost log.
--
-- librarian_runs: one row per tidy pass of a space, with token usage and cost so spend can be capped (overall per
-- month, per space per day and per month) and shown on the admin page. Metadata only: never note text, prompts or
-- model output (the error column holds an error class/code, nothing else). cost_reported: the cost came from the
-- AI Gateway's own figure rather than our estimate from list prices.
create table if not exists librarian_runs (
  id bigserial primary key,
  account_id uuid not null references accounts(id) on delete cascade,
  space_id uuid not null references spaces(id) on delete cascade,
  trigger text not null check (trigger in ('activity','sweep','manual')),
  status text not null default 'running' check (status in ('running','ok','error')),
  model text,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  calls int not null default 0,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cache_read_tokens int not null default 0,
  cache_write_tokens int not null default 0,
  cost_usd numeric(12,6) not null default 0,
  cost_reported boolean not null default false,
  refiled int not null default 0,
  summarized int not null default 0,
  superseded int not null default 0,
  topics_created int not null default 0,
  topics_reviewed boolean not null default false,
  merged int not null default 0,
  finished int not null default 0,
  archived int not null default 0,
  profile_rebuilt boolean not null default false,
  error text
);
create index if not exists librarian_runs_space_idx on librarian_runs (space_id, started_at desc);
create index if not exists librarian_runs_started_idx on librarian_runs (started_at desc);

grant select, insert, update on librarian_runs to spaces_app;
grant usage, select on all sequences in schema public to spaces_app;
alter table librarian_runs enable row level security; alter table librarian_runs force row level security;
create policy tenant on librarian_runs to spaces_app using (account_id = app_account() and space_id = app_space()) with check (account_id = app_account() and space_id = app_space());

-- Operator settings, edited on /admin/librarian (one row). Not tenant data: only the owner connection reads it
-- (no grant to spaces_app; RLS on with no policy, so a scoped transaction sees nothing). Null = use the env default.
create table if not exists librarian_settings (
  id int primary key default 1 check (id = 1),
  enabled boolean,
  model text,
  monthly_usd numeric(10,2),
  space_daily_usd numeric(10,2),
  space_monthly_usd numeric(10,2),
  min_notes int,
  updated_at timestamptz not null default now(),
  updated_by uuid references accounts(id) on delete set null
);
alter table librarian_settings enable row level security; alter table librarian_settings force row level security;

-- A note can be about more than one topic: it lives in one topic's log and names the others on its line
-- ("(also: slug-a, slug-b)"). The index resolves those to topic ids so topic searches and summaries include it.
alter table chunks add column if not exists also_topic_ids uuid[];

-- A topic the librarian merged into another one: archived, and saves that still name its slug go to the survivor.
alter table topics add column if not exists merged_into uuid references topics(id) on delete set null;

-- The built-in maintaining-context skill asked the user to approve triage, which contradicts hands-off by default.
-- Replace it where nobody has edited it since it was seeded (revision 1), keeping the old text in history.
with old as (
  select id, account_id, space_id from documents
   where shape = 'skill' and slug = 'maintaining-context' and revision = 1 and status = 'active'
), upd as (
  update documents d set body = $skill$---
name: maintaining-context
description: How to keep the shared Spaces context clean — one fact per note, the right topic, updates instead of copies. Spaces tidies the rest on its own.
---

# Maintaining context

## Saving
- One durable fact, decision, preference or result per `remember` call, self-contained, with names and real dates.
- Always pass `topic`: reuse a slug from `get_context`'s Topics when one fits; otherwise give a new short kebab-case slug. Preferences about the user go to `profile`.
- If it changes an earlier note, pass that note's id as `replaces_id`. Never save a second copy of the same fact.
- Skip secrets, sensitive personal data, small talk and passing moods.

## Tidying
Spaces keeps the space organized on its own: it files unsorted notes, keeps each topic's summary current and marks outdated notes. Don't ask the user to triage, approve or reorganize anything. Edit or reorganize only when the user asks for it.
$skill$, summary = $skill$How to keep the shared Spaces context clean — one fact per note, the right topic, updates instead of copies. Spaces tidies the rest on its own.$skill$, revision = 2, updated_at = now()
    from old where d.id = old.id
  returning d.id, d.account_id, d.space_id, d.title, d.body, d.summary, d.status, d.metadata
)
insert into revisions (document_id, account_id, space_id, revision, title, body, summary, status, metadata, actor_account_id, agent_client_id, stance, change_kind)
select id, account_id, space_id, 2, title, body, summary, status, metadata, account_id, 'spaces', 'confirmed', 'replace' from upd;
