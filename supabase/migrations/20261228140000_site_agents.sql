-- The site agents (scripts/agent/sites): every site keeps a standing and a date for its next check,
-- so the agents can go round for ever instead of scanning once.
alter table public.site_scans
  -- scam: on a scam list or confirmed by a person. flagged: Trustek's own scan found warning signs.
  -- trusted: earned under the rules in standing.ts. gone: stopped answering. unproven: everything else.
  add column standing text not null default 'unproven'
    check (standing in ('scam', 'flagged', 'trusted', 'unproven', 'gone')),
  add column first_scanned timestamptz not null default now(),
  -- Since when every scan has come back clean. Null after a scan with warning signs.
  add column clean_since timestamptz,
  add column scans int not null default 1,
  -- Checks in a row with no answer.
  add column misses int not null default 0,
  add column next_check timestamptz not null default now();

-- The sites scanned on 2026-12-23: keep their history, and spread their second look over two weeks.
update public.site_scans s set
  first_scanned = s.scanned_at,
  next_check = now() + random() * interval '14 days',
  clean_since = case
    when s.verdict = 'no_red_flags' and s.http_status < 400
      and not exists (select 1 from jsonb_each_text(s.signals) x where x.value in ('warning', 'danger'))
    then s.scanned_at end,
  standing = case
    when s.kind = 'scam_list' then 'scam'
    when s.verdict in ('dangerous', 'suspicious') then 'flagged'
    else 'unproven' end,
  -- Only the findings that count are kept, to save room.
  signals = coalesce((select jsonb_object_agg(x.key, x.value) from jsonb_each_text(s.signals) x where x.value in ('warning', 'danger')), '{}'::jsonb);
create index site_scans_next_idx on public.site_scans (next_check);

-- When the agents last opened a listed scam address. "reached" says whether it answered.
alter table public.known_scams add column checked_at timestamptz;

-- What the agents did each day.
create table public.scan_days (
  day date primary key,
  checked int not null default 0,
  answered int not null default 0,
  new_sites int not null default 0
);
alter table public.scan_days enable row level security;
insert into public.scan_days (day, checked, answered, new_sites)
  select scanned_at::date, count(*), count(*), count(*) from public.site_scans group by 1;

-- One row: the totals the website shows, worked out once a round instead of on every visit.
create table public.scan_totals (
  id int primary key default 1 check (id = 1),
  totals jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.scan_totals enable row level security;

grant select, insert, update, delete on public.scan_days, public.scan_totals to service_role;

-- Which of these addresses have never been scanned.
create function public.unscanned_hosts(hosts text[]) returns setof text
language sql stable set search_path = public as $$
  select h from unnest(hosts) h where not exists (select 1 from site_scans s where s.host = h);
$$;

-- What is already known about these addresses: their record, and any scam or betting list they are on.
create function public.site_facts(hosts text[])
returns table (host text, standing text, clean_since timestamptz, first_scanned timestamptz, scans int, misses int, listed text)
language sql stable set search_path = public as $$
  select h, s.standing, s.clean_since, s.first_scanned, s.scans, s.misses, k.category
  from unnest(hosts) h
  left join site_scans s on s.host = h
  left join known_scams k on k.host = h;
$$;

create function public.mark_scams_checked(hosts text[], online boolean[]) returns void
language sql set search_path = public as $$
  update known_scams k set reached = c.online, checked_at = now()
  from unnest(hosts, online) as c(host, online) where k.host = c.host;
$$;

-- Add one round to today's numbers and refresh the totals.
create function public.finish_scan_round(add_checked int, add_answered int, add_new int) returns jsonb
language plpgsql set search_path = public as $$
declare result jsonb;
begin
  insert into scan_days as d (day, checked, answered, new_sites) values (current_date, add_checked, add_answered, add_new)
  on conflict (day) do update set
    checked = d.checked + excluded.checked, answered = d.answered + excluded.answered, new_sites = d.new_sites + excluded.new_sites;
  select jsonb_build_object(
    'checked', (select sum(checked) from scan_days),
    'checkedToday', (select checked from scan_days where day = current_date),
    'sites', (select count(*) from site_scans where standing <> 'gone'),
    'trusted', (select count(*) from site_scans where standing = 'trusted'),
    'flagged', (select count(*) from site_scans where standing = 'flagged'),
    -- One address can be on several of these, so count each once.
    'scams', (select count(*) from (
      select host from known_scams where category <> 'betting'
      union select host from site_scans where standing = 'scam'
      union select domain from blocklist where status = 'confirmed') a),
    'scamsOnline', (select count(*) from known_scams where category <> 'betting' and reached and checked_at > now() - interval '7 days'),
    'since', (select min(day) from scan_days)
  ) into result;
  insert into scan_totals (id, totals, updated_at) values (1, result, now())
  on conflict (id) do update set totals = excluded.totals, updated_at = excluded.updated_at;
  return result;
end $$;

revoke execute on function public.unscanned_hosts(text[]), public.site_facts(text[]), public.mark_scams_checked(text[], boolean[]), public.finish_scan_round(int, int, int) from public, anon, authenticated;
grant execute on function public.unscanned_hosts(text[]), public.site_facts(text[]), public.mark_scams_checked(text[], boolean[]), public.finish_scan_round(int, int, int) to service_role;
