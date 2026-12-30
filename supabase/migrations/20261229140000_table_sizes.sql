-- How much room each table takes, for the daily agent's report. The free database stops at 500 MB.
create function public.table_sizes() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(pg_catalog.jsonb_object_agg(t.relname, pg_catalog.pg_total_relation_size(t.relid)), '{}'::jsonb)
  from pg_catalog.pg_stat_user_tables t where t.schemaname = 'public';
$$;
revoke execute on function public.table_sizes() from public, anon, authenticated;
grant execute on function public.table_sizes() to service_role;
