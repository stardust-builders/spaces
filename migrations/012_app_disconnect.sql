-- Keep agent history and reject OAuth access tokens issued before the last disconnect.
alter table agents add column if not exists oauth_disconnected_at timestamptz;
alter table agents add column if not exists oauth_reconnected boolean not null default false;
