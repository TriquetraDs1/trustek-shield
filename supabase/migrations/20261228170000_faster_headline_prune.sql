-- Trimming the headlines sorted the whole table to find the ones to drop, and on 28 December took longer
-- than the 8 seconds a request may use. Find the cut-off date from the index instead, and allow a minute.
create or replace function public.prune_headlines(keep_days integer, max_rows integer)
returns bigint
language plpgsql set search_path = public set statement_timeout = '60s' as $$
declare
  remaining bigint;
  cutoff timestamptz;
begin
  -- The first headline past the limit. Those seen at the same minute go with it.
  select seen into cutoff from headlines order by seen desc offset greatest(max_rows, 0) limit 1;
  delete from headlines where seen < now() - make_interval(days => keep_days) or seen <= cutoff;
  select count(*) into remaining from headlines;
  return remaining;
end $$;
