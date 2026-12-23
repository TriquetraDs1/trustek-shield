-- Daily agent: known_scams now holds betting and fraud listings too, remembers when a list last
-- showed each address, and is kept small enough for the free 500 MB database.
alter table public.known_scams
  add column category text not null default 'phishing'
    check (category in ('phishing', 'scam', 'fraud', 'betting')),
  add column last_seen timestamptz not null default now();
create index known_scams_last_seen_idx on public.known_scams (last_seen);

-- Same as before, plus the category. Betting sites are matched by exact address only: a similar
-- name to a betting site says nothing about a scam.
drop function public.match_known_scam(text, text, real);
create function public.match_known_scam(query_host text, query_name text, min_similarity real)
returns table (host text, source text, category text, first_seen timestamptz, similarity real)
language plpgsql stable set search_path = public, extensions as $$
begin
  perform set_config('pg_trgm.similarity_threshold', min_similarity::text, true);
  return query
    select k.host, k.source, k.category, k.first_seen,
      case when k.host = query_host then 1::real else similarity(k.name, query_name) end
    from known_scams k
    where k.host = query_host
      or (length(query_name) >= 10 and k.category <> 'betting' and k.name % query_name)
    order by (k.host = query_host) desc, similarity(k.name, query_name) desc
    limit 1;
end $$;
revoke execute on function public.match_known_scam(text, text, real) from public;
grant execute on function public.match_known_scam(text, text, real) to service_role;

-- Drop addresses no list has shown for keep_days, then the oldest ones above max_rows.
-- Returns how many rows are left.
create function public.prune_known_scams(keep_days integer, max_rows integer)
returns bigint
language plpgsql set search_path = public as $$
declare remaining bigint;
begin
  delete from known_scams where last_seen < now() - make_interval(days => keep_days);
  select count(*) into remaining from known_scams;
  if remaining > max_rows then
    delete from known_scams where host in (
      select host from known_scams order by last_seen asc, (category = 'betting') desc limit remaining - max_rows
    );
    remaining := max_rows;
  end if;
  return remaining;
end $$;
revoke execute on function public.prune_known_scams(integer, integer) from public, anon, authenticated;
grant execute on function public.prune_known_scams(integer, integer) to service_role;

-- Training samples the agents collect are thrown away after keep_days; hand-picked ones stay.
create function public.prune_agent_samples(keep_days integer)
returns bigint
language sql set search_path = public as $$
  with gone as (
    delete from eval_samples where source like 'agent%' and created_at < now() - make_interval(days => keep_days) returning 1
  ) select count(*) from gone;
$$;
revoke execute on function public.prune_agent_samples(integer) from public, anon, authenticated;
grant execute on function public.prune_agent_samples(integer) to service_role;
