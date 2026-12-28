-- Same for the scanned sites: the site agents' first migration rewrote every row, leaving the old copies behind.
set statement_timeout = '10min';
cluster public.site_scans using site_scans_pkey;
alter table public.site_scans set (autovacuum_vacuum_scale_factor = 0.05);
do $$
declare t record;
begin
  raise notice 'Database now: % MB', pg_database_size(current_database()) / 1000000;
  for t in select relname, pg_total_relation_size(relid) / 1000000 as mb from pg_stat_user_tables where schemaname = 'public' order by 2 desc limit 8 loop
    raise notice '  %: % MB', t.relname, t.mb;
  end loop;
end $$;
reset statement_timeout;
