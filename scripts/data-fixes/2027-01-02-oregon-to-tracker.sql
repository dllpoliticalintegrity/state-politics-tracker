-- Oregon moves from the Local Politics Tracker to this database (2027-01-02).
-- Run once, before pipelines/lpt/copy_to_tracker.py copied the candidates,
-- money and polls (finance-sync.yml, states = "or").
--
-- 1. Keep the 24 governor candidates as they were. Closed to the public.
create table public.cf_candidates_backup_20270102_or as
  select * from public.cf_candidates where state = 'or';
alter table public.cf_candidates_backup_20270102_or enable row level security;
revoke all on public.cf_candidates_backup_20270102_or from anon, authenticated;

-- 2. Eleven people with a committee for governor still read "active". The
--    certified November 2026 ballot had Kotek, Drazan and Smith only
--    (src/states/results.ts), and LPT never listed these eleven in the race.
update public.cf_candidates
   set status = 'not_on_ballot', updated_at = now()
 where state = 'or' and office = 'governor' and status = 'active'
   and filer_refs ?| array['or:24426','or:24496','or:24892','or:24568','or:24470','or:24588',
                           'or:15994','or:24836','or:21642','or:25013','or:24953'];

-- To undo the move: delete the rows it added (their money goes with them),
-- restore the statuses from the backup, and set VITE_LPT_STATES=or.
--   delete from cf_candidates c where state = 'or'
--     and not exists (select 1 from cf_candidates_backup_20270102_or b where b.id = c.id);
--   delete from cf_contributions where source = 'lpt';
--   delete from cf_expenditures where source = 'lpt';
