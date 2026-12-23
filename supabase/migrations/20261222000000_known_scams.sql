-- Scam addresses collected by the training agent, so Website check can recognise them and close copies.
-- Separate from blocklist, which holds entries a person has reviewed.
create extension if not exists pg_trgm with schema extensions;

create table public.known_scams (
  host text primary key,
  -- The part a scammer chooses: "paypal-login" in paypal-login.vercel.app. Used to find close copies.
  name text not null,
  source text not null,
  -- Whether the page still answered when it was checked.
  reached boolean not null default false,
  first_seen timestamptz not null default now()
);
create index known_scams_name_idx on public.known_scams using gin (name extensions.gin_trgm_ops);
create index known_scams_seen_idx on public.known_scams (first_seen desc);
alter table public.known_scams enable row level security;

-- The same address, or the most similar name when it's close enough.
create function public.match_known_scam(query_host text, query_name text, min_similarity real)
returns table (host text, source text, first_seen timestamptz, similarity real)
language plpgsql stable set search_path = public, extensions as $$
begin
  perform set_config('pg_trgm.similarity_threshold', min_similarity::text, true);
  return query
    select k.host, k.source, k.first_seen, case when k.host = query_host then 1::real else similarity(k.name, query_name) end
    from known_scams k
    where k.host = query_host or (length(query_name) >= 10 and k.name % query_name)
    order by (k.host = query_host) desc, similarity(k.name, query_name) desc
    limit 1;
end $$;

grant select, insert, update, delete on public.known_scams to service_role;
revoke execute on function public.match_known_scam(text, text, real) from public;
grant execute on function public.match_known_scam(text, text, real) to service_role;
