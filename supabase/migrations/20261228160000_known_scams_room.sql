-- The daily agent swapped about 50,000 of the 300,000 addresses every day, which left the table and
-- its name index full of dead space and pushed the database past the 400 MB safety line, so no new
-- sites were added. list-scams.ts now swaps far fewer. This gives the space back: CLUSTER rewrites
-- the table without the dead rows. No row is removed.
-- One table per migration, because the old copy only goes away when a migration ends.
set statement_timeout = '10min';
do $$ begin raise notice 'Database before: % MB', pg_database_size(current_database()) / 1000000; end $$;
drop index public.known_scams_name_idx;
cluster public.known_scams using known_scams_pkey;
create index known_scams_name_idx on public.known_scams using gin (name extensions.gin_trgm_ops);
-- Reuse freed room after 2% of the rows change, not the usual 20%.
alter table public.known_scams set (autovacuum_vacuum_scale_factor = 0.02);
reset statement_timeout;
