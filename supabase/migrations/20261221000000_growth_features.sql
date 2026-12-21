-- Tables for shared reports, popularity, phone/UPI reports, appeals, scam-trend counts and brand protection.
-- Same rules as before: RLS on with no policies, only the Edge Functions (service_role) can read or write.

-- Most visited sites (Tranco list, top 100,000), refreshed weekly by .github/workflows/weekly.yml.
create table public.popular_domains (
  domain text primary key,
  rank int not null,
  updated_at timestamptz not null default now()
);

-- Reports people chose to share. The report was signed by the function that made it, so a shared
-- link always shows a real Trustek result. Removed after 90 days.
create table public.shared_reports (
  id text primary key,
  tool text not null check (tool in ('website', 'news', 'reviews', 'message')),
  report jsonb not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '90 days'
);
create index shared_reports_expiry_idx on public.shared_reports (expires_at);

-- Phone numbers, UPI IDs and email addresses reported as scams. Only a salted hash of the value is kept.
create table public.identifier_reports (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('phone', 'upi', 'email')),
  value_hash text not null,
  category text check (char_length(category) <= 40),
  note text check (char_length(note) <= 500),
  reporter text not null,
  created_at timestamptz not null default now()
);
create index identifier_reports_value_idx on public.identifier_reports (value_hash, created_at desc);

create function public.identifier_report_count(hash text)
returns table (reporters int, last_report timestamptz, categories text[])
language sql stable set search_path = public as $$
  select count(distinct reporter)::int, max(created_at), array_remove(array_agg(distinct category), null)
  from identifier_reports
  where value_hash = hash and created_at > now() - interval '180 days';
$$;

-- "My site was flagged wrongly" requests from site owners.
create table public.appeals (
  id bigint generated always as identity primary key,
  domain text not null,
  url text not null,
  contact text not null check (char_length(contact) <= 200),
  note text check (char_length(note) <= 1000),
  status text not null default 'open' check (status in ('open', 'accepted', 'rejected')),
  reporter text not null,
  created_at timestamptz not null default now()
);

-- Daily counts of scam types found in message checks. No message text is stored.
create table public.scam_stats (
  day date not null default current_date,
  category text not null,
  hits int not null default 1,
  primary key (day, category)
);

create function public.bump_scam_stats(categories text[])
returns void language sql security definer set search_path = public as $$
  insert into scam_stats as s (day, category)
  select current_date, c from unnest(categories) as c
  on conflict (day, category) do update set hits = s.hits + 1;
$$;

-- Brand protection: a business proves it owns a domain (DNS TXT record) and gets alerts about lookalikes.
create table public.brand_watch (
  domain text primary key,
  label text not null,
  contact text not null check (char_length(contact) <= 200),
  token text not null,
  verified boolean not null default false,
  created_at timestamptz not null default now(),
  verified_at timestamptz
);

create table public.brand_alerts (
  id bigint generated always as identity primary key,
  brand text not null references public.brand_watch (domain) on delete cascade,
  lookalike text not null,
  reason text,
  notified boolean not null default false,
  created_at timestamptz not null default now(),
  unique (brand, lookalike)
);

alter table public.popular_domains enable row level security;
alter table public.shared_reports enable row level security;
alter table public.identifier_reports enable row level security;
alter table public.appeals enable row level security;
alter table public.scam_stats enable row level security;
alter table public.brand_watch enable row level security;
alter table public.brand_alerts enable row level security;

revoke all on function public.identifier_report_count(text) from public, anon, authenticated;
revoke all on function public.bump_scam_stats(text[]) from public, anon, authenticated;

grant select, insert, update, delete on
  public.popular_domains,
  public.shared_reports,
  public.identifier_reports,
  public.appeals,
  public.scam_stats,
  public.brand_watch,
  public.brand_alerts
to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on function
  public.identifier_report_count(text),
  public.bump_scam_stats(text[])
to service_role;
