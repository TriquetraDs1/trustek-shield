-- Tables for Website check and News check.
-- Row Level Security is on with no policies, so only the Edge Functions (service role)
-- can read or write. The browser never talks to these tables directly.

create extension if not exists vector with schema extensions;

-- Blocklist: domains found by certificate-log watching, community reports or added by hand.
-- Nothing counts as confirmed until someone reviews it (status = 'confirmed').
create table public.blocklist (
  domain text primary key,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected')),
  source text not null check (source in ('community', 'ct_log', 'manual')),
  reason text,
  first_seen timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by text
);

create table public.community_reports (
  id bigint generated always as identity primary key,
  url text not null,
  domain text not null,
  kind text not null check (kind in ('scam', 'safe')),
  note text check (char_length(note) <= 500),
  reporter text not null, -- salted hash of the reporter's address, never the address itself
  created_at timestamptz not null default now()
);
create index community_reports_domain_idx on public.community_reports (domain, created_at desc);

-- A scam report for an unknown domain puts it in the review queue.
create function public.queue_reported_domain() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'scam' then
    insert into blocklist (domain, source, reason) values (new.domain, 'community', new.note)
    on conflict (domain) do nothing;
  end if;
  return new;
end $$;
create trigger community_reports_queue after insert on public.community_reports
  for each row execute function public.queue_reported_domain();

-- Blocklist with the number of different people who reported each domain in the last 30 days.
create view public.blocklist_view with (security_invoker = true) as
select b.domain, b.status, b.source, b.reason, b.first_seen,
       coalesce((select count(distinct r.reporter) from community_reports r
                 where r.domain = b.domain and r.kind = 'scam' and r.created_at > now() - interval '30 days'), 0)::int as reporters,
       coalesce((select count(distinct r.reporter) from community_reports r
                 where r.domain = b.domain and r.kind = 'safe' and r.created_at > now() - interval '30 days'), 0)::int as safe_votes
from blocklist b;

-- "Was this result right?" answers. Used to find mistakes and to train the scoring model.
create table public.feedback (
  id bigint generated always as identity primary key,
  tool text not null check (tool in ('website', 'news', 'reviews')),
  subject text,
  verdict text not null,
  correct boolean not null,
  comment text check (char_length(comment) <= 500),
  signals jsonb not null default '{}',
  version text,
  reporter text not null,
  created_at timestamptz not null default now()
);

-- Labelled results from the nightly accuracy run (training data for the scoring model).
create table public.eval_samples (
  id bigint generated always as identity primary key,
  run_date date not null default current_date,
  input text not null,
  label text not null check (label in ('phishing', 'benign')),
  source text,
  verdict text not null,
  risk_score int,
  signals jsonb not null,
  created_at timestamptz not null default now()
);
create index eval_samples_date_idx on public.eval_samples (run_date desc);

-- Published fact-checks with an embedding of the claim, for matching reworded claims.
create table public.fact_checks (
  url text primary key,
  claim text not null,
  claimant text,
  publisher text not null,
  publisher_site text,
  title text,
  rating text not null,
  rating_text text not null,
  review_date timestamptz,
  language text,
  embedding extensions.vector(384), -- gte-small
  image_checked boolean not null default false,
  created_at timestamptz not null default now()
);
create index fact_checks_embedding_idx on public.fact_checks using hnsw (embedding extensions.vector_cosine_ops);

create function public.match_fact_checks(query_embedding extensions.vector(384), min_similarity float, match_count int)
returns table (claim text, claimant text, publisher text, publisher_site text, url text, title text,
               rating text, rating_text text, review_date timestamptz, language text, similarity float)
language sql stable set search_path = public, extensions as $$
  select f.claim, f.claimant, f.publisher, f.publisher_site, f.url, f.title, f.rating, f.rating_text,
         f.review_date, f.language, 1 - (f.embedding <=> query_embedding) as similarity
  from fact_checks f
  where f.embedding is not null and 1 - (f.embedding <=> query_embedding) >= min_similarity
  order by f.embedding <=> query_embedding
  limit least(match_count, 20);
$$;

-- Images that fact-checkers have debunked, stored as 64-bit difference hashes (dHash).
create table public.image_hashes (
  id bigint generated always as identity primary key,
  hash bigint not null,
  label text not null,
  source_url text not null,
  publisher text,
  rating text,
  created_at timestamptz not null default now(),
  unique (hash, source_url)
);

create function public.match_image(query_hash bigint, max_distance int)
returns table (hash text, distance int, label text, source_url text, publisher text, rating text)
language sql stable set search_path = public as $$
  select lpad(to_hex(i.hash), 16, '0'), bit_count(int8send(i.hash # query_hash))::int as d,
         i.label, i.source_url, i.publisher, i.rating
  from image_hashes i
  where bit_count(int8send(i.hash # query_hash)) <= least(max_distance, 16)
  order by d
  limit 5;
$$;

-- Shared rate limit across all function instances.
create table public.rate_limits (
  bucket_key text not null,
  window_start timestamptz not null,
  hits int not null default 1,
  primary key (bucket_key, window_start)
);

create function public.hit_rate_limit(key_name text, max_hits int, window_seconds int)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  start timestamptz := to_timestamp(floor(extract(epoch from now()) / window_seconds) * window_seconds);
  total int;
begin
  insert into rate_limits as r (bucket_key, window_start) values (key_name, start)
  on conflict (bucket_key, window_start) do update set hits = r.hits + 1
  returning r.hits into total;
  -- Tidy up old windows now and then.
  if random() < 0.01 then
    delete from rate_limits where window_start < now() - interval '1 day';
  end if;
  return total > max_hits;
end $$;

alter table public.blocklist enable row level security;
alter table public.community_reports enable row level security;
alter table public.feedback enable row level security;
alter table public.eval_samples enable row level security;
alter table public.fact_checks enable row level security;
alter table public.image_hashes enable row level security;
alter table public.rate_limits enable row level security;

revoke all on function public.hit_rate_limit(text, int, int) from public, anon, authenticated;
revoke all on function public.match_fact_checks(extensions.vector, float, int) from public, anon, authenticated;
revoke all on function public.match_image(bigint, int) from public, anon, authenticated;
revoke all on public.blocklist_view from anon, authenticated;
