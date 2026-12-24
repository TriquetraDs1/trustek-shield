-- Recent headlines from GDELT's free article files, so News check can look up who else reports a story
-- without GDELT's search, which often times out. Filled by scripts/sync/headlines.ts.
create table public.headlines (
  url text primary key,
  domain text not null,
  title text not null,
  lang text not null,
  seen timestamptz not null,
  -- Shortened content words (headlineWords in _shared/news/headlines.ts).
  words text[] not null
);
create index headlines_words_idx on public.headlines using gin (words);
create index headlines_seen_idx on public.headlines (seen);
alter table public.headlines enable row level security;
grant select, insert, update, delete on public.headlines to service_role;

-- Headlines sharing at least min_shared words with the query, most shared words first.
create function public.match_headlines(query_words text[], min_shared integer)
returns setof public.headlines
language sql stable set search_path = public as $$
  select h.*
  from headlines h
  cross join lateral (select count(*) as shared from unnest(h.words) w where w = any (query_words)) s
  where h.words && query_words and s.shared >= min_shared
  order by s.shared desc, h.seen desc
  limit 100;
$$;
revoke execute on function public.match_headlines(text[], integer) from public, anon, authenticated;
grant execute on function public.match_headlines(text[], integer) to service_role;

-- Drop headlines older than keep_days, then the oldest above max_rows. Returns how many are left.
create function public.prune_headlines(keep_days integer, max_rows integer)
returns bigint
language plpgsql set search_path = public as $$
declare remaining bigint;
begin
  delete from headlines where seen < now() - make_interval(days => keep_days);
  delete from headlines where url in (select url from headlines order by seen desc offset max_rows);
  select count(*) into remaining from headlines;
  return remaining;
end $$;
revoke execute on function public.prune_headlines(integer, integer) from public, anon, authenticated;
grant execute on function public.prune_headlines(integer, integer) to service_role;
