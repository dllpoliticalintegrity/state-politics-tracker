-- Louisiana's 2027 statewide candidates, for the state's first load.
--
-- Filings there carry no office or party, so this list is made by hand.
-- filer_refs are the Board of Ethics' FilerNumbers (one per person for life),
-- read from a dry run on 2027-01-01.
--
-- Checked 2027-01-02. Running: Dustin Granger (Verite News, 2026-12-01) and
-- Gary Crockett (KPLC, 2026-11-06; no state filings yet, so no number), both for
-- governor; Nancy Landry (Business Report, 2026-05-01); Mike Strain and Tim
-- Temple (Yahoo News, 2026-06-22).
-- In office, nothing announced: Jeff Landry, Liz Murrill, Billy Nungesser and
-- John Fleming. The last two are talked about for governor instead.
-- No challenger found below governor. RECHECK before the state comes out of
-- HIDDEN and after qualifying (2027-08-03 to 08-05). The primary is 2027-10-09.
--
-- Safe to run twice: existing slugs are left alone.
-- Applied 2027-01-02. For the tracker project (lohxdfrxnxuxjdvvyfjc).

insert into public.cf_candidates
  (state, office, slug, name, party, filer_refs, election_year, status, title, featured)
values
  ('la', 'governor', 'jeff-landry', 'Jeff Landry', 'Republican', '["la:1625"]', 2027, 'active', 'Governor of Louisiana', true),
  ('la', 'governor', 'dustin-granger', 'Dustin Granger', 'Democrat', '["la:5507"]', 2027, 'active', null, true),
  ('la', 'governor', 'gary-crockett', 'Gary Crockett', 'Democrat', '[]', 2027, 'active', null, false),
  ('la', 'lt-governor', 'billy-nungesser', 'Billy Nungesser', 'Republican', '["la:1763"]', 2027, 'active', 'Lieutenant Governor of Louisiana', false),
  ('la', 'attorney-general', 'liz-murrill', 'Liz Murrill', 'Republican', '["la:5579"]', 2027, 'active', 'Attorney General of Louisiana', false),
  ('la', 'secretary-of-state', 'nancy-landry', 'Nancy Landry', 'Republican', '["la:1077"]', 2027, 'active', 'Secretary of State of Louisiana', false),
  ('la', 'treasurer', 'john-fleming', 'John Fleming', 'Republican', '["la:5883"]', 2027, 'active', 'Treasurer of Louisiana', false),
  ('la', 'agriculture-commissioner', 'mike-strain', 'Mike Strain', 'Republican', '["la:1102"]', 2027, 'active', 'Agriculture Commissioner of Louisiana', false),
  ('la', 'insurance-commissioner', 'tim-temple', 'Tim Temple', 'Republican', '["la:4472"]', 2027, 'active', 'Insurance Commissioner of Louisiana', false)
on conflict (slug) do nothing;
