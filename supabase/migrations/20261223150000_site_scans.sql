-- Results of bulk scans, starting with 50,000 Indian sites (scripts/agent/india).
-- Kept apart from eval_samples: those rows are labelled scam or real and train the scoring model
-- every night, while these are ordinary sites nobody has vouched for.
create table public.site_scans (
  host text primary key,
  country text not null default 'in',
  kind text not null,
  source text not null,
  verdict text not null,
  risk_score int not null,
  http_status int not null,
  signals jsonb not null,
  scanner_version text not null,
  scanned_at timestamptz not null default now()
);
create index site_scans_kind_idx on public.site_scans (country, kind, verdict);
alter table public.site_scans enable row level security;
grant select, insert, update, delete on public.site_scans to service_role;

-- So bulk imports can stop before the free plan's 500 MB limit, past which the database turns read-only.
create function public.database_size() returns bigint
language sql stable security definer set search_path = '' as $$
  select pg_catalog.pg_database_size(pg_catalog.current_database());
$$;
revoke execute on function public.database_size() from public, anon, authenticated;
grant execute on function public.database_size() to service_role;
