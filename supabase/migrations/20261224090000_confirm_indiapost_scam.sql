-- The site owner reviewed this address on 2026-12-24 and confirmed it as a scam: a copy of the India Post
-- site, named in news reports of a PIB Fact Check warning about fake parcel texts.
insert into public.blocklist (domain, status, source, reason, reviewed_at, reviewed_by)
values ('indiapost-go-in.one', 'confirmed', 'manual', 'Fake India Post site used in parcel texts, reported by India TV citing PIB Fact Check.', now(), 'owner')
on conflict (domain) do update
  set status = excluded.status, reason = excluded.reason, reviewed_at = excluded.reviewed_at, reviewed_by = excluded.reviewed_by;
