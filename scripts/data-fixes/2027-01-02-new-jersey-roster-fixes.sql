-- New Jersey's 2027 list, corrected against the New Jersey Globe and Insider NJ
-- on 2027-01-02. Run after the states.json change is on main (the nightly
-- roster would otherwise add Webber and Citron back under the Assembly).
-- Nobody is deleted: their filings stay on the site. Applied 2027-01-02.
--
-- Not running: Hutchison (HD4, confirmed as a judge 2026-12-17), Lopez (HD19,
--   resigned 2026-12-31), Bhalla (HD32) and Pennacchio (SD26), both retiring,
--   Barranco (HD25, backs Anthony Somma).
-- Moved to the Senate, as announced: Webber (26), Citron (23).
-- Names: Greg Myhre (ELEC has "Mhyre") and capitals.
begin;
create table cf_candidates_backup_20270102 as
  select * from cf_candidates where state = 'nj';
alter table cf_candidates_backup_20270102 enable row level security;
revoke all on cf_candidates_backup_20270102 from anon, authenticated;

update cf_candidates set office = 'state-senate', slug = replace(slug, '-nj-hd', '-nj-sd')
 where state = 'nj' and office = 'state-house' and filer_refs ?| array['nj:504249', 'nj:502683'];
update cf_candidates c set name = v.name
  from (values ('nj:504899', 'Greg Myhre'), ('nj:505575', 'William B Sampson IV'), ('nj:502628', 'Wayne DeAngelo'),
               ('nj:505199', 'John DiMaio'), ('nj:505316', 'Christopher P DePhillips')) v(ref, name)
 where c.state = 'nj' and c.filer_refs ? v.ref;
update cf_candidates set status = 'not_on_ballot'
 where state = 'nj' and filer_refs ?| array['nj:502742', 'nj:502640', 'nj:505256', 'nj:461365', 'nj:502818'];
commit;
