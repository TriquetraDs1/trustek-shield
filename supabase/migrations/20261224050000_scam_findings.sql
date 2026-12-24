-- What the scam research agents know (scripts/agent/scams): one row per kind of scam going around
-- in India, with the reports behind it and the devil's advocate's case against it.
-- Nothing on the site reads this yet, and scam addresses are not stored here.
create table public.scam_findings (
  kind text primary key,
  title text not null,
  -- confirmed: two separate publishers or an official source, recent. watch: believed by one, or old.
  status text not null check (status in ('confirmed', 'watch')),
  summary text not null,
  publishers int not null,
  official boolean not null,
  evidence jsonb not null,
  objections jsonb not null,
  -- The Message check type meant to catch it, if there is one.
  trustek_type text,
  -- Quoted scam messages Message check was tried on, and how many it caught.
  lures_tried int not null default 0,
  lures_caught int not null default 0,
  first_seen timestamptz not null default now(),
  -- Date of the newest report.
  last_seen timestamptz,
  updated_at timestamptz not null default now()
);
create index scam_findings_status_idx on public.scam_findings (status, last_seen desc);
alter table public.scam_findings enable row level security;
grant select, insert, update, delete on public.scam_findings to service_role;
