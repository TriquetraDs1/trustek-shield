-- Every address on the public scam lists in short form (supabase/functions/_shared/scan/scam-index.ts), next to
-- the 300,000 in known_scams, which is all the free database has room for. 4,096 rows, under 10 MB.
create table public.scam_index (
  part int primary key check (part between 0 and 4095),
  data text not null,
  updated_at timestamptz not null default now()
);
-- The whole table is rewritten once a day: keep room in each page, and tidy up right after.
alter table public.scam_index set (fillfactor = 50, autovacuum_vacuum_scale_factor = 0.02);
-- The contents are packed bytes, which don't compress.
alter table public.scam_index alter column data set storage external;
alter table public.scam_index enable row level security;
grant select, insert, update, delete on public.scam_index to service_role;

-- A few articles came with a date in the future, which made the headline job think it was up to date.
delete from public.headlines where seen > now();
