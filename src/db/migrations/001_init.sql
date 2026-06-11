create extension if not exists pgcrypto;

create table users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  full_name text,
  status text not null default 'active',
  created_at timestamptz not null default now()
);

create table review_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id),
  status text not null default 'running',
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

create table offboard_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id),
  review_id uuid references review_runs(id),
  reason text not null,
  status text not null default 'planned',
  requested_by text not null,
  approved_by text,
  created_at timestamptz not null default now()
);

create table access_grants (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references review_runs(id),
  connector_id text not null,
  kind text not null,
  resource text not null,
  role text not null,
  raw jsonb,
  discovered_at timestamptz not null default now()
);

create table revocation_actions (
  id uuid primary key default gen_random_uuid(),
  offboard_request_id uuid not null references offboard_requests(id),
  connector_id text not null,
  type text not null,
  target text not null,
  description text not null,
  status text not null default 'planned',
  result jsonb,
  executed_at timestamptz
);

create table evidence_log (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references review_runs(id),
  actor text not null,
  event_type text not null,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table tickets (
  id uuid primary key default gen_random_uuid(),
  offboard_request_id uuid not null references offboard_requests(id),
  system text not null,
  external_key text not null,
  url text,
  status text not null default 'open',
  created_at timestamptz not null default now()
);

create index idx_access_grants_review on access_grants(review_id);
create index idx_evidence_review on evidence_log(review_id);
create index idx_actions_request on revocation_actions(offboard_request_id);

create or replace function evidence_log_immutable() returns trigger as $$
begin
  raise exception 'evidence_log is append-only';
end;
$$ language plpgsql;

create trigger evidence_no_update before update or delete on evidence_log
for each row execute function evidence_log_immutable();
