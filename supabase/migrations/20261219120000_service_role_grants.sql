-- Since 2026 Supabase no longer grants new public tables and functions to the API roles automatically,
-- so the Edge Functions (service_role) got HTTP 403. Grant only service_role: the browser never reads
-- these tables directly (anon and authenticated stay without access, and RLS has no policies).
grant usage on schema public to service_role;

grant select, insert, update, delete on
  public.blocklist,
  public.community_reports,
  public.feedback,
  public.eval_samples,
  public.fact_checks,
  public.image_hashes,
  public.rate_limits
to service_role;

grant select on public.blocklist_view to service_role;

grant usage, select on all sequences in schema public to service_role;

grant execute on function
  public.match_fact_checks(extensions.vector, float, int),
  public.match_image(bigint, int),
  public.hit_rate_limit(text, int, int)
to service_role;
