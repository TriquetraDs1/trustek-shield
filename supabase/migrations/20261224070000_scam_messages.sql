-- Example scam messages (data/scam-messages), so Message check can recognise a reworded copy of a known scam.
-- Messages people paste into Trustek are never stored here: they are only compared with these.
create table public.scam_messages (
  -- The message's words with spacing, numbers, links and tags removed. Also what makes it unique.
  words text primary key,
  kind text not null,
  lang text not null,
  -- reported: a real text someone reported. written: made up by us, so a match is a weaker sign.
  origin text not null check (origin in ('reported', 'written')),
  message text not null,
  loaded_at timestamptz not null default now()
);
create index scam_messages_words_idx on public.scam_messages using gin (words extensions.gin_trgm_ops);
alter table public.scam_messages enable row level security;
grant select, insert, update, delete on public.scam_messages to service_role;

-- The closest reported example and the closest written one, when they are close enough.
create function public.match_scam_message(query_words text, min_similarity real)
returns table (kind text, origin text, similarity real)
language plpgsql stable set search_path = public, extensions as $$
begin
  perform set_config('pg_trgm.similarity_threshold', min_similarity::text, true);
  return query
    select distinct on (m.origin) m.kind, m.origin, similarity(m.words, query_words)
    from scam_messages m
    where m.words % query_words
    order by m.origin, similarity(m.words, query_words) desc;
end $$;
revoke execute on function public.match_scam_message(text, real) from public, anon, authenticated;
grant execute on function public.match_scam_message(text, real) to service_role;

-- HDFC Bank's own short link for its texts. A public list has it by mistake, and the site was warning about it.
delete from public.known_scams where host = 'hdfcbk.io';
