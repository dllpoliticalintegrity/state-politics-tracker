-- Kentucky's 2027 statewide candidates, for the state's launch.
--
-- The six people already in the list all run for governor and are kept; their
-- election_year was the column's default (2026) and becomes 2027. Added: the
-- people who have filed, or publicly said they are running, for the six
-- offices on the ballot on 2027-11-02. Filing closes 2027-01-08 at 4 p.m.
-- Eastern, so the list needs a recheck after that.
--
-- Sources, read 2027-01-01: Kentucky Today (Nov 30 filings), Kentucky Lantern
-- (Dec 7), Hellbender Newsroom (Dec 22, its list of filed candidates),
-- Northern Kentucky Tribune (Dec 30).
--
-- filer_refs: KREF publishes no filer ids, so its key is LAST,FIRST (the first
-- word of the first name) as the candidate registered, and only a statewide
-- race has no "|OFFICE" after it. Checked against a dry run on 2027-01-01:
--   confirmed, with money since 2025: Coleman, Ball, Metcalf, Shell, Harmon;
--     Holsclaw and Whitfield, who registered as JOHN (the amounts match press
--     reports of their third-quarter filings: $260,000 and just over $100,000)
--   nothing filed yet for a statewide race: Comer, Hagan, Nugent, Dapkus, Hay,
--     Ferguson, Wilson, Moore, Petrey. Their keys are built from their names
--     (Wilson's House account is under NICOLAS, so he has both spellings).
-- A key that KREF spells differently matches nothing, so the page reads as
-- having no money yet. Check these nine after the next quarterly reports.
-- Harmon's rows of 2025-11-26 close his old account and are not this race's
-- money: states.json since_by_filer starts him at 2026-10-01.
--
-- No title is set except for people holding the office they are running for.
-- Safe to run twice: existing slugs are left alone.
--
-- Applied 2027-01-01, with approval. For the tracker project (lohxdfrxnxuxjdvvyfjc).

begin;

create table if not exists public.cf_candidates_backup_20270101 as
select * from public.cf_candidates where state = 'ky';
revoke all on public.cf_candidates_backup_20270101 from anon, authenticated;
alter table public.cf_candidates_backup_20270101 enable row level security;

update public.cf_candidates
set election_year = 2027
where state = 'ky' and office = 'governor' and election_year = 2026;

insert into public.cf_candidates
  (state, office, slug, name, party, filer_refs, election_year, status, title, featured)
values
  -- Governor (open seat)
  ('ky', 'governor', 'james-comer', 'James Comer', 'Republican', '["ky:COMER,JAMES"]', 2027, 'active', null, true),
  ('ky', 'governor', 'joseph-hagan-ky', 'Joseph Hagan', 'Republican', '["ky:HAGAN,JOSEPH"]', 2027, 'active', null, false),
  ('ky', 'governor', 'forrest-lee-nugent', 'Forrest Lee Nugent', 'Republican', '["ky:NUGENT,FORREST"]', 2027, 'active', null, false),
  ('ky', 'governor', 'katie-dapkus', 'Katie Dapkus', 'Kentucky Party', '["ky:DAPKUS,KATIE"]', 2027, 'active', null, false),
  ('ky', 'governor', 'jonathan-hay', 'Jonathan Hay', 'Independent', '["ky:HAY,JONATHAN"]', 2027, 'active', null, false),
  ('ky', 'governor', 'david-ferguson-ky', 'David Ferguson', 'Independent', '["ky:FERGUSON,DAVID"]', 2027, 'active', null, false),
  -- Attorney General
  ('ky', 'attorney-general', 'russell-coleman', 'Russell Coleman', 'Republican', '["ky:COLEMAN,RUSSELL"]', 2027, 'active', 'Attorney General of Kentucky', false),
  -- Secretary of State (open seat)
  ('ky', 'secretary-of-state', 'nick-wilson-ky', 'Nick Wilson', 'Republican', '["ky:WILSON,NICOLAS", "ky:WILSON,NICK"]', 2027, 'active', null, false),
  ('ky', 'secretary-of-state', 'mike-harmon-ky', 'Mike Harmon', 'Republican', '["ky:HARMON,MIKE"]', 2027, 'active', null, false),
  ('ky', 'secretary-of-state', 'jack-whitfield', 'Jack Whitfield', 'Republican', '["ky:WHITFIELD,JOHN"]', 2027, 'active', null, false),
  ('ky', 'secretary-of-state', 'brad-holsclaw', 'Brad Holsclaw', 'Republican', '["ky:HOLSCLAW,JOHN"]', 2027, 'active', null, false),
  ('ky', 'secretary-of-state', 'adam-moore-ky', 'Adam Moore', 'Democrat', '["ky:MOORE,ADAM"]', 2027, 'active', null, false),
  -- Auditor
  ('ky', 'auditor', 'allison-ball', 'Allison Ball', 'Republican', '["ky:BALL,ALLISON"]', 2027, 'active', 'Auditor of Kentucky', false),
  -- Treasurer
  ('ky', 'treasurer', 'mark-metcalf', 'Mark Metcalf', 'Republican', '["ky:METCALF,MARK"]', 2027, 'active', 'Treasurer of Kentucky', false),
  ('ky', 'treasurer', 'erin-petrey', 'Erin Petrey', 'Democrat', '["ky:PETREY,ERIN"]', 2027, 'active', null, false),
  -- Agriculture Commissioner
  ('ky', 'agriculture-commissioner', 'jonathan-shell', 'Jonathan Shell', 'Republican', '["ky:SHELL,JONATHAN"]', 2027, 'active', 'Agriculture Commissioner of Kentucky', false)
on conflict (slug) do nothing;

commit;
