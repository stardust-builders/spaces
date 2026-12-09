-- v0.2 lightweight call log: who/what/how fast. No payload contents.
create table calls (
  id bigserial primary key,
  ts timestamptz not null default now(),
  account_id uuid,
  agent_id text,
  client_name text,
  client_version text,
  tool text not null,
  ok boolean not null,
  error_code text,
  latency_ms int
);
create index calls_account_ts_idx on calls (account_id, ts desc);
