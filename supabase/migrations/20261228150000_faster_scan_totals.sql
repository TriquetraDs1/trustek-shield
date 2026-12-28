-- The first live round saved its results, but working out the totals took longer than the database
-- allows one request (8 seconds). Read each big table once instead of three times, and allow a minute.
create or replace function public.finish_scan_round(add_checked int, add_answered int, add_new int) returns jsonb
language plpgsql set search_path = public set statement_timeout = '60s' as $$
declare
  result jsonb;
  sites record;
  scams record;
  extra bigint;
begin
  insert into scan_days as d (day, checked, answered, new_sites) values (current_date, add_checked, add_answered, add_new)
  on conflict (day) do update set
    checked = d.checked + excluded.checked, answered = d.answered + excluded.answered, new_sites = d.new_sites + excluded.new_sites;

  select count(*) filter (where standing <> 'gone') as known, count(*) filter (where standing = 'trusted') as trusted,
    count(*) filter (where standing = 'flagged') as flagged into sites from site_scans;
  select count(*) as listed, count(*) filter (where reached and checked_at > now() - interval '7 days') as online
    into scams from known_scams where category <> 'betting';
  -- Scams known only from a scan or a person's review, so no address is counted twice.
  select count(*) into extra from (
    select host from site_scans where standing = 'scam' union select domain from blocklist where status = 'confirmed'
  ) a where not exists (select 1 from known_scams k where k.host = a.host and k.category <> 'betting');

  select jsonb_build_object(
    'checked', sum(checked), 'checkedToday', sum(checked) filter (where day = current_date), 'since', min(day),
    'sites', sites.known, 'trusted', sites.trusted, 'flagged', sites.flagged,
    'scams', scams.listed + extra, 'scamsOnline', scams.online
  ) into result from scan_days;
  insert into scan_totals (id, totals, updated_at) values (1, result, now())
  on conflict (id) do update set totals = excluded.totals, updated_at = excluded.updated_at;
  return result;
end $$;

-- That first round opened 3,000 addresses and 2,153 answered. Count it.
insert into public.scan_days as d (day, checked, answered, new_sites)
  select '2026-12-28', 3000, 2153, count(*) from public.site_scans where first_scanned between '2026-12-28T14:32:00Z' and '2026-12-28T14:34:00Z'
on conflict (day) do update set
  checked = d.checked + excluded.checked, answered = d.answered + excluded.answered, new_sites = d.new_sites + excluded.new_sites;
